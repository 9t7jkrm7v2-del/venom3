import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { getSettings, saveSettings } from '../db/settings'
import { withBypass, setRoleFromServer } from '../db/role'
import type { Settings } from '../db/types'
import { syncLibrary } from './library'

/** What a trainee logs (pushed up, read by the coach). Body photos are deliberately not here. */
export const TRAINEE_TABLES = ['sessions', 'sets', 'foodLogs', 'days', 'weights', 'measurements', 'cardio', 'recovery', 'checkins'] as const
export type TraineeTable = (typeof TRAINEE_TABLES)[number]
/** What a coach writes for a trainee (pulled down, read-only in trainee mode). */
export const COACH_KINDS = ['programs', 'mealPlans', 'supplements'] as const
export type CoachKind = (typeof COACH_KINDS)[number]

// ---- outbox: keys of local rows changed since the last push (kept in localStorage) ----
const OUTBOX = db.name === 'venom3' ? 'venom.outbox' : `venom.outbox.${db.name}`
let tracking = false
const readOutbox = (): Record<string, 1> => { try { return JSON.parse(localStorage.getItem(OUTBOX) || '{}') } catch { return {} } }
let outbox = readOutbox()
let saveT: ReturnType<typeof setTimeout> | undefined
let onChange: (() => void) | undefined
function mark(tbl: string, key: unknown) {
  if (!tracking || key === undefined || key === null) return
  outbox[`${tbl}|${String(key)}`] = 1
  clearTimeout(saveT)
  saveT = setTimeout(() => { localStorage.setItem(OUTBOX, JSON.stringify(outbox)); onChange?.() }, 300)
}
export const outboxSize = () => Object.keys(outbox).length
export function setTracking(on: boolean, changed?: () => void) { tracking = on; onChange = changed }

let hooked = false
export function installSyncHooks() {
  if (hooked) return
  hooked = true
  for (const n of TRAINEE_TABLES) {
    const t = db.table(n)
    const pk = (o: Record<string, unknown>) => o.id ?? o.date
    t.hook('creating', (k: unknown, o: Record<string, unknown>) => mark(n, k ?? pk(o)))
    t.hook('updating', (_m: unknown, k: unknown) => mark(n, k))
    t.hook('deleting', (k: unknown) => mark(n, k))
  }
}

/** queue every existing row (first sign-in on this device) */
export async function enqueueAll() {
  for (const n of TRAINEE_TABLES) for (const k of await db.table(n).toCollection().primaryKeys()) outbox[`${n}|${String(k)}`] = 1
  localStorage.setItem(OUTBOX, JSON.stringify(outbox))
}

const strip = (row: unknown) => JSON.parse(JSON.stringify(row, (_k, v) => (v instanceof Blob ? undefined : v)))

/** push queued rows as the signed-in user's own records */
export async function pushOutbox(sb: SupabaseClient, userId: string): Promise<number> {
  const keys = Object.keys(outbox)
  if (!keys.length) return 0
  const byTbl = new Map<string, string[]>()
  for (const k of keys) { const i = k.indexOf('|'); const t = k.slice(0, i); byTbl.set(t, [...(byTbl.get(t) ?? []), k.slice(i + 1)]) }
  let n = 0
  for (const [tbl, ids] of byTbl) {
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200)
      const rows = await db.table(tbl).bulkGet(chunk)
      const payload = chunk.map((id, j) => ({ trainee_id: userId, tbl, id, data: rows[j] ? strip(rows[j]) : {}, deleted: !rows[j] }))
      const { error } = await sb.from('trainee_records').upsert(payload, { onConflict: 'trainee_id,tbl,id' })
      if (error) throw new Error(error.message)
      for (const id of chunk) delete outbox[`${tbl}|${id}`]
      n += chunk.length
    }
  }
  localStorage.setItem(OUTBOX, JSON.stringify(outbox))
  return n
}

/** pull what the coach wrote for me into the (locked) local tables */
export async function pullCoachContent(sb: SupabaseClient, userId: string, since?: string): Promise<{ n: number; last?: string }> {
  let q = sb.from('coach_content').select('kind,id,data,deleted,updated_at').eq('trainee_id', userId).order('updated_at')
  if (since) q = q.gt('updated_at', since)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as { kind: CoachKind; id: string; data: Record<string, unknown>; deleted: boolean; updated_at: string }[]
  await withBypass(async () => {
    for (const r of rows) {
      if (!COACH_KINDS.includes(r.kind)) continue
      const t = db.table(r.kind)
      if (r.deleted) await t.delete(r.id)
      else await t.put({ ...r.data, id: r.id, fromCoach: true, ...(r.kind === 'programs' ? { updatedAt: Date.parse(r.updated_at) } : {}) })
    }
  })
  return { n: rows.length, last: rows.at(-1)?.updated_at ?? since }
}

/** read my profile from the server and apply role/link locally */
export async function refreshProfile(sb: SupabaseClient, userId: string, email?: string): Promise<NonNullable<Settings['cloud']>> {
  const { data: me, error } = await sb.from('profiles').select('id,display_name,role,coach_id').eq('id', userId).single()
  if (error) throw new Error(error.message)
  let coachName: string | undefined
  if (me.coach_id) { const { data: c } = await sb.from('profiles').select('display_name').eq('id', me.coach_id).maybeSingle(); coachName = c?.display_name ?? undefined }
  const prev = (await getSettings()).cloud
  const cloudInfo = { ...prev, userId, email, name: me.display_name ?? undefined, role: me.role, coachId: me.coach_id ?? undefined, coachName }
  await saveSettings({ cloud: cloudInfo })
  await setRoleFromServer(me.role === 'coach' ? 'coach' : 'trainee')
  return cloudInfo
}

let running: Promise<string> | undefined
/** one full round: profile → push my logs → pull coach content (if I have a coach) */
export function syncNow(sb: SupabaseClient): Promise<string> {
  running ??= (async () => {
    const { data: { user } } = await sb.auth.getUser()
    if (!user) throw new Error('not signed in')
    const info = await refreshProfile(sb, user.id, user.email)
    // Paid access period: a trainee whose period ended keeps everything on the phone but does not sync.
    if (info.role === 'trainee' && info.coachId) {
      const acc = await fetchMyAccess(sb)
      if (acc) await saveSettings({ access: acc })
      if (acc && !acc.ok) return 'locked'
    } else if ((await getSettings()).access) await saveSettings({ access: undefined })
    // Only a trainee linked to a coach shares logs by default. Anyone else (the coach, or a trainee not yet linked)
    // uploads their own data only after turning on "backup my data" (Settings.cloudBackupSelf).
    // Coach: my own plans and menus live in my private server library and follow me between devices.
    if (info.role === 'coach') {
      try {
        const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal?.currentLevel === 'aal2') await syncLibrary(sb, user.id)
      } catch (e) { console.warn('library', e) }
    }
    const mayPush = !!info.coachId || (await getSettings()).cloudBackupSelf === true
    const pushed = mayPush ? await pushOutbox(sb, user.id) : 0
    let pulled = 0
    if (info.coachId) {
      const r = await pullCoachContent(sb, user.id, info.lastPull)
      pulled = r.n
      if (r.last) await saveSettings({ cloud: { ...info, lastPull: r.last, lastPush: Date.now() } })
    } else await saveSettings({ cloud: { ...info, lastPush: Date.now() } })
    return `${pushed}↑ ${pulled}↓`
  })().finally(() => { running = undefined })
  return running
}

/** my access status from the server, with the server's clock. null if the server does not support it yet. */
export async function fetchMyAccess(sb: SupabaseClient): Promise<Settings['access'] | null> {
  const { data, error } = await sb.rpc('my_access').then((x) => x, () => ({ data: null, error: true }))
  if (error || !data) return null // offline or server without access support: keep the last known status
  const d = data as { ok: boolean; until: string | null; now: string }
  return { ok: !!d.ok, until: d.until, serverNow: Date.parse(d.now), checkedAt: Date.now() }
}
/** coach: set / extend / clear a trainee's access (null = no end date) */
export async function setTraineeAccess(sb: SupabaseClient, traineeId: string, until: Date | null) {
  const { error } = await sb.rpc('set_trainee_access', { p_trainee: traineeId, p_until: until ? until.toISOString() : null })
  if (error) throw new Error(error.message.includes('Could not find') ? 'השרת עוד לא עודכן לתוקף גישה' : error.message)
}
export async function traineeAccessUntil(sb: SupabaseClient, ids: string[]): Promise<Record<string, string | null> | null> {
  if (!ids.length) return {}
  const { data, error } = await sb.from('profiles').select('id,access_until').in('id', ids)
  if (error) return null
  return Object.fromEntries((data ?? []).map((r: { id: string; access_until: string | null }) => [r.id, r.access_until]))
}

// ---- coach side ----
export type TraineeRow = { id: string; display_name: string | null }
export async function myTrainees(sb: SupabaseClient, coachId: string): Promise<TraineeRow[]> {
  const { data, error } = await sb.from('profiles').select('id,display_name').eq('coach_id', coachId).order('display_name')
  if (error) throw new Error(error.message)
  return data ?? []
}
export async function createInvite(sb: SupabaseClient, coachId: string, label?: string): Promise<string> {
  const { data, error } = await sb.from('invites').insert({ coach_id: coachId, label }).select('code').single()
  if (error) throw new Error(error.message)
  return data.code
}
// ---- personal invite links (WhatsApp / email) ----
export type LinkInvite = { token: string; expires_at: string }
export async function createInviteLink(sb: SupabaseClient, label: string, hours: number, channel: 'whatsapp' | 'email'): Promise<LinkInvite> {
  const { data, error } = await sb.rpc('create_invite_link', { p_label: label, p_hours: hours, p_channel: channel })
  if (error) throw new Error(error.message)
  return data as LinkInvite
}
export type InviteCheck = { valid: boolean; coach?: string; label?: string; expires_at?: string }
export async function checkInviteLink(sb: SupabaseClient, token: string): Promise<InviteCheck> {
  const { data, error } = await sb.rpc('check_invite_link', { token })
  if (error) throw new Error(error.message)
  return data as InviteCheck
}
export async function redeemInviteLink(sb: SupabaseClient, token: string): Promise<void> {
  const { error } = await sb.rpc('redeem_invite_link', { token })
  if (error) throw new Error(error.message)
}
export type PendingInvite = { code: string; label: string | null; channel: string; expires_at: string }
export async function pendingInvites(sb: SupabaseClient, coachId: string): Promise<PendingInvite[]> {
  const { data, error } = await sb.from('invites').select('code,label,channel,expires_at').eq('coach_id', coachId).is('used_by', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []) as PendingInvite[]
}
export async function cancelInvite(sb: SupabaseClient, code: string) {
  const { error } = await sb.from('invites').delete().eq('code', code)
  if (error) throw new Error(error.message)
}

export async function traineeRecords(sb: SupabaseClient, traineeId: string, tbl: TraineeTable[], sinceDate?: string) {
  let q = sb.from('trainee_records').select('tbl,id,data').eq('trainee_id', traineeId).eq('deleted', false).in('tbl', tbl)
  if (sinceDate) q = q.gte('updated_at', sinceDate)
  const out: { tbl: TraineeTable; id: string; data: Record<string, unknown> }[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q.range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as typeof out))
    if (!data || data.length < 1000) break
  }
  return out
}
export async function assignedContent(sb: SupabaseClient, traineeId: string) {
  const { data, error } = await sb.from('coach_content').select('kind,id,data,updated_at').eq('trainee_id', traineeId).eq('deleted', false)
  if (error) throw new Error(error.message)
  return (data ?? []) as { kind: CoachKind; id: string; data: { name?: string }; updated_at: string }[]
}
/** send (or re-send after editing) a local plan / menu / supplement list to a trainee */
export async function sendContent(sb: SupabaseClient, coachId: string, traineeId: string, kind: CoachKind, rows: { id: string }[]) {
  const payload = rows.map((r) => ({ trainee_id: traineeId, coach_id: coachId, kind, id: r.id, data: strip(r), deleted: false }))
  const { error } = await sb.from('coach_content').upsert(payload, { onConflict: 'trainee_id,kind,id' })
  if (error) throw new Error(error.message)
}
export async function unassignContent(sb: SupabaseClient, coachId: string, traineeId: string, kind: CoachKind, id: string) {
  const { error } = await sb.from('coach_content').update({ deleted: true, coach_id: coachId }).eq('trainee_id', traineeId).eq('kind', kind).eq('id', id)
  if (error) throw new Error(error.message)
}

// ── onboarding (intake + health declaration + terms) ──
export type InviteCodeCheck = { valid: boolean; coach?: string; label?: string }
export async function checkInviteCode(sb: SupabaseClient, code: string): Promise<InviteCodeCheck> {
  const { data, error } = await sb.rpc('check_invite_code', { invite_code: code })
  if (error) throw error
  return data as InviteCodeCheck
}
export type OnboardingRow = { user_id: string; intake: Record<string, unknown>; health: Record<string, unknown>; terms_version: string; terms_accepted_at: string; updated_at: string }
export async function fetchOnboarding(sb: SupabaseClient, userId: string): Promise<OnboardingRow | null> {
  const { data, error } = await sb.from('onboarding').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return data as OnboardingRow | null
}
export async function saveOnboarding(sb: SupabaseClient, userId: string, row: { intake: object; health: object; terms_version: string }) {
  const { error } = await sb.from('onboarding').upsert({ user_id: userId, ...row })
  if (error) throw error
}

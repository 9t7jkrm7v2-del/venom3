import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { getSettings, saveSettings, DEFAULT_SETTINGS } from '../db/settings'
import { withBypass, setRoleFromServer } from '../db/role'
import type { Settings } from '../db/types'
import { syncLibrary } from './library'
import { cloud } from './client'
import { notify } from './push'
import { syncPhotos, installPhotoHooks } from './photos'

/** What a trainee logs (pushed up, read by the coach). Body photos are deliberately not here. */
export const TRAINEE_TABLES = ['sessions', 'sets', 'foodLogs', 'days', 'weights', 'measurements', 'cardio', 'recovery', 'checkins'] as const
/** Also follows the user to a new phone: personal lists, and their OWN supplements / plans / menus (never the coach's copies). */
export const PERSONAL_TABLES = ['tasks', 'events', 'savedMeals', 'recipes', 'competitions', 'supplements', 'programs', 'mealPlans'] as const
export const SYNC_TABLES = [...TRAINEE_TABLES, ...PERSONAL_TABLES] as const
export type TraineeTable = (typeof SYNC_TABLES)[number] | 'profile'
const OWN_ONLY = new Set<string>(['supplements', 'programs', 'mealPlans'])
/** settings that are part of the user's profile (synced as the record profile/app) */
export const PROFILE_KEYS = ['profile', 'goals', 'heightCm', 'birthYear', 'unit', 'lang', 'checkInWeekday', 'checkinFormat', 'shabbat', 'meatDairyWaitH',
  'defaultRestSec', 'soundOn', 'vibrateOn', 'homeWidgets', 'photoStations', 'activeProgramId', 'exNamesHe', 'exerciseNamesEnglish', 'cloudBackupSelf'] as const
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
let applying = 0
function mark(tbl: string, key: unknown) {
  if (!tracking || applying || key === undefined || key === null) return
  outbox[`${tbl}|${String(key)}`] = 1
  clearTimeout(saveT)
  saveT = setTimeout(() => { localStorage.setItem(OUTBOX, JSON.stringify(outbox)); onChange?.() }, 300)
}
export const outboxSize = () => Object.keys(outbox).length
export function setTracking(on: boolean, changed?: () => void) { tracking = on; onChange = changed }
export const trackingOn = () => tracking

let hooked = false
export function installSyncHooks() {
  installPhotoHooks()
  if (hooked) return
  hooked = true
  for (const n of SYNC_TABLES) {
    const t = db.table(n)
    const pk = (o: Record<string, unknown>) => o.id ?? o.date
    t.hook('creating', (k: unknown, o: Record<string, unknown>) => mark(n, k ?? pk(o)))
    t.hook('updating', (_m: unknown, k: unknown) => mark(n, k))
    t.hook('deleting', (k: unknown) => mark(n, k))
  }
  // only a real change to a profile setting counts (saving settings rebuilds nested objects with the same content)
  const profileChange = (mods: Record<string, unknown>, old: Record<string, unknown>) => Object.keys(mods).some((k) => {
    const top = k.split('.')[0]
    return (PROFILE_KEYS as readonly string[]).includes(top) && JSON.stringify(mods[k]) !== JSON.stringify(k.includes('.') ? k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], old) : old[k])
  })
  db.table('settings').hook('creating', () => mark('profile', 'app'))
  db.table('settings').hook('updating', (mods: object, _k: unknown, old: object) => { if (profileChange(mods as Record<string, unknown>, old as Record<string, unknown>)) mark('profile', 'app') })
}
export const pickProfile = (s: Settings) => Object.fromEntries(PROFILE_KEYS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]))

/** queue every existing row (first sign-in on this device) */
export async function enqueueAll() {
  for (const n of SYNC_TABLES) for (const k of await db.table(n).toCollection().primaryKeys()) outbox[`${n}|${String(k)}`] = 1
  outbox['profile|app'] = 1
  localStorage.setItem(OUTBOX, JSON.stringify(outbox))
}

const strip = (row: unknown) => JSON.parse(JSON.stringify(row, (_k, v) => (v instanceof Blob ? undefined : v)))

/** push queued rows as the signed-in user's own records */
export async function pushOutbox(sb: SupabaseClient, userId: string, opts: { coach?: boolean } = {}): Promise<number> {
  const keys = Object.keys(outbox)
  if (!keys.length) return 0
  const byTbl = new Map<string, string[]>()
  for (const k of keys) { const i = k.indexOf('|'); const t = k.slice(0, i); byTbl.set(t, [...(byTbl.get(t) ?? []), k.slice(i + 1)]) }
  let n = 0
  for (const [tbl, ids] of byTbl) {
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200)
      const drop = (ids: string[]) => { for (const id of ids) delete outbox[`${tbl}|${id}`] }
      // a coach's own plans/menus/supplements live in the coach library, not here
      if (opts.coach && OWN_ONLY.has(tbl)) { drop(chunk); continue }
      if (tbl === 'profile') { drop(chunk); continue } // the profile has its own merge (syncProfile)
      const rows: unknown[] = await db.table(tbl).bulkGet(chunk)
      // the coach's copies (fromCoach) are never sent back as the user's own
      const keep = chunk.map((id, j) => [id, rows[j]] as const).filter(([, r]) => !(OWN_ONLY.has(tbl) && (r as { fromCoach?: boolean } | undefined)?.fromCoach))
      drop(chunk.filter((id) => !keep.some(([k]) => k === id)))
      if (!keep.length) continue
      const payload = keep.map(([id, row]) => ({ trainee_id: userId, tbl, id, data: row ? strip(row) : {}, deleted: !row }))
      const { error } = await sb.from('trainee_records').upsert(payload, { onConflict: 'trainee_id,tbl,id' })
      // server not yet accepting this record type (older database rules): keep it queued, carry on with the rest
      if (error && (error.code === '23514' || /check constraint/i.test(error.message)) && !(TRAINEE_TABLES as readonly string[]).includes(tbl)) break
      if (error) throw new Error(error.message)
      drop(keep.map(([id]) => id))
      n += keep.length
      // a check-in just sent: let the coach know (the server checks it and sends once)
      if (tbl === 'checkins' && !opts.coach) for (const [id, row] of keep) if ((row as { status?: string } | undefined)?.status === 'sent') notify(sb, { kind: 'checkin', id })
    }
  }
  localStorage.setItem(OUTBOX, JSON.stringify(outbox))
  return n
}

/**
 * Pull my own records back (a new phone, or a change made on my other device).
 * Rows still waiting in my outbox are local edits not yet sent: those win and are left alone.
 */
export async function pullOwnRecords(sb: SupabaseClient, userId: string): Promise<number> {
  const CUR = `venom.own.pull.${db.name}`
  let since = localStorage.getItem(CUR) ?? undefined
  let n = 0
  for (;;) {
    let q = sb.from('trainee_records').select('tbl,id,data,deleted,updated_at').eq('trainee_id', userId).order('updated_at').limit(1000)
    if (since) q = q.gt('updated_at', since)
    const { data, error } = await q
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as { tbl: string; id: string; data: Record<string, unknown>; deleted: boolean; updated_at: string }[]
    if (!rows.length) break
    applying++
    try {
      await withBypass(async () => {
        for (const r of rows) {
          if (outbox[`${r.tbl}|${r.id}`]) continue
          if (r.tbl === 'profile') continue // merged by syncProfile
          if (!(SYNC_TABLES as readonly string[]).includes(r.tbl)) continue
          const t = db.table(r.tbl)
          if (r.deleted) { await t.delete(r.id); continue }
          // never overwrite what the coach sent with an old personal copy
          if (OWN_ONLY.has(r.tbl) && (await t.get(r.id) as { fromCoach?: boolean } | undefined)?.fromCoach) continue
          await t.put(r.data)
        }
      })
    } finally { applying-- }
    n += rows.length
    since = rows.at(-1)!.updated_at
    localStorage.setItem(CUR, since)
    if (rows.length < 1000) break
  }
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
    // personal details follow the account to every device (merged, never wiped by an empty device)
    await syncProfile(sb, user.id).catch((e) => console.warn('profile', e))
    const mayPush = !!info.coachId || (await getSettings()).cloudBackupSelf === true
    const pushed = mayPush ? await pushOutbox(sb, user.id, { coach: info.role === 'coach' }) : 0
    let pulled = mayPush ? await pullOwnRecords(sb, user.id) : 0
    if (info.coachId) {
      pulled += await pullReplies(sb, user.id).catch(() => 0)
      await syncPhotos(sb, user.id).catch((e) => console.warn('photos', e))
      const unread = await unreadMessages(sb, user.id).catch(() => null)
      if (unread && (await getSettings()).unreadMsgs !== (unread[user.id] ?? 0)) await saveSettings({ unreadMsgs: unread[user.id] ?? 0 })
      const r = await pullCoachContent(sb, user.id, info.lastPull)
      pulled += r.n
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

// ── coach dashboard: client status, private notes, check-in replies (server: 0010) ──
export type ClientStatus = 'active' | 'paused' | 'ended'
export type ClientCard = { trainee_id: string; status: ClientStatus; note: string; updated_at?: string }
/** coach: my private cards (status + notes) per trainee. null when the server does not have them yet. */
export async function clientCards(sb: SupabaseClient): Promise<Record<string, ClientCard> | null> {
  const { data, error } = await sb.from('coach_clients').select('trainee_id,status,note,updated_at')
  if (error) return null
  return Object.fromEntries((data as ClientCard[] ?? []).map((r) => [r.trainee_id, r]))
}
export async function saveClientCard(sb: SupabaseClient, coachId: string, traineeId: string, patch: Partial<Pick<ClientCard, 'status' | 'note'>>) {
  const { error } = await sb.from('coach_clients').upsert({ coach_id: coachId, trainee_id: traineeId, ...patch })
  if (error) throw new Error(error.message.includes('coach_clients') ? 'השרת עוד לא עודכן להערות וסטטוס' : error.message)
}
export type CheckinReply = { trainee_id: string; checkin_id: string; body: string; read_at: string | null; updated_at: string }
/** replies for these trainees (coach) or for me (trainee). null when the server does not have them yet. */
export async function checkinReplies(sb: SupabaseClient, traineeIds: string[]): Promise<CheckinReply[] | null> {
  if (!traineeIds.length) return []
  const { data, error } = await sb.from('checkin_replies').select('trainee_id,checkin_id,body,read_at,updated_at').in('trainee_id', traineeIds)
  if (error) return null
  return data as CheckinReply[]
}
export async function saveReply(sb: SupabaseClient, coachId: string, traineeId: string, checkinId: string, body: string) {
  const { error } = await sb.from('checkin_replies').upsert({ coach_id: coachId, trainee_id: traineeId, checkin_id: checkinId, body: body.trim() })
  if (error) throw new Error(error.message.includes('checkin_replies') ? 'השרת עוד לא עודכן לתגובות' : error.message)
  notify(sb, { kind: 'reply', trainee_id: traineeId, checkin_id: checkinId })
}
/** trainee: copy the coach's replies onto my check-ins (shown as "Coach replied"). */
export async function pullReplies(sb: SupabaseClient, userId: string): Promise<number> {
  const rows = await checkinReplies(sb, [userId])
  if (!rows?.length) return 0
  let n = 0
  applying++
  try {
    for (const r of rows) {
      const c = await db.checkins.get(r.checkin_id)
      if (!c) continue
      const isNew = !r.read_at
      if (c.coachFeedback === r.body && !!c.coachReplyNew === isNew) continue
      await db.checkins.put({ ...c, coachFeedback: r.body, coachReplyNew: isNew || undefined })
      n++
    }
  } finally { applying-- }
  return n
}
/** trainee opened the reply: mark it read here and on the server */
export async function markReplyRead(checkinId: string) {
  const c = await db.checkins.get(checkinId)
  if (!c?.coachReplyNew) return
  applying++
  try { await db.checkins.put({ ...c, coachReplyNew: undefined }) } finally { applying-- }
  try { const sb = await cloud(); await sb.rpc('mark_replies_read') } catch { /* offline: next open tries again */ }
}

// ── messages between coach and trainee (server: 0011) ──
export type Message = { id: string; trainee_id: string; sender_id: string; body: string; created_at: string; read_at: string | null }
/** one conversation, oldest first. null when the server does not have messages yet. */
export async function fetchMessages(sb: SupabaseClient, traineeId: string): Promise<Message[] | null> {
  const { data, error } = await sb.from('messages').select('id,trainee_id,sender_id,body,created_at,read_at').eq('trainee_id', traineeId).order('created_at', { ascending: true }).limit(500)
  if (error) return null
  return data as Message[]
}
export async function sendMessage(sb: SupabaseClient, traineeId: string, senderId: string, body: string): Promise<Message> {
  const { data, error } = await sb.from('messages').insert({ trainee_id: traineeId, sender_id: senderId, body: body.trim() }).select('id,trainee_id,sender_id,body,created_at,read_at').single()
  if (error) throw new Error(error.code === '42501' ? 'אין הרשאה לשלוח (תקופת הליווי נעולה או שאין מאמן)' : error.message.includes('messages') ? 'השרת עוד לא עודכן להודעות' : error.message)
  notify(sb, { kind: 'message', id: (data as Message).id })
  return data as Message
}
export async function markMessagesRead(sb: SupabaseClient, traineeId: string) {
  await sb.rpc('mark_messages_read', { p_trainee: traineeId }).then(() => {}, () => {})
}
/** coach: the newest message of each conversation (only my own conversations, enforced on the server) */
export async function lastMessages(sb: SupabaseClient): Promise<Record<string, Message>> {
  const { data, error } = await sb.from('messages').select('id,trainee_id,sender_id,body,created_at,read_at').order('created_at', { ascending: false }).limit(400)
  const out: Record<string, Message> = {}
  if (!error) for (const m of data as Message[]) out[m.trainee_id] ??= m
  return out
}
/** unread messages from the other side, per conversation. null when the server does not have messages yet. */
export async function unreadMessages(sb: SupabaseClient, me: string): Promise<Record<string, number> | null> {
  const { data, error } = await sb.from('messages').select('trainee_id').is('read_at', null).neq('sender_id', me).limit(1000)
  if (error) return null
  const out: Record<string, number> = {}
  for (const r of data as { trainee_id: string }[]) out[r.trainee_id] = (out[r.trainee_id] ?? 0) + 1
  return out
}

// ── profile (personal details): three-way merge so it follows the account and an empty device never wipes it ──
type Prof = Record<string, unknown>
const NESTED = new Set(['profile', 'goals'])
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** empty = nothing real typed: missing, blank, {} / [], or just the app's default */
export function isEmptyVal(v: unknown, def?: unknown): boolean {
  if (v === undefined || v === null || v === '') return true
  if (Array.isArray(v) && !v.length) return true
  if (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v as object).length) return true
  return def !== undefined && same(v, def)
}
/** merge one value: local edits win over an unchanged server value; an empty value never replaces a real one */
function pick(local: unknown, server: unknown, base: unknown, hasBase: boolean, def: unknown): unknown {
  const lEmpty = isEmptyVal(local, def), sEmpty = isEmptyVal(server, def)
  if (lEmpty) return sEmpty ? local : server
  if (sEmpty) return local
  const localChanged = hasBase ? !same(local, base) : true
  const serverChanged = hasBase ? !same(server, base) : true
  if (localChanged && !serverChanged) return local
  if (!localChanged) return server
  return hasBase ? local : server // both changed: this device's edit wins; a brand-new device defers to the server
}
export function mergeProfile(local: Prof, server: Prof | null, base: Prof | null): Prof {
  if (!server) return local
  const out: Prof = {}
  const hasBase = !!base
  for (const k of PROFILE_KEYS) {
    const def = (DEFAULT_SETTINGS as unknown as Prof)[k]
    if (NESTED.has(k)) {
      const l = (local[k] ?? {}) as Prof, sv = (server[k] ?? {}) as Prof, b = ((base ?? {})[k] ?? {}) as Prof
      const m: Prof = {}
      for (const sk of new Set([...Object.keys(l), ...Object.keys(sv)])) { const v = pick(l[sk], sv[sk], b[sk], hasBase, undefined); if (v !== undefined) m[sk] = v }
      if (Object.keys(m).length || local[k] !== undefined) out[k] = m
    } else {
      const v = pick(local[k], server[k], (base ?? {})[k], hasBase, def)
      if (v !== undefined) out[k] = v
    }
  }
  return out
}
/** pull the server copy of my profile, merge with this device, save both sides. Returns true if anything changed here. */
export async function syncProfile(sb: SupabaseClient, userId: string): Promise<boolean> {
  const BASE = `venom.profile.base.${db.name}`
  const { data, error } = await sb.from('trainee_records').select('data,deleted').eq('trainee_id', userId).eq('tbl', 'profile').eq('id', 'app').maybeSingle()
  if (error) throw new Error(error.message)
  const server = data && !(data as { deleted?: boolean }).deleted ? (data as { data: Prof }).data : null
  let base: Prof | null = null
  try { base = JSON.parse(localStorage.getItem(BASE) ?? 'null') } catch { base = null }
  const local = pickProfile(await getSettings()) as Prof
  const merged = mergeProfile(local, server, base)
  const changedHere = !same(merged, local)
  if (changedHere) { applying++; try { await saveSettings(merged as Partial<Settings>) } finally { applying-- } }
  const nothingReal = PROFILE_KEYS.every((k) => isEmptyVal(merged[k], (DEFAULT_SETTINGS as unknown as Prof)[k]))
  if (!same(merged, server) && !(nothingReal && !server)) {
    const { error: e2 } = await sb.from('trainee_records').upsert({ trainee_id: userId, tbl: 'profile', id: 'app', data: strip(merged), deleted: false }, { onConflict: 'trainee_id,tbl,id' })
    if (e2) throw new Error(e2.message)
  }
  localStorage.setItem(BASE, JSON.stringify(merged))
  delete outbox['profile|app']; localStorage.setItem(OUTBOX, JSON.stringify(outbox))
  return changedHere
}

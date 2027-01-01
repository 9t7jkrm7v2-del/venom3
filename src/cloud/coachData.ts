import { useEffect, useSyncExternalStore } from 'react'
import { useSettings } from '../db/settings'
import { todayKey, addDays } from '../lib/dates'
import type { BodyWeight, CheckIn } from '../db/types'
import { cloud } from './client'
import { myTrainees, traineeRecords, traineeAccessUntil, clientCards, checkinReplies, unreadMessages, lastMessages, type TraineeRow, type ClientCard, type ClientStatus, type CheckinReply, type Message } from './sync'

export type CheckinLine = { id: string; date: string; kind?: string }
export type Row = TraineeRow & {
  w?: number; lastW?: string; trend?: number; lastS?: string; lastC?: string; week: number; until: string | null
  status: ClientStatus; pending: CheckinLine[] | null; sent: CheckinLine[]; unread?: number
}

/** one trainee's line on the dashboard, from their recent records */
export function summarize(x: TraineeRow, r: { tbl: string; data: Record<string, unknown> }[], card: ClientCard | undefined, replies: CheckinReply[] | null, until: string | null): Row {
  const ws = r.filter((y) => y.tbl === 'weights').map((y) => y.data as unknown as BodyWeight).sort((a, b) => a.date.localeCompare(b.date))
  const last = ws.at(-1)
  const ref = last && [...ws].reverse().find((w) => w.date <= addDays(last.date, -6))
  const sessions = r.filter((y) => y.tbl === 'sessions').map((y) => String(y.data.date))
  const cks = r.filter((y) => y.tbl === 'checkins').map((y) => y.data as unknown as CheckIn)
  const replied = new Set((replies ?? []).map((y) => y.checkin_id))
  const sent = cks.filter((c) => c.status === 'sent').sort((a, b) => b.date.localeCompare(a.date)).map((c) => ({ id: c.id, date: c.date, kind: c.kind }))
  return {
    ...x, w: last?.kg, lastW: last?.date, trend: last && ref ? Math.round((last.kg - ref.kg) * 10) / 10 : undefined,
    lastS: sessions.sort().at(-1), lastC: cks.map((c) => c.date).sort().at(-1), week: sessions.filter((d) => d > addDays(todayKey(), -7)).length, until,
    status: card?.status ?? 'active',
    pending: replies === null ? null : sent.filter((c) => !replied.has(c.id)), sent,
  }
}

/** The coach's trainees, shared by every coach screen, so moving between them on a computer does not reload from zero. */
type State = { me?: string; rows: Row[] | null; hasCards: boolean; err: '' | 'mfa' | (string & {}); last: Record<string, Message>; at: number }
let state: State = { rows: null, hasCards: false, err: '', last: {}, at: 0 }
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
let running: Promise<void> | undefined

export function loadCoach(me: string): Promise<void> {
  if (state.me !== me) { set({ me, rows: null, hasCards: false, err: '', last: {}, at: 0 }); running = undefined }
  running ??= (async () => {
    try {
      const sb = await cloud()
      const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal?.currentLevel !== 'aal2') { set({ err: 'mfa', rows: [] }); return }
      const tr = await myTrainees(sb, me)
      const since = addDays(todayKey(), -60)
      const ids = tr.map((x) => x.id)
      const [cards, replies, acc, unread, last] = await Promise.all([clientCards(sb), checkinReplies(sb, ids), traineeAccessUntil(sb, ids), unreadMessages(sb, me), lastMessages(sb)])
      const rows = await Promise.all(tr.map(async (x) => {
        const r = await traineeRecords(sb, x.id, ['weights', 'sessions', 'checkins'], since)
        return { ...summarize(x, r, cards?.[x.id], replies?.filter((y) => y.trainee_id === x.id) ?? (replies === null ? null : []), acc?.[x.id] ?? null), unread: unread?.[x.id] ?? 0 }
      }))
      if (state.me === me) set({ rows, hasCards: cards !== null && replies !== null, err: '', last, at: Date.now() })
    } catch (e) { if (state.me === me) set({ err: (e as Error).message, rows: state.rows ?? [] }) }
  })().finally(() => { running = undefined })
  return running
}
/** light refresh: only who wrote and what is unread */
export async function refreshUnread() {
  const me = state.me
  if (!me || !state.rows) return
  const sb = await cloud()
  const [unread, last] = await Promise.all([unreadMessages(sb, me), lastMessages(sb)])
  if (state.me === me && state.rows) set({ rows: state.rows.map((x) => ({ ...x, unread: unread?.[x.id] ?? 0 })), last })
}
/** a reply was just sent: that check-in is no longer waiting */
export function markReplied(traineeId: string, checkinId: string) {
  if (state.rows) set({ rows: state.rows.map((x) => (x.id === traineeId && x.pending ? { ...x, pending: x.pending.filter((c) => c.id !== checkinId) } : x)) })
}
export function patchRow(traineeId: string, patch: Partial<Row>) {
  if (state.rows) set({ rows: state.rows.map((x) => (x.id === traineeId ? { ...x, ...patch } : x)) })
}

export function useCoach() {
  const s = useSettings()
  return s.cloud?.role === 'coach' ? s.cloud : undefined
}
/** `fresh` = a coach screen that should reload when it opens. */
export function useCoachData(fresh = true, on = true): State {
  const me = useCoach()?.userId
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)
  useEffect(() => { if (me && on && (fresh || state.me !== me || !state.at)) void loadCoach(me) }, [me, on, fresh])
  return s.me === me ? s : { rows: null, hasCards: false, err: '', last: {}, at: 0 }
}

import { describe, it, expect, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { installRoleGuards, setRoleFromServer } from '../db/role'
import { installSyncHooks, setTracking, pushOutbox, pullReplies, outboxSize } from '../cloud/sync'
import { summarize } from '../cloud/coachData'
import { todayKey, addDays } from '../lib/dates'

function fake(rows: Record<string, unknown>[] = []) {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'gt', 'order', 'in', 'gte', 'limit']) q[m] = () => q
  q.then = (res: (v: unknown) => void) => res({ data: rows, error: null })
  return { from: () => ({ ...q, upsert: async () => ({ error: null }) }) } as unknown as SupabaseClient
}
const wait = () => new Promise((r) => setTimeout(r, 350))
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); localStorage.clear(); installRoleGuards(); installSyncHooks(); await setRoleFromServer('trainee'); await pushOutbox(fake(), 'drain') })

describe('check-in replies (trainee side)', () => {
  it('the coach reply lands on the check-in as new, without being sent back up', async () => {
    await db.checkins.add({ id: 'ck1', date: '2026-12-27', kind: 'weekly', status: 'sent', fields: {} } as never)
    setTracking(true)
    expect(await pullReplies(fake([{ trainee_id: 'u1', checkin_id: 'ck1', body: 'Great week', read_at: null, updated_at: '2026-12-28T00:00:00Z' }]), 'u1')).toBe(1)
    const c = await db.checkins.get('ck1')
    expect(c?.coachFeedback).toBe('Great week'); expect(c?.coachReplyNew).toBe(true)
    await wait(); expect(outboxSize()).toBe(0)
    // read on another device: no longer new here either
    await pullReplies(fake([{ trainee_id: 'u1', checkin_id: 'ck1', body: 'Great week', read_at: '2026-12-28T01:00:00Z', updated_at: '2026-12-28T00:00:00Z' }]), 'u1')
    expect((await db.checkins.get('ck1'))?.coachReplyNew).toBeUndefined()
    // a reply for a check-in this phone does not have is ignored
    expect(await pullReplies(fake([{ trainee_id: 'u1', checkin_id: 'nope', body: 'x', read_at: null, updated_at: '' }]), 'u1')).toBe(0)
    setTracking(false)
    await setRoleFromServer('coach')
  })
})

describe('coach dashboard line', () => {
  it('weight trend, workouts this week and check-ins waiting for a reply', () => {
    const today = todayKey()
    const r = [
      { tbl: 'weights', data: { date: addDays(today, -8), kg: 80 } },
      { tbl: 'weights', data: { date: today, kg: 79.4 } },
      { tbl: 'sessions', data: { date: addDays(today, -1) } },
      { tbl: 'sessions', data: { date: addDays(today, -3) } },
      { tbl: 'sessions', data: { date: addDays(today, -12) } },
      { tbl: 'checkins', data: { id: 'a', date: addDays(today, -7), status: 'sent' } },
      { tbl: 'checkins', data: { id: 'b', date: today, status: 'sent' } },
      { tbl: 'checkins', data: { id: 'c', date: today, status: 'draft' } },
    ]
    const row = summarize({ id: 't', display_name: 'T' }, r, { trainee_id: 't', status: 'paused', note: '' }, [{ trainee_id: 't', checkin_id: 'a', body: 'ok', read_at: null, updated_at: '' }], null)
    expect(row.trend).toBe(-0.6)
    expect(row.week).toBe(2)
    expect(row.status).toBe('paused')
    expect(row.pending?.map((p) => p.id)).toEqual(['b'])
    expect(summarize({ id: 't', display_name: 'T' }, r, undefined, null, null)).toMatchObject({ status: 'active', pending: null })
  })
})

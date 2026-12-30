import { describe, it, expect, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { installRoleGuards, setRoleFromServer } from '../db/role'
import { saveSettings, getSettings } from '../db/settings'
import { installSyncHooks, setTracking, pushOutbox, pullOwnRecords, outboxSize } from '../cloud/sync'

function fake(rows: Record<string, unknown>[] = []) {
  const upserts: Record<string, unknown>[] = []
  let served = false
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'gt', 'order', 'in', 'gte', 'limit']) q[m] = () => q
  q.then = (res: (v: unknown) => void) => { const d = served ? [] : rows; served = true; res({ data: d, error: null }) }
  const sb = { from: () => ({ ...q, upsert: async (p: Record<string, unknown>[]) => { upserts.push(...p); return { error: null } } }) }
  return { sb: sb as unknown as SupabaseClient, upserts }
}
const wait = () => new Promise((r) => setTimeout(r, 350))
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); localStorage.clear(); installRoleGuards(); installSyncHooks(); await setRoleFromServer('coach'); await pushOutbox(fake().sb, 'drain') })

describe('full sync', () => {
  it('a new phone gets everything back: logs, personal lists and profile settings', async () => {
    const { sb } = fake([
      { tbl: 'weights', id: 'w1', data: { id: 'w1', date: '2026-12-01', kg: 82, ts: 1 }, deleted: false, updated_at: '2026-12-01T10:00:00Z' },
      { tbl: 'days', id: '2026-12-01', data: { date: '2026-12-01', steps: 9000 }, deleted: false, updated_at: '2026-12-01T10:01:00Z' },
      { tbl: 'tasks', id: 't1', data: { id: 't1', title: 'Posing', daily: true, active: true, order: 0 }, deleted: false, updated_at: '2026-12-01T10:02:00Z' },
      { tbl: 'profile', id: 'app', data: { heightCm: 176, goals: { kcal: 3570 } }, deleted: false, updated_at: '2026-12-01T10:03:00Z' },
    ])
    setTracking(true)
    expect(await pullOwnRecords(sb, 'u1')).toBe(4)
    expect((await db.weights.get('w1'))?.kg).toBe(82)
    expect((await db.days.get('2026-12-01'))?.steps).toBe(9000)
    expect((await db.tasks.get('t1'))?.title).toBe('Posing')
    const s = await getSettings()
    expect(s.heightCm).toBe(176); expect(s.goals.kcal).toBe(3570)
    await wait()
    expect(outboxSize()).toBe(0) // restoring does not queue the rows to be sent again
    expect(localStorage.getItem('venom.own.pull.venom3')).toBe('2026-12-01T10:03:00Z')
    setTracking(false)
  })
  it('a local change not yet sent wins over the server copy', async () => {
    setTracking(true)
    await db.weights.add({ id: 'w1', date: '2026-12-01', kg: 90, ts: 2 }); await wait()
    const { sb } = fake([{ tbl: 'weights', id: 'w1', data: { id: 'w1', date: '2026-12-01', kg: 82, ts: 1 }, deleted: false, updated_at: '2026-12-01T10:00:00Z' }])
    await pullOwnRecords(sb, 'u1')
    expect((await db.weights.get('w1'))?.kg).toBe(90)
    setTracking(false)
  })
  it('the coach\'s copies are never sent back as the trainee\'s own, nor overwritten', async () => {
    setTracking(true)
    await db.supplements.add({ id: 'mine', name: 'Creatine', slot: 'morning', active: true, order: 0 })
    await db.supplements.add({ id: 'c1', name: 'D3', slot: 'morning', active: true, order: 1, fromCoach: true } as never)
    await wait()
    const f = fake()
    await pushOutbox(f.sb, 'u1')
    expect(f.upserts.map((u) => u.id)).toEqual(['mine'])
    expect(outboxSize()).toBe(0)
    const { sb } = fake([{ tbl: 'supplements', id: 'c1', data: { id: 'c1', name: 'OLD', slot: 'noon', active: true, order: 0 }, deleted: false, updated_at: '2026-12-02T00:00:00Z' }])
    await pullOwnRecords(sb, 'u1')
    expect((await db.supplements.get('c1'))?.name).toBe('D3')
    setTracking(false)
  })
  it('a coach\'s own plans are not pushed here (they live in the coach library)', async () => {
    setTracking(true)
    await db.programs.add({ id: 'p1', name: 'Plan', days: [], weekMap: {}, createdAt: 1 } as never); await wait()
    const f = fake()
    await pushOutbox(f.sb, 'u1', { coach: true })
    expect(f.upserts.length).toBe(0); expect(outboxSize()).toBe(0)
    setTracking(false)
  })
  it('profile settings are queued only when they really change', async () => {
    await saveSettings({ heightCm: 170 })
    setTracking(true)
    await saveSettings({ cloudBackupSelf: true }); await wait()
    expect(outboxSize()).toBe(0)
    await saveSettings({ heightCm: 176 }); await wait()
    expect(outboxSize()).toBe(1)
    const f = fake(); await pushOutbox(f.sb, 'u1')
    expect(f.upserts[0]).toMatchObject({ tbl: 'profile', id: 'app', data: { heightCm: 176 } })
    expect(JSON.stringify(f.upserts[0].data)).not.toContain('cloudBackupSelf')
    setTracking(false)
  })
  it('a workout logged with no internet keeps its sets and sends them later', async () => {
    setTracking(true)
    await db.sets.bulkAdd([{ id: 's1', sessionId: 'x', exerciseId: 'e', setIndex: 0, kg: 100, reps: 8, ts: 1 }, { id: 's2', sessionId: 'x', exerciseId: 'e', setIndex: 1, kg: 100, reps: 7, ts: 2 }] as never)
    await wait()
    const offline = { from: () => ({ upsert: async () => ({ error: { message: 'Failed to fetch' } }) }) } as unknown as SupabaseClient
    await pushOutbox(offline, 'u1').catch(() => 0)
    expect(outboxSize()).toBe(2)
    expect(await db.sets.count()).toBe(2)
    const f = fake(); await pushOutbox(f.sb, 'u1')
    expect(f.upserts.map((u) => u.id).sort()).toEqual(['s1', 's2'])
    expect(outboxSize()).toBe(0)
    setTracking(false)
  })
})

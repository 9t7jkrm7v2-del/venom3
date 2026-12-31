import { describe, it, expect, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { installRoleGuards, setRoleFromServer } from '../db/role'
import { saveSettings, getSettings } from '../db/settings'
import { installSyncHooks, setTracking, pushOutbox, pullOwnRecords, outboxSize, syncProfile, mergeProfile } from '../cloud/sync'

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
    await syncProfile(profileServer({ heightCm: 176, goals: { kcal: 3570 } }).sb, 'u1')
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
    await saveSettings({ accent: 'x' } as never); await wait()
    expect(outboxSize()).toBe(0)
    await saveSettings({ heightCm: 176 }); await wait()
    expect(outboxSize()).toBe(1)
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

/** a fake server holding one profile record; records what was written */
function profileServer(initial: Record<string, unknown> | null) {
  let row = initial
  const writes: Record<string, unknown>[] = []
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq']) q[m] = () => q
  q.maybeSingle = async () => ({ data: row ? { data: row, deleted: false } : null, error: null })
  const sb = { from: () => ({ ...q, upsert: async (p: { data: Record<string, unknown> }) => { row = p.data; writes.push(p.data); return { error: null } } }) } as unknown as SupabaseClient
  return { sb, writes, get: () => row }
}

describe('personal details on every device', () => {
  it('a second device (computer) gets the details saved on the phone', async () => {
    const srv = profileServer({ profile: { name: 'Liav', instagram: 'venom' }, heightCm: 176, goals: { kcal: 3000 }, shabbat: { enabled: true, startDay: 5, startTime: '15:30', endDay: 6, endTime: '18:30' } })
    await syncProfile(srv.sb, 'u1')
    const s = await getSettings()
    expect(s.profile).toMatchObject({ name: 'Liav', instagram: 'venom' })
    expect(s.heightCm).toBe(176); expect(s.goals.kcal).toBe(3000); expect(s.shabbat.startTime).toBe('15:30')
    expect(srv.get()).toMatchObject({ profile: { name: 'Liav', instagram: 'venom' }, heightCm: 176, goals: { kcal: 3000 } }) // nothing lost on the server
  })
  it('an empty device never wipes the details on the server', async () => {
    const srv = profileServer({ profile: { name: 'Liav' }, heightCm: 176 })
    await saveSettings({ heightCm: undefined, profile: {} } as never)
    await syncProfile(srv.sb, 'u1')
    expect(srv.get()).toMatchObject({ profile: { name: 'Liav' }, heightCm: 176 })
    // even after the details came down, clearing a field here does not delete it on the server
    await saveSettings({ heightCm: undefined } as never)
    await syncProfile(srv.sb, 'u1')
    expect(srv.get()?.heightCm).toBe(176)
    expect((await getSettings()).heightCm).toBe(176)
  })
  it('an edit on this device goes up; an edit on the other device comes down', async () => {
    const srv = profileServer({ profile: { name: 'Liav' }, heightCm: 176 })
    await syncProfile(srv.sb, 'u1')
    await saveSettings({ heightCm: 177 })
    await syncProfile(srv.sb, 'u1')
    expect(srv.get()?.heightCm).toBe(177)
    // the other device changes the name
    const other = { ...srv.get()!, profile: { name: 'Liav D' } }
    const srv2 = profileServer(other)
    await syncProfile(srv2.sb, 'u1')
    expect((await getSettings()).profile.name).toBe('Liav D')
    expect((await getSettings()).heightCm).toBe(177)
  })
  it('first sync of a phone with details and an empty server uploads them; an empty new device uploads nothing', async () => {
    const empty = profileServer(null)
    await syncProfile(empty.sb, 'u1')
    expect(empty.writes.length).toBe(0)
    await saveSettings({ profile: { name: 'Liav' } } as never)
    localStorage.clear()
    const srv = profileServer(null)
    await syncProfile(srv.sb, 'u1')
    expect(srv.get()).toMatchObject({ profile: { name: 'Liav' } })
  })
  it('merge rules', () => {
    expect(mergeProfile({ heightCm: 170 }, { heightCm: 176 }, null)).toMatchObject({ heightCm: 176 }) // new device defers to server
    expect(mergeProfile({ heightCm: 177 }, { heightCm: 176 }, { heightCm: 176 })).toMatchObject({ heightCm: 177 }) // my edit
    expect(mergeProfile({ heightCm: 176 }, { heightCm: 178 }, { heightCm: 176 })).toMatchObject({ heightCm: 178 }) // their edit
    expect(mergeProfile({ profile: { name: 'A' } }, { profile: { city: 'B' } }, null)).toMatchObject({ profile: { name: 'A', city: 'B' } })
  })
})

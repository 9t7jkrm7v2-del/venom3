import { describe, it, expect, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { installRoleGuards, setRoleFromServer, currentRole } from '../db/role'
import { saveSettings, getSettings } from '../db/settings'
import { installSyncHooks, setTracking, pushOutbox, pullCoachContent, outboxSize, enqueueAll, syncNow } from '../cloud/sync'

// tiny stand-in for the parts of supabase-js the sync uses
function fake(rows: Record<string, unknown>[] = []) {
  const upserts: { table: string; payload: Record<string, unknown>[] }[] = []
  const chain = () => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'gt', 'order', 'in', 'gte', 'limit']) q[m] = () => q
    q.then = (res: (v: unknown) => void) => res({ data: rows, error: null })
    return q
  }
  const sb = { from: (table: string) => ({ ...chain(), upsert: async (payload: Record<string, unknown>[]) => { upserts.push({ table, payload }); return { error: null } } }) }
  return { sb: sb as unknown as SupabaseClient, upserts }
}

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); localStorage.clear(); installRoleGuards(); installSyncHooks(); await setRoleFromServer('coach') })

describe('cloud sync', () => {
  it('queues trainee logs and pushes them as own records (no photos)', async () => {
    setTracking(true)
    await db.weights.add({ id: 'w1', date: '2026-12-15', kg: 85, ts: 1 })
    await db.days.put({ date: '2026-12-15', steps: 9000 })
    await db.photos.add({ id: 'ph', date: '2026-12-15', category: 'front', blob: new Blob(['x']) } as never)
    await new Promise((r) => setTimeout(r, 350))
    expect(outboxSize()).toBe(2)
    await db.weights.delete('w1')
    await new Promise((r) => setTimeout(r, 350))
    const { sb, upserts } = fake()
    expect(await pushOutbox(sb, 'u1')).toBe(2)
    const all = upserts.flatMap((u) => u.payload)
    expect(all.every((p) => p.trainee_id === 'u1')).toBe(true)
    expect(all.find((p) => p.tbl === 'weights')).toMatchObject({ id: 'w1', deleted: true })
    expect(all.find((p) => p.tbl === 'days')).toMatchObject({ id: '2026-12-15', deleted: false, data: { steps: 9000 } })
    expect(all.some((p) => p.tbl === 'photos')).toBe(false)
    expect(outboxSize()).toBe(0)
    setTracking(false)
  })
  it('enqueueAll picks up existing rows on first sign-in', async () => {
    setTracking(false)
    await db.weights.bulkAdd([{ id: 'a', date: '2026-12-01', kg: 80, ts: 1 }, { id: 'b', date: '2026-12-02', kg: 81, ts: 2 }])
    expect(outboxSize()).toBe(0)
    await enqueueAll()
    expect(outboxSize()).toBe(3) // 2 weights + the profile settings
  })
  it('coach content lands in the locked tables even in trainee mode', async () => {
    await setRoleFromServer('trainee')
    expect(currentRole()).toBe('trainee')
    const { sb } = fake([
      { kind: 'programs', id: 'p1', data: { name: 'Jack plan', days: [], weekMap: {}, createdAt: 1 }, deleted: false, updated_at: '2026-12-15T10:00:00Z' },
      { kind: 'supplements', id: 's1', data: { name: 'D3', slot: 'morning', active: true, order: 0 }, deleted: false, updated_at: '2026-12-15T10:01:00Z' },
    ])
    const r = await pullCoachContent(sb, 'u1')
    expect(r).toEqual({ n: 2, last: '2026-12-15T10:01:00Z' })
    expect((await db.programs.get('p1'))).toMatchObject({ name: 'Jack plan', fromCoach: true })
    await expect(db.programs.put({ ...(await db.programs.get('p1'))!, name: 'edited' })).rejects.toThrow(/Locked/)
    const del = fake([{ kind: 'programs', id: 'p1', data: {}, deleted: true, updated_at: '2026-12-15T11:00:00Z' }])
    await pullCoachContent(del.sb, 'u1', r.last)
    expect(await db.programs.get('p1')).toBeUndefined()
    await setRoleFromServer('coach')
  })
})

describe('upload consent', () => {
  function fakeUser(profile: Record<string, unknown>, access?: { ok: boolean; until: string | null }) {
    const upserts: unknown[] = []
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'gt', 'order', 'in', 'gte', 'limit']) q[m] = () => q
    q.single = async () => ({ data: profile, error: null })
    q.maybeSingle = async () => ({ data: { display_name: 'Coach' }, error: null })
    q.then = (res: (v: unknown) => void) => res({ data: [], error: null })
    const rpc = async () => (access ? { data: { ...access, now: new Date().toISOString() }, error: null } : { data: null, error: { message: 'no' } })
    const sb = { rpc, auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'a@b.c' } } }) }, from: () => ({ ...q, upsert: async (p: unknown[]) => { upserts.push(...p); return { error: null } } }) }
    return { sb: sb as unknown as SupabaseClient, upserts }
  }
  it('an unlinked account uploads nothing until backup is turned on', async () => {
    await pushOutbox(fake().sb, 'drain')
    setTracking(true)
    await db.weights.add({ id: 'w1', date: '2026-12-15', kg: 85, ts: 1 })
    await new Promise((r) => setTimeout(r, 350))
    const f = fakeUser({ id: 'u1', display_name: 'L', role: 'coach', coach_id: null })
    await syncNow(f.sb)
    expect(f.upserts.length).toBe(0)
    expect(outboxSize()).toBe(1)
    await saveSettings({ cloudBackupSelf: true })
    await syncNow(f.sb)
    expect(f.upserts.length).toBe(1)
    setTracking(false)
    await setRoleFromServer('coach')
  })
  it('a trainee linked to a coach shares logs', async () => {
    await pushOutbox(fake().sb, 'drain')
    setTracking(true)
    await db.weights.add({ id: 'w2', date: '2026-12-15', kg: 70, ts: 1 })
    await new Promise((r) => setTimeout(r, 350))
    const f = fakeUser({ id: 'u1', display_name: 'T', role: 'trainee', coach_id: 'c1' })
    await syncNow(f.sb)
    expect(f.upserts.length).toBe(1)
    setTracking(false)
    await setRoleFromServer('coach')
  })
  it('a trainee whose paid period ended keeps logs on the phone and does not sync', async () => {
    await pushOutbox(fake().sb, 'drain')
    setTracking(true)
    await db.weights.add({ id: 'w3', date: '2026-12-16', kg: 70, ts: 2 })
    await new Promise((r) => setTimeout(r, 350))
    const f = fakeUser({ id: 'u1', display_name: 'T', role: 'trainee', coach_id: 'c1' }, { ok: false, until: '2026-12-01T00:00:00Z' })
    expect(await syncNow(f.sb)).toBe('locked')
    expect(f.upserts.length).toBe(0)
    expect(outboxSize()).toBe(1)
    expect((await getSettings()).access?.ok).toBe(false)
    const g = fakeUser({ id: 'u1', display_name: 'T', role: 'trainee', coach_id: 'c1' }, { ok: true, until: null })
    await syncNow(g.sb)
    expect(g.upserts.length).toBe(1)
    setTracking(false)
    await setRoleFromServer('coach'); await saveSettings({ access: undefined })
  })
})

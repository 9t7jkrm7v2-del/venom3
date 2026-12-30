import { describe, it, expect, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { syncLibrary } from '../cloud/library'
import { newProgram, saveProgram } from '../db/training'

/** a tiny in-memory stand-in for the coach_library table */
function server() {
  const rows = new Map<string, { kind: string; id: string; data: unknown; deleted: boolean; updated_at: string }>()
  let clock = 0
  const sb = {
    from: () => ({
      upsert: async (p: { kind: string; id: string; data: unknown; deleted: boolean }[]) => { for (const r of p) rows.set(r.kind + r.id, { ...r, updated_at: String(++clock).padStart(6, '0') }); return { error: null } },
      select: () => {
        let since = ''
        const q = { eq: () => q, order: () => q, gt: (_c: string, v: string) => { since = v; return q },
          then: (res: (v: unknown) => void) => res({ data: [...rows.values()].filter((r) => r.updated_at > since).sort((a, b) => a.updated_at.localeCompare(b.updated_at)), error: null }) }
        return q
      },
    }),
  }
  return { sb: sb as unknown as SupabaseClient, rows }
}

describe('coach private library', () => {
  beforeEach(async () => { await db.delete(); await db.open(); localStorage.clear() })
  it('uploads my plans once, then only what changed, and brings them to another device', async () => {
    const s = server()
    const p = newProgram('My plan'); await saveProgram(p)
    expect((await syncLibrary(s.sb, 'c')).up).toBe(1)
    expect((await syncLibrary(s.sb, 'c')).up).toBe(0)
    // "another device": empty database, same account
    await db.programs.clear(); localStorage.clear()
    const r = await syncLibrary(s.sb, 'c')
    expect(r.down).toBe(1)
    expect((await db.programs.get(p.id))?.name).toBe('My plan')
  })
  it('a deleted plan is deleted on the other device too', async () => {
    const s = server()
    const p = newProgram('Old'); await saveProgram(p)
    await syncLibrary(s.sb, 'c')
    await db.programs.delete(p.id)
    expect((await syncLibrary(s.sb, 'c')).up).toBe(1)
    expect(s.rows.get('programs' + p.id)?.deleted).toBe(true)
  })
  it('plans a coach sent me as a trainee never go to my library', async () => {
    const s = server()
    await db.programs.put({ ...newProgram('From coach'), fromCoach: true } as never)
    expect((await syncLibrary(s.sb, 'c')).up).toBe(0)
  })
})

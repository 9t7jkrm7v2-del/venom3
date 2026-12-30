import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'

/** The coach's own plans and menus, kept in his private server library (coach_library) and synced between his devices. */
export const LIBRARY_KINDS = ['programs', 'mealPlans'] as const
type Kind = (typeof LIBRARY_KINDS)[number]
type Row = { id: string; fromCoach?: boolean } & Record<string, unknown>

const hashKey = () => `venom.lib.hash.${db.name}`
const pullKey = () => `venom.lib.pull.${db.name}`
const readHashes = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(hashKey()) || '{}') } catch { return {} } }

const clean = (row: unknown) => JSON.parse(JSON.stringify(row, (_k, v) => (v instanceof Blob ? undefined : v)))
/** short fingerprint of a row, to know whether it changed since the last sync */
export function fingerprint(row: unknown): string {
  const s = JSON.stringify(clean(row))
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(36) + s.length.toString(36)
}

/** one round: send my new/edited/deleted plans and menus, then bring down what changed on my other devices */
export async function syncLibrary(sb: SupabaseClient, coachId: string): Promise<{ up: number; down: number }> {
  const hashes = readHashes()
  let up = 0
  for (const kind of LIBRARY_KINDS) {
    const rows = ((await db.table(kind).toArray()) as Row[]).filter((r) => !r.fromCoach)
    const here = new Set(rows.map((r) => r.id))
    const payload = rows.filter((r) => hashes[`${kind}|${r.id}`] !== fingerprint(r)).map((r) => ({ coach_id: coachId, kind, id: r.id, data: clean(r), deleted: false }))
    const gone = Object.keys(hashes).filter((k) => k.startsWith(kind + '|') && !here.has(k.slice(kind.length + 1)))
      .map((k) => ({ coach_id: coachId, kind, id: k.slice(kind.length + 1), data: {}, deleted: true }))
    for (let i = 0; i < payload.length + gone.length; i += 100) {
      const chunk = [...payload, ...gone].slice(i, i + 100)
      const { error } = await sb.from('coach_library').upsert(chunk, { onConflict: 'coach_id,kind,id' })
      if (error) throw new Error(error.message)
    }
    for (const p of payload) hashes[`${kind}|${p.id}`] = fingerprint(p.data)
    for (const g of gone) delete hashes[`${kind}|${g.id}`]
    up += payload.length + gone.length
  }
  localStorage.setItem(hashKey(), JSON.stringify(hashes))

  let q = sb.from('coach_library').select('kind,id,data,deleted,updated_at').eq('coach_id', coachId).order('updated_at')
  const since = localStorage.getItem(pullKey())
  if (since) q = q.gt('updated_at', since)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  let down = 0
  for (const r of (data ?? []) as { kind: Kind; id: string; data: Row; deleted: boolean; updated_at: string }[]) {
    if (!LIBRARY_KINDS.includes(r.kind)) continue
    const k = `${r.kind}|${r.id}`
    const local = (await db.table(r.kind).get(r.id)) as Row | undefined
    if (r.deleted) { if (local && !local.fromCoach) { await db.table(r.kind).delete(r.id); down++ } delete hashes[k] }
    else if (!local || fingerprint(local) !== fingerprint(r.data)) { await db.table(r.kind).put({ ...r.data, id: r.id }); hashes[k] = fingerprint(r.data); down++ }
    else hashes[k] = fingerprint(local)
  }
  const last = (data ?? []).at(-1) as { updated_at: string } | undefined
  if (last) localStorage.setItem(pullKey(), last.updated_at)
  localStorage.setItem(hashKey(), JSON.stringify(hashes))
  return { up, down }
}

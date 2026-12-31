import { isNative } from '../native/platform'
import { currentRole, LockedError, LOCKED_TABLES } from '../db/role'
import { getSettings } from '../db/settings'
import { accessState } from './access'
import { db, TABLE_NAMES, type TableName } from '../db/db'
import { blobToDataURL, dataURLToBlob } from './image'
import { toCSV } from './importParse'

export const BACKUP_FORMAT = 'VENOM3-BACKUP'
export interface Backup { format: typeof BACKUP_FORMAT; version: 1; exportedAt: string; tables: Partial<Record<TableName, unknown[]>> }

const PK: Record<TableName, string> = Object.fromEntries(TABLE_NAMES.map((t) => [t, t === 'days' || t === 'recovery' ? 'date' : 'id'])) as Record<TableName, string>

export async function exportAll(opts: { includePhotos: boolean }): Promise<Backup> {
  const tables: Backup['tables'] = {}
  const locked = accessState(await getSettings()).locked
  for (const name of TABLE_NAMES) {
    // coaching ended: the export holds the person's own data, without the coach's plans, menus and supplement list
    let rows = locked && (LOCKED_TABLES as readonly string[]).includes(name) ? [] : await db.table(name).toArray()
    if (name === 'photos') rows = opts.includePhotos ? await Promise.all(rows.map(async (p) => ({ ...p, blob: await blobToDataURL(p.blob) }))) : []
    tables[name] = rows
  }
  return { format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), tables }
}

export interface ValidationResult { ok: boolean; errors: string[]; counts: Partial<Record<TableName, number>> }
export function validateBackup(data: unknown): ValidationResult {
  const errors: string[] = []; const counts: ValidationResult['counts'] = {}
  if (!data || typeof data !== 'object') return { ok: false, errors: ['Not a JSON object'], counts }
  const b = data as Partial<Backup>
  if (b.format !== BACKUP_FORMAT) errors.push('Not a VENOM 3.0 backup file')
  if (!b.tables || typeof b.tables !== 'object') { errors.push('Missing tables'); return { ok: false, errors, counts } }
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!(TABLE_NAMES as readonly string[]).includes(name)) { errors.push(`Unknown table: ${name}`); continue }
    if (!Array.isArray(rows)) { errors.push(`${name} is not a list`); continue }
    const pk = PK[name as TableName]
    const bad = rows.filter((r) => !r || typeof r !== 'object' || typeof (r as Record<string, unknown>)[pk] !== 'string').length
    if (bad) errors.push(`${name}: ${bad} rows missing "${pk}"`)
    counts[name as TableName] = rows.length
  }
  return { ok: errors.length === 0, errors, counts }
}

/** merge = add only rows whose key doesn't exist yet (no duplicates, nothing overwritten). replace = wipe and restore. */
export async function importBackup(b: Backup, mode: 'merge' | 'replace'): Promise<{ added: number; skipped: number }> {
  if (currentRole() === 'trainee') throw new LockedError()
  const v = validateBackup(b)
  if (!v.ok) throw new Error(v.errors.join('\n'))
  let added = 0, skipped = 0
  const prepared: Partial<Record<TableName, unknown[]>> = {}
  for (const [name, rows] of Object.entries(b.tables) as [TableName, Record<string, unknown>[]][]) {
    prepared[name] = name === 'photos' ? await Promise.all(rows.map(async (p) => ({ ...p, blob: typeof p.blob === 'string' ? await dataURLToBlob(p.blob) : p.blob }))) : rows
  }
  await db.transaction('rw', TABLE_NAMES.map((n) => db.table(n)), async () => {
    for (const name of TABLE_NAMES) {
      const rows = (prepared[name] ?? []) as Record<string, unknown>[]
      const tbl = db.table(name)
      if (mode === 'replace') { await tbl.clear(); await tbl.bulkPut(rows); added += rows.length; continue }
      const keys = rows.map((r) => r[PK[name]] as string)
      const existing = new Set((await tbl.bulkGet(keys)).map((x, i) => (x ? keys[i] : null)).filter(Boolean))
      const fresh = rows.filter((r) => !existing.has(r[PK[name]] as string))
      await tbl.bulkPut(fresh); added += fresh.length; skipped += rows.length - fresh.length
    }
  })
  return { added, skipped }
}

/** Flatten rows to CSV (nested values as JSON; photos excluded). */
export async function tableToCSV(name: TableName): Promise<string> {
  const rows = (await db.table(name).toArray()).map((r: Record<string, unknown>) => { const { blob: _b, ...rest } = r; void _b; return rest })
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return toCSV([cols, ...rows.map((r) => cols.map((c) => { const v = (r as Record<string, unknown>)[c]; return v !== null && typeof v === 'object' ? JSON.stringify(v) : (v as string | number | undefined) }))])
}
/** Friendly CSV of all logged sets — opens nicely in Excel/Numbers. */
export async function setsCSV(): Promise<string> {
  const sets = await db.sets.orderBy('ts').toArray()
  return toCSV([['date', 'exercise', 'set', 'type', 'weight_kg', 'reps', 'rir', 'rpe', 'per_side', 'pain', 'pr', 'notes'], ...sets.filter((s) => s.completed).map((s) => [s.date, s.exerciseName, s.setIndex + 1, s.type, s.weight, s.reps, s.rir, s.rpe, s.perSide ? 'yes' : '', s.pain ? 'yes' : '', s.isPR ? 'yes' : '', s.notes])])
}
export function download(name: string, content: string | Blob, type = 'application/json') {
  const blob = typeof content === 'string' ? new Blob([(type.includes('csv') ? '\uFEFF' : '') + content], { type: `${type};charset=utf-8` }) : content
  if (isNative()) { void import('../native/shareFile').then((m) => m.shareFile(name, blob)); return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

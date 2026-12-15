import { db } from './db'
import { getSettings, saveSettings, useSettings } from './settings'
import type { Settings } from './types'

/**
 * Coach / trainee mode.
 * Trainee mode makes the coach's content (plans, menus, supplement list) read-only.
 * The rule is enforced on the database itself (Dexie hooks), not only by hiding buttons:
 * any write to those tables is rejected while the app is in trainee mode.
 * Switching back to coach mode needs the coach code. Note: this is a lock on this device,
 * not account security — someone who wipes the browser data also wipes the app.
 */
export type Role = 'coach' | 'trainee'
export const LOCKED_TABLES = ['programs', 'mealPlans', 'supplements'] as const

let role: Role = 'coach'
let bypass = 0
export const currentRole = () => role
export class LockedError extends Error { constructor() { super('Locked: trainee mode — only the coach can change this') ; this.name = 'LockedError' } }

function guard() { if (role === 'trainee' && !bypass) throw new LockedError() }
let installed = false
export function installRoleGuards() {
  if (installed) return
  installed = true
  for (const n of LOCKED_TABLES) {
    const tb = db.table(n)
    tb.hook('creating', guard)
    tb.hook('updating', guard)
    tb.hook('deleting', guard)
  }
  // role / code can't be changed from trainee mode except through unlockCoach()
  db.table('settings').hook('updating', (mods: object) => {
    if (role === 'trainee' && !bypass && Object.keys(mods).some((k) => k === 'role' || k === 'coachCode')) throw new LockedError()
  })
  db.table('settings').hook('creating', (_k: unknown, obj: Partial<Settings>) => {
    if (role === 'trainee' && !bypass && obj.role !== 'trainee') throw new LockedError()
  })
}
export async function loadRole() { role = (await getSettings()).role ?? 'coach' }

async function hashCode(code: string): Promise<string> {
  const data = new TextEncoder().encode(`venom3:${code}`)
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data)
    return 'sha256:' + [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  let h = 0x811c9dc5 // FNV-1a fallback (old browsers / file:// without WebCrypto)
  for (const b of data) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0 }
  return 'fnv:' + h.toString(16)
}

/** coach → trainee: sets the coach code that will be needed to come back */
export async function lockAsTrainee(code: string) {
  if (!/^\d{4,8}$/.test(code)) throw new Error('code must be 4-8 digits')
  await saveSettings({ role: 'trainee', coachCode: await hashCode(code) })
  role = 'trainee'
}
/** run writes to the coach-only tables on behalf of the sync (coach content arriving from the server) */
export async function withBypass<T>(fn: () => Promise<T>): Promise<T> {
  bypass++
  try { return await fn() } finally { bypass-- }
}
/** cloud account decides the role: a trainee linked to a coach is locked without a local code;
 *  the lock is lifted only when the server says the trainee is no longer linked. */
export async function setRoleFromCloud(linkedTrainee: boolean) {
  const s = await getSettings()
  if (linkedTrainee && s.role !== 'trainee') { await withBypass(() => saveSettings({ role: 'trainee', coachCode: undefined })); role = 'trainee' }
  if (!linkedTrainee && s.role === 'trainee' && !s.coachCode) { await withBypass(() => saveSettings({ role: 'coach' })); role = 'coach' }
}

/** trainee → coach: only with the right code */
export async function unlockCoach(code: string): Promise<boolean> {
  const s = await getSettings()
  if (!s.coachCode || (await hashCode(code)) !== s.coachCode) return false
  bypass++
  try { await saveSettings({ role: 'coach' }) } finally { bypass-- }
  role = 'coach'
  return true
}

export function useIsTrainee() { return useSettings().role === 'trainee' }

import { db } from './db'
import { getSettings, saveSettings, useSettings } from './settings'
import type { Settings } from './types'

/**
 * Coach / trainee mode — decided only by the server account (Supabase profiles.role), never by a switch in the app.
 * Trainee mode makes the coach's content (plans, menus, supplement list) read-only.
 * Enforced on the local database itself (Dexie hooks), not only by hiding buttons, and on the server by RLS.
 * Once a device is in trainee mode it stays there (also after signing out); only signing in to a coach
 * account (role set by the system admin on the server) turns coach mode on.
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
  // in trainee mode the role can only be changed by the server account (setRoleFromServer)
  db.table('settings').hook('updating', (mods: object) => {
    if (role === 'trainee' && !bypass && Object.keys(mods).some((k) => k === 'role' || k === 'coachCode')) throw new LockedError()
  })
  db.table('settings').hook('creating', (_k: unknown, obj: Partial<Settings>) => {
    if (role === 'trainee' && !bypass && obj.role !== 'trainee') throw new LockedError()
  })
  db.table('settings').hook('deleting', () => { if (role === 'trainee' && !bypass) throw new LockedError() })
}
const DEVICE_TRAINEE = 'venom.device.trainee'
export async function loadRole() {
  role = (await getSettings()).role ?? 'coach'
  // signed out on a trainee's phone: the empty guest app stays in trainee mode (no coach tools without the coach account)
  try {
    if (db.name === 'venom3-guest' && role !== 'trainee' && localStorage.getItem(DEVICE_TRAINEE)) { await saveSettings({ role: 'trainee' }); role = 'trainee' }
  } catch { /* no storage */ }
}

/** run writes to the coach-only tables on behalf of the sync (coach content arriving from the server) */
export async function withBypass<T>(fn: () => Promise<T>): Promise<T> {
  bypass++
  try { return await fn() } finally { bypass-- }
}

/** The server account decides the mode. Called after every profile refresh. */
export async function setRoleFromServer(serverRole: Role) {
  const s = await getSettings()
  if (s.role !== serverRole || s.coachCode) { await withBypass(() => saveSettings({ role: serverRole, coachCode: undefined })) }
  role = serverRole
  try { if (serverRole === 'trainee') localStorage.setItem(DEVICE_TRAINEE, '1') } catch { /* no storage */ }
}

export function useIsTrainee() { return useSettings().role === 'trainee' }

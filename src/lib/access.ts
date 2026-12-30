import type { Settings } from '../db/types'

/** Server time now, estimated from the last server check (the phone's clock cannot move it backwards). */
export function serverNowEstimate(a: NonNullable<Settings['access']>, deviceNow = Date.now()): number {
  return a.serverNow + Math.max(0, deviceNow - a.checkedAt)
}

/** Is this trainee's paid access period over? Coaches and unlinked users are never locked. */
export function accessState(s: Settings, deviceNow = Date.now()): { locked: boolean; until?: number; daysLeft?: number } {
  const a = s.access
  if (s.role !== 'trainee' || !s.cloud?.coachId || !a) return { locked: false }
  const until = a.until ? Date.parse(a.until) : undefined
  const now = serverNowEstimate(a, deviceNow)
  if (!a.ok) return { locked: true, until }
  if (until === undefined) return { locked: false }
  return { locked: now >= until, until, daysLeft: Math.ceil((until - now) / 86400000) }
}

/**
 * When coaching ends, everything the coach provides closes (plan, menu, supplements, check-in),
 * while the person's own data and diary stay reachable. A list of what stays open, so a new screen is closed by default.
 */
const OPEN = ['/body', '/evolve', '/schedule', '/train/session', '/train/exercise', '/profile', '/tools', '/legal', '/join',
  '/more/timers', '/more/recovery', '/more/cardio', '/more/tasks', '/more/backup', '/more/settings', '/more/calendar', '/more/pro']
export const openWhenLocked = (path: string) => OPEN.some((p) => path === p || path.startsWith(p + '/'))

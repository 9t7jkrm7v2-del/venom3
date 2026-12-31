import { db } from '../db/db'
import type { Settings } from '../db/types'
import { accessState } from './access'
import { activeProgram, dayFor } from '../db/training'
import { todayKey, addDays, weekdayOfKey, diffDays, inShabbatWindow } from './dates'

export interface AppAlert { id: string; icon: string; text: { he: string; en: string }; to: string; level: 'info' | 'warn' }

/**
 * In-app notifications, computed from real data on this device (work without push permission).
 * Silenced during the configured Shabbat window.
 */
export async function computeAlerts(s: Settings, now = new Date()): Promise<AppAlert[]> {
  if (inShabbatWindow(s.shabbat, now)) return []
  const today = todayKey()
  const out: AppAlert[] = []
  const [prog, active, doneToday, day, supps, lastCheckin, comps] = await Promise.all([
    activeProgram(today), db.sessions.where('status').equals('active').first(),
    db.sessions.where('date').equals(today).filter((x) => x.status === 'done').count(), db.days.get(today),
    db.supplements.filter((x) => x.active).toArray(), db.checkins.orderBy('date').last(), db.competitions.toArray(),
  ])
  if (active && !accessState(s).locked) out.push({ id: 'active', icon: 'training', text: { he: `אימון פעיל: ${active.name}`, en: `Active workout: ${active.name}` }, to: '/train/live', level: 'warn' })
  const locked = accessState(s).locked // coaching ended: nothing about the coach's plan
  const wd = locked ? undefined : dayFor(prog, today)
  if (!active && wd && !wd.isRest && !doneToday) out.push({ id: 'workout', icon: 'training', text: { he: `האימון של היום: ${wd.name}`, en: `Today's workout: ${wd.name}` }, to: '/train', level: 'info' })
  const pending = supps.filter((x) => !day?.supplementsTaken?.includes(x.id)).length
  if (pending && !locked) out.push({ id: 'supps', icon: 'supplements', text: { he: `${pending} תוספים עוד לא סומנו היום`, en: `${pending} supplements not ticked today` }, to: '/supplements', level: 'info' })
  // check-in: due on configured weekday; overdue if that day passed this week without a check-in
  let last = today; while (weekdayOfKey(last) !== s.checkInWeekday) last = addDays(last, -1)
  const doneSince = lastCheckin && lastCheckin.date >= last
  if (!doneSince && !locked) out.push({ id: 'checkin', icon: 'clipboard', text: last === today ? { he: 'היום יום צ׳ק אין', en: 'Check-in day today' } : { he: `צ׳ק אין מיום ${last.slice(8)}.${last.slice(5, 7)} עוד לא נעשה`, en: `Check-in from ${last} not done yet` }, to: '/more/checkin', level: last === today ? 'info' : 'warn' })
  const lb = localStorage.getItem('venom.lastBackup')
  const anyData = (await db.weights.count()) + (await db.sets.count()) + (await db.foodLogs.count()) > 0
  if (anyData && (!lb || diffDays(today, lb) >= 7)) out.push({ id: 'backup', icon: 'save', text: { he: 'כדאי לגבות את הנתונים (עבר שבוע)', en: 'Time for a backup' }, to: '/more/backup', level: 'warn' })
  const next = comps.filter((c) => !c.archived && c.date && c.date >= today).sort((a, b) => a.date!.localeCompare(b.date!))[0]
  if (next && diffDays(next.date!, today) <= 14) out.push({ id: 'comp', icon: 'trophy', text: { he: `${diffDays(next.date!, today)} ימים ל-${next.name}`, en: `${diffDays(next.date!, today)} days to ${next.name}` }, to: '/more/pro', level: 'info' })
  return out
}

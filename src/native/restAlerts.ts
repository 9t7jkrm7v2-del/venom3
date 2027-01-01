import { timers, type TimerId, type TimerState } from '../lib/timers'

/**
 * Store build: the phone itself rings when a rest ends, even with the screen locked or the app closed.
 * Every change to a countdown (start, +15s, pause, skip) re-schedules or cancels one notification per timer.
 */
const IDS: Partial<Record<TimerId, number>> = { rest: 1001, manual: 1002 }

export interface Scheduler {
  /** plans the alert; an alert already pending under this id is replaced by the phone itself */
  schedule(n: { id: number; at: Date; title: string; body: string; sound: boolean }): Promise<void>
  cancel(id: number): Promise<void>
}

export interface AlertPrefs { sound: boolean; lang: 'he' | 'en' }

/** When this timer should ring, or undefined when nothing should be pending. */
export function alertAt(t: TimerState | undefined, now = Date.now()): number | undefined {
  if (!t || t.mode !== 'countdown' || !t.running || !t.endAt || t.endAt <= now) return undefined
  return t.endAt
}

export function installRestAlerts(sched: Scheduler, prefs: () => AlertPrefs, onError: (e: unknown) => void = () => {}) {
  const planned: Partial<Record<TimerId, string>> = {}
  let queue: Promise<void> = Promise.resolve()
  const sync = () => {
    const p = prefs()
    for (const [id, nid] of Object.entries(IDS) as [TimerId, number][]) {
      const t = timers.get(id)
      // ran out by itself: the phone is ringing right now, so leave the alert alone until the timer is cleared or restarted
      if (planned[id] && t?.running && t.endAt && t.endAt <= Date.now()) continue
      const at = alertAt(t)
      const key = at ? `${at}|${t?.label ?? ''}|${p.sound}|${p.lang}` : undefined
      if (planned[id] === key) continue
      const had = planned[id] !== undefined
      planned[id] = key
      // one at a time, so a quick "start, then skip" can never leave an old alert behind
      queue = queue.then(async () => {
        if (planned[id] !== key) return
        // Never cancel right before scheduling the same id: iOS removes in the background and could remove the new alert.
        if (!at || at <= Date.now()) { if (had || !at) await sched.cancel(nid); return }
        await sched.schedule({
          id: nid, at: new Date(at), sound: p.sound,
          title: p.lang === 'he' ? 'המנוחה נגמרה' : 'Rest is over',
          body: t?.label ?? (p.lang === 'he' ? 'לסט הבא' : 'Next set'),
        })
      }).catch(onError)
    }
  }
  // An alert may still be pending from before the app was closed: drop it, unless its timer is still running (then it is planned again).
  for (const [id, nid] of Object.entries(IDS) as [TimerId, number][]) if (!alertAt(timers.get(id))) queue = queue.then(() => sched.cancel(nid)).catch(onError)
  sync()
  const off = timers.subscribe(sync)
  return { sync, off, idle: () => queue }
}

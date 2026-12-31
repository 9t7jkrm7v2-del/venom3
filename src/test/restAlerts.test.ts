import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { timers } from '../lib/timers'
import { installRestAlerts, type Scheduler } from '../native/restAlerts'

function fakePhone() {
  const pending = new Map<number, { at: number; sound: boolean; body: string }>()
  const log: string[] = []
  const s: Scheduler = {
    async schedule(n) { await Promise.resolve(); pending.set(n.id, { at: n.at.getTime(), sound: n.sound, body: n.body }); log.push('schedule') },
    async cancel(id) { await Promise.resolve(); pending.delete(id); log.push('cancel') },
  }
  return { s, pending, log }
}

describe('rest alerts scheduled on the phone', () => {
  let off = () => {}
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-06T10:00:00Z')); timers._reset() })
  afterEach(() => { off(); vi.useRealTimers() })
  const start = (prefs = { sound: true, lang: 'he' as const }) => { const p = fakePhone(); const a = installRestAlerts(p.s, () => prefs); off = a.off; return { ...p, a } }

  it('rings exactly at the end of the rest and follows +15s', async () => {
    const { pending, a } = start()
    timers.startCountdown('rest', 90000, 'Squat · סט 2'); await a.idle()
    expect(pending.get(1001)).toEqual({ at: Date.now() + 90000, sound: true, body: 'Squat · סט 2' })
    timers.adjust('rest', 15000); await a.idle()
    expect(pending.get(1001)!.at).toBe(Date.now() + 105000)
  })
  it('skip and pause cancel, resume plans the time that is left', async () => {
    const { pending, a } = start()
    timers.startCountdown('rest', 60000); await a.idle()
    vi.setSystemTime(Date.now() + 20000)
    timers.pause('rest'); await a.idle(); expect(pending.size).toBe(0)
    vi.setSystemTime(Date.now() + 500000)
    timers.resume('rest'); await a.idle(); expect(pending.get(1001)!.at).toBe(Date.now() + 40000)
    timers.clear('rest'); await a.idle(); expect(pending.size).toBe(0)
  })
  it('start and immediate skip never leaves an alert behind', async () => {
    const { pending, a } = start()
    timers.startCountdown('rest', 60000); timers.clear('rest')
    timers.startCountdown('rest', 30000); timers.clear('rest')
    await a.idle(); expect(pending.size).toBe(0)
  })
  it('does not re-schedule when nothing changed, and keeps timers separate', async () => {
    const { pending, log, a } = start()
    timers.startCountdown('rest', 60000); await a.idle()
    const n = log.length; a.sync(); a.sync(); await a.idle(); expect(log.length).toBe(n)
    timers.startCountdown('manual', 5000); await a.idle(); expect([...pending.keys()].sort()).toEqual([1001, 1002])
    timers.clear('manual'); await a.idle(); expect([...pending.keys()]).toEqual([1001])
  })
  it('a running rest is planned again when the app is reopened; a finished one is not', async () => {
    timers.startCountdown('rest', 60000)
    const { pending, a } = start(); await a.idle(); expect(pending.size).toBe(1); a.off()
    vi.setSystemTime(Date.now() + 61000)
    const again = start(); await again.a.idle(); expect(again.pending.size).toBe(0)
  })
  it('a rest that ran out keeps its alert on the lock screen until the next step', async () => {
    const { log, a } = start()
    timers.startCountdown('rest', 60000); await a.idle(); const n = log.length
    vi.setSystemTime(Date.now() + 60000); timers.markFired('rest'); await a.idle(); expect(log.length).toBe(n)
    timers.clear('rest'); await a.idle(); expect(log.at(-1)).toBe('cancel')
  })
  it('never cancels an alert just before planning it again', async () => {
    timers.startCountdown('rest', 60000)
    const { log, a } = start(); await a.idle()
    timers.adjust('rest', 15000); await a.idle()
    timers.startCountdown('rest', 90000); await a.idle()
    expect(log).toEqual(['cancel', 'schedule', 'schedule', 'schedule']) // the one cancel is the idle manual timer
  })
  it('sound off still alerts, silently', async () => {
    const { pending, a } = start({ sound: false, lang: 'he' })
    timers.startCountdown('rest', 60000); await a.idle()
    expect(pending.get(1001)!.sound).toBe(false)
  })
})

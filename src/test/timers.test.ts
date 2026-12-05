import { describe, it, expect, vi, beforeEach } from 'vitest'
import { timers, remainingMs, elapsedMs } from '../lib/timers'

describe('timers (timestamp based)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-06T10:00:00Z')); timers._reset() })
  it('countdown survives "screen lock" because it is stored as end time', () => {
    timers.startCountdown('rest', 120000)
    vi.setSystemTime(Date.now() + 45000) // app was in background for 45s
    expect(remainingMs(timers.get('rest'))).toBe(75000)
    expect(JSON.parse(localStorage.getItem('venom.timers.v1')!).rest.endAt).toBeTypeOf('number')
  })
  it('pause / resume / ±15s', () => {
    timers.startCountdown('rest', 60000)
    vi.setSystemTime(Date.now() + 10000); timers.pause('rest')
    vi.setSystemTime(Date.now() + 100000)
    expect(remainingMs(timers.get('rest'))).toBe(50000)
    timers.resume('rest'); timers.adjust('rest', 15000)
    expect(remainingMs(timers.get('rest'))).toBe(65000)
    timers.adjust('rest', -30000)
    expect(remainingMs(timers.get('rest'))).toBe(35000)
    vi.setSystemTime(Date.now() + 999999)
    expect(remainingMs(timers.get('rest'))).toBe(0)
  })
  it('stopwatch', () => {
    timers.startStopwatch('cardio')
    vi.setSystemTime(Date.now() + 30 * 60000)
    expect(elapsedMs(timers.get('cardio'))).toBe(30 * 60000)
    timers.pause('cardio'); vi.setSystemTime(Date.now() + 60000)
    expect(elapsedMs(timers.get('cardio'))).toBe(30 * 60000)
  })
})

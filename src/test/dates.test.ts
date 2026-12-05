import { describe, it, expect } from 'vitest'
import { addDays, weekdayOfKey, weekStart, inShabbatWindow, dateKey, diffDays, monthEnd, fmtDuration } from '../lib/dates'

describe('dates (Israel)', () => {
  it('calendar math', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(weekdayOfKey('2026-12-05')).toBe(6) // Saturday
    expect(weekStart('2026-12-05')).toBe('2026-11-29') // Sunday
    expect(diffDays('2027-11-29', '2026-12-05')).toBe(359)
    expect(monthEnd('2028-02-10')).toBe('2028-02-29')
    expect(fmtDuration(3725000)).toBe('1:02:05')
  })
  it('day key uses Israel time, not device time', () => {
    // 2026-12-05 23:30 UTC is already Sunday 01:30 in Israel (UTC+2 in winter)
    expect(dateKey(new Date('2026-12-05T23:30:00Z'))).toBe('2026-12-06')
  })
  it('Shabbat window', () => {
    const cfg = { enabled: true, startDay: 5, startTime: '16:00', endDay: 6, endTime: '17:30' }
    expect(inShabbatWindow(cfg, new Date('2026-12-04T15:00:00Z'))).toBe(true) // Fri 17:00 IL
    expect(inShabbatWindow(cfg, new Date('2026-12-05T15:00:00Z'))).toBe(true) // Sat 17:00 IL
    expect(inShabbatWindow(cfg, new Date('2026-12-05T16:00:00Z'))).toBe(false) // Sat 18:00 IL
    expect(inShabbatWindow({ ...cfg, enabled: false }, new Date('2026-12-04T15:00:00Z'))).toBe(false)
  })
})

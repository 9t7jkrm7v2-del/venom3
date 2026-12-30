import { describe, it, expect } from 'vitest'
import { sunsetUTC, shabbatNow } from '../../supabase/functions/_shared/shabbat'

const il = (iso: string) => new Date(iso) // ISO with +02:00 / +03:00 offsets
describe('server Shabbat window (Jerusalem)', () => {
  it('sunset is right in winter and summer', () => {
    // Jerusalem sunset ≈ 16:47 on 1 Jan 2027 (UTC+2), ≈ 19:48 on 25 Jun 2027 (UTC+3)
    const w = sunsetUTC(2027, 1, 1), s = sunsetUTC(2027, 6, 25)
    expect(Math.abs(w.getTime() - il('2027-01-01T16:47:00+02:00').getTime())).toBeLessThan(5 * 60000)
    expect(Math.abs(s.getTime() - il('2027-06-25T19:48:00+03:00').getTime())).toBeLessThan(5 * 60000)
  })
  it('holds from an hour before sunset on Friday to an hour after sunset on Saturday', () => {
    expect(shabbatNow(il('2027-01-01T15:30:00+02:00'))).toBe(false) // Friday afternoon (winter)
    expect(shabbatNow(il('2027-01-01T16:00:00+02:00'))).toBe(true)
    expect(shabbatNow(il('2027-01-02T12:00:00+02:00'))).toBe(true) // Saturday noon
    expect(shabbatNow(il('2027-01-02T17:30:00+02:00'))).toBe(true)
    expect(shabbatNow(il('2027-01-02T18:00:00+02:00'))).toBe(false) // after Shabbat
    expect(shabbatNow(il('2027-06-25T18:00:00+03:00'))).toBe(false) // Friday 18:00 in summer: still allowed
    expect(shabbatNow(il('2027-06-25T19:00:00+03:00'))).toBe(true)
    expect(shabbatNow(il('2027-06-26T20:30:00+03:00'))).toBe(true)
    expect(shabbatNow(il('2027-06-26T21:00:00+03:00'))).toBe(false)
    expect(shabbatNow(il('2027-01-03T10:00:00+02:00'))).toBe(false) // Sunday
  })
  it('also respects the user\'s own wider Shabbat setting', () => {
    const cfg = { enabled: true, startDay: 5, startTime: '14:00', endDay: 6, endTime: '20:00' }
    expect(shabbatNow(il('2027-01-01T14:30:00+02:00'), cfg)).toBe(true)
    expect(shabbatNow(il('2027-01-02T19:30:00+02:00'), cfg)).toBe(true)
    expect(shabbatNow(il('2027-01-01T14:30:00+02:00'), { ...cfg, enabled: false })).toBe(false)
  })
})

import { describe, it, expect } from 'vitest'
import { waPhone, whatsappUrl, joinUrl, isToken, inviteMessage } from '../cloud/invite'

describe('invite helpers', () => {
  it('normalises Israeli phones', () => {
    expect(waPhone('050-123-4567')).toBe('972501234567')
    expect(waPhone('+972 50 123 4567')).toBe('972501234567')
    expect(waPhone('00972501234567')).toBe('972501234567')
    expect(waPhone('')).toBeUndefined()
    expect(waPhone('12')).toBeUndefined()
  })
  it('builds wa.me links with or without a number', () => {
    expect(whatsappUrl('a b', '0501234567')).toBe('https://wa.me/972501234567?text=a%20b')
    expect(whatsappUrl('x')).toBe('https://wa.me/?text=x')
  })
  it('join links carry the token in the fragment (never sent to the web server)', () => {
    const t = 'a'.repeat(32)
    expect(joinUrl(t)).toBe('https://9t7jkrm7v2-del.github.io/venom3/#/join/' + t)
    expect(isToken(t)).toBe(true); expect(isToken('xyz')).toBe(false)
  })
  it('message has the link and expiry', () => {
    const m = inviteMessage({ name: 'Dana', coach: 'Liav', url: 'https://x/#/join/abc', expires: new Date('2027-01-01T10:00:00Z') })
    expect(m).toContain('היי Dana'); expect(m).toContain('https://x/#/join/abc'); expect(m).toContain('חד-פעמי')
  })
})

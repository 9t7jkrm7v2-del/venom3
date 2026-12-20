import { describe, it, expect } from 'vitest'
import { hebrewName } from '../lib/exName'

describe('hebrewName', () => {
  it('library names', () => expect(hebrewName('Barbell Bench Press')).toBe('לחיצת חזה מוט'))
  it("Jack's names, case/space insensitive", () => expect(hebrewName('  sa lat   pulldown ')).toBe('פולי עליון יד אחת'))
  it('user library wins', () => expect(hebrewName('Flat Press', new Map([['flat press', 'שלי']]))).toBe('שלי'))
  it('unknown stays undefined', () => expect(hebrewName('Zzz Move')).toBeUndefined())
})

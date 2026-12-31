import { describe, it, expect } from 'vitest'
import { accessState, openWhenLocked } from '../lib/access'
import type { Settings } from '../db/types'

const base = { role: 'trainee', cloud: { userId: 't', role: 'trainee', coachId: 'c' } } as unknown as Settings
const D = 86400000
describe('paid access lock', () => {
  it('no date or not checked yet: open', () => {
    expect(accessState(base).locked).toBe(false)
    expect(accessState({ ...base, access: { ok: true, until: null, serverNow: 0, checkedAt: 0 } }).locked).toBe(false)
  })
  it('locks once the server time passes the date, even offline', () => {
    const access = { ok: true, until: new Date(10 * D).toISOString(), serverNow: 5 * D, checkedAt: 1000 }
    expect(accessState({ ...base, access }, 1000 + 2 * D)).toMatchObject({ locked: false, daysLeft: 3 })
    expect(accessState({ ...base, access }, 1000 + 6 * D).locked).toBe(true)
  })
  it('turning the phone clock back does not reopen it', () => {
    const access = { ok: true, until: new Date(10 * D).toISOString(), serverNow: 11 * D, checkedAt: 50 * D }
    expect(accessState({ ...base, access }, 1).locked).toBe(true)
  })
  it('server says locked: locked', () => {
    expect(accessState({ ...base, access: { ok: false, until: null, serverNow: 0, checkedAt: 0 } }).locked).toBe(true)
  })
  it('closes everything the coach provides, keeps own data open', () => {
    for (const p of ['/', '/train', '/train/live', '/train/program/x', '/fuel', '/fuel/menu/1', '/supplements', '/more/checkin', '/something-new']) expect(openWhenLocked(p), p).toBe(false)
    for (const p of ['/body', '/evolve/analytics', '/schedule', '/train/session/1', '/more/backup', '/more/settings', '/profile', '/legal/privacy']) expect(openWhenLocked(p), p).toBe(true)
  })
  it('coach and unlinked users are never locked', () => {
    const access = { ok: false, until: null, serverNow: 0, checkedAt: 0 }
    expect(accessState({ ...base, role: 'coach', access }).locked).toBe(false)
    expect(accessState({ ...base, cloud: { userId: 't', role: 'trainee' }, access } as Settings).locked).toBe(false)
  })
})

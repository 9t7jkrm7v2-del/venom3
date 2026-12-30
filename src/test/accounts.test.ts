import { describe, it, expect, beforeEach } from 'vitest'
import { dbNameFor, bindUser, unbindUser, db } from '../db/db'

describe('one local database per account', () => {
  beforeEach(() => localStorage.clear())
  it('picks the database for each account', () => {
    expect(dbNameFor()).toBe('venom3') // nobody ever signed in: personal local app
    expect(dbNameFor('A', 'A')).toBe('venom3') // the owner
    expect(dbNameFor('B', 'A')).toBe('venom3-u-B') // someone else on the same phone
    expect(dbNameFor(undefined, 'A')).toBe('venom3-guest') // signed out: nobody's data
  })
  it('first account to sign in owns the existing data; a second one gets its own; sign out shows neither', () => {
    expect(db.name).toBe('venom3')
    expect(bindUser('A')).toBe(false) // existing data stays with A, no reload
    expect(bindUser('B')).toBe(true) // B → reload into B's own database
    expect(dbNameFor('B', localStorage.getItem('venom.db.owner') ?? undefined)).toBe('venom3-u-B')
    expect(unbindUser()).toBe(true) // sign out → guest
    localStorage.setItem('venom.user', 'A')
    expect(bindUser('A')).toBe(false) // A again → back to A's data
  })
})

import { describe, it, expect, beforeAll } from 'vitest'
import { db } from '../db/db'
import { installRoleGuards, setRoleFromServer, currentRole, LockedError, loadRole } from '../db/role'
import * as roleModule from '../db/role'
import { newProgram, saveProgram } from '../db/training'
import { saveSettings, getSettings } from '../db/settings'
import { importBackup } from '../lib/backup'

describe('coach / trainee mode (decided by the server account)', () => {
  beforeAll(async () => { installRoleGuards(); await saveSettings({ role: 'coach' }); await loadRole() })
  it('there is no in-app way to switch modes', () => {
    expect('lockAsTrainee' in roleModule).toBe(false)
    expect('unlockCoach' in roleModule).toBe(false)
  })
  it('server trainee → locked at the database level', async () => {
    const p = newProgram('Coach plan'); await saveProgram(p)
    await setRoleFromServer('trainee')
    expect(currentRole()).toBe('trainee')
    await expect(saveProgram({ ...p, name: 'hacked' })).rejects.toThrow(/Locked/)
    await expect(db.programs.delete(p.id)).rejects.toThrow(/Locked/)
    await expect(db.mealPlans.add({ id: 'x', name: 'x', type: 'custom', meals: [], createdAt: 1 } as never)).rejects.toThrow(/Locked/)
    await expect(db.supplements.add({ id: 's', name: 's', slot: 'morning', active: true, order: 0 } as never)).rejects.toThrow(/Locked/)
    expect((await db.programs.get(p.id))?.name).toBe('Coach plan')
    // trainee can still log
    await db.weights.add({ id: 'w1', date: '2026-12-08', kg: 85, ts: 1 })
    expect(await db.weights.count()).toBeGreaterThan(0)
  })
  it('a trainee cannot flip the role, wipe settings or restore a backup', async () => {
    await expect(saveSettings({ role: 'coach' })).rejects.toBeInstanceOf(LockedError)
    await expect(db.settings.delete('app')).rejects.toBeInstanceOf(LockedError)
    await expect(db.settings.clear()).rejects.toBeTruthy()
    await expect(importBackup({ format: 'VENOM3-BACKUP', version: 1, exportedAt: '', tables: {} } as never, 'replace')).rejects.toThrow(/Locked/)
    expect((await getSettings()).role).toBe('trainee')
    await loadRole() // app restart
    expect(currentRole()).toBe('trainee')
  })
  it('only a coach account from the server turns coach mode on (and clears an old device code)', async () => {
    await setRoleFromServer('coach')
    expect(currentRole()).toBe('coach')
    expect((await getSettings()).coachCode).toBeUndefined()
    const p = newProgram('Edited again'); await saveProgram(p)
    expect((await db.programs.get(p.id))?.name).toBe('Edited again')
  })
})

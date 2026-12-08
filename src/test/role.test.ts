import { describe, it, expect, beforeAll } from 'vitest'
import { db } from '../db/db'
import { installRoleGuards, lockAsTrainee, unlockCoach, currentRole, LockedError } from '../db/role'
import { newProgram, saveProgram } from '../db/training'
import { saveSettings, getSettings } from '../db/settings'
import { importBackup } from '../lib/backup'

describe('coach / trainee mode', () => {
  beforeAll(async () => { installRoleGuards(); await saveSettings({ role: 'coach' }) })
  it('coach can edit, trainee is blocked at the database level', async () => {
    const p = newProgram('Coach plan'); await saveProgram(p)
    await lockAsTrainee('4321')
    expect(currentRole()).toBe('trainee')
    await expect(saveProgram({ ...p, name: 'hacked' })).rejects.toThrow(/Locked/)
    await expect(db.programs.delete(p.id)).rejects.toThrow(/Locked/)
    await expect(db.mealPlans.add({ id: 'x', name: 'x', type: 'custom', meals: [], createdAt: 1 } as never)).rejects.toThrow(/Locked/)
    await expect(db.supplements.add({ id: 's', name: 's', slot: 'morning', active: true, order: 0 } as never)).rejects.toThrow(/Locked/)
    expect((await db.programs.get(p.id))?.name).toBe('Coach plan')
    // trainee can still log
    await db.weights.add({ id: 'w1', date: '2026-12-08', kg: 85, ts: 1 })
    expect(await db.weights.count()).toBeGreaterThan(0)
    // cannot flip the role directly or restore a backup
    await expect(saveSettings({ role: 'coach' })).rejects.toBeInstanceOf(LockedError)
    await expect(importBackup({ format: 'VENOM3-BACKUP', version: 1, exportedAt: '', tables: {} } as never, 'replace')).rejects.toThrow(/Locked/)
    expect((await getSettings()).role).toBe('trainee')
  })
  it('only the right code unlocks coach mode', async () => {
    expect(await unlockCoach('0000')).toBe(false)
    expect(currentRole()).toBe('trainee')
    expect(await unlockCoach('4321')).toBe(true)
    expect(currentRole()).toBe('coach')
    expect((await getSettings()).role).toBe('coach')
    const p = newProgram('Edited again'); await saveProgram(p)
    expect((await db.programs.get(p.id))?.name).toBe('Edited again')
  })
})

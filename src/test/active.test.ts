import { describe, it, expect } from 'vitest'
import { db } from '../db/db'
import { activeProgram, newProgram, saveProgram } from '../db/training'
import { saveSettings } from '../db/settings'
import { installRoleGuards, setRoleFromServer } from '../db/role'

describe('my active plan', () => {
  it('a chosen plan stays active even when another plan is edited later; archiving falls back', async () => {
    installRoleGuards(); await setRoleFromServer('coach'); await db.programs.clear()
    const jack = newProgram('Jack'); await saveProgram(jack)
    const trainee = newProgram('Trainee plan'); await saveProgram(trainee)
    expect((await activeProgram())?.id).toBe(trainee.id) // no choice yet: newest
    await saveSettings({ activeProgramId: jack.id })
    await saveProgram({ ...trainee, name: 'Trainee plan v2' })
    expect((await activeProgram())?.id).toBe(jack.id)
    await saveProgram({ ...(await db.programs.get(jack.id))!, archived: true })
    expect((await activeProgram())?.id).toBe(trainee.id)
  })
})

describe('calendar follows the active rotation', () => {
  it('each date shows the rotation day of the chosen plan', async () => {
    const { pickProgram, dayFor } = await import('../db/training')
    const { newProgram } = await import('../db/training')
    const a = newProgram('A'), b = newProgram('B')
    a.days = [{ id: 'd1', name: 'Push', isRest: false, exercises: [] }, { id: 'd2', name: 'Pull', isRest: false, exercises: [] }, { id: 'd3', name: 'Rest', isRest: true, exercises: [] }] as never
    a.rotation = { anchor: '2026-12-30', order: ['d1', 'd2', 'd3'] } as never
    b.updatedAt = a.updatedAt + 1000 // newer, but not chosen
    const pick = (d: string) => dayFor(pickProgram([a, b], a.id, d), d)?.name
    expect([pick('2026-12-30'), pick('2026-12-31'), pick('2027-01-01'), pick('2027-01-02')]).toEqual(['Push', 'Pull', 'Rest', 'Push'])
    a.rotation = { anchor: '2026-12-29', order: ['d1', 'd2', 'd3'] } as never // changing the rotation moves the calendar
    expect(pick('2026-12-30')).toBe('Pull')
  })
})

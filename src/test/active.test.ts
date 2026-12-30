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

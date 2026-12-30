import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/db'
import { addDays, todayKey } from '../lib/dates'
import { saveSteps } from '../native/health'

describe('steps from Apple Health', () => {
  beforeEach(async () => { await db.days.clear() })
  it('fills days without touching the rest of the diary day', async () => {
    const d = todayKey()
    await db.days.put({ date: d, waterMl: 1500, steps: 10 })
    expect(await saveSteps([{ date: d, steps: 8123.4 }, { date: addDays(d, -1), steps: 9000 }])).toBe(2)
    expect(await db.days.get(d)).toMatchObject({ waterMl: 1500, steps: 8123 })
    expect((await db.days.get(addDays(d, -1)))?.steps).toBe(9000)
  })
  it('a zero from the phone never erases steps typed by hand', async () => {
    const d = todayKey()
    await db.days.put({ date: d, steps: 7000 })
    expect(await saveSteps([{ date: d, steps: 0 }])).toBe(0)
    expect((await db.days.get(d))?.steps).toBe(7000)
  })
})

import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../db/db'
import { seedLibraries } from '../lib/seed'
import { libToPlan } from '../features/training/ExerciseLibrary'

describe('built-in libraries', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  it('seeds 100 foods and 175 exercises once, without overwriting deletions', async () => {
    const first = await seedLibraries()
    expect(first.exercises).toBe(175)
    expect(first.foods).toBeGreaterThanOrEqual(500)
    const tz = await db.foods.where('seedId').startsWith('tz-').toArray()
    expect(tz.length).toBeGreaterThanOrEqual(400)
    expect(tz.every((f) => f.kcal !== undefined && f.protein !== undefined && f.source?.includes('צמרת'))).toBe(true)
    const cottage = tz.find((f) => f.name.startsWith("גבינת קוטג' 5% שומן, תנובה"))
    expect(cottage?.kosher).toBe('dairy')
    const chicken = await db.foods.get('seed-food_001')
    expect(chicken).toMatchObject({ name: 'חזה עוף', nameEn: 'Chicken breast', basis: 'per100', kcal: 120, protein: 22.5, kosher: 'meat', cookState: 'raw' })
    expect((await db.foods.get('seed-food_099'))?.kosher).toBe('verify')
    await db.foods.delete('seed-food_001')
    expect(await seedLibraries()).toEqual({ foods: 0, exercises: 0 })
    expect(await db.foods.get('seed-food_001')).toBeUndefined()
  })
  it('library exercise becomes an independent plan copy with defaults', async () => {
    await seedLibraries()
    const bench = (await db.exercises.get('seed-ex_001'))!
    expect(bench).toMatchObject({ name: 'Barbell Bench Press', nameHe: 'לחיצת חזה מוט', muscle: 'chest', setsDefault: 3, restDefault: 150, repsMin: 6, repsMax: 12 })
    const p = libToPlan(bench)
    expect(p.sets).toHaveLength(3)
    expect(p.sets[0].reps).toBe('6-12')
    expect(p.restSec).toBe(150)
    p.sets[0].reps = '10'
    expect((await db.exercises.get('seed-ex_001'))!.repsMax).toBe(12)
    const plank = (await db.exercises.toArray()).find((x) => x.name === 'Plank')!
    expect(libToPlan(plank).sets[0].reps).toBe('20-60s')
    expect((await db.exercises.toArray()).filter((x) => x.muscle === 'quads').length).toBe(19)
  })
})

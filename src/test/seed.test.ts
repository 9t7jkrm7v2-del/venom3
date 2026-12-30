import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../db/db'
import { seedLibraries } from '../lib/seed'
import { libToPlan } from '../features/training/ExerciseLibrary'
import { setRoleFromServer } from '../db/role'

describe('built-in libraries', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  it('seeds 100 foods and 175 exercises once, without overwriting deletions', async () => {
    const first = await seedLibraries()
    expect(first.exercises).toBe(279)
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
    expect((await db.exercises.toArray()).find((x) => x.name === 'JM Press')?.nameHe).toBe('לחיצת JM')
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
    expect((await db.exercises.toArray()).filter((x) => x.muscle === 'quads').length).toBe(31)
  })
})

import { swapAmount, swapItem, dominantMacro, rescaleItem } from '../lib/swap'
import type { Food, FoodItem } from '../db/types'
describe('swaps', () => {
  const rice: FoodItem = { id: 'a', foodId: 'rice', name: 'אורז', grams: 200, kcal: 260, protein: 5.4, carbs: 56.4, fat: 0.6 }
  const potato: Food = { id: 'pot', name: 'תפוח אדמה', basis: 'per100', kcal: 87, protein: 1.9, carbs: 20.1, fat: 0.1, cookState: 'cooked', kosher: 'parve', createdAt: 0 }
  it('matches the main macro by default and keeps the original as a substitute', () => {
    expect(dominantMacro(rice)).toBe('carbs')
    expect(swapAmount(rice, potato, 'carbs')).toBe(280) // 56.4 / 0.201 = 280.6 → nearest 5
    const n = swapItem(rice, potato, 'carbs', 'x')!
    expect(n.grams).toBe(280)
    expect(n.carbs).toBeCloseTo(56.3, 0)
    expect(n.alternatives).toEqual(['rice'])
  })
  it('never invents a value it cannot match', () => {
    expect(swapAmount({ ...rice, fat: undefined }, potato, 'fat')).toBeUndefined()
  })
  it('rescales an item proportionally', () => {
    const r = rescaleItem(rice, { grams: 100 })
    expect(r.kcal).toBe(130); expect(r.carbs).toBe(28.2)
  })
  it('no personal plans or menus are built into the app', async () => {
    await setRoleFromServer('coach')
    await db.programs.clear(); await db.mealPlans.clear(); await db.settings.clear()
    await seedLibraries()
    expect(await db.programs.count()).toBe(0)
    expect(await db.mealPlans.count()).toBe(0)
  })

})

describe('food library clean-up', () => {
  it('fixes kosher of egg whites and coconut, drops built-in duplicates, keeps user foods', async () => {
    const { fixFoodLibrary, foodKey } = await import('../lib/seed')
    expect(foodKey('ביצה שלמה שלמה')).toBe('ביצה שלמה')
    expect(foodKey('ביצה, שלמה')).toBe('ביצה שלמה')
    await db.foods.clear()
    const base = { basis: 'per100', cookState: 'na', createdAt: 1 } as const
    await db.foods.bulkAdd([
      { ...base, id: 'tz-31108010', seedId: 'tz-31108010', name: 'ביצה חלבון לא מבושל', kosher: 'dairy' },
      { ...base, id: 'seed-food_002', seedId: 'food_002', name: 'ביצה שלמה', kosher: 'parve' },
      { ...base, id: 'tz-x', seedId: 'tz-x', name: 'ביצה שלמה שלמה', kosher: 'parve' },
      { ...base, id: 'mine', name: 'ביצה שלמה', kosher: 'parve' },
    ])
    await fixFoodLibrary()
    expect((await db.foods.get('tz-31108010'))?.kosher).toBe('parve')
    expect(await db.foods.get('tz-x')).toBeUndefined()
    expect(await db.foods.get('seed-food_002')).toBeDefined()
    expect(await db.foods.get('mine')).toBeDefined()
  })
})

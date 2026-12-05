import { describe, it, expect } from 'vitest'
import { kgToLb, lbToKg, scaleFood, totals, swapGrams, rawToCooked, cookedToRaw, estimate1RM, detectPR, jp7SiriBF, rolling7, mean, setVolume, suggestProgression, parseRepRange, dairyAllowedAt, kcalFromMacros } from '../lib/calc'
import type { Food, SetLog } from '../db/types'

const food = (p: Partial<Food>): Food => ({ id: 'f', name: 'x', basis: 'per100', cookState: 'na', kosher: 'parve', createdAt: 0, ...p })
const set = (p: Partial<SetLog>): SetLog => ({ id: Math.random().toString(), sessionId: 's1', date: '2026-12-01', ts: 0, exerciseKey: 'bench', exerciseName: 'Bench', sessionExerciseId: 'e', setIndex: 0, type: 'working', completed: true, ...p })

describe('units', () => {
  it('converts kg↔lb exactly', () => {
    expect(kgToLb(95)).toBeCloseTo(209.439, 3)
    expect(lbToKg(kgToLb(84.1))).toBeCloseTo(84.1, 10)
  })
})

describe('nutrition', () => {
  const rice = food({ name: 'rice', kcal: 360, protein: 7, carbs: 79, fat: 0.6, cookState: 'raw' })
  it('scales per-100g values', () => {
    expect(scaleFood(rice, { grams: 80 })).toMatchObject({ kcal: 288, protein: 5.6, carbs: 63.2, fat: 0.5 })
  })
  it('scales per-serving values by servings or grams', () => {
    const bar = food({ basis: 'perServing', servingG: 60, kcal: 200, protein: 20 })
    expect(scaleFood(bar, { servings: 2 }).kcal).toBe(400)
    expect(scaleFood(bar, { grams: 30 }).protein).toBe(10)
  })
  it('never invents missing values', () => {
    const m = scaleFood(food({ kcal: 100 }), { grams: 50 })
    expect(m.kcal).toBe(50)
    expect(m.protein).toBeUndefined()
    expect(totals([{ kcal: 10 }, { kcal: undefined }]).kcal).toBe(10)
    expect(totals([{}]).kcal).toBeUndefined()
  })
  it('keeps label kcal even when 4/4/9 differs', () => {
    expect(kcalFromMacros({ protein: 10, carbs: 10, fat: 10 })).toBe(170)
  })
  it('swap: 80 g dry rice → potato by calories', () => {
    const potato = food({ name: 'potato', kcal: 77, carbs: 17 })
    expect(swapGrams(rice, 80, potato, 'kcal')!).toBeCloseTo(374.03, 1)
    expect(swapGrams(rice, 80, potato, 'carbs')!).toBeCloseTo(371.76, 1)
    expect(swapGrams(rice, 80, potato, 'protein')).toBeUndefined() // potato protein unknown
  })
  it('personal cooking ratio', () => {
    const r = { rawG: 100, cookedG: 290 }
    expect(rawToCooked(80, r)).toBeCloseTo(232)
    expect(cookedToRaw(232, r)).toBeCloseTo(80)
  })
  it('meat → dairy time', () => {
    expect(dairyAllowedAt(0, 6)).toBe(6 * 3600000)
  })
})

describe('training', () => {
  it('1RM only for 1-12 reps', () => {
    expect(estimate1RM(100, 10)).toBeCloseTo(133.33, 1)
    expect(estimate1RM(100, 1)).toBe(100)
    expect(estimate1RM(100, 20)).toBeUndefined()
  })
  it('volume doubles per-side weights and skips missing', () => {
    expect(setVolume(set({ weight: 30, reps: 10, perSide: true }))).toBe(600)
    expect(setVolume(set({ reps: 10 }))).toBeUndefined()
  })
  it('detects weight and rep PRs, not on first ever set, not warmups', () => {
    const hist = [set({ weight: 100, reps: 8, sessionId: 'a' })]
    expect(detectPR([], set({ weight: 100, reps: 8 }))).toEqual([])
    expect(detectPR(hist, set({ weight: 105, reps: 5 }))).toContain('weight')
    expect(detectPR(hist, set({ weight: 100, reps: 9 }))).toContain('reps')
    expect(detectPR(hist, set({ weight: 110, reps: 8, type: 'warmup' }))).toEqual([])
    expect(detectPR(hist, set({ weight: 90, reps: 8 }))).toEqual([])
  })
  it('suggests progression only as a suggestion', () => {
    expect(parseRepRange('8-10')).toEqual({ min: 8, max: 10 })
    expect(suggestProgression([set({ weight: 100, reps: 10 }), set({ weight: 100, reps: 10 })], '8-10')).toEqual({ kind: 'weight', weight: 102.5 })
    expect(suggestProgression([set({ weight: 100, reps: 10 }), set({ weight: 100, reps: 8 })], '8-10').kind).toBe('reps')
  })
})

describe('body composition', () => {
  it('Jackson-Pollock 7 + Siri', () => {
    // sum 31 mm, age 22 → density 1.09270 → ~3.0 %
    expect(jp7SiriBF([4, 4, 4.5, 6, 4, 3.5, 5], 22)!).toBeCloseTo(3.0, 1)
    expect(jp7SiriBF([4, 4, 4.5, 6, 4, 3.5], 22)).toBeUndefined()
  })
  it('7-day rolling average', () => {
    const r = rolling7([{ date: '2026-11-01', kg: 88 }, { date: '2026-11-02', kg: 88.8 }, { date: '2026-11-10', kg: 87 }])
    expect(r[1].avg).toBeCloseTo(88.4)
    expect(r[2].avg).toBe(87) // older points fall out of the window
  })
  it('mean ignores missing values', () => {
    expect(mean([undefined, 4, 6])).toBe(5)
    expect(mean([undefined])).toBeUndefined()
  })
})

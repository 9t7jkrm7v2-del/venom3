import { describe, it, expect } from 'vitest'
import { scoreOf, weightKg, periodOf } from '../cloud/CheckInReport'

const ci = (o: object) => ({ id: 'c', date: '2026-12-27', photoIds: [], status: 'sent', createdAt: 0, updatedAt: 0, fields: { thisWeekLbs: '', lastWeekLbs: '' }, ...o }) as never

describe('coach check-in report', () => {
  it('reads 1–10 scores only when they are really scores', () => {
    expect(scoreOf('7/10 · 7.2 שעות')).toBe(7)
    expect(scoreOf('8')).toBe(8)
    expect(scoreOf('slept 6 hours')).toBeUndefined()
    expect(scoreOf('')).toBeUndefined()
  })
  it('weight in kg, converting the English (lbs) format', () => {
    expect(weightKg(ci({ format: 'he', fields: { thisWeekLbs: '85.9' } }))).toBe(85.9)
    expect(weightKg(ci({ format: 'en', fields: { thisWeekLbs: '200 lbs' } }))).toBe(90.7)
  })
  it('counts only what was logged in the 7 days of the check-in', () => {
    const p = periodOf(ci({}), {
      weights: [{ date: '2026-12-20' }, { date: '2026-12-21' }], checkins: [], cardio: [], days: [{ date: '2026-12-25', steps: 9000 }],
      sessions: [{ id: 'a', date: '2026-12-22', status: 'done' }, { id: 'b', date: '2026-12-19', status: 'done' }],
      sets: [{ sessionId: 'a', completed: true, type: 'working', weight: 100, reps: 5 }, { sessionId: 'a', completed: true, type: 'warmup', weight: 40, reps: 10 }, { sessionId: 'b', completed: true, type: 'working', weight: 100, reps: 5 }],
      logs: [{ date: '2026-12-27', item: { kcal: 3000, protein: 200, carbs: 0, fat: 0 } }],
    } as never)
    expect(p).toMatchObject({ sessions: 1, sets: 1, volume: 500, weighIns: 1, foodDays: 1, kcal: 3000, steps: 9000 })
  })
})

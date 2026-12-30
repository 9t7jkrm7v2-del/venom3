import { describe, it, expect } from 'vitest'
import { db } from '../db/db'
import { exerciseKey, rekeySets } from '../lib/exKey'

describe('history by exercise, not by spelling', () => {
  it('Hebrew name, case and spaces all map to the same exercise', async () => {
    expect(await exerciseKey('Barbell Bench Press')).toBe('barbell bench press')
    expect(await exerciseKey('  barbell   BENCH press ')).toBe('barbell bench press')
    expect(await exerciseKey('לחיצת חזה מוט')).toBe('barbell bench press')
    expect(await exerciseKey('My own move')).toBe('my own move')
  })
  it('older sets logged under the Hebrew name join the same history', async () => {
    await db.sets.clear()
    await db.sets.add({ id: 's1', sessionId: 'x', date: '2026-12-01', ts: 1, exerciseKey: 'לחיצת חזה מוט', exerciseName: 'לחיצת חזה מוט', sessionExerciseId: 'e', setIndex: 0, type: 'working', completed: true } as never)
    expect(await rekeySets()).toBe(1)
    expect((await db.sets.get('s1'))?.exerciseKey).toBe('barbell bench press')
  })
})

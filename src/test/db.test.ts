import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../db/db'
import { newProgram, newDay, newExercise, startWorkout, logSet, previousSets, finishWorkout, getActiveSession, saveProgram, cloneProgram } from '../db/training'
import { completeMeal, copyDay, addLog, uncompleteMeal } from '../db/nutrition'
import { exportAll, importBackup, validateBackup } from '../lib/backup'
import { prefillCheckIn, checkInText, missingFields } from '../lib/checkin'
import { loadPeriod, summarize, scheduledDays } from '../lib/analytics'
import { DEFAULT_SETTINGS } from '../db/settings'
import { todayKey, addDays } from '../lib/dates'

beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())) })

describe('training persistence', () => {
  it('workout → sets saved instantly → history & PRs', async () => {
    const p = newProgram('Test'); const d = newDay('Chest'); d.exercises = [newExercise({ name: 'Bench Press', muscle: 'chest' })]
    p.days = [d]; await saveProgram(p)
    const s1 = await startWorkout({ program: p, day: d })
    expect((await getActiveSession())?.id).toBe(s1.id)
    expect(await startWorkout({ program: p, day: d })).toMatchObject({ id: s1.id }) // never two active workouts
    const ex = s1.exercises[0]
    await logSet(s1, ex, 0, { weight: 100, reps: 8 })
    expect(await db.sets.count()).toBe(1) // saved immediately
    await logSet(s1, ex, 0, { weight: 100, reps: 9 }) // edit same set → no duplicate
    expect(await db.sets.count()).toBe(1)
    await finishWorkout(s1.id)
    const s2 = await startWorkout({ program: p, day: d })
    const prev = await previousSets('bench press', s2.id)
    expect(prev.map((x) => x.reps)).toEqual([9])
    const r = await logSet(s2, s2.exercises[0], 0, { weight: 102.5, reps: 8 })
    expect(r.prs).toContain('weight')
  })
  it('clone program gets fresh ids and remapped schedule', async () => {
    const p = newProgram('A'); const d = newDay('Legs'); p.days = [d]; p.weekMap = { 0: d.id }
    const c = cloneProgram(p, 'B')
    expect(c.id).not.toBe(p.id); expect(c.days[0].id).not.toBe(d.id); expect(c.weekMap[0]).toBe(c.days[0].id)
  })
})

describe('nutrition', () => {
  it('complete meal logs planned items once; copy day; meat timestamp', async () => {
    const meal = { id: 'm1', name: 'Meal 1', items: [{ id: 'i1', name: 'Chicken', grams: 200, kcal: 330, protein: 62, kosher: 'meat' as const }] }
    const day = todayKey()
    await completeMeal(day, meal); await completeMeal(day, meal)
    expect(await db.foodLogs.where('date').equals(day).count()).toBe(1)
    expect((await db.days.get(day))?.lastMeatTs).toBeTypeOf('number')
    const n = await copyDay(day, addDays(day, 1))
    expect(n).toBe(1)
    await uncompleteMeal(day, 'm1')
    expect(await db.foodLogs.where('date').equals(day).count()).toBe(0)
    await addLog(day, { mealName: 'Snack', item: { id: 'x', name: 'Cottage' }, offPlan: true })
    expect((await db.foodLogs.where('date').equals(day).first())?.item.kcal).toBeUndefined()
  })
})

describe('backup', () => {
  it('export → validate → merge without duplicates → replace', async () => {
    await db.weights.bulkAdd([{ id: 'w1', date: '2026-12-01', kg: 85, ts: 1 }, { id: 'w2', date: '2026-12-02', kg: 85.4, ts: 2 }])
    const b = await exportAll({ includePhotos: true })
    expect(validateBackup(b).ok).toBe(true)
    expect(validateBackup({ format: 'nope' }).ok).toBe(false)
    expect(validateBackup({ ...b, tables: { weights: [{ kg: 1 }] } }).ok).toBe(false)
    const r = await importBackup(b, 'merge')
    expect(r).toEqual({ added: 0, skipped: 2 })
    await db.weights.add({ id: 'w3', date: '2026-12-03', kg: 86, ts: 3 })
    await importBackup(b, 'replace')
    expect(await db.weights.count()).toBe(2)
  })
})

describe('check-in & analytics', () => {
  it('prefills from logged data with kg→lbs, empty when nothing logged', async () => {
    const d = todayKey()
    const empty = await prefillCheckIn(d, DEFAULT_SETTINGS, 'weekly', 'en')
    expect(empty.thisWeekLbs).toBe(''); expect(empty.training).toBe('')
    await db.weights.bulkAdd([{ id: 'a', date: addDays(d, -1), kg: 95, ts: 1 }, { id: 'b', date: addDays(d, -8), kg: 96, ts: 1 }])
    await db.recovery.put({ date: d, bpSys: 120, bpDia: 80, glucose: 88, stress: 4 })
    const f = await prefillCheckIn(d, DEFAULT_SETTINGS, 'weekly', 'en')
    expect(f.thisWeekLbs).toBe('209.4'); expect(f.lastWeekLbs).toBe('211.6')
    const he = await prefillCheckIn(d, DEFAULT_SETTINGS) // default: Hebrew + kg
    expect(he.thisWeekLbs).toBe('95'); expect(he.lastWeekLbs).toBe('96')
    expect(checkInText(he, 'weekly', 'he')).toContain('משקל השבוע (ק״ג, ממוצע): 95')
    expect(missingFields(he)).toEqual(expect.arrayContaining(['training', 'sleep', 'energy', 'hunger', 'digestion']))
    expect(f.bp).toContain('120/80'); expect(f.stress).toBe('4')
    expect(checkInText(f)).toContain("This Week's Weight (lbs): 209.4")
  })
  it('Shabbat / unassigned days are not counted as missed', async () => {
    const p = newProgram('P'); const legs = newDay('Legs'); p.days = [legs]
    p.weekMap = { 0: legs.id } // Sundays only; Saturday unassigned
    await saveProgram(p)
    const r = { from: '2026-11-29', to: '2026-12-05' } // Sun..Sat
    expect(scheduledDays([p], r)).toEqual(['2026-11-29'])
    const s = summarize(await loadPeriod(r), DEFAULT_SETTINGS)
    expect(s.completion).toBe(0); expect(s.avgKcal).toBeUndefined() // no food logged ≠ 0 kcal
  })
})

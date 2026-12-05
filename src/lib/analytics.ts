import { db } from '../db/db'
import type { Program, SetLog, WorkoutSession, FoodLog, Cardio, Recovery, BodyWeight, DayMeta, MealPlan, Settings } from '../db/types'
import { rangeKeys, weekdayOfKey, weekStart, fmtDuration } from './dates'
import { countsAsWorkSet, setVolume, sum, mean, totals, isNum } from './calc'

export interface Range { from: string; to: string }
export interface PeriodData {
  range: Range
  sessions: WorkoutSession[]; sets: SetLog[]; logs: FoodLog[]; cardio: Cardio[]; recovery: Recovery[]
  weights: BodyWeight[]; days: DayMeta[]; programs: Program[]; plans: MealPlan[]
}
export async function loadPeriod(range: Range): Promise<PeriodData> {
  const b = <T,>(tbl: { where: (k: string) => { between: (a: string, b: string, i: boolean, j: boolean) => { toArray: () => Promise<T[]> } } }) => tbl.where('date').between(range.from, range.to, true, true).toArray()
  const [sessions, sets, logs, cardio, recovery, weights, days, programs, plans] = await Promise.all([
    b<WorkoutSession>(db.sessions as never), b<SetLog>(db.sets as never), b<FoodLog>(db.foodLogs as never), b<Cardio>(db.cardio as never),
    b<Recovery>(db.recovery as never), b<BodyWeight>(db.weights as never), b<DayMeta>(db.days as never), db.programs.toArray(), db.mealPlans.toArray(),
  ])
  return { range, sessions, sets, logs, cardio, recovery, weights, days, programs, plans }
}

/** Scheduled training days in range (from programs active on each day). Unassigned days — incl. Shabbat — are never "missed". */
export function scheduledDays(programs: Program[], r: Range): string[] {
  return rangeKeys(r.from, r.to).filter((d) => {
    const p = programs.filter((x) => !x.archived && (!x.startDate || x.startDate <= d) && (!x.endDate || x.endDate >= d)).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    const day = p?.days.find((x) => x.id === p.weekMap[weekdayOfKey(d)])
    return !!day && !day.isRest
  })
}

export function summarize(p: PeriodData, s: Settings) {
  const done = p.sessions.filter((x) => x.status === 'done')
  const work = p.sets.filter(countsAsWorkSet)
  const sched = scheduledDays(p.programs, p.range)
  const doneDates = new Set(done.map((x) => x.date))
  const completion = sched.length ? sched.filter((d) => doneDates.has(d)).length / sched.length : undefined
  const setsByMuscle: Record<string, number> = {}
  for (const x of work) setsByMuscle[x.muscle ?? 'other'] = (setsByMuscle[x.muscle ?? 'other'] ?? 0) + 1
  const freqByMuscle: Record<string, number> = {}
  for (const [m, dates] of Object.entries(groupBy(work, (x) => x.muscle ?? 'other'))) freqByMuscle[m] = new Set(dates.map((x) => x.sessionId)).size
  const logDays = Object.entries(groupBy(p.logs, (l) => l.date)).map(([date, ls]) => ({ date, ...totals(ls.map((l) => l.item)) }))
  const targetFor = (date: string) => { const d = p.days.find((x) => x.date === date); const m = p.plans.find((x) => x.id === d?.mealPlanId); return m?.kcal ?? s.goals.kcal }
  const adherent = logDays.filter((d) => { const tg = targetFor(d.date); return isNum(tg) && isNum(d.kcal) && Math.abs(d.kcal - tg) <= tg * 0.1 })
  const withTarget = logDays.filter((d) => isNum(targetFor(d.date)))
  const durations = done.filter((x) => x.endedAt).map((x) => x.endedAt! - x.startedAt)
  return {
    workouts: done.length,
    scheduled: sched.length,
    completion,
    workSets: work.length,
    volume: sum(work.map(setVolume)),
    avgDuration: mean(durations),
    avgDurationText: durations.length ? fmtDuration(mean(durations)!) : undefined,
    prs: work.filter((x) => x.isPR).length,
    setsByMuscle, freqByMuscle,
    loggedFoodDays: logDays.length,
    avgKcal: mean(logDays.map((d) => d.kcal)), avgP: mean(logDays.map((d) => d.protein)), avgC: mean(logDays.map((d) => d.carbs)), avgF: mean(logDays.map((d) => d.fat)),
    nutritionAdherence: withTarget.length ? adherent.length / withTarget.length : undefined,
    cardioMin: sum(p.cardio.map((c) => c.minutes)), cardioSessions: p.cardio.length,
    avgSteps: mean(p.days.map((d) => d.steps)),
    avgSleep: mean(p.recovery.map((r) => r.sleepH)), avgEnergy: mean(p.recovery.map((r) => r.energy)),
    avgStress: mean(p.recovery.map((r) => r.stress)), avgHunger: mean(p.recovery.map((r) => r.hunger)), avgDigestion: mean(p.recovery.map((r) => r.digestion)),
    avgWeight: mean(p.weights.map((w) => w.kg)),
    firstWeight: [...p.weights].sort((a, b) => a.date.localeCompare(b.date))[0]?.kg,
    lastWeight: [...p.weights].sort((a, b) => a.date.localeCompare(b.date)).at(-1)?.kg,
    weighIns: p.weights.length,
  }
}
export type Summary = ReturnType<typeof summarize>

export function weeklySetsByMuscle(sets: SetLog[]) {
  const out: Record<string, Record<string, number>> = {}
  for (const x of sets.filter(countsAsWorkSet)) {
    const w = weekStart(x.date); out[w] ??= {}
    out[w][x.muscle ?? 'other'] = (out[w][x.muscle ?? 'other'] ?? 0) + 1
  }
  return out
}
export function groupBy<T>(arr: T[], key: (t: T) => string): Record<string, T[]> {
  const o: Record<string, T[]> = {}
  for (const a of arr) (o[key(a)] ??= []).push(a)
  return o
}

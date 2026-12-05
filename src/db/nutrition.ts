import { db } from './db'
import { uid } from '../lib/id'
import { todayKey, timeHM } from '../lib/dates'
import { totals, type Macros } from '../lib/calc'
import type { DayMeta, FoodItem, FoodLog, MealPlan, PlanMeal } from './types'

export async function getDay(date: string): Promise<DayMeta> {
  return (await db.days.get(date)) ?? { date }
}
export async function patchDay(date: string, patch: Partial<DayMeta> | ((d: DayMeta) => Partial<DayMeta>)) {
  await db.transaction('rw', db.days, async () => {
    const cur = await getDay(date)
    const p = typeof patch === 'function' ? patch(cur) : patch
    await db.days.put({ ...cur, ...p, date })
  })
}
export function newMealPlan(name: string, type: MealPlan['type'] = 'custom'): MealPlan {
  return { id: uid(), name, type, meals: [], createdAt: Date.now() }
}
export const newMeal = (name: string, time?: string): PlanMeal => ({ id: uid(), name, time, items: [] })
export const planTotals = (p: MealPlan): Macros => totals(p.meals.flatMap((m) => m.items))

/** Which menu applies to a date: explicitly assigned, else none. */
export async function menuFor(date: string): Promise<MealPlan | undefined> {
  const d = await db.days.get(date)
  return d?.mealPlanId ? db.mealPlans.get(d.mealPlanId) : undefined
}

export async function addLog(date: string, entry: { mealId?: string; mealName: string; item: FoodItem; offPlan: boolean; time?: string; photoId?: string }) {
  const log: FoodLog = { id: uid(), date, ts: Date.now(), time: entry.time ?? (date === todayKey() ? timeHM() : undefined), ...entry, item: { ...entry.item, id: uid() } }
  await db.foodLogs.add(log)
  if (log.item.kosher === 'meat') await patchDay(date, (d) => ({ lastMeatTs: Math.max(d.lastMeatTs ?? 0, log.ts) }))
  return log
}

/** Mark a planned meal as eaten: copies planned items into the log (planned vs actual). */
export async function completeMeal(date: string, meal: PlanMeal) {
  const already = await db.foodLogs.where('date').equals(date).filter((l) => l.mealId === meal.id).count()
  if (!already) for (const it of meal.items) await addLog(date, { mealId: meal.id, mealName: meal.name, item: it, offPlan: false })
  await patchDay(date, (d) => ({ completedMeals: [...new Set([...(d.completedMeals ?? []), meal.id])] }))
}
export async function uncompleteMeal(date: string, mealId: string) {
  await db.foodLogs.where('date').equals(date).filter((l) => l.mealId === mealId).delete()
  await patchDay(date, (d) => ({ completedMeals: (d.completedMeals ?? []).filter((x) => x !== mealId) }))
}
export async function copyDay(from: string, to: string) {
  const logs = await db.foodLogs.where('date').equals(from).toArray()
  for (const l of logs) await addLog(to, { mealId: l.mealId, mealName: l.mealName, item: l.item, offPlan: l.offPlan, time: l.time })
  const src = await getDay(from)
  await patchDay(to, (d) => ({ mealPlanId: d.mealPlanId ?? src.mealPlanId, completedMeals: [...new Set([...(d.completedMeals ?? []), ...(src.completedMeals ?? [])])] }))
  return logs.length
}
export async function duplicateLogMeal(date: string, mealName: string) {
  const logs = await db.foodLogs.where('date').equals(date).filter((l) => l.mealName === mealName).toArray()
  for (const l of logs) await addLog(date, { mealName: `${mealName} (2)`, item: l.item, offPlan: true })
}

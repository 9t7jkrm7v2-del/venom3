import type { Food, FoodItem } from '../db/types'
import { isNum, round, foodItemFrom, type SwapBasis } from './calc'

export type MacroKey = 'protein' | 'carbs' | 'fat'
type M = { kcal?: number; protein?: number; carbs?: number; fat?: number }

/** Which macro supplies most of the calories (protein & carbs 4 kcal/g, fat 9). */
export function dominantMacro(m: M): MacroKey | undefined {
  const p = (m.protein ?? 0) * 4, c = (m.carbs ?? 0) * 4, f = (m.fat ?? 0) * 9
  if (p + c + f <= 0) return undefined
  return p >= c && p >= f ? 'protein' : c >= f ? 'carbs' : 'fat'
}
/** Calorie share vector — used to rank foods with a similar macro profile. */
function shares(m: M): [number, number, number] {
  const p = (m.protein ?? 0) * 4, c = (m.carbs ?? 0) * 4, f = (m.fat ?? 0) * 9, t = p + c + f || 1
  return [p / t, c / t, f / t]
}
export function similarity(a: M, b: M) {
  const x = shares(a), y = shares(b)
  return 1 - (Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2])) / 2
}
/** Value of `basis` in 1 g of food (per-100 or per-serving with known grams). */
export function perG(food: Food, basis: SwapBasis): number | undefined {
  const v = food[basis]
  if (!isNum(v)) return undefined
  if (food.basis === 'per100') return v / 100
  return isNum(food.servingG) && food.servingG > 0 ? v / food.servingG : undefined
}
const roundG = (g: number) => (g < 20 ? round(g, 0) : Math.round(g / 5) * 5)

/** Grams of `to` that give the same amount of `basis` as `item` (absolute amounts — works for gram or serving items). */
export function swapAmount(item: FoodItem, to: Food, basis: SwapBasis): number | undefined {
  const target = item[basis], pg = perG(to, basis)
  if (!isNum(target) || target <= 0 || !isNum(pg) || pg <= 0) return undefined
  return roundG(target / pg)
}
export function swapItem(item: FoodItem, to: Food, basis: SwapBasis, id: string): FoodItem | undefined {
  const g = swapAmount(item, to, basis)
  if (g === undefined) return undefined
  const n = foodItemFrom(to, { grams: g }, id)
  // keep the substitute list so the user can swap back; the replaced food joins it
  const alts = [...new Set([...(item.alternatives ?? []), ...(item.foodId ? [item.foodId] : [])])].filter((x) => x !== to.id)
  return { ...n, alternatives: alts.length ? alts : undefined }
}
/** Rescale an item to a new amount (grams, or servings when it has no grams). */
export function rescaleItem(item: FoodItem, next: { grams?: number; servings?: number }): FoodItem {
  const base = isNum(item.grams) && item.grams > 0 ? item.grams : isNum(item.servings) && item.servings > 0 ? item.servings : undefined
  const to = isNum(item.grams) ? next.grams : next.servings
  if (!isNum(base) || !isNum(to)) return { ...item, ...next }
  const f = to / base
  const sc = (v?: number) => (isNum(v) ? round(v * f, 1) : undefined)
  return { ...item, ...next, kcal: sc(item.kcal), protein: sc(item.protein), carbs: sc(item.carbs), fat: sc(item.fat), fiber: sc(item.fiber), sodium: sc(item.sodium) }
}

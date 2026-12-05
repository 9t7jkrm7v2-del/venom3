import type { Food, Recipe, FoodItem } from '../../db/types'
import { totals, isNum } from '../../lib/calc'

export const KOSHER_LABEL = { meat: { he: 'בשרי', en: 'Meat', icon: '🥩' }, dairy: { he: 'חלבי', en: 'Dairy', icon: '🥛' }, parve: { he: 'פרווה', en: 'Parve', icon: '🌿' }, verify: { he: 'לבדוק כשרות', en: 'Check kosher', icon: '❔' } } as const

/** Recipe → virtual food so it can be logged by grams (cooked total) or by servings. */
export function recipeAsFood(r: Recipe): Food {
  const tot = totals(r.items)
  const kosher = r.kosher ?? (r.items.some((i) => i.kosher === 'meat') ? 'meat' : r.items.some((i) => i.kosher === 'dairy') ? 'dairy' : 'parve')
  if (isNum(r.totalCookedG) && r.totalCookedG > 0) {
    const f = 100 / r.totalCookedG
    return { id: `recipe:${r.id}`, name: r.name, basis: 'per100', kcal: mul(tot.kcal, f), protein: mul(tot.protein, f), carbs: mul(tot.carbs, f), fat: mul(tot.fat, f), fiber: mul(tot.fiber, f), sodium: mul(tot.sodium, f), cookState: 'cooked', kosher, createdAt: r.createdAt, servingG: r.servings ? r.totalCookedG / r.servings : undefined }
  }
  const sv = r.servings && r.servings > 0 ? r.servings : 1
  const f = 1 / sv
  return { id: `recipe:${r.id}`, name: r.name, basis: 'perServing', servingName: 'serving', kcal: mul(tot.kcal, f), protein: mul(tot.protein, f), carbs: mul(tot.carbs, f), fat: mul(tot.fat, f), fiber: mul(tot.fiber, f), sodium: mul(tot.sodium, f), cookState: 'cooked', kosher, createdAt: r.createdAt }
}
const mul = (v: number | undefined, f: number) => (isNum(v) ? v * f : undefined)

export const itemKosher = (items: FoodItem[]) => (items.some((i) => i.kosher === 'meat') ? 'meat' : items.some((i) => i.kosher === 'dairy') ? 'dairy' : 'parve')

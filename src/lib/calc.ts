import type { Food, FoodItem, SetLog, CookRatio } from '../db/types'

// ---------- units ----------
export const KG_PER_LB = 0.45359237
export const kgToLb = (kg: number) => kg / KG_PER_LB
export const lbToKg = (lb: number) => lb * KG_PER_LB
export const round = (n: number, d = 1) => { const p = 10 ** d; return Math.round(n * p) / p }
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Mean of entered values only. Returns undefined when nothing was entered (never 0). */
export function mean(values: (number | undefined | null)[]): number | undefined {
  const v = values.filter(isNum)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined
}
export function sum(values: (number | undefined | null)[]): number | undefined {
  const v = values.filter(isNum)
  return v.length ? v.reduce((a, b) => a + b, 0) : undefined
}

// ---------- nutrition ----------
export type Macros = { kcal?: number; protein?: number; carbs?: number; fat?: number; fiber?: number; sodium?: number }
const MACRO_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sodium'] as const

/** grams of food represented by an amount (grams or servings) */
export function gramsFor(food: Pick<Food, 'basis' | 'servingG'>, amount: { grams?: number; servings?: number }): number | undefined {
  if (isNum(amount.grams)) return amount.grams
  if (isNum(amount.servings) && isNum(food.servingG)) return amount.servings * food.servingG
  return undefined
}

/** Scale label values to an eaten amount. Values not on the label stay undefined. */
export function scaleFood(food: Food, amount: { grams?: number; servings?: number }): Macros {
  let factor: number | undefined
  if (food.basis === 'per100') {
    const g = gramsFor(food, amount)
    factor = isNum(g) ? g / 100 : undefined
  } else {
    if (isNum(amount.servings)) factor = amount.servings
    else if (isNum(amount.grams) && isNum(food.servingG) && food.servingG > 0) factor = amount.grams / food.servingG
  }
  const out: Macros = {}
  for (const k of MACRO_KEYS) {
    const v = food[k]
    out[k] = isNum(v) && isNum(factor) ? round(v * factor, k === 'kcal' || k === 'sodium' ? 0 : 1) : undefined
  }
  return out
}

export function totals(items: Macros[]): Macros {
  const out: Macros = {}
  for (const k of MACRO_KEYS) out[k] = sum(items.map((i) => i[k]))
  return out
}

/** kcal implied by macros (4/4/9) — only informational, never overrides label values */
export const kcalFromMacros = (m: Macros) =>
  isNum(m.protein) || isNum(m.carbs) || isNum(m.fat) ? (m.protein ?? 0) * 4 + (m.carbs ?? 0) * 4 + (m.fat ?? 0) * 9 : undefined

export function foodItemFrom(food: Food, amount: { grams?: number; servings?: number }, id: string): FoodItem {
  return {
    id, foodId: food.id, name: food.name, grams: gramsFor(food, amount), servings: amount.servings,
    ...scaleFood(food, amount), kosher: food.kosher, cookState: food.cookState,
  }
}

// ---------- food swap ----------
export type SwapBasis = 'kcal' | 'protein' | 'carbs' | 'fat'
/** value of `basis` in 1 gram of food, or undefined if unknown */
export function perGram(food: Food, basis: SwapBasis): number | undefined {
  const v = food[basis]
  if (!isNum(v)) return undefined
  if (food.basis === 'per100') return v / 100
  return isNum(food.servingG) && food.servingG > 0 ? v / food.servingG : undefined
}
/**
 * How many grams of `to` match the `basis` content of `fromGrams` of `from`.
 * Returns undefined when either food lacks the needed value (no invented numbers).
 */
export function swapGrams(from: Food, fromGrams: number, to: Food, basis: SwapBasis): number | undefined {
  const a = perGram(from, basis), b = perGram(to, basis)
  if (!isNum(a) || !isNum(b) || b <= 0) return undefined
  return (a * fromGrams) / b
}
/** Personal measured cooking ratio: cooked weight per 1 g raw. */
export const cookFactor = (r: Pick<CookRatio, 'rawG' | 'cookedG'>) => (r.rawG > 0 ? r.cookedG / r.rawG : undefined)
export const rawToCooked = (rawG: number, r: Pick<CookRatio, 'rawG' | 'cookedG'>) => { const f = cookFactor(r); return isNum(f) ? rawG * f : undefined }
export const cookedToRaw = (cookedG: number, r: Pick<CookRatio, 'rawG' | 'cookedG'>) => { const f = cookFactor(r); return isNum(f) && f > 0 ? cookedG / f : undefined }

// ---------- training ----------
export const normalizeExercise = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')

/** Epley 1RM estimate. Only meaningful for 1–12 reps; returns undefined otherwise. */
export function estimate1RM(weight?: number, reps?: number): number | undefined {
  if (!isNum(weight) || !isNum(reps) || reps < 1 || reps > 12 || weight <= 0) return undefined
  return reps === 1 ? weight : weight * (1 + reps / 30)
}
/** load used for volume: per-side weights are doubled */
export const effectiveLoad = (s: Pick<SetLog, 'weight' | 'perSide'>) => (isNum(s.weight) ? (s.perSide ? s.weight * 2 : s.weight) : undefined)
export function setVolume(s: Pick<SetLog, 'weight' | 'reps' | 'perSide' | 'type'>): number | undefined {
  const w = effectiveLoad(s)
  if (!isNum(w) || !isNum(s.reps)) return undefined
  return w * s.reps
}
export const countsAsWorkSet = (s: Pick<SetLog, 'type' | 'completed' | 'skipped'>) => s.completed && !s.skipped && s.type !== 'warmup'

export interface ExerciseRecords {
  maxWeight?: number
  maxE1RM?: number
  maxSessionVolume?: number
  /** best reps at each weight */
  repsAtWeight: Record<string, number>
}
export function computeRecords(sets: SetLog[]): ExerciseRecords {
  const rec: ExerciseRecords = { repsAtWeight: {} }
  const volBySession = new Map<string, number>()
  for (const s of sets) {
    if (!countsAsWorkSet(s)) continue
    const w = effectiveLoad(s)
    if (isNum(w)) rec.maxWeight = Math.max(rec.maxWeight ?? -Infinity, w)
    const e = estimate1RM(w, s.reps)
    if (isNum(e)) rec.maxE1RM = Math.max(rec.maxE1RM ?? -Infinity, e)
    if (isNum(w) && isNum(s.reps)) {
      const key = String(round(w, 2))
      rec.repsAtWeight[key] = Math.max(rec.repsAtWeight[key] ?? 0, s.reps)
    }
    const v = setVolume(s)
    if (isNum(v)) volBySession.set(s.sessionId, (volBySession.get(s.sessionId) ?? 0) + v)
  }
  for (const v of volBySession.values()) rec.maxSessionVolume = Math.max(rec.maxSessionVolume ?? -Infinity, v)
  return rec
}
export type PRKind = 'weight' | 'reps' | 'e1rm'
/** Which records would a new set break, compared to previous history? First-ever sets are not PRs. */
export function detectPR(history: SetLog[], s: SetLog): PRKind[] {
  if (!countsAsWorkSet(s)) return []
  const prev = history.filter((h) => h.id !== s.id && countsAsWorkSet(h))
  if (!prev.length) return []
  const r = computeRecords(prev)
  const out: PRKind[] = []
  const w = effectiveLoad(s)
  if (isNum(w) && isNum(r.maxWeight) && w > r.maxWeight) out.push('weight')
  if (isNum(w) && isNum(s.reps)) {
    const best = r.repsAtWeight[String(round(w, 2))]
    if (isNum(best) && s.reps > best) out.push('reps')
  }
  const e = estimate1RM(w, s.reps)
  if (isNum(e) && isNum(r.maxE1RM) && e > r.maxE1RM + 0.01 && !out.includes('weight')) out.push('e1rm')
  return out
}
/** parse "8-10" / "8" / "AMRAP" into numeric range */
export function parseRepRange(r?: string): { min?: number; max?: number } {
  if (!r) return {}
  const m = r.match(/(\d+)\s*[-–]\s*(\d+)/)
  if (m) return { min: +m[1], max: +m[2] }
  const n = r.match(/\d+/)
  return n ? { min: +n[0], max: +n[0] } : {}
}
/**
 * Suggestion only (double progression): if every work set hit the top of the range, suggest +increment;
 * otherwise suggest adding reps. Never applied automatically.
 */
export function suggestProgression(lastSets: SetLog[], repRange?: string, incrementKg = 2.5): { kind: 'weight' | 'reps' | 'none'; weight?: number } {
  const work = lastSets.filter(countsAsWorkSet)
  const { max } = parseRepRange(repRange)
  if (!work.length || !isNum(max)) return { kind: 'none' }
  const allTop = work.every((s) => isNum(s.reps) && s.reps >= max)
  const w = Math.max(...work.map((s) => s.weight ?? 0))
  if (allTop && w > 0) return { kind: 'weight', weight: w + incrementKg }
  return { kind: 'reps' }
}

// ---------- body composition ----------
/** Jackson–Pollock 7-site body density for men. Sum in mm. */
export function jp7DensityMale(sumMM: number, age: number): number {
  return 1.112 - 0.00043499 * sumMM + 0.00000055 * sumMM * sumMM - 0.00028826 * age
}
/** Siri equation: body fat % from body density */
export const siriBF = (density: number) => 495 / density - 450
export function jp7SiriBF(skinfolds: number[], age: number): number | undefined {
  if (skinfolds.length !== 7 || skinfolds.some((v) => !isNum(v)) || !isNum(age)) return undefined
  return siriBF(jp7DensityMale(skinfolds.reduce((a, b) => a + b, 0), age))
}
export const leanMass = (kg: number, bf: number) => kg * (1 - bf / 100)

/** rolling 7-day average (calendar window ending at each date) */
export function rolling7(entries: { date: string; kg: number }[]): { date: string; avg: number }[] {
  const byDate = new Map<string, number[]>()
  for (const e of entries) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e.kg])
  const dates = [...byDate.keys()].sort()
  return dates.map((d) => {
    const from = new Date(Date.parse(d) - 6 * 86400000).toISOString().slice(0, 10)
    const vals = dates.filter((x) => x >= from && x <= d).flatMap((x) => byDate.get(x)!)
    return { date: d, avg: vals.reduce((a, b) => a + b, 0) / vals.length }
  })
}

// ---------- kosher ----------
/** When may dairy be eaten after a meat meal at `meatTs` (ms)? */
export const dairyAllowedAt = (meatTs: number, waitHours: number) => meatTs + waitHours * 3600000

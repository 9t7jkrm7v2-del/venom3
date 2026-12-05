import { db } from '../db/db'
import { getSettings, saveSettings } from '../db/settings'
import type { Food, LibraryExercise, KosherType, CookState } from '../db/types'
import foodsSeed from '../data/foods.seed.json'
import exSeed from '../data/exercises.seed.json'

/** Bump when a seed file changes: only items whose seedId is missing get added, so user edits/deletions are never overwritten. */
export const FOOD_SEED_VERSION = 1
export const EXERCISE_SEED_VERSION = 1

type SeedFood = { id: string; name_he: string; name_en: string; category: string; state: string; basis_g: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number; kosher_type: string; verification_status?: string }
type SeedEx = {
  id: string; name_en: string; name_he: string; primary_muscle: string; secondary_muscles: string[]; equipment: string; movement_type: string
  reps_min: number | null; reps_max: number | null; duration_seconds_min: number | null; duration_seconds_max: number | null
  sets_min: number; sets_max: number; rest_seconds_min: number; rest_seconds_max: number; rest_seconds_default: number
}

const MUSCLE_MAP: Record<string, string> = { quadriceps: 'quads', core: 'abs' }
const KOSHER_MAP: Record<string, KosherType> = { meat: 'meat', dairy: 'dairy', pareve: 'parve', parve: 'parve' }
const COOK_MAP: Record<string, CookState> = { raw: 'raw', dry: 'raw', cooked: 'cooked' }
const nn = (v: number | null | undefined) => (v === null || v === undefined ? undefined : v)

export function seedFoodToFood(x: SeedFood, now = Date.now()): Food {
  return {
    id: `seed-${x.id}`, seedId: x.id, name: x.name_he, nameEn: x.name_en, category: x.category,
    basis: 'per100', kcal: x.kcal, protein: x.protein_g, carbs: x.carbs_g, fat: x.fat_g,
    cookState: COOK_MAP[x.state] ?? 'na', kosher: KOSHER_MAP[x.kosher_type] ?? 'verify',
    unverified: x.verification_status !== 'verified', source: 'VENOM library (generic estimate)', createdAt: now,
  }
}
export function seedExToLibrary(x: SeedEx, now = Date.now()): LibraryExercise {
  return {
    id: `seed-${x.id}`, seedId: x.id, name: x.name_en, nameHe: x.name_he, muscle: MUSCLE_MAP[x.primary_muscle] ?? x.primary_muscle,
    secondary: x.secondary_muscles.map((m) => MUSCLE_MAP[m] ?? m), equipment: x.equipment, movement: x.movement_type,
    repsMin: nn(x.reps_min), repsMax: nn(x.reps_max), durationMin: nn(x.duration_seconds_min), durationMax: nn(x.duration_seconds_max),
    setsMin: x.sets_min, setsMax: x.sets_max, setsDefault: Math.min(x.sets_max, Math.round((x.sets_min + x.sets_max) / 2)),
    restMin: x.rest_seconds_min, restMax: x.rest_seconds_max, restDefault: x.rest_seconds_default, createdAt: now, updatedAt: now,
  }
}

export async function seedLibraries(): Promise<{ foods: number; exercises: number }> {
  const s = await getSettings()
  const seeds = { ...s.seeds }
  let foods = 0, exercises = 0
  if ((seeds.foods ?? 0) < FOOD_SEED_VERSION) {
    const existing = await db.foods.toArray()
    const ids = new Set(existing.map((f) => f.seedId).filter(Boolean)), names = new Set(existing.map((f) => f.name.trim()))
    const add = (foodsSeed.items as SeedFood[]).filter((x) => !ids.has(x.id) && !names.has(x.name_he.trim())).map((x) => seedFoodToFood(x))
    await db.foods.bulkAdd(add); foods = add.length
    seeds.foods = FOOD_SEED_VERSION
  }
  if ((seeds.exercises ?? 0) < EXERCISE_SEED_VERSION) {
    const existing = await db.exercises.toArray()
    const ids = new Set(existing.map((e) => e.seedId).filter(Boolean)), names = new Set(existing.map((e) => e.name.toLowerCase()))
    const add = (exSeed.items as SeedEx[]).filter((x) => !ids.has(x.id) && !names.has(x.name_en.toLowerCase())).map((x) => seedExToLibrary(x))
    await db.exercises.bulkAdd(add); exercises = add.length
    seeds.exercises = EXERCISE_SEED_VERSION
  }
  if (seeds.foods !== s.seeds?.foods || seeds.exercises !== s.seeds?.exercises) await saveSettings({ seeds })
  return { foods, exercises }
}

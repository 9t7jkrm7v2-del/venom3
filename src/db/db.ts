import Dexie, { type EntityTable } from 'dexie'
import type {
  Program, WorkoutSession, SetLog, Food, MealPlan, FoodLog, DayMeta, SavedMeal, Recipe, CookRatio,
  BodyWeight, Measurement, Photo, Cardio, Recovery, Supplement, Task, CheckIn, Competition, CalEvent, Settings, LibraryExercise,
} from './types'

export class VenomDB extends Dexie {
  settings!: EntityTable<Settings, 'id'>
  programs!: EntityTable<Program, 'id'>
  sessions!: EntityTable<WorkoutSession, 'id'>
  sets!: EntityTable<SetLog, 'id'>
  foods!: EntityTable<Food, 'id'>
  mealPlans!: EntityTable<MealPlan, 'id'>
  foodLogs!: EntityTable<FoodLog, 'id'>
  days!: EntityTable<DayMeta, 'date'>
  savedMeals!: EntityTable<SavedMeal, 'id'>
  recipes!: EntityTable<Recipe, 'id'>
  cookRatios!: EntityTable<CookRatio, 'id'>
  weights!: EntityTable<BodyWeight, 'id'>
  measurements!: EntityTable<Measurement, 'id'>
  photos!: EntityTable<Photo, 'id'>
  cardio!: EntityTable<Cardio, 'id'>
  recovery!: EntityTable<Recovery, 'date'>
  supplements!: EntityTable<Supplement, 'id'>
  tasks!: EntityTable<Task, 'id'>
  checkins!: EntityTable<CheckIn, 'id'>
  competitions!: EntityTable<Competition, 'id'>
  events!: EntityTable<CalEvent, 'id'>
  exercises!: EntityTable<LibraryExercise, 'id'>

  constructor(name = 'venom3') {
    super(name)
    this.version(1).stores({
      settings: 'id',
      programs: 'id, name, archived, importHash',
      sessions: 'id, date, status, programId, startedAt',
      sets: 'id, sessionId, exerciseKey, date, [exerciseKey+date], muscle',
      foods: 'id, name, barcode, favorite',
      mealPlans: 'id, name, type, importHash',
      foodLogs: 'id, date, mealId',
      days: 'date',
      savedMeals: 'id, name',
      recipes: 'id, name',
      cookRatios: 'id, name',
      weights: 'id, date',
      measurements: 'id, date',
      photos: 'id, date, category',
      cardio: 'id, date',
      recovery: 'date',
      supplements: 'id, slot, order',
      tasks: 'id, date, order',
      checkins: 'id, date',
      competitions: 'id, date',
      events: 'id, date, type',
    })
    this.version(2).stores({ exercises: 'id, name, muscle, seedId', foods: 'id, name, barcode, favorite, seedId' })
  }
}

// ---- one local database per account on this device ----
// The device's original database ("venom3") belongs to the first account that signs in on it (its owner).
// Any other account gets its own database; signed out, the app opens an empty guest database.
// So two people who sign in on the same phone never see each other's data.
const OWNER = 'venom.db.owner'
const USER = 'venom.user'
const ls = (k: string) => { try { return localStorage.getItem(k) ?? undefined } catch { return undefined } }
export function dbNameFor(user?: string, owner?: string): string {
  if (!user) return owner ? 'venom3-guest' : 'venom3'
  return !owner || owner === user ? 'venom3' : `venom3-u-${user}`
}
export const db = new VenomDB(dbNameFor(ls(USER), ls(OWNER)))

/** Called when an account is signed in on this device. Returns true when the app must reload to open that account's database. */
export function bindUser(userId: string): boolean {
  let owner = ls(OWNER)
  if (!owner && db.name === 'venom3') { localStorage.setItem(OWNER, userId); owner = userId }
  localStorage.setItem(USER, userId)
  return dbNameFor(userId, owner) !== db.name
}
/** Called on sign out. Returns true when the app must reload (to close this account's data). */
export function unbindUser(): boolean {
  localStorage.removeItem(USER)
  return dbNameFor(undefined, ls(OWNER)) !== db.name
}
export const boundUser = () => ls(USER)
/** After the account was deleted on the server: erase this account's data on the phone too. */
export async function eraseLocalAccount(userId: string) {
  localStorage.removeItem(USER)
  if (ls(OWNER) === userId) {
    localStorage.removeItem(OWNER)
    await db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear() })
  } else {
    db.close(); await Dexie.delete(`venom3-u-${userId}`)
  }
  for (const k of Object.keys(localStorage)) if (k.startsWith('venom.outbox') || k.includes(userId)) localStorage.removeItem(k)
}

export const TABLE_NAMES = [
  'settings', 'programs', 'sessions', 'sets', 'foods', 'mealPlans', 'foodLogs', 'days', 'savedMeals', 'recipes',
  'cookRatios', 'weights', 'measurements', 'photos', 'cardio', 'recovery', 'supplements', 'tasks', 'checkins',
  'competitions', 'events', 'exercises',
] as const
export type TableName = (typeof TABLE_NAMES)[number]

/** Ask the browser to keep our storage (reduces the chance Safari evicts data). */
export async function requestPersistence(): Promise<boolean | undefined> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true
      return await navigator.storage.persist()
    }
  } catch { /* ignore */ }
  return undefined
}

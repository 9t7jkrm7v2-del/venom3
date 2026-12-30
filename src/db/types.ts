// VENOM 3.0 — data model. All data lives locally in IndexedDB (Dexie).
// Missing values are `undefined` (never 0) so analytics can tell "not entered" from "zero".

export type ID = string
export type DateKey = string // YYYY-MM-DD in Asia/Jerusalem

export type SetType =
  | 'warmup' | 'working' | 'top' | 'backoff' | 'drop' | 'restpause' | 'superset' | 'myo' | 'failure'

export interface PlanSet {
  id: ID
  type: SetType
  reps?: string // "8" or "8-10"
  weight?: number // kg, in the unit chosen in settings at entry time is converted to kg
  rir?: number
  rpe?: number
  restSec?: number // per-set rest override
}

export interface PlanExercise {
  id: ID
  name: string
  muscle?: string
  equipment?: string
  mediaUrl?: string
  sets: PlanSet[]
  restSec?: number
  rir?: string
  rpe?: string
  tempo?: string
  rom?: string
  coachNotes?: string
  personalNotes?: string
  perSide?: boolean // weight entered per side
  alternatives?: string[]
  supersetGroup?: string // same letter = superset
}

export interface ProgramDay {
  id: ID
  name: string
  isRest: boolean
  exercises: PlanExercise[]
  notes?: string
}

export interface Program {
  id: ID
  name: string
  coach?: string
  startDate?: DateKey
  endDate?: DateKey
  days: ProgramDay[]
  /** weekday (0=Sunday..6=Saturday) -> day id */
  weekMap: Record<number, ID | undefined>
  /** rotating cycle (e.g. 8 days) instead of a fixed week: order[0] falls on `anchor`, then one per calendar day */
  rotation?: { anchor: DateKey; order: ID[] }
  deloadWeeks?: number[] // 1-based week numbers since startDate
  deloadNote?: string
  archived?: boolean
  notes?: string
  createdAt: number
  updatedAt: number
  importHash?: string
}

export interface SessionExercise extends PlanExercise {
  planExerciseId?: ID
  skipped?: boolean
}

export interface WorkoutSession {
  id: ID
  date: DateKey
  programId?: ID
  dayId?: ID
  name: string
  startedAt: number
  endedAt?: number
  status: 'active' | 'done' | 'abandoned'
  exercises: SessionExercise[]
  currentIndex: number
  notes?: string
  deload?: boolean
}

export interface SetLog {
  id: ID
  sessionId: ID
  date: DateKey
  ts: number
  exerciseKey: string // stable exercise id (library English name; Hebrew/spelling variants map to it): history across programs
  exerciseName: string
  sessionExerciseId: ID
  muscle?: string
  setIndex: number
  type: SetType
  weight?: number // kg
  reps?: number
  rir?: number
  rpe?: number
  notes?: string
  pain?: boolean
  perSide?: boolean
  completed: boolean
  skipped?: boolean
  isPR?: boolean
}

/** 'verify' = kosher status unknown — check the label */
export type KosherType = 'meat' | 'dairy' | 'parve' | 'verify'
export type CookState = 'raw' | 'cooked' | 'na'

export interface Food {
  id: ID
  name: string
  brand?: string
  barcode?: string
  basis: 'per100' | 'perServing'
  servingG?: number // grams in one serving (needed for perServing→grams math)
  servingName?: string
  kcal?: number
  protein?: number
  carbs?: number
  fat?: number
  fiber?: number
  sodium?: number // mg
  cookState: CookState
  kosher: KosherType
  excluded?: boolean
  favorite?: boolean
  source?: string // e.g. "label", "manual"
  nameEn?: string
  category?: string // protein | carbohydrate | fat | mixed …
  seedId?: string // id in the built-in library (dedupe; never re-added after the user deletes it)
  unverified?: boolean // generic estimate, not checked against a label
  createdAt: number
}

/** Exercise library entry. Defaults are copied into a plan when added; editing a plan never changes the library. */
export interface LibraryExercise {
  id: ID
  name: string // English (used in plans / history)
  nameHe?: string
  muscle?: string
  secondary?: string[]
  equipment?: string
  movement?: string // compound | isolation | heavy | timed
  repsMin?: number
  repsMax?: number
  durationMin?: number // seconds, for timed exercises
  durationMax?: number
  setsMin?: number
  setsMax?: number
  setsDefault?: number
  restMin?: number
  restMax?: number
  restDefault?: number
  mediaUrl?: string
  notes?: string
  favorite?: boolean
  archived?: boolean
  seedId?: string
  createdAt: number
  updatedAt: number
}

export interface FoodItem {
  id: ID
  foodId?: ID
  name: string
  grams?: number
  servings?: number
  kcal?: number
  protein?: number
  carbs?: number
  fat?: number
  fiber?: number
  sodium?: number
  kosher?: KosherType
  cookState?: CookState
  /** saved substitutes (food ids) for this item in a menu */
  alternatives?: ID[]
}

export interface PlanMeal {
  id: ID
  name: string
  time?: string // HH:mm
  items: FoodItem[]
}

export type MenuType = 'training' | 'rest' | 'legs' | 'highcarb' | 'lowcarb' | 'custom' | 'shabbat'

export interface MealPlan {
  id: ID
  name: string
  type: MenuType
  kcal?: number
  protein?: number
  carbs?: number
  fat?: number
  meals: PlanMeal[]
  coachNotes?: string
  archived?: boolean
  createdAt: number
  importHash?: string
}

export interface FoodLog {
  id: ID
  date: DateKey
  mealId?: ID // plan meal id if from plan
  mealName: string
  time?: string
  item: FoodItem
  offPlan: boolean
  photoId?: ID
  ts: number
}

export interface DayMeta {
  date: DateKey
  mealPlanId?: ID
  waterMl?: number
  steps?: number
  completedMeals?: ID[]
  tasksDone?: ID[]
  supplementsTaken?: ID[]
  note?: string
  lastMeatTs?: number
}

export interface SavedMeal { id: ID; name: string; items: FoodItem[]; createdAt: number }
export interface Recipe { id: ID; name: string; items: FoodItem[]; totalCookedG?: number; servings?: number; kosher?: KosherType; notes?: string; createdAt: number }
export interface CookRatio { id: ID; name: string; rawG: number; cookedG: number; date: DateKey; notes?: string }

export interface BodyWeight { id: ID; date: DateKey; kg: number; ts: number; note?: string }

export interface Measurement {
  id: ID
  date: DateKey
  circ: Partial<Record<CircKey, number>> // cm
  skinfolds: Partial<Record<SkinfoldKey, number>> // mm
  bfJP7?: number
  bfMethod?: 'jp7' | 'manual'
  bfManual?: number
  weightKg?: number
  notes?: string
}
export type CircKey =
  | 'neck' | 'shoulders' | 'chest' | 'waist' | 'abdomen' | 'hips'
  | 'armRelaxedL' | 'armRelaxedR' | 'armFlexedL' | 'armFlexedR'
  | 'forearmL' | 'forearmR' | 'thighL' | 'thighR' | 'calfL' | 'calfR'
export type SkinfoldKey = 'chest' | 'midaxillary' | 'triceps' | 'subscapular' | 'abdominal' | 'suprailiac' | 'thigh'

export type PhotoCategory =
  | 'avatar' | 'front' | 'side' | 'back' | 'fdb' | 'bdb' | 'sidechest' | 'absthighs' | 'classic' | 'stage' | 'checkin' | 'meal' | 'background'
export interface Photo { id: ID; date: DateKey; category: PhotoCategory; blob: Blob; weightKg?: number; note?: string; ts: number }

export interface Cardio {
  id: ID; date: DateKey; type: string; minutes?: number; speed?: number; incline?: number
  resistance?: number; distanceKm?: number; avgHr?: number; kcal?: number; fasted?: boolean; notes?: string; ts: number
}

export interface Recovery {
  date: DateKey
  sleepH?: number; sleepQ?: number; energy?: number; stress?: number; hunger?: number
  digestion?: number; soreness?: number; pain?: number; recovery?: number
  rhr?: number; bpSys?: number; bpDia?: number; glucose?: number; notes?: string
}

export type SuppSlot = 'morning' | 'noon' | 'preworkout' | 'postworkout' | 'evening' | 'night'
export interface Supplement { id: ID; name: string; amount?: string; slot: SuppSlot; time?: string; frequency?: string; notes?: string; active: boolean; order: number }

export interface Task { id: ID; title: string; daily: boolean; date?: DateKey; active: boolean; order: number }

export interface CheckIn {
  id: ID
  date: DateKey
  fields: CheckInFields
  photoIds: ID[]
  coachFeedback?: string
  /** the coach's reply arrived and was not opened yet */
  coachReplyNew?: boolean
  coachChanges?: string
  status: 'draft' | 'sent'
  /** weekly (default) or a short daily check-in in the same format */
  kind?: 'weekly' | 'daily'
  /** he = Hebrew + kg; en = original English/lbs (older check-ins have none = en) */
  format?: 'he' | 'en'
  createdAt: number
  updatedAt: number
}
export interface CheckInFields {
  checkInDate: string
  lastWeekLbs: string
  thisWeekLbs: string
  glucose: string
  bp: string
  feedback: string
  training: string
  food: string
  cardio: string
  sleep: string
  energy: string
  questions: string
  stress: string
  hunger: string
  digestion: string
  extraSummary: string
}

export type PhaseName =
  | 'Recovery' | 'Off Season' | 'Mass Phase' | 'Maintenance' | 'Mini Cut' | 'Contest Prep' | 'Peak Week' | 'Show Day' | 'Post Show'
export interface Phase { id: ID; name: PhaseName; start: DateKey; end: DateKey; notes?: string }
export interface Competition {
  id: ID; name: string; date?: DateKey; location?: string; federation?: string; category?: string
  weightLimit?: string; targetWeightKg?: number; goals?: string; phases: Phase[]; result?: string; archived?: boolean; createdAt: number
}

export type EventType = 'training' | 'rest' | 'menu' | 'cardio' | 'checkin' | 'measure' | 'photos' | 'posing' | 'competition' | 'bloodwork' | 'task'
export interface CalEvent { id: ID; date: DateKey; time?: string; type: EventType; title: string; notes?: string; done?: boolean }

export type HomeWidget =
  | 'phase' | 'workout' | 'weight' | 'calories' | 'macros' | 'water' | 'steps' | 'cardio' | 'sleep' | 'tasks' | 'checkin' | 'countdown' | 'supplements' | 'kosher'

export interface Settings {
  id: 'app'
  lang: 'he' | 'en'
  exerciseNamesEnglish: boolean
  /** show exercise names in Hebrew (default on) */
  exNamesHe?: boolean
  /** coach / unlinked user: also back up my own logs to the server (off until the user turns it on) */
  cloudBackupSelf?: boolean
  unit: 'kg' | 'lbs'
  heightCm?: number
  birthYear?: number
  goals: { kcal?: number; protein?: number; carbs?: number; fat?: number; waterMl?: number; steps?: number; cardioMin?: number; sleepH?: number }
  homeWidgets: HomeWidget[]
  meatDairyWaitH: number
  shabbat: { enabled: boolean; startDay: number; startTime: string; endDay: number; endTime: string }
  checkInWeekday: number // 0 = Sunday
  coachName?: string
  defaultRestSec: number
  soundOn: boolean
  vibrateOn: boolean
  onboarded: boolean
  /** background: 'default' = built-in image (if this build has one), 'custom' = bgPhotoId, 'none' */
  bgMode: 'default' | 'custom' | 'none'
  bgPhotoId?: string
  bgStrength: number // 0-100 visibility of the photo
  /** built-in libraries already seeded (version per library) */
  seeds?: { foods?: number; exercises?: number; programs?: number; menus?: number; foodFix?: number; setKeys?: number }
  /** the plan the user picked as their own active plan (otherwise: most recently edited) */
  activeProgramId?: ID
  /** coach (full editing) or trainee (coach content read-only). undefined = coach */
  role?: 'coach' | 'trainee'
  /** cloud account (Supabase) — set after sign-in */
  /** check-in language/units: he = Hebrew + kg (default), en = English + lbs */
  checkinFormat?: 'he' | 'en'
  /** names of the four photo stations (keys are photo categories, so history stays) */
  photoStations?: Partial<Record<'front' | 'side' | 'back' | 'classic', string>>
  /** paid access period, as last confirmed by the server (trainees only) */
  access?: { ok: boolean; until?: string | null; serverNow: number; checkedAt: number }
  /** `${userId}:${termsVersion}` once the trainee finished onboarding / accepted the current terms */
  intakeDone?: string
  /** unread messages from my coach (from the last sync) */
  unreadMsgs?: number
  /** the trainee agreed to keep progress photos in their private cloud folder (seen only by them and their coach) */
  photoCloud?: boolean
  cloud?: { userId: string; email?: string; name?: string; role: 'coach' | 'trainee'; coachId?: string; coachName?: string; lastPull?: string; lastPush?: number }
  /** hashed coach code needed to leave trainee mode */
  /** legacy (old on-device coach code); cleared on the next server sign-in */
  coachCode?: string
  profile: { name?: string; avatarPhotoId?: string; goal?: string; startWeightKg?: number; targetWeightKg?: number; startDate?: DateKey }
}

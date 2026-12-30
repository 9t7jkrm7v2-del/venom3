import { db } from './db'
import { uid } from '../lib/id'
import { todayKey, weekdayOfKey, diffDays } from '../lib/dates'
import { detectPR } from '../lib/calc'
import { exerciseKey } from '../lib/exKey'
import type { Program, ProgramDay, PlanExercise, PlanSet, WorkoutSession, SetLog, SessionExercise } from './types'

export const newSet = (p: Partial<PlanSet> = {}): PlanSet => ({ type: 'working', ...p, id: uid() })
export const newExercise = (p: Partial<PlanExercise> = {}): PlanExercise => ({
  id: uid(), name: '', sets: [newSet(), newSet(), newSet()], ...p,
})
export const newDay = (name: string, isRest = false): ProgramDay => ({ id: uid(), name, isRest, exercises: [] })
export function newProgram(name: string): Program {
  const now = Date.now()
  return { id: uid(), name, days: [], weekMap: {}, createdAt: now, updatedAt: now }
}
/** deep clone with fresh ids */
export function cloneExercise(e: PlanExercise): PlanExercise {
  return { ...structuredClone(e), id: uid(), sets: e.sets.map((s) => ({ ...s, id: uid() })) }
}
export function cloneDay(d: ProgramDay, name?: string): ProgramDay {
  return { ...structuredClone(d), id: uid(), name: name ?? d.name, exercises: d.exercises.map(cloneExercise) }
}
export function cloneProgram(p: Program, name: string): Program {
  const idMap = new Map<string, string>()
  const days = p.days.map((d) => { const c = cloneDay(d); idMap.set(d.id, c.id); return c })
  const weekMap: Program['weekMap'] = {}
  for (const [k, v] of Object.entries(p.weekMap)) weekMap[+k] = v ? idMap.get(v) : undefined
  const now = Date.now()
  return { ...structuredClone(p), id: uid(), name, days, weekMap, archived: false, createdAt: now, updatedAt: now, importHash: undefined }
}
export async function saveProgram(p: Program) { await db.programs.put({ ...p, updatedAt: Date.now() }) }

/** The program in effect for a date: not archived, inside date range. Newest wins. */
export async function activeProgram(date = todayKey()): Promise<Program | undefined> {
  const [all, s] = await Promise.all([db.programs.toArray(), db.settings.get('app')])
  return pickProgram(all, s?.activeProgramId, date)
}
/** same rule, without the database (used by the calendar for many days at once) */
export function pickProgram(all: Program[], activeId: string | undefined, date: string): Program | undefined {
  const usable = all.filter((p) => !p.archived && (!p.startDate || p.startDate <= date) && (!p.endDate || p.endDate >= date))
  // a plan the user chose explicitly wins; editing or importing another plan never takes its place
  return usable.find((p) => p.id === activeId) ?? [...usable].sort((a, b) => b.updatedAt - a.updatedAt)[0]
}
export function rotationIndex(p: Program, date: string): number | undefined {
  const r = p.rotation
  if (!r?.order.length) return undefined
  const n = r.order.length
  return ((diffDays(date, r.anchor) % n) + n) % n
}
export function dayFor(p: Program | undefined, date: string): ProgramDay | undefined {
  if (!p) return undefined
  const ri = rotationIndex(p, date)
  if (ri !== undefined) return p.days.find((d) => d.id === p.rotation!.order[ri])
  const id = p.weekMap[weekdayOfKey(date)]
  return p.days.find((d) => d.id === id)
}
export function isDeload(p: Program | undefined, date: string): boolean {
  if (!p?.startDate || !p.deloadWeeks?.length) return false
  const week = Math.floor(diffDays(date, p.startDate) / 7) + 1
  return p.deloadWeeks.includes(week)
}

export async function getActiveSession(): Promise<WorkoutSession | undefined> {
  return db.sessions.where('status').equals('active').first()
}

export async function startWorkout(opts: { program?: Program; day?: ProgramDay; name?: string }): Promise<WorkoutSession> {
  const existing = await getActiveSession()
  if (existing) return existing
  const date = todayKey()
  const exercises: SessionExercise[] = (opts.day?.exercises ?? []).map((e) => ({
    ...structuredClone(e), id: uid(), planExerciseId: e.id, sets: e.sets.map((s) => ({ ...s, id: uid() })),
  }))
  const s: WorkoutSession = {
    id: uid(), date, programId: opts.program?.id, dayId: opts.day?.id, name: opts.name ?? opts.day?.name ?? 'Workout',
    startedAt: Date.now(), status: 'active', exercises, currentIndex: 0, deload: isDeload(opts.program, date),
  }
  await db.sessions.add(s)
  return s
}
export async function updateSession(id: string, patch: Partial<WorkoutSession>) { await db.sessions.update(id, patch) }

/** Save one set immediately. Returns detected PR kinds. */
export async function logSet(session: WorkoutSession, ex: SessionExercise, setIndex: number, data: Partial<SetLog>): Promise<{ log: SetLog; prs: string[] }> {
  const key = await exerciseKey(ex.name)
  const existing = await db.sets.where('sessionId').equals(session.id).filter((s) => s.sessionExerciseId === ex.id && s.setIndex === setIndex).first()
  const log: SetLog = {
    id: existing?.id ?? uid(), sessionId: session.id, date: session.date, ts: Date.now(), exerciseKey: key, exerciseName: ex.name,
    sessionExerciseId: ex.id, muscle: ex.muscle, setIndex, type: ex.sets[setIndex]?.type ?? 'working', perSide: ex.perSide,
    completed: true, ...existing, ...data,
  }
  const history = await db.sets.where('exerciseKey').equals(key).filter((s) => s.sessionId !== session.id || s.setIndex !== setIndex || s.sessionExerciseId !== ex.id).toArray()
  const prs = log.completed ? detectPR(history, log) : []
  log.isPR = prs.length > 0
  await db.sets.put(log)
  return { log, prs }
}
export async function deleteSetLog(id: string) { await db.sets.delete(id) }

/** Last finished session's sets for an exercise (excluding a given session). */
export async function previousSets(exerciseName: string, excludeSessionId?: string): Promise<SetLog[]> {
  const key = await exerciseKey(exerciseName)
  const all = await db.sets.where('exerciseKey').equals(key).filter((s) => s.sessionId !== excludeSessionId).toArray()
  if (!all.length) return []
  const lastSession = all.reduce((a, b) => (b.ts > a.ts ? b : a)).sessionId
  return all.filter((s) => s.sessionId === lastSession).sort((a, b) => a.setIndex - b.setIndex)
}

export async function finishWorkout(id: string, notes?: string) {
  await db.sessions.update(id, { status: 'done', endedAt: Date.now(), notes })
}
export async function discardWorkout(id: string) {
  await db.transaction('rw', db.sessions, db.sets, async () => {
    await db.sets.where('sessionId').equals(id).delete()
    await db.sessions.delete(id)
  })
}

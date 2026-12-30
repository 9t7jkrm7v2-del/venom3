import { db } from '../db/db'
import { normalizeExercise } from './calc'
import exSeed from '../data/exercises.seed.json'
import exExtra from '../data/exercises.extra.json'
import heExtra from '../data/exercises.he.extra.json'

/**
 * One stable key per exercise, so history and records follow the exercise and not the spelling:
 * the library's English name is the id; its Hebrew name and any spelling/case variant map to it.
 */
const STATIC = new Map<string, string>()
for (const x of [...exSeed.items, ...exExtra.items] as { name_en: string; name_he?: string }[]) {
  STATIC.set(normalizeExercise(x.name_en), normalizeExercise(x.name_en))
  if (x.name_he) STATIC.set(normalizeExercise(x.name_he), normalizeExercise(x.name_en))
}
for (const [en, he] of Object.entries(heExtra)) if (!en.startsWith('_')) STATIC.set(normalizeExercise(he as string), normalizeExercise(en))

export function exerciseKeyWith(name: string, aliases: Map<string, string>): string {
  const n = normalizeExercise(name)
  return aliases.get(n) ?? STATIC.get(n) ?? n
}
/** aliases from the user's own library (their Hebrew names) on top of the built-in ones */
export async function exerciseAliases(): Promise<Map<string, string>> {
  const m = new Map<string, string>()
  for (const x of await db.exercises.toArray()) {
    const key = normalizeExercise(x.name)
    if (x.nameHe) m.set(normalizeExercise(x.nameHe), key)
  }
  return m
}
export async function exerciseKey(name: string): Promise<string> { return exerciseKeyWith(name, await exerciseAliases()) }
export const exerciseKeySync = (name: string) => exerciseKeyWith(name, new Map())

/** one-time: put older sets logged under another spelling (e.g. the Hebrew name) under the exercise's key */
export async function rekeySets(): Promise<number> {
  const aliases = await exerciseAliases()
  let n = 0
  await db.sets.toCollection().modify((s) => { const k = exerciseKeyWith(s.exerciseName, aliases); if (k !== s.exerciseKey) { s.exerciseKey = k; n++ } })
  return n
}

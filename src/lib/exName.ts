import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { LibraryExercise } from '../db/types'
import { useSettings } from '../db/settings'
import { normalizeExercise } from './calc'
import exSeed from '../data/exercises.seed.json'
import exExtra from '../data/exercises.extra.json'
import heExtra from '../data/exercises.he.extra.json'

/**
 * Hebrew display names for exercises. The English name stays the stored key
 * (history, PRs and plans are matched by it), only what is shown changes.
 */
const STATIC = new Map<string, string>()
for (const x of [...exSeed.items, ...exExtra.items] as { name_en: string; name_he?: string }[]) if (x.name_he) STATIC.set(normalizeExercise(x.name_en), x.name_he)
for (const [en, he] of Object.entries(heExtra)) if (!en.startsWith('_')) STATIC.set(normalizeExercise(en), he as string)

export function hebrewName(name: string | undefined, user?: Map<string, string>): string | undefined {
  if (!name) return undefined
  const k = normalizeExercise(name)
  return user?.get(k) ?? STATIC.get(k)
}

/** Returns a function: English name → the name to show (Hebrew when the app is in Hebrew, unless turned off in Settings). */
export function useExName() {
  const s = useSettings()
  const on = s.lang === 'he' && s.exNamesHe !== false
  const lib = useLiveQuery(async (): Promise<LibraryExercise[]> => (on ? db.exercises.filter((x) => !!x.nameHe).toArray() : []), [on])
  return useMemo(() => {
    const user = new Map((lib ?? []).map((x) => [normalizeExercise(x.name), x.nameHe!]))
    const fn = (name: string | undefined) => (on ? hebrewName(name, user) ?? name ?? '' : name ?? '')
    /** true when the shown name is Hebrew (for dir) */
    fn.isHe = (name: string | undefined) => on && !!hebrewName(name, user)
    return fn
  }, [on, lib])
}

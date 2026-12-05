import { createContext, useContext } from 'react'

export type Lang = 'he' | 'en'
export const LangCtx = createContext<Lang>('he')
/** t(hebrew, english) — strings stay next to the UI that uses them */
export function useT() {
  const lang = useContext(LangCtx)
  const t = (he: string, en: string) => (lang === 'he' ? he : en)
  return { t, lang, dir: lang === 'he' ? 'rtl' : 'ltr' } as const
}
export const WEEKDAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
export const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const SET_TYPES: Record<string, { he: string; en: string; short: string }> = {
  warmup: { he: 'חימום', en: 'Warm-up', short: 'W' },
  working: { he: 'סט עבודה', en: 'Working', short: 'S' },
  top: { he: 'טופ סט', en: 'Top Set', short: 'T' },
  backoff: { he: 'בק-אוף', en: 'Back-off', short: 'B' },
  drop: { he: 'דרופ סט', en: 'Drop Set', short: 'D' },
  restpause: { he: 'רסט-פאוז', en: 'Rest Pause', short: 'RP' },
  superset: { he: 'סופרסט', en: 'Superset', short: 'SS' },
  myo: { he: 'מיו רפס', en: 'Myo Reps', short: 'M' },
  failure: { he: 'עד כשל', en: 'Failure', short: 'F' },
}
export const MUSCLES: { key: string; he: string; en: string }[] = [
  { key: 'chest', he: 'חזה', en: 'Chest' }, { key: 'back', he: 'גב', en: 'Back' }, { key: 'shoulders', he: 'כתפיים', en: 'Shoulders' },
  { key: 'biceps', he: 'יד קדמית', en: 'Biceps' }, { key: 'triceps', he: 'יד אחורית', en: 'Triceps' }, { key: 'forearms', he: 'אמות', en: 'Forearms' },
  { key: 'quads', he: 'ארבע ראשי', en: 'Quads' }, { key: 'hamstrings', he: 'המסטרינג', en: 'Hamstrings' }, { key: 'glutes', he: 'ישבן', en: 'Glutes' },
  { key: 'calves', he: 'שוקיים', en: 'Calves' }, { key: 'abs', he: 'בטן', en: 'Abs' }, { key: 'traps', he: 'טרפזים', en: 'Traps' }, { key: 'lower_back', he: 'גב תחתון', en: 'Lower back' }, { key: 'adductors', he: 'מקרבים', en: 'Adductors' }, { key: 'other', he: 'אחר', en: 'Other' },
]
export const muscleLabel = (k: string | undefined, lang: Lang) => {
  if (!k) return lang === 'he' ? 'לא הוגדר' : 'Unassigned'
  const m = MUSCLES.find((x) => x.key === k)
  return m ? m[lang] : k
}
export const PHASES = ['Recovery', 'Off Season', 'Mass Phase', 'Maintenance', 'Mini Cut', 'Contest Prep', 'Peak Week', 'Show Day', 'Post Show'] as const

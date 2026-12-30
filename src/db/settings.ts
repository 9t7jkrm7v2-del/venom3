import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'
import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  id: 'app',
  lang: 'he',
  exerciseNamesEnglish: true,
  unit: 'kg',
  goals: {},
  homeWidgets: ['phase', 'workout', 'weight', 'calories', 'macros', 'water', 'steps', 'cardio', 'sleep', 'tasks', 'checkin', 'countdown', 'supplements', 'kosher'],
  meatDairyWaitH: 6,
  shabbat: { enabled: true, startDay: 5, startTime: '16:00', endDay: 6, endTime: '18:00' },
  checkInWeekday: 0,
  defaultRestSec: 120,
  soundOn: true,
  vibrateOn: true,
  onboarded: false,
  bgMode: 'default',
  bgStrength: 45,
  profile: {},
}

export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get('app')
  return { ...DEFAULT_SETTINGS, ...s, goals: { ...DEFAULT_SETTINGS.goals, ...s?.goals }, shabbat: { ...DEFAULT_SETTINGS.shabbat, ...s?.shabbat }, profile: { ...s?.profile } }
}
/** read-modify-write in one transaction, so two saves at the same moment (sync + seeding) can't undo each other */
export async function saveSettings(patch: Partial<Settings>) {
  await db.transaction('rw', db.settings, async () => {
    const cur = await getSettings()
    await db.settings.put({ ...cur, ...patch, id: 'app' })
  })
}
export function useSettings(): Settings {
  const s = useLiveQuery(() => getSettings(), [])
  return s ?? DEFAULT_SETTINGS
}

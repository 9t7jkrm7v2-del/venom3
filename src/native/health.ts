import { registerPlugin } from '@capacitor/core'
import { boundUser, db } from '../db/db'
import { patchDay } from '../db/nutrition'
import { TZ, addDays, todayKey } from '../lib/dates'

/** Our own small Swift plugin (ios/App/App/HealthStepsPlugin.swift). It only reads the daily step count. */
interface HealthStepsPlugin {
  isAvailable(): Promise<{ available: boolean }>
  requestAccess(): Promise<void>
  dailySteps(o: { days: number; timeZone: string }): Promise<{ days: { date: string; steps: number }[] }>
}
const HealthSteps = registerPlugin<HealthStepsPlugin>('HealthSteps')

// Opt-in per account on this phone, so another person signing in here does not get these steps by accident.
const key = () => `venom.health.on.${boundUser() ?? 'local'}`
export const healthOn = () => localStorage.getItem(key()) === '1'

export async function connectHealth(): Promise<number> {
  const { available } = await HealthSteps.isAvailable()
  if (!available) throw new Error('unavailable')
  await HealthSteps.requestAccess()
  localStorage.setItem(key(), '1')
  return pullSteps()
}
export function disconnectHealth() { localStorage.removeItem(key()) }

/** Copy the last two weeks of steps into the diary. Returns how many days have steps in Apple Health. */
export async function pullSteps(): Promise<number> {
  if (!healthOn()) return 0
  const { days } = await HealthSteps.dailySteps({ days: 14, timeZone: TZ })
  return saveSteps(days)
}

export async function saveSteps(days: { date: string; steps: number }[]): Promise<number> {
  const from = addDays(todayKey(), -14)
  const real = days.filter((d) => d.steps > 0 && d.date >= from)
  for (const d of real) {
    const steps = Math.round(d.steps)
    // write only real changes, otherwise every launch would re-send two weeks to the server
    if ((await db.days.get(d.date))?.steps !== steps) await patchDay(d.date, { steps })
  }
  return real.length
}

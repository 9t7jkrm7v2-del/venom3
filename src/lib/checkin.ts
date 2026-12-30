import type { CheckInFields, Settings } from '../db/types'
import { loadPeriod, summarize } from './analytics'
import { addDays } from './dates'
import { kgToLb, mean, round, isNum } from './calc'
import { db } from '../db/db'

export const CHECKIN_LABELS: [keyof CheckInFields, string][] = [
  ['checkInDate', 'Check-in Date'], ['lastWeekLbs', "Last Week's Weight (lbs)"], ['thisWeekLbs', "This Week's Weight (lbs)"],
  ['glucose', 'Fasting Blood Glucose'], ['bp', 'Fasting Blood Pressure'], ['feedback', 'Feedback'], ['training', "How's training?"],
  ['food', 'Any alterations to food?'], ['cardio', 'Cardio done?'], ['sleep', 'Sleep quality?'], ['energy', 'Physical Energy?'],
  ['questions', 'Any questions or concerns?'], ['stress', 'Stress (1–10)'], ['hunger', 'Hunger (1–10)'], ['digestion', 'Digestion (1–10)'],
]

export type CheckInKind = 'weekly' | 'daily'
/** same format, worded for one day */
export function checkInLabels(kind: CheckInKind = 'weekly'): [keyof CheckInFields, string][] {
  if (kind === 'weekly') return CHECKIN_LABELS
  const daily: Partial<Record<keyof CheckInFields, string>> = { lastWeekLbs: "Yesterday's Weight (lbs)", thisWeekLbs: "Today's Weight (lbs)" }
  return CHECKIN_LABELS.map(([k, l]) => [k, daily[k] ?? l])
}

const f = (v: number | undefined, d = 1) => (isNum(v) ? String(round(v, d)) : '')

/** Pre-fill from what was actually logged in the 7 days ending on `date`. Empty when nothing was logged. */
export async function prefillCheckIn(date: string, s: Settings, kind: CheckInKind = 'weekly'): Promise<CheckInFields> {
  if (kind === 'daily') return prefillDaily(date, s)
  const cur = await loadPeriod({ from: addDays(date, -6), to: date })
  const prevW = await db.weights.where('date').between(addDays(date, -13), addDays(date, -7), true, true).toArray()
  const prevCheckin = (await db.checkins.where('date').below(date).sortBy('date')).at(-1)
  const a = summarize(cur, s)
  const thisAvg = mean(cur.weights.map((w) => w.kg))
  const lastAvg = mean(prevW.map((w) => w.kg))
  const rec = [...cur.recovery].sort((x, y) => x.date.localeCompare(y.date))
  const glucose = rec.filter((r) => isNum(r.glucose)).at(-1)
  const bp = rec.filter((r) => isNum(r.bpSys) && isNum(r.bpDia)).at(-1)
  const done = cur.sessions.filter((x) => x.status === 'done')
  const sleepQ = mean(cur.recovery.map((r) => r.sleepQ))
  return {
    checkInDate: date,
    lastWeekLbs: prevCheckin?.fields.thisWeekLbs || f(isNum(lastAvg) ? kgToLb(lastAvg) : undefined),
    thisWeekLbs: f(isNum(thisAvg) ? kgToLb(thisAvg) : undefined),
    glucose: glucose ? `${glucose.glucose} mg/dL (${glucose.date})` : '',
    bp: bp ? `${bp.bpSys}/${bp.bpDia} (${bp.date})` : '',
    feedback: '',
    training: done.length ? `${done.length}${a.scheduled ? `/${a.scheduled}` : ''} sessions completed (${done.map((x) => x.name).join(', ')}). ${a.workSets} working sets${a.prs ? `, ${a.prs} PRs` : ''}.` : '',
    food: a.loggedFoodDays ? `Logged ${a.loggedFoodDays}/7 days. Avg ${f(a.avgKcal, 0)} kcal · P ${f(a.avgP, 0)}g · C ${f(a.avgC, 0)}g · F ${f(a.avgF, 0)}g.` : '',
    cardio: a.cardioSessions ? `${a.cardioSessions} sessions, ${f(a.cardioMin, 0)} min total${isNum(a.avgSteps) ? `, avg ${f(a.avgSteps, 0)} steps/day` : ''}.` : isNum(a.avgSteps) ? `Avg ${f(a.avgSteps, 0)} steps/day.` : '',
    sleep: isNum(a.avgSleep) ? `Avg ${f(a.avgSleep)}h${isNum(sleepQ) ? `, quality ${f(sleepQ)}/10` : ''}.` : '',
    energy: isNum(a.avgEnergy) ? `${f(a.avgEnergy)}/10 avg` : '',
    questions: '',
    stress: f(a.avgStress, 0), hunger: f(a.avgHunger, 0), digestion: f(a.avgDigestion, 0),
    extraSummary: isNum(thisAvg) ? `Weekly average weight: ${f(kgToLb(thisAvg))} lbs (${f(thisAvg)} kg) from ${cur.weights.length} weigh-ins.` : '',
  }
}

/** Daily version: today only, compared with yesterday. */
async function prefillDaily(date: string, s: Settings): Promise<CheckInFields> {
  const cur = await loadPeriod({ from: date, to: date })
  const a = summarize(cur, s)
  const today = cur.weights.at(-1)?.kg
  const yest = (await db.weights.where('date').equals(addDays(date, -1)).toArray()).at(-1)?.kg
  const rec = cur.recovery.at(-1)
  const done = cur.sessions.filter((x) => x.status === 'done')
  return {
    checkInDate: date,
    lastWeekLbs: f(isNum(yest) ? kgToLb(yest) : undefined),
    thisWeekLbs: f(isNum(today) ? kgToLb(today) : undefined),
    glucose: isNum(rec?.glucose) ? `${rec!.glucose} mg/dL` : '',
    bp: rec && isNum(rec.bpSys) && isNum(rec.bpDia) ? `${rec.bpSys}/${rec.bpDia}` : '',
    feedback: '',
    training: done.length ? `${done.map((x) => x.name).join(', ')}. ${a.workSets} working sets${a.prs ? `, ${a.prs} PRs` : ''}.` : '',
    food: a.loggedFoodDays ? `${f(a.avgKcal, 0)} kcal · P ${f(a.avgP, 0)}g · C ${f(a.avgC, 0)}g · F ${f(a.avgF, 0)}g.` : '',
    cardio: a.cardioSessions ? `${f(a.cardioMin, 0)} min${isNum(a.avgSteps) ? `, ${f(a.avgSteps, 0)} steps` : ''}.` : isNum(a.avgSteps) ? `${f(a.avgSteps, 0)} steps.` : '',
    sleep: isNum(rec?.sleepH) ? `${f(rec!.sleepH)}h${isNum(rec!.sleepQ) ? `, quality ${f(rec!.sleepQ)}/10` : ''}.` : '',
    energy: isNum(rec?.energy) ? `${f(rec!.energy)}/10` : '',
    questions: '',
    stress: f(rec?.stress, 0), hunger: f(rec?.hunger, 0), digestion: f(rec?.digestion, 0),
    extraSummary: isNum(today) ? `Weight: ${f(kgToLb(today))} lbs (${f(today)} kg).` : '',
  }
}

export function checkInText(fields: CheckInFields, kind: CheckInKind = 'weekly'): string {
  const lines = checkInLabels(kind).map(([k, l]) => `${l}: ${fields[k] || '-'}`)
  if (fields.extraSummary) lines.push('', fields.extraSummary)
  return lines.join('\n')
}

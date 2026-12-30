import type { CheckInFields, Settings } from '../db/types'
import { loadPeriod, summarize } from './analytics'
import { addDays } from './dates'
import { kgToLb, mean, round, isNum } from './calc'
import { db } from '../db/db'

export type CheckInKind = 'weekly' | 'daily'
/** he = Hebrew + kg (default, for trainees). en = the original English/lbs format (for a coach abroad). */
export type CheckInFormat = 'he' | 'en'
// field keys are historical: lastWeekLbs / thisWeekLbs hold kg in the Hebrew format

export const CHECKIN_LABELS: [keyof CheckInFields, string][] = [
  ['checkInDate', 'Check-in Date'], ['lastWeekLbs', "Last Week's Weight (lbs)"], ['thisWeekLbs', "This Week's Weight (lbs)"],
  ['glucose', 'Fasting Blood Glucose'], ['bp', 'Fasting Blood Pressure'], ['feedback', 'Feedback'], ['training', "How's training?"],
  ['food', 'Any alterations to food?'], ['cardio', 'Cardio done?'], ['sleep', 'Sleep quality?'], ['energy', 'Physical Energy?'],
  ['questions', 'Any questions or concerns?'], ['stress', 'Stress (1–10)'], ['hunger', 'Hunger (1–10)'], ['digestion', 'Digestion (1–10)'],
]
const HE: Record<keyof CheckInFields, string> = {
  checkInDate: 'תאריך', lastWeekLbs: 'משקל שבוע שעבר (ק״ג, ממוצע)', thisWeekLbs: 'משקל השבוע (ק״ג, ממוצע)',
  glucose: 'סוכר בצום', bp: 'לחץ דם בצום', feedback: 'איך היה השבוע? (פידבק כללי)', training: 'איך היו האימונים?',
  food: 'שינויים באוכל?', cardio: 'אירובי וצעדים', sleep: 'איכות השינה', energy: 'אנרגיה',
  questions: 'שאלות או התלבטויות', stress: 'סטרס (1–10)', hunger: 'רעב (1–10)', digestion: 'עיכול (1–10)', extraSummary: 'סיכום',
}
/** must be filled before sending */
export const REQUIRED: (keyof CheckInFields)[] = ['thisWeekLbs', 'training', 'sleep', 'energy', 'hunger', 'digestion']

export function checkInLabels(kind: CheckInKind = 'weekly', format: CheckInFormat = 'en'): [keyof CheckInFields, string][] {
  if (format === 'he') {
    const daily: Partial<Record<keyof CheckInFields, string>> = { lastWeekLbs: 'משקל אתמול (ק״ג)', thisWeekLbs: 'משקל היום (ק״ג)', feedback: 'איך היה היום?' }
    return CHECKIN_LABELS.map(([k]) => [k, (kind === 'daily' && daily[k]) || HE[k]])
  }
  if (kind === 'weekly') return CHECKIN_LABELS
  const daily: Partial<Record<keyof CheckInFields, string>> = { lastWeekLbs: "Yesterday's Weight (lbs)", thisWeekLbs: "Today's Weight (lbs)" }
  return CHECKIN_LABELS.map(([k, l]) => [k, daily[k] ?? l])
}
export const missingFields = (f: CheckInFields) => REQUIRED.filter((k) => !String(f[k] ?? '').trim())

const f = (v: number | undefined, d = 1) => (isNum(v) ? String(round(v, d)) : '')
const wt = (kg: number | undefined, fmt: CheckInFormat) => f(isNum(kg) ? (fmt === 'he' ? kg : kgToLb(kg)) : undefined)

/** Pre-fill from what was actually logged (7 days ending on `date`, or that day only). Empty when nothing was logged. */
export async function prefillCheckIn(date: string, s: Settings, kind: CheckInKind = 'weekly', format: CheckInFormat = s.checkinFormat ?? 'he'): Promise<CheckInFields> {
  const he = format === 'he'
  const daily = kind === 'daily'
  const cur = await loadPeriod({ from: daily ? date : addDays(date, -6), to: date })
  const a = summarize(cur, s)
  const rec = [...cur.recovery].sort((x, y) => x.date.localeCompare(y.date))
  const glucose = rec.filter((r) => isNum(r.glucose)).at(-1)
  const bp = rec.filter((r) => isNum(r.bpSys) && isNum(r.bpDia)).at(-1)
  const done = cur.sessions.filter((x) => x.status === 'done')
  const last = rec.at(-1)
  let thisKg: number | undefined, prevKg: number | undefined
  if (daily) {
    thisKg = cur.weights.at(-1)?.kg
    prevKg = (await db.weights.where('date').equals(addDays(date, -1)).toArray()).at(-1)?.kg
  } else {
    thisKg = mean(cur.weights.map((w) => w.kg))
    prevKg = mean((await db.weights.where('date').between(addDays(date, -13), addDays(date, -7), true, true).toArray()).map((w) => w.kg))
  }
  const prevCheckin = daily ? undefined : (await db.checkins.where('date').below(date).sortBy('date')).filter((c) => c.kind !== 'daily' && (c.format ?? 'en') === format).at(-1)
  const sleepQ = daily ? last?.sleepQ : mean(cur.recovery.map((r) => r.sleepQ))
  const sleepH = daily ? last?.sleepH : a.avgSleep
  const energy = daily ? last?.energy : a.avgEnergy
  const days = daily ? '' : he ? ` (${a.loggedFoodDays}/7 ימים מתועדים)` : ''
  return {
    checkInDate: date,
    lastWeekLbs: prevCheckin?.fields.thisWeekLbs || wt(prevKg, format),
    thisWeekLbs: wt(thisKg, format),
    glucose: glucose ? `${glucose.glucose} mg/dL${daily ? '' : ` (${glucose.date})`}` : '',
    bp: bp ? `${bp.bpSys}/${bp.bpDia}${daily ? '' : ` (${bp.date})`}` : '',
    feedback: '',
    training: done.length
      ? he ? `${done.length}${!daily && a.scheduled ? `/${a.scheduled}` : ''} אימונים (${done.map((x) => x.name).join(', ')}). ${a.workSets} סטים${a.prs ? `, ${a.prs} שיאים` : ''}.`
        : `${done.length}${a.scheduled ? `/${a.scheduled}` : ''} sessions completed (${done.map((x) => x.name).join(', ')}). ${a.workSets} working sets${a.prs ? `, ${a.prs} PRs` : ''}.`
      : '',
    food: a.loggedFoodDays
      ? he ? `ממוצע ${f(a.avgKcal, 0)} קלוריות · חלבון ${f(a.avgP, 0)} · פחמימה ${f(a.avgC, 0)} · שומן ${f(a.avgF, 0)} ג׳${days}.`
        : `Logged ${a.loggedFoodDays}/7 days. Avg ${f(a.avgKcal, 0)} kcal · P ${f(a.avgP, 0)}g · C ${f(a.avgC, 0)}g · F ${f(a.avgF, 0)}g.`
      : '',
    cardio: a.cardioSessions
      ? he ? `${a.cardioSessions} אירובי, ${f(a.cardioMin, 0)} דק׳${isNum(a.avgSteps) ? `, ממוצע ${f(a.avgSteps, 0)} צעדים` : ''}.` : `${a.cardioSessions} sessions, ${f(a.cardioMin, 0)} min total${isNum(a.avgSteps) ? `, avg ${f(a.avgSteps, 0)} steps/day` : ''}.`
      : isNum(a.avgSteps) ? (he ? `ממוצע ${f(a.avgSteps, 0)} צעדים ביום.` : `Avg ${f(a.avgSteps, 0)} steps/day.`) : '',
    sleep: isNum(sleepH) ? (he ? `${f(sleepH)} שעות${isNum(sleepQ) ? `, איכות ${f(sleepQ)}/10` : ''}.` : `Avg ${f(sleepH)}h${isNum(sleepQ) ? `, quality ${f(sleepQ)}/10` : ''}.`) : '',
    energy: isNum(energy) ? `${f(energy)}/10` : '',
    questions: '',
    stress: f(daily ? last?.stress : a.avgStress, 0), hunger: f(daily ? last?.hunger : a.avgHunger, 0), digestion: f(daily ? last?.digestion : a.avgDigestion, 0),
    extraSummary: isNum(thisKg) ? (he ? `${daily ? 'משקל' : 'ממוצע משקל שבועי'}: ${f(thisKg)} ק״ג${daily ? '' : ` מ-${cur.weights.length} שקילות`}.` : `${daily ? 'Weight' : 'Weekly average weight'}: ${f(kgToLb(thisKg))} lbs (${f(thisKg)} kg)${daily ? '' : ` from ${cur.weights.length} weigh-ins`}.`) : '',
  }
}

export function checkInText(fields: CheckInFields, kind: CheckInKind = 'weekly', format: CheckInFormat = 'en'): string {
  const lines = checkInLabels(kind, format).map(([k, l]) => `${l}: ${fields[k] || '-'}`)
  if (fields.extraSummary) lines.push('', fields.extraSummary)
  return lines.join('\n')
}

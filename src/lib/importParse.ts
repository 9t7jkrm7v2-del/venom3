import type { Program, ProgramDay, PlanExercise, MealPlan, PlanMeal, FoodItem, SetType } from '../db/types'
import { uid } from './id'

/**
 * Coach program / menu parsers. Rules:
 *  - Exercise and food names are kept EXACTLY as written (only trimmed).
 *  - Nothing is invented: unknown values stay empty; nutrition values are never guessed.
 *  - Lines that can't be understood are returned in `unparsed` so you can fix them in the preview.
 */
export type Cell = string | number | boolean | Date | null | undefined
export interface ParsedProgram { program: Program; unparsed: string[] }
export interface ParsedMenu { plan: MealPlan; unparsed: string[] }

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
export function simpleHash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

// ---------- CSV ----------
export function parseCSV(text: string): string[][] {
  const delim = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : text.includes('\t') && !text.includes(',') ? '\t' : ','
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') q = false; else cur += c }
    else if (c === '"') q = true
    else if (c === delim) { row.push(cur); cur = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = '' }
    else cur += c
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}
export function toCSV(rows: (string | number | undefined | null)[][]): string {
  return rows.map((r) => r.map((c) => { const s = c === undefined || c === null ? '' : String(c); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(',')).join('\n')
}

// ---------- program ----------
const COLS: Record<string, RegExp> = {
  day: /^(day|יום|workout|אימון|session)/i, exercise: /^(exercise|תרגיל|movement|name|שם)/i, sets: /^(sets?|סטים|סטים?)$/i,
  reps: /^(reps?|חזרות|rep range)/i, rest: /^(rest|מנוחה)/i, rir: /^rir/i, rpe: /^rpe/i, tempo: /^(tempo|קצב)/i,
  notes: /^(notes?|הערות|cues?|instructions?)/i, weight: /^(weight|load|משקל|kg)/i, muscle: /^(muscle|שריר|body ?part)/i,
}
function headerMap(header: Cell[]): Record<string, number> | undefined {
  const m: Record<string, number> = {}
  header.forEach((h, i) => { const s = clean(String(h ?? '')); for (const [k, re] of Object.entries(COLS)) if (m[k] === undefined && re.test(s)) m[k] = i })
  return m.exercise !== undefined ? m : undefined
}
function makeSets(n: number | undefined, reps: string | undefined, weight?: number) {
  const count = n && n > 0 && n < 20 ? n : 1
  return Array.from({ length: count }, () => ({ id: uid(), type: 'working' as SetType, reps: reps || undefined, weight }))
}
const num = (c: Cell) => { const n = typeof c === 'number' ? c : parseFloat(String(c ?? '').replace(',', '.')); return Number.isFinite(n) ? n : undefined }
const str = (c: Cell) => { const s = clean(String(c ?? '')); return s || undefined }

export function programFromRows(rows: Cell[][], name: string): ParsedProgram {
  const hi = rows.findIndex((r) => headerMap(r))
  if (hi < 0) return programFromText(rows.map((r) => r.filter((c) => c !== null && c !== undefined && String(c).trim() !== '').join(' ')).join('\n'), name)
  const h = headerMap(rows[hi])!
  const days: ProgramDay[] = []; const unparsed: string[] = []
  let currentDay: ProgramDay | undefined
  for (const r of rows.slice(hi + 1)) {
    const dayName = h.day !== undefined ? str(r[h.day]) : undefined
    const exName = str(r[h.exercise])
    if (dayName && (!currentDay || currentDay.name !== dayName)) { currentDay = days.find((d) => d.name === dayName) ?? { id: uid(), name: dayName, isRest: false, exercises: [] }; if (!days.includes(currentDay)) days.push(currentDay) }
    if (!exName) { if (!dayName && r.some((c) => str(c))) unparsed.push(r.map((c) => str(c) ?? '').join(' | ')); continue }
    if (!currentDay) { currentDay = { id: uid(), name: 'Day 1', isRest: false, exercises: [] }; days.push(currentDay) }
    const rest = h.rest !== undefined ? str(r[h.rest]) : undefined
    const ex: PlanExercise = {
      id: uid(), name: exName,
      sets: makeSets(h.sets !== undefined ? num(r[h.sets]) : undefined, h.reps !== undefined ? str(r[h.reps]) : undefined, h.weight !== undefined ? num(r[h.weight]) : undefined),
      restSec: rest ? parseRest(rest) : undefined, rir: h.rir !== undefined ? str(r[h.rir]) : undefined, rpe: h.rpe !== undefined ? str(r[h.rpe]) : undefined,
      tempo: h.tempo !== undefined ? str(r[h.tempo]) : undefined, coachNotes: h.notes !== undefined ? str(r[h.notes]) : undefined,
      muscle: h.muscle !== undefined ? str(r[h.muscle])?.toLowerCase() : undefined,
    }
    currentDay.exercises.push(ex)
  }
  return { program: wrap(name, days), unparsed }
}

/** "90", "90s", "2 min", "1:30" → seconds */
export function parseRest(s: string): number | undefined {
  const mmss = s.match(/(\d+):(\d{2})/); if (mmss) return +mmss[1] * 60 + +mmss[2]
  const m = s.match(/(\d+(?:\.\d+)?)\s*(m|min|דק)/i); if (m) return Math.round(parseFloat(m[1]) * 60)
  const sec = s.match(/(\d+)/); return sec ? +sec[1] : undefined
}

// "Incline DB Press 3x8-10", "Incline DB Press - 3 sets x 8-12 reps", "1. Leg Press: 4 x 10-12 (rest 2 min)"
const EX_RE = /^(?:\d+[.)]\s*|[A-Z]\d?[.)]\s*)?(.+?)\s*(?:[-–:|,]\s*)?(\d{1,2})\s*(?:sets?|סטים)?\s*[x×*]\s*(\d{1,3}(?:\s*[-–]\s*\d{1,3})?|amrap|failure|כשל)\s*(?:reps?|חזרות)?(.*)$/i
const EX_RE2 = /^(?:\d+[.)]\s*)?(.+?)\s*[-–:|,]?\s*(\d{1,2})\s*(?:sets?|סטים)\s*(?:of|של)?\s*(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s*(?:reps?|חזרות)?(.*)$/i
const DAY_RE = /^(?:day\s*\d+|יום\s*\S+|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*day|ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת|push|pull|legs?|upper|lower|chest|back|shoulders|arms|rest|רגליים|גב|חזה|כתפיים|ידיים|מנוחה)\b/i

export function programFromText(text: string, name: string): ParsedProgram {
  const days: ProgramDay[] = []; const unparsed: string[] = []
  let day: ProgramDay | undefined; let last: PlanExercise | undefined
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw)
    if (!line) continue
    const m = line.match(EX_RE) ?? line.match(EX_RE2)
    if (m && m[1].length > 1) {
      if (!day) { day = { id: uid(), name: 'Day 1', isRest: false, exercises: [] }; days.push(day) }
      const tail = clean(m[4] ?? '')
      const rest = tail.match(/rest[:\s]*([\d:.]+\s*(?:s|sec|m|min)?)/i) ?? tail.match(/מנוחה[:\s]*([\d:.]+\s*(?:שנ|דק)?\S*)/)
      const rir = tail.match(/RIR\s*[:=]?\s*([\d-–]+)/i), rpe = tail.match(/RPE\s*[:=]?\s*([\d.-–]+)/i), tempo = tail.match(/tempo\s*[:=]?\s*([\dxX-]+)/i)
      last = { id: uid(), name: clean(m[1].replace(/[-–:|,]+$/, '')), sets: makeSets(+m[2], clean(m[3])), restSec: rest ? parseRest(rest[1]) : undefined, rir: rir?.[1], rpe: rpe?.[1], tempo: tempo?.[1], coachNotes: tail.replace(/^[-–(),\s]+|[)\s]+$/g, '') || undefined }
      day.exercises.push(last)
    } else if ((DAY_RE.test(line) || /:$/.test(line) || /^[A-Z\s&/]{3,30}$/.test(line)) && line.length <= 40) {
      const isRest = /^(rest|off|מנוחה)/i.test(line)
      day = { id: uid(), name: line.replace(/:$/, ''), isRest, exercises: [] }; days.push(day); last = undefined
    } else if (last && /^[-*•>]|^(note|cue|הערה)/i.test(line)) {
      last.coachNotes = [last.coachNotes, line.replace(/^[-*•>]\s*/, '')].filter(Boolean).join('\n')
    } else unparsed.push(line)
  }
  return { program: wrap(name, days.filter((d) => d.exercises.length || d.isRest)), unparsed }
}
function wrap(name: string, days: ProgramDay[]): Program {
  const now = Date.now()
  const p: Program = { id: uid(), name, days, weekMap: {}, createdAt: now, updatedAt: now }
  p.importHash = simpleHash(JSON.stringify(days.map((d) => [d.name, d.exercises.map((e) => [e.name, e.sets.length, e.sets[0]?.reps])])))
  return p
}

// ---------- menu ----------
const MCOLS: Record<string, RegExp> = {
  meal: /^(meal|ארוחה|time)/i, food: /^(food|item|מזון|מאכל|name|שם)/i, grams: /^(grams?|g|amount|qty|quantity|כמות|גרם)/i,
  kcal: /^(kcal|cal|calories|קלוריות|energy)/i, protein: /^(protein|p|חלבון)$/i, carbs: /^(carbs?|c|carbohydrates?|פחמימות?)$/i, fat: /^(fats?|f|שומן)$/i,
}
export function menuFromRows(rows: Cell[][], name: string): ParsedMenu {
  const hi = rows.findIndex((r) => { const s = r.map((c) => clean(String(c ?? ''))); return s.some((x) => MCOLS.food.test(x)) })
  if (hi < 0) return menuFromText(rows.map((r) => r.filter((c) => str(c)).join(' ')).join('\n'), name)
  const h: Record<string, number> = {}
  rows[hi].forEach((c, i) => { const s = clean(String(c ?? '')); for (const [k, re] of Object.entries(MCOLS)) if (h[k] === undefined && re.test(s)) h[k] = i })
  const meals: PlanMeal[] = []; const unparsed: string[] = []; let meal: PlanMeal | undefined
  for (const r of rows.slice(hi + 1)) {
    const mn = h.meal !== undefined ? str(r[h.meal]) : undefined
    if (mn && meal?.name !== mn) { meal = meals.find((m) => m.name === mn) ?? { id: uid(), name: mn, items: [] }; if (!meals.includes(meal)) meals.push(meal) }
    const fn = str(r[h.food])
    if (!fn) { if (!mn && r.some((c) => str(c))) unparsed.push(r.map((c) => str(c) ?? '').join(' | ')); continue }
    if (!meal) { meal = { id: uid(), name: 'Meal 1', items: [] }; meals.push(meal) }
    const it: FoodItem = { id: uid(), name: fn }
    if (h.grams !== undefined) it.grams = num(r[h.grams])
    for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const) if (h[k] !== undefined) it[k] = num(r[h[k]])
    meal.items.push(it)
  }
  return { plan: wrapMenu(name, meals), unparsed }
}
const MEAL_RE = /^(meal\s*\d+|ארוחה\s*\S*|breakfast|lunch|dinner|snack|pre[- ]?workout|post[- ]?workout|בוקר|צהריים|ערב|לילה|נשנוש|לפני אימון|אחרי אימון)/i
export function menuFromText(text: string, name: string): ParsedMenu {
  const meals: PlanMeal[] = []; const unparsed: string[] = []; let meal: PlanMeal | undefined
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw).replace(/^[-*•]\s*/, '')
    if (!line) continue
    if (MEAL_RE.test(line) && line.length <= 40 && !/\d+\s*(g|gr|גרם)\b/i.test(line)) { meal = { id: uid(), name: line.replace(/:$/, ''), items: [] }; meals.push(meal); continue }
    const a = line.match(/^(\d+(?:\.\d+)?)\s*(?:g|gr|grams?|גרם|ג['׳]?)\s+(?:of\s+)?(.+)$/i)
    const b = line.match(/^(.+?)\s*[-–:]?\s*(\d+(?:\.\d+)?)\s*(?:g|gr|grams?|גרם|ג['׳]?)\b(.*)$/i)
    const u = line.match(/^(\d+(?:\.\d+)?)\s*(?:x\s*)?(.+)$/i)
    let it: FoodItem | undefined
    if (a) it = { id: uid(), name: clean(a[2]), grams: +a[1] }
    else if (b) it = { id: uid(), name: clean(b[1]), grams: +b[2] }
    else if (u && meal) it = { id: uid(), name: clean(u[2]), servings: +u[1] }
    else if (meal && line.length <= 60) it = { id: uid(), name: line }
    if (it) { if (!meal) { meal = { id: uid(), name: 'Meal 1', items: [] }; meals.push(meal) } meal.items.push(it) }
    else unparsed.push(line)
  }
  return { plan: wrapMenu(name, meals), unparsed }
}
function wrapMenu(name: string, meals: PlanMeal[]): MealPlan {
  const p: MealPlan = { id: uid(), name, type: 'custom', meals, createdAt: Date.now() }
  p.importHash = simpleHash(JSON.stringify(meals.map((m) => [m.name, m.items.map((i) => [i.name, i.grams, i.servings])])))
  return p
}

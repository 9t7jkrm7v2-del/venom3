// All "day" logic is in Israel time (Asia/Jerusalem), regardless of device timezone.
export const TZ = 'Asia/Jerusalem'

const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
const wdFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' })
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function dateKey(d: Date | number = new Date()): string {
  return keyFmt.format(typeof d === 'number' ? new Date(d) : d)
}
export const todayKey = () => dateKey(new Date())
export function timeHM(d: Date | number = new Date()): string {
  return timeFmt.format(typeof d === 'number' ? new Date(d) : d)
}
/** 0 = Sunday … 6 = Saturday, in Israel time */
export function weekdayIL(d: Date | number = new Date()): number {
  return WD.indexOf(wdFmt.format(typeof d === 'number' ? new Date(d) : d))
}
/** Weekday of a date key (calendar arithmetic, tz-independent). */
export function weekdayOfKey(k: string): number {
  return keyToUTC(k).getUTCDay()
}
export function keyToUTC(k: string): Date {
  const [y, m, d] = k.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
export function addDays(k: string, n: number): string {
  const d = keyToUTC(k)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function diffDays(a: string, b: string): number {
  return Math.round((keyToUTC(a).getTime() - keyToUTC(b).getTime()) / 86400000)
}
export function rangeKeys(from: string, to: string): string[] {
  const out: string[] = []
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k)
  return out
}
/** Sunday-based week start (Israeli week). */
export function weekStart(k: string): string {
  return addDays(k, -weekdayOfKey(k))
}
export function monthStart(k: string): string { return k.slice(0, 8) + '01' }
export function monthEnd(k: string): string {
  const d = keyToUTC(monthStart(k)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0)
  return d.toISOString().slice(0, 10)
}
export function formatKey(k: string, lang: 'he' | 'en', opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }): string {
  return new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', { ...opts, timeZone: 'UTC' }).format(keyToUTC(k))
}
export function shortDate(k: string): string { return `${k.slice(8, 10)}.${k.slice(5, 7)}` }
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
/** Minutes since midnight of an "HH:mm" string */
export function hmToMin(hm: string): number { const [h, m] = hm.split(':').map(Number); return h * 60 + (m || 0) }

/** Is the given moment inside the user's configured Shabbat window (Israel time)? */
export function inShabbatWindow(
  cfg: { enabled: boolean; startDay: number; startTime: string; endDay: number; endTime: string },
  now: Date = new Date(),
): boolean {
  if (!cfg.enabled) return false
  const wd = weekdayIL(now)
  const [hh, mm] = timeHM(now).split(':').map(Number)
  const t = wd * 1440 + hh * 60 + mm
  const s = cfg.startDay * 1440 + hmToMin(cfg.startTime)
  const e = cfg.endDay * 1440 + hmToMin(cfg.endTime)
  return s <= e ? t >= s && t < e : t >= s || t < e
}

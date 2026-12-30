// Shabbat window for Jerusalem, computed from the real sunset (NOAA formula), so it is right in summer and winter.
// No notification is sent from 60 minutes before sunset on Friday until 60 minutes after sunset on Saturday
// (a safe margin around candle lighting and the end of Shabbat), nor inside the user's own Shabbat setting.
const LAT = 31.778, LON = 35.235
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI

/** sunset in UTC for the date (y, m 1-12, d) in Jerusalem */
export function sunsetUTC(y: number, m: number, d: number): Date {
  const N = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000)
  const g = (2 * Math.PI / 365) * (N - 1 + 0.5)
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g))
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g)
  const ha = deg(Math.acos(Math.cos(rad(90.833)) / (Math.cos(rad(LAT)) * Math.cos(decl)) - Math.tan(rad(LAT)) * Math.tan(decl)))
  const min = 720 - 4 * (LON - ha) - eqt
  return new Date(Date.UTC(y, m - 1, d) + min * 60000)
}

const IL = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
function partsIL(now: Date) {
  const p = Object.fromEntries(IL.formatToParts(now).map((x) => [x.type, x.value]))
  return { wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), y: +p.year, m: +p.month, d: +p.day, min: +p.hour * 60 + +p.minute }
}

export type ShabbatCfg = { enabled: boolean; startDay: number; startTime: string; endDay: number; endTime: string }

/** true while notifications must be held for Shabbat */
export function shabbatNow(now: Date = new Date(), cfg?: ShabbatCfg | null): boolean {
  const { wd, y, m, d, min } = partsIL(now)
  if (wd === 5 && now.getTime() >= sunsetUTC(y, m, d).getTime() - 60 * 60000) return true
  if (wd === 6 && now.getTime() < sunsetUTC(y, m, d).getTime() + 60 * 60000) return true
  if (cfg?.enabled) {
    const hm = (s: string) => { const [h, mm] = s.split(':').map(Number); return h * 60 + mm }
    const t = wd * 1440 + min, s = cfg.startDay * 1440 + hm(cfg.startTime), e = cfg.endDay * 1440 + hm(cfg.endTime)
    if (s <= e ? t >= s && t < e : t >= s || t < e) return true
  }
  return false
}

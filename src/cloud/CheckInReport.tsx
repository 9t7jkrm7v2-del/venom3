import { useMemo } from 'react'
import { useT } from '../lib/i18n'
import { addDays, shortDate } from '../lib/dates'
import { lbToKg, totals, round } from '../lib/calc'
import { checkInLabels } from '../lib/checkin'
import { Card, fmt, cx } from '../components/ui'
import { TrendChart } from '../components/Charts'
import type { CloudPhoto } from './photos'
import type { CheckIn, CheckInFields, FoodLog, SetLog, WorkoutSession, BodyWeight, DayMeta, Cardio } from '../db/types'

export interface TraineeData { weights: BodyWeight[]; sessions: WorkoutSession[]; sets: SetLog[]; logs: FoodLog[]; days: DayMeta[]; cardio: Cardio[]; checkins: CheckIn[] }

const firstNum = (s?: string) => { const m = String(s ?? '').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : undefined }
/** a 1–10 score from text such as "7/10", "7" or "sleep 6.5h, quality 7/10" */
export function scoreOf(s?: string): number | undefined {
  const t = String(s ?? '')
  const m = t.match(/(\d+(?:\.\d+)?)\s*\/\s*10/)
  if (m) return +m[1]
  const n = firstNum(t)
  return n !== undefined && n >= 0 && n <= 10 && /^\s*\d+(\.\d+)?\s*$/.test(t) ? n : undefined
}
/** check-in weight in kg (English format holds lbs) */
export function weightKg(c: CheckIn, key: 'thisWeekLbs' | 'lastWeekLbs' = 'thisWeekLbs'): number | undefined {
  const n = firstNum(c.fields[key]); if (n === undefined) return undefined
  return round((c.format ?? 'en') === 'en' ? lbToKg(n) : n, 1)
}
const avg = (xs: (number | undefined)[]) => { const v = xs.filter((x): x is number => typeof x === 'number' && !isNaN(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined }

/** what the trainee actually logged in the check-in's window (7 days ending on its date, or that day for a daily one) */
export function periodOf(c: CheckIn, d: TraineeData) {
  const to = c.date, from = c.kind === 'daily' ? c.date : addDays(c.date, -6)
  const inP = (x: { date: string }) => x.date >= from && x.date <= to
  const sessions = d.sessions.filter((x) => inP(x) && x.status === 'done')
  const ids = new Set(sessions.map((x) => x.id))
  const sets = d.sets.filter((x) => ids.has(x.sessionId) && x.completed && !x.skipped && x.type !== 'warmup')
  const dates = Array.from({ length: c.kind === 'daily' ? 1 : 7 }, (_, i) => addDays(to, -i))
  const food = dates.map((date) => totals(d.logs.filter((l) => l.date === date).map((l) => l.item))).filter((f) => f.kcal)
  const steps = d.days.filter((x) => inP(x) && x.steps).map((x) => x.steps!)
  const cardio = d.cardio.filter(inP)
  return {
    from, to, sessions: sessions.length, sets: sets.length, prs: sets.filter((x) => x.isPR).length,
    volume: Math.round(sets.reduce((a, x) => a + (x.weight ?? 0) * (x.reps ?? 0), 0)),
    foodDays: food.length, kcal: avg(food.map((f) => f.kcal)), protein: avg(food.map((f) => f.protein)),
    steps: avg(steps), cardioMin: cardio.reduce((a, x) => a + (x.minutes ?? 0), 0), cardioN: cardio.length,
    weighIns: d.weights.filter(inP).length,
  }
}

function Delta({ v, unit = '', d = 1, good }: { v?: number; unit?: string; d?: number; good?: 'up' | 'down' }) {
  if (v === undefined || isNaN(v)) return null
  const r = round(v, d)
  const tone = r === 0 || !good ? 'text-mute' : (r > 0) === (good === 'up') ? 'text-ok' : 'text-warn'
  return <span className={cx('text-xs num ltr inline-block', tone)}>{r > 0 ? '▲' : r < 0 ? '▼' : '•'} {r > 0 ? '+' : ''}{fmt(r, d)}{unit}</span>
}
function Tile({ label, value, unit, delta, sub }: { label: string; value?: number | string; unit?: string; delta?: React.ReactNode; sub?: string }) {
  return (
    <div className="bg-surface-2 rounded-2xl p-3 text-center">
      <div className="text-[11px] text-mute">{label}</div>
      <div className="font-black text-xl num ltr inline-block mt-0.5">{value === undefined || value === '' ? '—' : value}{unit && value !== undefined && <span className="text-xs font-normal text-mute ms-0.5">{unit}</span>}</div>
      {delta && <div>{delta}</div>}
      {sub && <div className="text-[10px] text-mute">{sub}</div>}
    </div>
  )
}
function Gauge({ label, v, prev, good }: { label: string; v?: number; prev?: number; good: 'up' | 'down' }) {
  const pct = v === undefined ? 0 : Math.max(0, Math.min(100, v * 10))
  const tone = v === undefined ? 'bg-line' : (good === 'up' ? v >= 7 : v <= 4) ? 'bg-ok' : (good === 'up' ? v >= 5 : v <= 6) ? 'bg-neon' : 'bg-warn'
  return (
    <div className="py-1.5">
      <div className="flex justify-between text-sm"><span>{label}</span><span className="num ltr inline-block"><b>{v ?? '—'}</b><span className="text-mute">/10</span> {prev !== undefined && v !== undefined && <Delta v={v - prev} d={1} good={good} />}</span></div>
      <div className="h-2 rounded-full bg-surface-2 mt-1 overflow-hidden"><div className={cx('h-full rounded-full transition-all', tone)} style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

export function CheckInReport({ c, data, photos }: { c: CheckIn; data: TraineeData; photos?: CloudPhoto[] | null }) {
  const { t } = useT()
  const fmtc = c.format ?? 'en'
  const same = useMemo(() => data.checkins.filter((x) => (x.kind ?? 'weekly') === (c.kind ?? 'weekly')).sort((a, b) => a.date.localeCompare(b.date)), [data.checkins, c.kind])
  const prev = same.filter((x) => x.date < c.date).at(-1)
  const p = periodOf(c, data), pp = prev ? periodOf(prev, data) : undefined
  const kg = weightKg(c), lastKg = weightKg(c, 'lastWeekLbs') ?? (prev && weightKg(prev))
  const first = same.find((x) => weightKg(x) !== undefined)
  const S = (k: keyof CheckInFields, x?: CheckIn) => scoreOf(x?.fields[k])
  const scores: [keyof CheckInFields, string, 'up' | 'down'][] = [['sleep', t('שינה', 'Sleep'), 'up'], ['energy', t('אנרגיה', 'Energy'), 'up'], ['stress', t('סטרס', 'Stress'), 'down'], ['hunger', t('רעב', 'Hunger'), 'down'], ['digestion', t('עיכול', 'Digestion'), 'up']]
  const shownScores = scores.filter(([k]) => S(k, c) !== undefined)
  const trend = same.filter((x) => x.date <= c.date).slice(-12).map((x) => ({ date: x.date, kg: weightKg(x), stress: S('stress', x), hunger: S('hunger', x), digestion: S('digestion', x) }))
  const wTrend = data.weights.filter((w) => w.date >= addDays(c.date, -56) && w.date <= c.date).map((w) => ({ date: w.date, kg: w.kg }))
  const labels = checkInLabels(c.kind, fmtc)
  const text: (keyof CheckInFields)[] = ['feedback', 'training', 'food', 'cardio', 'sleep', 'energy', 'glucose', 'bp', 'questions']
  const answered = text.filter((k) => String(c.fields[k] ?? '').trim())
  const label = (k: keyof CheckInFields) => labels.find(([kk]) => kk === k)?.[1] ?? k
  const total = first && kg !== undefined && first.id !== c.id ? kg - weightKg(first)! : undefined

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-mute">
        <span className="num">{p.from === p.to ? shortDate(p.to) : `${shortDate(p.from)} – ${shortDate(p.to)}`}</span>
        <span>{prev ? `${t('לעומת', 'vs')} ${shortDate(prev.date)}` : t('צ׳ק אין ראשון', 'first check-in')}</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Tile label={t('משקל', 'Weight')} value={kg !== undefined ? fmt(kg, 1) : undefined} unit="kg" delta={kg !== undefined && lastKg !== undefined ? <Delta v={kg - lastKg} unit=" kg" /> : undefined} />
        <Tile label={t('מההתחלה', 'Since start')} value={total !== undefined ? `${total > 0 ? '+' : ''}${fmt(round(total, 1), 1)}` : undefined} unit="kg" sub={first && first.id !== c.id ? shortDate(first.date) : undefined} />
        <Tile label={t('שקילות', 'Weigh-ins')} value={p.weighIns} sub={c.kind === 'daily' ? undefined : t('ב-7 ימים', 'in 7 days')} />
      </div>

      {wTrend.length > 1 && <Card title={t('משקל · 8 שבועות', 'Weight · 8 weeks')}><TrendChart data={wTrend} lines={[{ key: 'kg', name: 'kg' }]} height={160} /></Card>}

      <Card title={t('התמדה', 'Adherence')}>
        <div className="grid grid-cols-3 gap-2">
          <Tile label={t('אימונים', 'Workouts')} value={p.sessions} delta={pp ? <Delta v={p.sessions - pp.sessions} d={0} good="up" /> : undefined} />
          <Tile label={t('סטים', 'Work sets')} value={p.sets} sub={p.prs ? `🏆 ${p.prs} ${t('שיאים', 'PRs')}` : undefined} />
          <Tile label={t('נפח · ק״ג', 'Volume · kg')} value={p.volume ? fmt(p.volume) : undefined} delta={pp?.volume ? <Delta v={((p.volume - pp.volume) / pp.volume) * 100} unit="%" d={0} good="up" /> : undefined} />
          <Tile label={t('ממוצע קלוריות', 'Avg kcal')} value={p.kcal !== undefined ? fmt(Math.round(p.kcal)) : undefined} sub={c.kind === 'daily' ? undefined : `${p.foodDays}/7 ${t('ימים מתועדים', 'days logged')}`} />
          <Tile label={t('ממוצע חלבון', 'Avg protein')} value={p.protein !== undefined ? fmt(Math.round(p.protein)) : undefined} unit="g" />
          <Tile label={t('צעדים ביום', 'Steps/day')} value={p.steps !== undefined ? fmt(Math.round(p.steps)) : undefined} sub={p.cardioN ? `${t('אירובי', 'Cardio')} ${p.cardioMin} ${t('דק׳', 'min')}` : undefined} />
        </div>
      </Card>

      {shownScores.length > 0 && <Card title={t('איך הוא מרגיש', 'How they feel')}>
        {shownScores.map(([k, l, g]) => <Gauge key={k} label={l} v={S(k, c)} prev={S(k, prev)} good={g} />)}
      </Card>}

      {trend.length > 1 && trend.some((x) => x.stress !== undefined || x.hunger !== undefined || x.digestion !== undefined) && (
        <Card title={t('מגמה בין צ׳ק אינים', 'Across check-ins')}>
          <TrendChart data={trend} lines={[{ key: 'stress', name: t('סטרס', 'Stress'), color: '#F59E0B' }, { key: 'hunger', name: t('רעב', 'Hunger'), color: '#A855F7' }, { key: 'digestion', name: t('עיכול', 'Digestion'), color: '#22C55E' }]} height={160} />
        </Card>)}

      {answered.length > 0 && <Card title={t('מה הוא כתב', 'What they wrote')}>
        <div className="space-y-2.5">{answered.map((k) => (
          <div key={k}><div className="text-[11px] text-mute">{label(k)}</div><div className="text-sm whitespace-pre-wrap rtl:text-right" dir="auto">{c.fields[k]}</div></div>))}</div>
      </Card>}

      {(() => {
        const ids = new Set(c.photoIds ?? []), shown = (photos ?? []).filter((p) => ids.has(p.id) && p.url)
        if (shown.length) return <Card title={t('תמונות', 'Photos')}><PhotoGrid photos={shown} /></Card>
        return ids.size > 0 && <p className="text-xs text-mute text-center">📷 {t(`${ids.size} תמונות צורפו. המתאמן לא שיתף אותן בענן, הן נשלחות דרך השיתוף.`, `${ids.size} photos attached; not shared to the cloud, they go via share.`)}</p>
      })()}
    </div>
  )
}

const POSE_HE: Record<string, string> = { front: 'חזית', side: 'צד', back: 'גב', fdb: 'דאבל ביספס קדמי', bdb: 'דאבל ביספס אחורי', sidechest: 'חזה מהצד', absthighs: 'בטן וירכיים', classic: 'קלאסי', stage: 'במה', checkin: 'צ׳ק אין' }
/** photos from the trainee's private cloud folder (temporary links); tap opens full size */
export function PhotoGrid({ photos }: { photos: CloudPhoto[] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {photos.map((p) => (
        <a key={p.name} href={p.url} target="_blank" rel="noreferrer noopener" className="block">
          <img src={p.url} alt="" loading="lazy" className="w-full aspect-[3/4] object-cover rounded-xl bg-surface-2" />
          <div className="text-[10px] text-mute text-center mt-0.5">{POSE_HE[p.category] ?? p.category} · <span className="num">{shortDate(p.date)}</span></div>
        </a>))}
    </div>
  )
}

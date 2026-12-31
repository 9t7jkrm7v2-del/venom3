import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSettings } from '../../db/settings'
import { db } from '../../db/db'
import { useT, muscleLabel } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { todayKey, addDays, diffDays, weekStart, monthStart, rangeKeys, shortDate } from '../../lib/dates'
import { loadPeriod, summarize, weeklySetsByMuscle, groupBy, type Summary } from '../../lib/analytics'
import { rolling7, countsAsWorkSet, effectiveLoad, setVolume, sum, totals, mean } from '../../lib/calc'
import { PageHeader, Card, Chip, Select, fmt, cx } from '../../components/ui'
import { TrendChart, Bars } from '../../components/Charts'

type Preset = 'week' | 'month' | '30' | '90' | 'custom'

export default function Analytics() {
  const { t, lang } = useT()
  const s = useSettings()
  const unit = useUnit()
  const today = todayKey()
  const [preset, setPreset] = useState<Preset>('30')
  const [custom, setCustom] = useState({ from: addDays(today, -30), to: today })
  const [compare, setCompare] = useState(true)
  const [ex, setEx] = useState<string>()
  const range = preset === 'week' ? { from: weekStart(today), to: today } : preset === 'month' ? { from: monthStart(today), to: today }
    : preset === '30' ? { from: addDays(today, -29), to: today } : preset === '90' ? { from: addDays(today, -89), to: today } : custom
  const len = diffDays(range.to, range.from) + 1
  const prevRange = { from: addDays(range.from, -len), to: addDays(range.from, -1) }
  const data = useLiveQuery(async () => {
    const [cur, prev, exNames] = await Promise.all([loadPeriod(range), loadPeriod(prevRange), db.sets.orderBy('exerciseKey').uniqueKeys()])
    return { cur, prev, exNames: exNames as string[] }
  }, [range.from, range.to])
  if (!data) return null
  const a = summarize(data.cur, s), b = summarize(data.prev, s)
  const days = rangeKeys(range.from, range.to)
  const w7 = rolling7(data.cur.weights)
  const weightChart = days.map((d) => ({ date: d, w: unit.show(mean(data.cur.weights.filter((x) => x.date === d).map((x) => x.kg))), avg: unit.show(w7.find((x) => x.date === d)?.avg, 2) }))
  const foodByDay = groupBy(data.cur.logs, (l) => l.date)
  const kcalChart = days.map((d) => { const tt = foodByDay[d] ? totals(foodByDay[d].map((l) => l.item)) : undefined; return { date: d, kcal: tt?.kcal, protein: tt?.protein, carbs: tt?.carbs, fat: tt?.fat } })
  const recChart = days.map((d) => { const r = data.cur.recovery.find((x) => x.date === d); return { date: d, sleep: r?.sleepH, energy: r?.energy, recovery: r?.recovery, stress: r?.stress } })
  const actChart = days.map((d) => ({ d: shortDate(d), cardio: sum(data.cur.cardio.filter((c) => c.date === d).map((c) => c.minutes)), steps: data.cur.days.find((x) => x.date === d)?.steps }))
  const muscles = Object.entries(a.setsByMuscle).sort((x, y) => y[1] - x[1]).map(([m, n]) => ({ m: muscleLabel(m, lang), sets: n, freq: a.freqByMuscle[m] }))
  const weekly = Object.entries(weeklySetsByMuscle(data.cur.sets)).map(([w, o]) => ({ d: shortDate(w), sets: Object.values(o).reduce((x, y) => x + y, 0), volume: Math.round(sum(data.cur.sets.filter((x) => weekStart(x.date) === w && countsAsWorkSet(x)).map(setVolume)) ?? 0) || undefined }))
  const exKey = ex ?? data.exNames[0]
  const exSets = data.cur.sets.filter((x) => x.exerciseKey === exKey && countsAsWorkSet(x))
  const exChart = Object.entries(groupBy(exSets, (x) => x.sessionId)).map(([, ss]) => ({ date: ss[0].date, top: unit.show(Math.max(...ss.map((x) => effectiveLoad(x) ?? 0)) || undefined), reps: sum(ss.map((x) => x.reps)) })).sort((x, y) => x.date.localeCompare(y.date))

  const Delta = ({ k, d = 0, pct, invert }: { k: keyof Summary; d?: number; pct?: boolean; invert?: boolean }) => {
    const x = a[k] as number | undefined, y = b[k] as number | undefined
    if (!compare || x === undefined || y === undefined) return null
    const diff = x - y; if (Math.abs(diff) < 1e-9) return <span className="text-xs text-mute ms-1">=</span>
    const good = invert ? diff < 0 : diff > 0
    return <span className={cx('text-xs ms-1 num', good ? 'text-ok' : 'text-bad')}>{diff > 0 ? '▲' : '▼'}{pct ? fmt(Math.abs(diff) * 100) + '%' : fmt(Math.abs(diff), d)}</span>
  }
  const KPI = ({ label, v, k, d, pct, invert, u }: { label: string; v: string; k: keyof Summary; d?: number; pct?: boolean; invert?: boolean; u?: string }) => (
    <Card className="!p-3"><div className="text-[11px] text-mute">{label}</div><div className="text-xl font-black num ltr inline-block">{v}{u && <span className="text-xs text-mute ms-1">{u}</span>}</div><Delta k={k} d={d} pct={pct} invert={invert} /></Card>
  )
  const pctStr = (v?: number) => (v === undefined ? '—' : `${Math.round(v * 100)}%`)

  return (
    <div>
      <PageHeader title="ANALYTICS" sub={`${range.from} → ${range.to}`} />
      <div className="px-4 space-y-3 desk-2">
        <div className="desk-full flex gap-2 overflow-x-auto">
          {([['week', t('השבוע', 'This week')], ['month', t('החודש', 'This month')], ['30', '30d'], ['90', '90d'], ['custom', t('מותאם', 'Custom')]] as const).map(([k, l]) => <Chip key={k} active={preset === k} onClick={() => setPreset(k)}>{l}</Chip>)}
          <Chip active={compare} onClick={() => setCompare(!compare)}>{t('השוואה לתקופה קודמת', 'vs previous period')}</Chip>
        </div>
        {preset === 'custom' && <div className="desk-full grid grid-cols-2 gap-2"><input type="date" className="field" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /><input type="date" className="field" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></div>}
        {(preset === 'week' || preset === 'month') && <ReportCard a={a} title={preset === 'week' ? t('דוח שבועי', 'Weekly report') : t('דוח חודשי', 'Monthly report')} />}
        <div className="desk-full grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 lg:gap-3">
          <KPI label={t('אימונים', 'Workouts')} v={fmt(a.workouts)} k="workouts" />
          <KPI label={t('השלמת תוכנית', 'Plan completion')} v={pctStr(a.completion)} k="completion" pct />
          <KPI label={t('סטי עבודה', 'Work sets')} v={fmt(a.workSets)} k="workSets" />
          <KPI label={t('נפח (kg)', 'Volume (kg)')} v={fmt(a.volume)} k="volume" />
          <KPI label={t('זמן אימון ממוצע', 'Avg workout')} v={a.avgDurationText ?? '—'} k="avgDuration" />
          <KPI label="PRs" v={fmt(a.prs)} k="prs" />
          <KPI label={t('קלוריות ממוצע', 'Avg kcal')} v={fmt(a.avgKcal)} k="avgKcal" />
          <KPI label={t('חלבון ממוצע', 'Avg protein')} v={fmt(a.avgP)} k="avgP" u="g" />
          <KPI label={t('עמידה בתזונה (±10%)', 'Nutrition adherence (±10%)')} v={pctStr(a.nutritionAdherence)} k="nutritionAdherence" pct />
          <KPI label={t('אירובי', 'Cardio')} v={fmt(a.cardioMin)} k="cardioMin" u="min" />
          <KPI label={t('צעדים ממוצע', 'Avg steps')} v={fmt(a.avgSteps)} k="avgSteps" />
          <KPI label={t('שינה ממוצע', 'Avg sleep')} v={fmt(a.avgSleep, 1)} k="avgSleep" d={1} u="h" />
        </div>
        <p className="desk-full text-[11px] text-mute">{t('נתונים חסרים מוצגים כ-"—" ולא כאפס. ממוצעים מחושבים רק מימים שבהם הוזן מידע. ימים לא משובצים (כולל שבת) אינם נספרים כהחמצה.', 'Missing data shows as "—", never zero. Unscheduled days (incl. Shabbat) are never counted as missed.')}</p>

        <Card title={t('מגמת משקל', 'Weight trend')}><TrendChart data={weightChart} lines={[{ key: 'w', name: t('משקל', 'Weight'), color: '#6B6478' }, { key: 'avg', name: t('ממוצע 7', '7-day avg') }]} /></Card>
        <Card title={t('התקדמות בתרגיל', 'Exercise progress')} action={<Select value={exKey} onChange={setEx} options={data.exNames.map((n) => ({ value: n, label: n }))} className="!w-44 !py-1 text-sm ltr" />}>
          {exChart.length ? <TrendChart data={exChart} lines={[{ key: 'top', name: t('משקל עליון', 'Top weight') }, { key: 'reps', name: t('סך חזרות', 'Total reps'), dashed: true }]} /> : <p className="text-sm text-mute">{t('אין נתונים בטווח.', 'No data in range.')}</p>}
        </Card>
        <Card title={t('סטים ותדירות לפי שריר', 'Sets & frequency by muscle')}>
          {muscles.length ? <Bars data={muscles} xKey="m" bars={[{ key: 'sets', name: t('סטים', 'Sets') }, { key: 'freq', name: t('אימונים', 'Sessions') }]} /> : <p className="text-sm text-mute">—</p>}
        </Card>
        <Card title={t('נפח וסטים שבועיים', 'Weekly volume & sets')}>{weekly.length ? <Bars data={weekly} xKey="d" bars={[{ key: 'sets', name: t('סטים', 'Sets') }]} /> : <p className="text-sm text-mute">—</p>}</Card>
        <Card title={t('קלוריות ומאקרו', 'Calories & macros')}>
          <TrendChart data={kcalChart} lines={[{ key: 'kcal', name: 'kcal' }]} height={180} />
          <TrendChart data={kcalChart} lines={[{ key: 'protein', name: 'P', color: '#C084FC' }, { key: 'carbs', name: 'C', color: '#38BDF8' }, { key: 'fat', name: 'F', color: '#F59E0B' }]} height={180} />
        </Card>
        <Card title={t('פעילות ואירובי', 'Activity & cardio')}><Bars data={actChart} xKey="d" bars={[{ key: 'cardio', name: t('אירובי (דק׳)', 'Cardio min') }]} /></Card>
        <Card title={t('שינה והתאוששות', 'Sleep & recovery')}><TrendChart data={recChart} lines={[{ key: 'sleep', name: t('שינה', 'Sleep') }, { key: 'energy', name: t('אנרגיה', 'Energy') }, { key: 'recovery', name: t('התאוששות', 'Recovery') }, { key: 'stress', name: t('סטרס', 'Stress') }]} /></Card>
      </div>
    </div>
  )

  function ReportCard({ a, title }: { a: Summary; title: string }) {
    const lines = [
      `${t('אימונים', 'Workouts')}: ${a.workouts}${a.scheduled ? ` / ${a.scheduled} ${t('מתוכננים', 'planned')}` : ''}`,
      a.workSets ? `${t('סטי עבודה', 'Work sets')}: ${a.workSets} · ${t('נפח', 'Volume')}: ${fmt(a.volume)} kg · PRs: ${a.prs}` : undefined,
      a.loggedFoodDays ? `${t('תזונה', 'Nutrition')}: ${a.loggedFoodDays} ${t('ימים מתועדים', 'logged days')} · ${t('ממוצע', 'avg')} ${fmt(a.avgKcal)} kcal · P ${fmt(a.avgP)} C ${fmt(a.avgC)} F ${fmt(a.avgF)}` : t('תזונה: לא תועדה', 'Nutrition: not logged'),
      a.weighIns ? `${t('משקל', 'Weight')}: ${fmt(unit.show(a.firstWeight), 1)} → ${fmt(unit.show(a.lastWeight), 1)} ${unit.label} (${a.weighIns} ${t('שקילות', 'weigh-ins')})` : t('משקל: לא נשקלת', 'Weight: no weigh-ins'),
      a.cardioSessions ? `${t('אירובי', 'Cardio')}: ${a.cardioSessions} ${t('פעמים', 'sessions')}, ${fmt(a.cardioMin)} min` : undefined,
      a.avgSleep !== undefined ? `${t('שינה ממוצעת', 'Avg sleep')}: ${fmt(a.avgSleep, 1)}h` : undefined,
    ].filter(Boolean)
    return <Card title={title} className="desk-full border-venom/50"><ul className="text-sm space-y-1">{lines.map((l) => <li key={l}>• {l}</li>)}</ul><p className="text-[10px] text-mute mt-2">{t('נוצר אוטומטית מהנתונים שנשמרו בפועל בלבד.', 'Generated only from data actually saved.')}</p></Card>
  }
}

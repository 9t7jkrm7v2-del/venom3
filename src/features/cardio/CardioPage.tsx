import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Cardio } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { useSettings } from '../../db/settings'
import { patchDay } from '../../db/nutrition'
import { todayKey, addDays, rangeKeys, shortDate } from '../../lib/dates'
import { sum } from '../../lib/calc'
import { timers, useTimer, useNow, elapsedMs } from '../../lib/timers'
import { PageHeader, Card, Button, NumInput, Field, TextInput, Toggle, confirmAsk, fmt } from '../../components/ui'
import { Bars } from '../../components/Charts'

export default function CardioPage() {
  const { t } = useT()
  const s = useSettings()
  const today = todayKey()
  const [c, setC] = useState<Partial<Cardio>>({ type: 'Stairmaster', date: today })
  const sw = useTimer('cardio'); const now = useNow()
  const list = useLiveQuery(() => db.cardio.orderBy('date').reverse().limit(50).toArray(), []) ?? []
  const days = useLiveQuery(() => db.days.where('date').between(addDays(today, -13), today, true, true).toArray(), []) ?? []
  const steps = days.find((d) => d.date === today)?.steps
  const chart = rangeKeys(addDays(today, -13), today).map((d) => ({ d: shortDate(d), min: sum(list.filter((x) => x.date === d).map((x) => x.minutes)), goal: s.goals.cardioMin, steps: days.find((x) => x.date === d)?.steps }))
  const up = (p: Partial<Cardio>) => setC((x) => ({ ...x, ...p }))
  return (
    <div>
      <PageHeader title={t('אירובי ופעילות', 'Cardio & activity')} />
      <div className="px-4 space-y-3 desk-2">
        <Card title={t('צעדים היום', 'Steps today')}>
          <div className="flex gap-2"><NumInput value={steps} onChange={(v) => patchDay(today, { steps: v })} decimals={false} /><span className="text-sm text-mute self-center shrink-0">/ {fmt(s.goals.steps)}</span></div>
        </Card>
        <Card title={t('רישום אירובי', 'Log cardio')}>
          {sw && <div className="text-sm mb-2">⏱ {t('סטופר פעיל', 'Stopwatch')}: <b className="num">{Math.floor(elapsedMs(sw, now) / 60000)} min</b> <button className="text-neon ms-2" onClick={() => { up({ minutes: Math.round(elapsedMs(sw, now) / 60000) }); timers.clear('cardio') }}>{t('השתמש ואפס', 'Use & reset')}</button></div>}
          {!sw && <Button size="sm" variant="soft" className="mb-3" onClick={() => timers.startStopwatch('cardio')}>▶ {t('התחל סטופר', 'Start stopwatch')}</Button>}
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('סוג', 'Type')}><TextInput value={c.type} onChange={(v) => up({ type: v })} /></Field>
            <Field label={t('תאריך', 'Date')}><input type="date" className="field" value={c.date} onChange={(e) => up({ date: e.target.value })} /></Field>
            <Field label={t('דקות', 'Minutes')}><NumInput value={c.minutes} onChange={(v) => up({ minutes: v })} /></Field>
            <Field label={t('מהירות', 'Speed')}><NumInput value={c.speed} onChange={(v) => up({ speed: v })} /></Field>
            <Field label={t('שיפוע', 'Incline')}><NumInput value={c.incline} onChange={(v) => up({ incline: v })} /></Field>
            <Field label={t('התנגדות / רמה', 'Resistance / level')}><NumInput value={c.resistance} onChange={(v) => up({ resistance: v })} /></Field>
            <Field label={t('מרחק (ק״מ)', 'Distance (km)')}><NumInput value={c.distanceKm} onChange={(v) => up({ distanceKm: v })} /></Field>
            <Field label={t('דופק ממוצע', 'Avg HR')}><NumInput value={c.avgHr} onChange={(v) => up({ avgHr: v })} decimals={false} /></Field>
            <Field label={t('קלוריות (מהמכשיר, אם יש)', 'kcal (from device)')}><NumInput value={c.kcal} onChange={(v) => up({ kcal: v })} /></Field>
            <div className="pt-5"><Toggle checked={!!c.fasted} onChange={(v) => up({ fasted: v })} label={t('בצום', 'Fasted')} /></div>
          </div>
          <Button className="w-full mt-3" disabled={!c.type || c.minutes === undefined} onClick={async () => { await db.cardio.add({ ...c, id: uid(), ts: Date.now(), date: c.date ?? today, type: c.type! } as Cardio); setC({ type: c.type, date: today }) }}>{t('שמור', 'Save')}</Button>
        </Card>
        <Card title={t('ביצוע מול יעד המאמן (14 יום)', 'Done vs coach target (14 days)')}>
          <Bars data={chart} xKey="d" bars={[{ key: 'min', name: t('דקות בפועל', 'Done min') }, { key: 'goal', name: t('יעד', 'Target'), color: '#3b3450' }]} />
        </Card>
        <Card title={t('היסטוריה', 'History')}>
          {list.map((x) => <div key={x.id} className="flex justify-between text-sm py-1.5 border-b border-line last:border-0">
            <span><span className="num text-mute">{shortDate(x.date)}</span> {x.type}{x.fasted && ' · ' + t('בצום', 'fasted')}</span>
            <span className="num text-xs text-mute ltr">{x.minutes}min{x.speed !== undefined && ` · ${x.speed}km/h`}{x.incline !== undefined && ` · ${x.incline}%`}{x.avgHr !== undefined && ` · ${x.avgHr}bpm`}
              <button className="ms-2" onClick={async () => { if (await confirmAsk(t('למחוק?', 'Delete?'), t('מחק', 'Delete'))) await db.cardio.delete(x.id) }}>✕</button></span></div>)}
        </Card>
        <Card title="Apple Health / Apple Watch">
          <p className="text-xs text-mute leading-relaxed">{t('אפליקציית ווב (PWA) לא יכולה לגשת ל-Apple Health — אפל מאפשרת זאת רק לאפליקציות iOS מקוריות. הקוד בנוי כך שבעתיד אפשר יהיה לעטוף אותו כאפליקציית iOS (למשל עם Capacitor) ולחבר HealthKit בהרשאות שלך. עד אז, הזן צעדים ואירובי ידנית.', 'Web apps cannot access Apple Health; only native iOS apps can. The code is structured for a future native wrapper with HealthKit permissions.')}</p>
        </Card>
      </div>
    </div>
  )
}

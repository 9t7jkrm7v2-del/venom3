import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { todayKey, addDays } from '../../lib/dates'
import { rolling7, mean, round } from '../../lib/calc'
import { Card, Button, NumInput, Stat, Empty, confirmAsk, fmt, cx } from '../../components/ui'
import { TrendChart } from '../../components/Charts'

export function WeightTab() {
  const { t } = useT()
  const unit = useUnit()
  const [v, setV] = useState<number | undefined>()
  const [date, setDate] = useState(todayKey())
  const [range, setRange] = useState(90)
  const all = useLiveQuery(() => db.weights.orderBy('date').toArray(), []) ?? []
  const today = todayKey()
  const avg = rolling7(all)
  const avgAt = (d: string) => avg.filter((a) => a.date <= d).at(-1)
  const thisWeek = mean(all.filter((w) => w.date > addDays(today, -7)).map((w) => w.kg))
  const lastWeek = mean(all.filter((w) => w.date > addDays(today, -14) && w.date <= addDays(today, -7)).map((w) => w.kg))
  const from = addDays(today, -range)
  const chart = avg.filter((a) => a.date >= from).map((a) => ({ date: a.date, weight: unit.show(mean(all.filter((w) => w.date === a.date).map((w) => w.kg))), avg: unit.show(a.avg, 2) }))
  return (<>
    <div className="space-y-3 lg:space-y-4">
    <Card title={t('שקילה', 'Weigh-in')}>
      <div className="flex gap-2 items-end">
        <div className="flex-1"><NumInput value={v} onChange={setV} placeholder={unit.label} className="!text-2xl !py-3 font-black" /></div>
        <input type="date" className="field !w-40" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      </div>
      <Button className="w-full mt-3" disabled={v === undefined || v <= 0} onClick={async () => { await db.weights.add({ id: uid(), date, kg: unit.toKg(v)!, ts: Date.now() }); setV(undefined) }}>{t('שמור משקל', 'Save weight')}</Button>
    </Card>
    <div className="grid grid-cols-3 gap-3">
      <Card><Stat label={t('ממוצע 7 ימים', '7-day avg')} value={fmt(unit.show(avgAt(today)?.avg), 1)} unit={unit.label} /></Card>
      <Card><Stat label={t('שבוע קודם', 'Prev week')} value={fmt(unit.show(lastWeek), 1)} unit={unit.label} /></Card>
      <Card><Stat label={t('שינוי שבועי', 'Weekly Δ')} value={thisWeek !== undefined && lastWeek !== undefined ? `${thisWeek - lastWeek > 0 ? '+' : ''}${fmt(unit.show(thisWeek - lastWeek), 2)}` : '—'} unit={unit.label} /></Card>
    </div>
    </div>
    <div className="space-y-3 lg:space-y-4">
    <Card title={t('מגמת משקל', 'Weight trend')} action={<div className="flex gap-1">{[30, 90, 365].map((r) => <button key={r} onClick={() => setRange(r)} className={cx('text-xs px-2 py-0.5 rounded', range === r ? 'bg-venom text-white' : 'text-mute')}>{r}d</button>)}</div>}>
      {chart.length ? <TrendChart data={chart} lines={[{ key: 'weight', name: t('משקל', 'Weight'), color: '#6B6478' }, { key: 'avg', name: t('ממוצע 7 ימים', '7-day avg') }]} /> : <Empty>{t('אין שקילות בטווח.', 'No weigh-ins in range.')}</Empty>}
    </Card>
    <Card title={t('היסטוריה', 'History')}>
      {[...all].reverse().slice(0, 60).map((w) => (
        <div key={w.id} className="flex justify-between text-sm py-1.5 border-b border-line last:border-0">
          <span className="num">{w.date}</span>
          <span className="num">{fmt(unit.show(w.kg), 1)} {unit.label} <span className="text-mute text-xs">({fmt(round(unit.show(avgAt(w.date)?.avg) ?? NaN, 1), 1)})</span>
            <button className="text-mute ms-3" onClick={async () => { if (await confirmAsk(t('למחוק את השקילה?', 'Delete weigh-in?'), t('מחק', 'Delete'))) await db.weights.delete(w.id) }}>✕</button></span>
        </div>
      ))}
      {!all.length && <Empty>{t('עוד לא נשקלת.', 'No weigh-ins yet.')}</Empty>}
    </Card>
    </div>
  </>)
}

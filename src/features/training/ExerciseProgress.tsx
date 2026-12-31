import { useParams, useNavigate } from 'react-router-dom'
import { exerciseKeySync } from '../../lib/exKey'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { useT } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { computeRecords, countsAsWorkSet, effectiveLoad, estimate1RM, mean, setVolume, sum, round } from '../../lib/calc'
import { weekStart, monthStart, shortDate } from '../../lib/dates'
import { PageHeader, Card, Stat, Empty, Button, fmt } from '../../components/ui'
import { TrendChart } from '../../components/Charts'
import { useExName } from '../../lib/exName'

export default function ExerciseProgress() {
  const xn = useExName()
  const { key = '' } = useParams()
  const k = exerciseKeySync(decodeURIComponent(key))
  const { t } = useT()
  const nav = useNavigate()
  const unit = useUnit()
  const sets = useLiveQuery(() => db.sets.where('exerciseKey').equals(k).toArray(), [k]) ?? []
  const work = sets.filter(countsAsWorkSet)
  if (!sets.length) return <div><PageHeader title={k} /><Empty>{t('אין עדיין נתונים לתרגיל הזה.', 'No data yet.')}</Empty></div>
  const name = sets[0].exerciseName
  const rec = computeRecords(sets)
  const bySession = new Map<string, typeof work>()
  for (const s of work) bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s])
  const rows = [...bySession.values()].map((ss) => {
    const date = ss[0].date
    const top = Math.max(...ss.map((x) => effectiveLoad(x) ?? 0))
    const e = Math.max(...ss.map((x) => estimate1RM(effectiveLoad(x), x.reps) ?? 0))
    return { date, ts: ss[0].ts, sets: ss.sort((a, b) => a.setIndex - b.setIndex), top: top ? unit.show(top) : undefined, e1rm: e ? unit.show(e) : undefined, volume: sum(ss.map(setVolume)), reps: sum(ss.map((x) => x.reps)) }
  }).sort((a, b) => a.ts - b.ts)
  const agg = (keyFn: (d: string) => string) => {
    const m = new Map<string, { vol: number[]; top: number[] }>()
    for (const r of rows) { const kk = keyFn(r.date); const v = m.get(kk) ?? { vol: [], top: [] }; if (r.volume !== undefined) v.vol.push(r.volume); if (r.top !== undefined) v.top.push(r.top); m.set(kk, v) }
    return [...m.entries()].map(([p, v]) => ({ p, vol: sum(v.vol), top: v.top.length ? Math.max(...v.top) : undefined }))
  }
  const weeks = agg(weekStart).slice(-6), months = agg(monthStart).slice(-6)
  const last = rows.at(-1)!
  const notes = sets.filter((s) => s.notes || s.pain).sort((a, b) => b.ts - a.ts)

  return (
    <div>
      <PageHeader title={xn(name)} sub={t('התקדמות ושיאים', 'Progress & records')} action={<Button size="sm" variant="ghost" onClick={() => nav(-1)}>‹</Button>} />
      <div className="px-4 space-y-3 desk-2">
        <Card title={t('אימון אחרון', 'Last session')}>
          <div className="text-xs text-mute mb-1">{last.date}</div>
          <div className="ltr text-lg font-bold">{last.sets.map((s) => `${unit.show(s.weight) ?? '—'}×${s.reps ?? '—'}`).join('  ·  ')}</div>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <Card><Stat label={t('שיא משקל', 'Max weight')} value={fmt(unit.show(rec.maxWeight))} unit={unit.label} /></Card>
          <Card><Stat label={t('1RM משוער (Epley)', 'Est. 1RM (Epley)')} value={fmt(unit.show(rec.maxE1RM))} unit={unit.label} sub={t('הערכה בלבד, 1–12 חזרות', 'estimate, 1–12 reps')} /></Card>
          <Card><Stat label={t('שיא נפח לאימון', 'Best session volume')} value={fmt(rec.maxSessionVolume)} unit="kg" /></Card>
          <Card><Stat label={t('ממוצע RIR / RPE', 'Avg RIR / RPE')} value={`${fmt(mean(work.map((s) => s.rir)), 1)} / ${fmt(mean(work.map((s) => s.rpe)), 1)}`} /></Card>
        </div>
        <Card title={t('גרף התקדמות', 'Progress chart')}>
          <TrendChart data={rows} lines={[{ key: 'top', name: t('משקל עליון', 'Top weight') }, { key: 'e1rm', name: 'e1RM', dashed: true }]} />
        </Card>
        <Card title={t('שיא חזרות לפי משקל', 'Rep PRs by weight')}>
          <div className="grid grid-cols-3 gap-2 ltr">{Object.entries(rec.repsAtWeight).sort((a, b) => +b[0] - +a[0]).slice(0, 12).map(([w, r]) => (
            <div key={w} className="bg-surface-2 rounded-xl p-2 text-center"><div className="font-bold num">{fmt(unit.show(+w))}</div><div className="text-xs text-mute">{r} reps</div></div>))}</div>
        </Card>
        <Card title={t('השוואה: שבועות / חודשים', 'Weeks / months')}>
          <table className="w-full text-sm num"><thead className="text-mute text-xs"><tr><th className="text-start">{t('שבוע', 'Week')}</th><th>{t('נפח', 'Volume')}</th><th>{t('עליון', 'Top')}</th></tr></thead>
            <tbody>{weeks.map((w) => <tr key={w.p} className="border-t border-line"><td className="py-1.5">{shortDate(w.p)}</td><td className="text-center">{fmt(w.vol)}</td><td className="text-center">{fmt(w.top)}</td></tr>)}</tbody></table>
          <table className="w-full text-sm num mt-4"><thead className="text-mute text-xs"><tr><th className="text-start">{t('חודש', 'Month')}</th><th>{t('נפח', 'Volume')}</th><th>{t('עליון', 'Top')}</th></tr></thead>
            <tbody>{months.map((w) => <tr key={w.p} className="border-t border-line"><td className="py-1.5">{w.p.slice(0, 7)}</td><td className="text-center">{fmt(w.vol)}</td><td className="text-center">{fmt(w.top)}</td></tr>)}</tbody></table>
        </Card>
        <Card title={t('היסטוריה מלאה', 'Full history')}>
          {[...rows].reverse().map((r) => (
            <div key={r.ts} className="py-2 border-b border-line last:border-0">
              <div className="flex justify-between text-xs text-mute"><span>{r.date}</span><span className="num">{t('נפח', 'vol')} {fmt(r.volume !== undefined ? round(r.volume) : undefined)}</span></div>
              <div className="ltr text-sm">{r.sets.map((s) => `${unit.show(s.weight) ?? '—'}×${s.reps ?? '—'}${s.rir !== undefined ? ` @${s.rir}` : ''}${s.isPR ? '🏆' : ''}`).join(' · ')}</div>
            </div>
          ))}
        </Card>
        {notes.length > 0 && <Card title={t('הערות וטכניקה', 'Notes & technique')}>
          {notes.map((s) => <div key={s.id} className="text-sm py-1.5 border-b border-line last:border-0"><span className="text-xs text-mute">{s.date} · {t('סט', 'set')} {s.setIndex + 1}</span> {s.pain && <span className="text-bad">⚠ {t('כאב', 'pain')}</span>} <span dir="auto">{s.notes}</span></div>)}
        </Card>}
      </div>
    </div>
  )
}

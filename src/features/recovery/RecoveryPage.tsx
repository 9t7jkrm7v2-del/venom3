import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Recovery } from '../../db/types'
import { useT } from '../../lib/i18n'
import { todayKey, addDays, formatKey } from '../../lib/dates'
import { PageHeader, Card, Button, NumInput, Field, Rating, TextArea, toast } from '../../components/ui'
import { TrendChart } from '../../components/Charts'

const SCALES: { k: keyof Recovery; he: string; en: string }[] = [
  { k: 'sleepQ', he: 'איכות שינה', en: 'Sleep quality' }, { k: 'energy', he: 'אנרגיה', en: 'Energy' }, { k: 'stress', he: 'סטרס', en: 'Stress' },
  { k: 'hunger', he: 'רעב', en: 'Hunger' }, { k: 'digestion', he: 'עיכול', en: 'Digestion' }, { k: 'soreness', he: 'כאבי שרירים', en: 'Muscle soreness' },
  { k: 'pain', he: 'כאב כללי', en: 'General pain' }, { k: 'recovery', he: 'תחושת התאוששות', en: 'Recovery feel' },
]

export default function RecoveryPage() {
  const { t, lang } = useT()
  const [date, setDate] = useState(todayKey())
  const stored = useLiveQuery(() => db.recovery.get(date), [date])
  const [r, setR] = useState<Recovery>({ date })
  useEffect(() => { setR(stored ?? { date }) }, [stored, date])
  const hist = useLiveQuery(() => db.recovery.where('date').between(addDays(todayKey(), -60), todayKey(), true, true).toArray(), []) ?? []
  const sets = useLiveQuery(() => db.sets.where('date').between(addDays(todayKey(), -60), todayKey(), true, true).toArray(), []) ?? []
  const up = (p: Partial<Recovery>) => setR((x) => ({ ...x, ...p }))
  const chart = hist.map((h) => {
    const daySets = sets.filter((s) => s.date === h.date && s.completed && !s.skipped && s.type !== 'warmup').length
    return { date: h.date, sleep: h.sleepH, energy: h.energy, recovery: h.recovery, sets: daySets || undefined }
  })
  return (
    <div>
      <PageHeader title="RECOVERY" sub={t('יומן התאוששות יומי · סולם 1–10', 'Daily recovery log · 1–10 scale')} />
      <div className="px-4 space-y-3 desk-2">
        <div className="desk-full flex items-center justify-between">
          <Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, -1))}>{lang === 'he' ? '→' : '←'}</Button>
          <div className="font-bold">{formatKey(date, lang)}</div>
          <Button size="sm" variant="ghost" disabled={date >= todayKey()} onClick={() => setDate(addDays(date, 1))}>{lang === 'he' ? '←' : '→'}</Button>
        </div>
        <Card>
          <Field label={t('שעות שינה', 'Sleep hours')}><NumInput value={r.sleepH} onChange={(v) => up({ sleepH: v })} /></Field>
          <div className="space-y-3 mt-3">{SCALES.map((s) => <div key={s.k}><div className="text-sm mb-1">{s[lang]}</div><Rating value={r[s.k] as number | undefined} onChange={(v) => up({ [s.k]: v })} /></div>)}</div>
        </Card>
        <Card title={t('מדדים (אם נמדדו)', 'Vitals (if measured)')}>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('דופק במנוחה', 'Resting HR')}><NumInput value={r.rhr} onChange={(v) => up({ rhr: v })} decimals={false} /></Field>
            <Field label={t('סוכר בצום (mg/dL)', 'Fasting glucose (mg/dL)')}><NumInput value={r.glucose} onChange={(v) => up({ glucose: v })} /></Field>
            <Field label={t('לחץ דם סיסטולי', 'BP systolic')}><NumInput value={r.bpSys} onChange={(v) => up({ bpSys: v })} decimals={false} /></Field>
            <Field label={t('לחץ דם דיאסטולי', 'BP diastolic')}><NumInput value={r.bpDia} onChange={(v) => up({ bpDia: v })} decimals={false} /></Field>
          </div>
          <TextArea className="mt-2" value={r.notes} onChange={(v) => up({ notes: v })} placeholder={t('הערות אישיות', 'Personal notes')} rows={2} />
        </Card>
        <Button size="lg" className="w-full desk-full" onClick={async () => { await db.recovery.put({ ...r, date }); toast(t('נשמר', 'Saved')) }}>{t('שמור יום', 'Save day')}</Button>
        <Card className="desk-full" title={t('מגמות מול אימונים (60 יום)', 'Trends vs training (60 days)')}>
          {chart.length ? <TrendChart data={chart} lines={[{ key: 'sleep', name: t('שינה (ש׳)', 'Sleep h') }, { key: 'energy', name: t('אנרגיה', 'Energy') }, { key: 'recovery', name: t('התאוששות', 'Recovery') }, { key: 'sets', name: t('סטי עבודה', 'Work sets'), dashed: true }]} /> : <p className="text-sm text-mute">{t('אין נתונים עדיין.', 'No data yet.')}</p>}
          <p className="text-[11px] text-mute mt-2">{t('הגרף מציג נתונים זה לצד זה בלבד. הוא לא מוכיח קשר סיבתי ואינו אבחנה רפואית.', 'Side-by-side view only — not causation and not a medical diagnosis.')}</p>
        </Card>
      </div>
    </div>
  )
}

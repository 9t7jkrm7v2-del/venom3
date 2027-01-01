import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Measurement, CircKey, SkinfoldKey } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { useSettings } from '../../db/settings'
import { todayKey } from '../../lib/dates'
import { jp7SiriBF, leanMass, round, isNum } from '../../lib/calc'
import { useUnit } from '../../lib/units'
import { Card, Button, Sheet, NumInput, Field, TextArea, Empty, Select, confirmAsk, fmt } from '../../components/ui'
import { TrendChart } from '../../components/Charts'

export const CIRC: { k: CircKey; he: string; en: string }[] = [
  { k: 'neck', he: 'צוואר', en: 'Neck' }, { k: 'shoulders', he: 'כתפיים', en: 'Shoulders' }, { k: 'chest', he: 'חזה', en: 'Chest' },
  { k: 'waist', he: 'מותניים', en: 'Waist' }, { k: 'abdomen', he: 'בטן', en: 'Abdomen' }, { k: 'hips', he: 'אגן', en: 'Hips' },
  { k: 'armRelaxedR', he: 'יד רפויה ימין', en: 'Arm relaxed R' }, { k: 'armRelaxedL', he: 'יד רפויה שמאל', en: 'Arm relaxed L' },
  { k: 'armFlexedR', he: 'יד מכווצת ימין', en: 'Arm flexed R' }, { k: 'armFlexedL', he: 'יד מכווצת שמאל', en: 'Arm flexed L' },
  { k: 'forearmR', he: 'אמה ימין', en: 'Forearm R' }, { k: 'forearmL', he: 'אמה שמאל', en: 'Forearm L' },
  { k: 'thighR', he: 'ירך ימין', en: 'Thigh R' }, { k: 'thighL', he: 'ירך שמאל', en: 'Thigh L' },
  { k: 'calfR', he: 'שוק ימין', en: 'Calf R' }, { k: 'calfL', he: 'שוק שמאל', en: 'Calf L' },
]
export const SKIN: { k: SkinfoldKey; he: string; en: string }[] = [
  { k: 'chest', he: 'חזה', en: 'Chest' }, { k: 'midaxillary', he: 'בית שחי', en: 'Midaxillary' }, { k: 'triceps', he: 'יד אחורית', en: 'Triceps' },
  { k: 'subscapular', he: 'שכמה', en: 'Subscapular' }, { k: 'abdominal', he: 'בטן', en: 'Abdominal' }, { k: 'suprailiac', he: 'מעל האגן', en: 'Suprailiac' }, { k: 'thigh', he: 'ירך', en: 'Thigh' },
]

export function MeasureTab() {
  const { t, lang } = useT()
  const s = useSettings()
  const unit = useUnit()
  const list = useLiveQuery(() => db.measurements.orderBy('date').toArray(), []) ?? []
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), []) ?? []
  const [edit, setEdit] = useState<Measurement | null>(null)
  const [chartKey, setChartKey] = useState<CircKey | 'bf'>('waist')
  const age = (d: string) => (s.birthYear ? +d.slice(0, 4) - s.birthYear : undefined)
  const bfOf = (m: Measurement) => (m.bfMethod === 'manual' ? m.bfManual : m.bfJP7)
  const wOn = (d: string) => weights.filter((w) => w.date <= d).at(-1)?.kg
  const chart = list.map((m) => ({ date: m.date, v: chartKey === 'bf' ? bfOf(m) : m.circ[chartKey] }))
  const last = list.at(-1), prev = list.at(-2)
  return (<>
    <Button className="w-full desk-full lg:w-auto lg:justify-self-start" onClick={() => setEdit({ id: uid(), date: todayKey(), circ: {}, skinfolds: {}, bfMethod: 'jp7' })}>+ {t('מדידה חדשה', 'New measurement')}</Button>
    {!list.length && <Empty>{t('אין מדידות עדיין.', 'No measurements yet.')}</Empty>}
    {last && (
      <Card title={`${t('מדידה אחרונה', 'Latest')} · ${last.date}`} action={<button className="text-neon text-sm" onClick={() => setEdit(structuredClone(last))}>✎</button>}>
        {isNum(bfOf(last)) && (
          <div className="mb-3">
            <div className="text-3xl font-black num text-neon">{fmt(bfOf(last), 1)}%</div>
            <div className="text-xs text-mute">{last.bfMethod === 'manual' ? t('הוזן ידנית', 'manual') : 'Jackson-Pollock 7 + Siri'} · {t('הערכה בלבד, לא מדידה מדויקת', 'estimate only, not an exact measurement')}</div>
            {isNum(last.weightKg ?? wOn(last.date)) && <div className="text-sm mt-1">{t('מסה רזה משוערת', 'Est. lean mass')}: <b className="num">{fmt(unit.show(leanMass((last.weightKg ?? wOn(last.date))!, bfOf(last)!)), 1)} {unit.label}</b></div>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          {CIRC.filter((c) => isNum(last.circ[c.k])).map((c) => {
            const d = isNum(prev?.circ[c.k]) ? last.circ[c.k]! - prev!.circ[c.k]! : undefined
            return <div key={c.k} className="flex justify-between"><span className="text-mute">{c[lang]}</span><span className="num">{last.circ[c.k]} <span className="text-xs text-mute">{d !== undefined && (d > 0 ? `+${round(d)}` : round(d))}</span></span></div>
          })}
        </div>
      </Card>
    )}
    {list.length > 0 && (
      <Card title={t('גרף', 'Chart')} action={<Select value={chartKey} onChange={setChartKey} options={[{ value: 'bf', label: t('% שומן', 'BF %') }, ...CIRC.map((c) => ({ value: c.k, label: c[lang] }))]} className="!w-40 !py-1 text-sm" />}>
        <TrendChart data={chart} lines={[{ key: 'v', name: chartKey }]} />
      </Card>
    )}
    {list.length > 1 && <Card title={t('כל המדידות', 'All measurements')}>
      {[...list].reverse().map((m) => <button key={m.id} className="w-full flex justify-between py-2 border-b border-line last:border-0 text-sm" onClick={() => setEdit(structuredClone(m))}><span className="num">{m.date}</span><span className="text-mute num">{isNum(bfOf(m)) ? `${fmt(bfOf(m), 1)}%` : ''} {isNum(m.circ.waist) ? `· ${t('מותן', 'waist')} ${m.circ.waist}` : ''}</span></button>)}
    </Card>}

    <Sheet open={!!edit} onClose={() => setEdit(null)} title={t('מדידה', 'Measurement')} wide>
      {edit && (() => {
        const folds = SKIN.map((x) => edit.skinfolds[x.k])
        const a = age(edit.date)
        const bf = folds.every(isNum) && isNum(a) ? jp7SiriBF(folds as number[], a) : undefined
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('תאריך', 'Date')}><input type="date" className="field" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
              <Field label={`${t('משקל', 'Weight')} (${unit.label})`}><NumInput value={unit.show(edit.weightKg ?? undefined, 2)} onChange={(v) => setEdit({ ...edit, weightKg: unit.toKg(v) })} placeholder={fmt(unit.show(wOn(edit.date)), 1)} /></Field>
            </div>
            <div className="text-xs font-bold text-mute tracking-widest pt-2">{t('היקפים (ס״מ)', 'CIRCUMFERENCES (cm)')}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CIRC.map((c) => <Field key={c.k} label={c[lang]}><NumInput value={edit.circ[c.k]} onChange={(v) => setEdit({ ...edit, circ: { ...edit.circ, [c.k]: v } })} /></Field>)}
            </div>
            <div className="text-xs font-bold text-mute tracking-widest pt-2">{t('קליפר — 7 נקודות (מ״מ)', 'SKINFOLDS — 7 sites (mm)')}</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SKIN.map((c) => <Field key={c.k} label={c[lang]}><NumInput value={edit.skinfolds[c.k]} onChange={(v) => setEdit({ ...edit, skinfolds: { ...edit.skinfolds, [c.k]: v } })} /></Field>)}
            </div>
            <div className="bg-surface-2 rounded-xl p-3 text-sm">
              {!isNum(a) ? <span className="text-warn">{t('להערכת אחוז שומן הגדר שנת לידה בהגדרות.', 'Set birth year in Settings for the formula.')}</span>
                : bf !== undefined ? <><b className="text-neon text-lg num">{fmt(bf, 1)}%</b> <span className="text-xs text-mute">Jackson-Pollock 7 → Siri · {t('גיל', 'age')} {a} · {t('הערכה בלבד', 'estimate only')}</span></>
                : <span className="text-mute">{t('מלא את כל 7 הנקודות לחישוב.', 'Fill all 7 sites to calculate.')}</span>}
            </div>
            <Field label={t('או: אחוז שומן מוזן ידנית (מקור אחר)', 'Or: manual BF % (other source)')}><NumInput value={edit.bfManual} onChange={(v) => setEdit({ ...edit, bfManual: v, bfMethod: v !== undefined ? 'manual' : 'jp7' })} /></Field>
            <TextArea value={edit.notes} onChange={(v) => setEdit({ ...edit, notes: v })} placeholder={t('הערות', 'Notes')} rows={2} />
            <Button className="w-full" onClick={async () => { await db.measurements.put({ ...edit, bfJP7: bf }); setEdit(null) }}>{t('שמור', 'Save')}</Button>
            {list.some((m) => m.id === edit.id) && <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק את המדידה?', 'Delete measurement?'), t('מחק', 'Delete'))) { await db.measurements.delete(edit.id); setEdit(null) } }}>{t('מחק', 'Delete')}</Button>}
          </div>
        )
      })()}
    </Sheet>
  </>)
}

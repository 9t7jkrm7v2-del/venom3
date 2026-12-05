import { useState } from 'react'
import type { PlanExercise, PlanSet, SetType } from '../../db/types'
import { newSet } from '../../db/training'
import { useT, SET_TYPES, MUSCLES } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { Button, Field, NumInput, TextInput, TextArea, Select, Toggle } from '../../components/ui'
import { Icon } from '../../components/Icons'

const hasAdvanced = (e: PlanExercise) =>
  !!(e.muscle || e.equipment || e.mediaUrl || e.rir || e.rpe || e.tempo || e.rom || e.coachNotes || e.personalNotes || e.perSide || e.supersetGroup || e.alternatives?.length ||
    e.sets.some((s) => s.type !== 'working' || s.restSec !== undefined || s.rir !== undefined || s.rpe !== undefined))

/** Exercise editor. Basic: name, sets, reps per set, optional target weight, rest. Everything else lives under "Advanced settings". Nothing is auto-filled. */
export function ExerciseForm({ value, onSave, onCancel, saveLabel }: { value: PlanExercise; onSave: (e: PlanExercise) => void; onCancel?: () => void; saveLabel?: string }) {
  const { t, lang } = useT()
  const unit = useUnit()
  const [e, setE] = useState<PlanExercise>(() => { const c = structuredClone(value); if (!c.sets.length) c.sets = [newSet({}), newSet({}), newSet({})]; return c })
  const [adv, setAdv] = useState(() => hasAdvanced(value))
  const [alt, setAlt] = useState('')
  const up = (p: Partial<PlanExercise>) => setE((x) => ({ ...x, ...p }))
  const upSet = (id: string, p: Partial<PlanSet>) => up({ sets: e.sets.map((x) => (x.id === id ? { ...x, ...p } : x)) })
  const setTypeOpts = Object.entries(SET_TYPES).map(([k, v]) => ({ value: k as SetType, label: lang === 'he' ? v.he : v.en }))
  const setCount = (n: number) => {
    if (n < 1 || n > 20) return
    if (n > e.sets.length) { const last = e.sets.at(-1); up({ sets: [...e.sets, ...Array.from({ length: n - e.sets.length }, () => newSet({ ...last, id: undefined }))] }) }
    else up({ sets: e.sets.slice(0, n) })
  }
  const dupSet = (i: number) => { const s = [...e.sets]; s.splice(i + 1, 0, newSet({ ...e.sets[i], id: undefined })); up({ sets: s }) }

  return (
    <div className="space-y-4">
      <Field label={t('שם התרגיל *', 'Exercise name *')}><TextInput dir="ltr" value={e.name} onChange={(v) => up({ name: v })} placeholder="e.g. Incline DB Press" autoFocus={!value.name} /></Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t('מספר סטים', 'Sets')}>
          <div className="flex items-center gap-2">
            <button className="size-11 rounded-xl bg-surface-2 text-xl" onClick={() => setCount(e.sets.length - 1)} aria-label="-">−</button>
            <span className="flex-1 text-center text-xl font-black num">{e.sets.length}</span>
            <button className="size-11 rounded-xl bg-surface-2 text-xl" onClick={() => setCount(e.sets.length + 1)} aria-label="+">+</button>
          </div>
        </Field>
        <Field label={t('מנוחה (שנ׳)', 'Rest (s)')}><NumInput value={e.restSec} onChange={(v) => up({ restSec: v })} decimals={false} placeholder={t('ברירת מחדל', 'default')} /></Field>
      </div>

      <div>
        <div className="grid grid-cols-[1.6rem_1fr_1fr_2rem] gap-2 text-[11px] text-mute px-1 mb-1">
          <span>#</span><span>{t('חזרות', 'Reps')}</span><span>{t('משקל יעד', 'Target')} ({unit.label})</span><span />
        </div>
        <div className="space-y-2">
          {e.sets.map((s, i) => (
            <div key={s.id} className="rounded-xl bg-surface-2/60 p-1.5">
              <div className="grid grid-cols-[1.6rem_1fr_1fr_2rem] gap-2 items-center">
                <span className="text-mute text-center num text-sm">{adv && s.type !== 'working' ? SET_TYPES[s.type].short : i + 1}</span>
                <TextInput dir="ltr" className="text-center !py-2" value={s.reps} onChange={(v) => upSet(s.id, { reps: v || undefined })} placeholder="8-10" />
                <NumInput className="text-center !py-2" value={unit.show(s.weight, 2)} onChange={(v) => upSet(s.id, { weight: unit.toKg(v) })} placeholder={t('אופציונלי', 'optional')} />
                <button className="text-mute grid place-items-center" aria-label={t('שכפל סט', 'Duplicate set')} onClick={() => dupSet(i)}><Icon name="copy" className="size-4" /></button>
              </div>
              {adv && (
                <div className="grid grid-cols-[1fr_4rem_3.5rem_3.5rem_2rem] gap-1.5 mt-1.5 items-center">
                  <Select value={s.type} onChange={(v) => upSet(s.id, { type: v })} options={setTypeOpts} className="!py-1.5 text-xs" />
                  <NumInput className="!py-1.5 !px-1 text-center text-xs" value={s.restSec} decimals={false} onChange={(v) => upSet(s.id, { restSec: v })} placeholder={t('מנוחה', 'rest')} />
                  <NumInput className="!py-1.5 !px-1 text-center text-xs" value={s.rir} onChange={(v) => upSet(s.id, { rir: v })} placeholder="RIR" />
                  <NumInput className="!py-1.5 !px-1 text-center text-xs" value={s.rpe} onChange={(v) => upSet(s.id, { rpe: v })} placeholder="RPE" />
                  <button className="text-mute hover:text-bad" aria-label="remove set" onClick={() => e.sets.length > 1 && up({ sets: e.sets.filter((x) => x.id !== s.id) })}><Icon name="close" className="size-4" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="text-[11px] text-mute mt-1.5">{t('חזרות: מספר (8) או טווח (8-10). משקל יעד לא חובה.', 'Reps: a number (8) or range (8-10). Target weight optional.')}</p>
      </div>

      <button onClick={() => setAdv(!adv)} className="w-full flex items-center justify-between rounded-xl border border-line px-3 py-2.5 text-sm">
        <span className="font-semibold">{t('הגדרות מתקדמות', 'Advanced settings')}</span>
        <span className="text-xs text-mute">{adv ? t('הסתר', 'Hide') : 'RIR · RPE · Tempo · Superset · ' + t('הערות', 'Notes')}</span>
      </button>

      {adv && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('קבוצת שרירים', 'Muscle group')}><Select value={e.muscle} onChange={(v) => up({ muscle: v })} options={MUSCLES.map((m) => ({ value: m.key, label: m[lang] }))} /></Field>
            <Field label={t('סוג מכשיר', 'Equipment')}><TextInput value={e.equipment} onChange={(v) => up({ equipment: v })} placeholder={t('משקולות, כבל, מכונה…', 'DB, cable, machine…')} /></Field>
          </div>
          <Field label={t('קישור לסרטון/תמונת הדגמה', 'Demo video / image link')}><TextInput dir="ltr" type="url" value={e.mediaUrl} onChange={(v) => up({ mediaUrl: v })} placeholder="https://" /></Field>
          <div className="grid grid-cols-4 gap-2">
            <Field label="RIR"><TextInput dir="ltr" value={e.rir} onChange={(v) => up({ rir: v })} placeholder="1-2" /></Field>
            <Field label="RPE"><TextInput dir="ltr" value={e.rpe} onChange={(v) => up({ rpe: v })} placeholder="8" /></Field>
            <Field label="Tempo"><TextInput dir="ltr" value={e.tempo} onChange={(v) => up({ tempo: v })} placeholder="3-1-1-0" /></Field>
            <Field label={t('סופרסט', 'Superset')}><TextInput dir="ltr" value={e.supersetGroup} onChange={(v) => up({ supersetGroup: v.toUpperCase().slice(0, 2) || undefined })} placeholder="A" /></Field>
          </div>
          <Field label={t('טווח תנועה', 'ROM')}><TextInput value={e.rom} onChange={(v) => up({ rom: v })} placeholder={t('מלא / חלקי…', 'full / partial…')} /></Field>
          <Toggle checked={!!e.perSide} onChange={(v) => up({ perSide: v })} label={t('המשקל הוא לכל צד (לא כולל)', 'Weight is per side (not total)')} />
          <Field label={t('הערות טכניקה מהמאמן', 'Coach technique notes')}><TextArea dir="auto" value={e.coachNotes} onChange={(v) => up({ coachNotes: v })} rows={2} /></Field>
          <Field label={t('הערות אישיות', 'Personal notes')}><TextArea dir="auto" value={e.personalNotes} onChange={(v) => up({ personalNotes: v })} rows={2} /></Field>
          <div>
            <span className="text-xs text-mute">{t('תרגילים חלופיים', 'Alternative exercises')}</span>
            <div className="flex flex-wrap gap-1.5 my-2">{(e.alternatives ?? []).map((a) => (
              <span key={a} className="px-2.5 py-1 rounded-full bg-surface-2 text-sm ltr">{a} <button className="text-mute ms-1" onClick={() => up({ alternatives: e.alternatives?.filter((x) => x !== a) })}>✕</button></span>))}</div>
            <div className="flex gap-2"><TextInput dir="ltr" value={alt} onChange={setAlt} placeholder="e.g. Machine Chest Press" />
              <Button variant="soft" disabled={!alt.trim()} onClick={() => { up({ alternatives: [...new Set([...(e.alternatives ?? []), alt.trim()])] }); setAlt('') }}>+</Button></div>
          </div>
        </div>
      )}

      <div className="flex gap-2 pt-2 sticky bottom-0 bg-surface py-2">
        <Button className="flex-1" size="lg" disabled={!e.name.trim()} onClick={() => onSave({ ...e, name: e.name.trim() })}>{saveLabel ?? t('שמור תרגיל', 'Save exercise')}</Button>
        {onCancel && <Button variant="outline" size="lg" onClick={onCancel}>{t('ביטול', 'Cancel')}</Button>}
      </div>
    </div>
  )
}

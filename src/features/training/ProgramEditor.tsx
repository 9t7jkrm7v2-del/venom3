import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { db } from '../../db/db'
import type { Program, ProgramDay, PlanExercise } from '../../db/types'
import { saveProgram, newDay, newExercise, cloneDay, cloneExercise } from '../../db/training'
import { useT, WEEKDAYS_HE, WEEKDAYS_EN, SET_TYPES, muscleLabel } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { useDesktop } from '../../lib/useDesktop'
import { PageHeader, Card, Button, Sheet, TextInput, TextArea, Field, Select, Empty, confirmAsk, toast, cx } from '../../components/ui'
import { SortableList } from '../../components/Sortable'
import { ExerciseForm } from './ExerciseForm'
import { ExercisePicker } from './ExerciseLibrary'
import { useExName } from '../../lib/exName'

export default function ProgramEditor() {
  const xn = useExName()
  const { id } = useParams()
  const { t, lang } = useT()
  const nav = useNavigate()
  const unit = useUnit()
  const [p, setP] = useState<Program | null>(null)
  const [sp] = useSearchParams()
  const [openDay, setOpenDay] = useState<string | null>(sp.get('open') || null)
  const [editEx, setEditEx] = useState<{ dayId: string; ex: PlanExercise; isNew: boolean } | null>(null)
  const [copyEx, setCopyEx] = useState<{ ex: PlanExercise } | null>(null)
  const [metaOpen, setMetaOpen] = useState(false)
  const [schedOpen, setSchedOpen] = useState(useDesktop()) // on a computer it has its own column, so it starts open
  const [pickFor, setPickFor] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef<Program | null>(null)

  useEffect(() => { db.programs.get(id!).then((x) => { setP(x ?? null); latest.current = x ?? null }) }, [id])
  useEffect(() => () => { if (timer.current && latest.current) { clearTimeout(timer.current); void saveProgram(latest.current) } }, [])

  if (!p) return <Empty>{t('טוען…', 'Loading…')}</Empty>
  const update = (fn: (x: Program) => Program, immediate = false) => {
    const next = fn(structuredClone(latest.current ?? p)); setP(next); latest.current = next
    clearTimeout(timer.current)
    if (immediate) void saveProgram(next)
    else timer.current = setTimeout(() => void saveProgram(next), 400)
  }
  const updDay = (dayId: string, fn: (d: ProgramDay) => ProgramDay) => update((x) => ({ ...x, days: x.days.map((d) => (d.id === dayId ? fn(d) : d)) }), true)
  const wd = lang === 'he' ? WEEKDAYS_HE : WEEKDAYS_EN
  const dayOpts = [{ value: '', label: t('— ללא —', '— none —') }, ...p.days.map((d) => ({ value: d.id, label: d.isRest ? `${d.name} (${t('מנוחה', 'rest')})` : d.name }))]

  return (
    <div>
      <PageHeader title={p.name} sub={<button className="text-neon" onClick={() => setMetaOpen(true)}>{t('פרטי תוכנית ✎', 'Program details ✎')}</button>}
        action={<Button size="sm" variant="ghost" onClick={() => nav('/train')}>{t('סיום', 'Done')}</Button>} />
      <div className="px-4 space-y-3 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-4 lg:space-y-0 lg:items-start">
        <div className="flex items-center justify-between lg:col-span-2">
          <h2 className="display text-lg">{t('ימי התוכנית', 'Program days')}</h2>
          <div className="flex gap-2">
            <Button size="sm" variant="soft" onClick={() => update((x) => ({ ...x, days: [...x.days, newDay(t('מנוחה', 'Rest'), true)] }), true)}>+ {t('מנוחה', 'Rest')}</Button>
            <Button size="sm" onClick={() => { const d = newDay(`${t('יום', 'Day')} ${p.days.length + 1}`); update((x) => ({ ...x, days: [...x.days, d] }), true); setOpenDay(d.id) }}>+ {t('יום אימון', 'Training day')}</Button>
          </div>
        </div>
        {!p.days.length && <Empty action={<Button onClick={() => { const d = newDay(`${t('יום', 'Day')} 1`); update((x) => ({ ...x, days: [...x.days, d] }), true); setOpenDay(d.id) }}>+ {t('הוסף יום ראשון', 'Add first day')}</Button>}>{t('הוסף ימי אימון (למשל: Legs, Back, Chest…) ושבץ אותם לימי השבוע.', 'Add training days and assign them to weekdays.')}</Empty>}

        <div className="space-y-3">
        <SortableList items={p.days} onReorder={(days) => update((x) => ({ ...x, days }), true)} render={(d, handle) => (
          <Card className="!p-3 mb-3">
            <div className="flex items-center gap-1">
              {handle}
              <input className="bg-transparent font-bold text-lg flex-1 min-w-0 outline-none focus:text-neon" value={d.name} onChange={(e) => update((x) => ({ ...x, days: x.days.map((y) => (y.id === d.id ? { ...y, name: e.target.value } : y)) }))} />
              {!d.isRest && <span className="text-xs text-mute">{d.exercises.length}</span>}
              {!d.isRest && <Button size="sm" variant="ghost" onClick={() => setOpenDay(openDay === d.id ? null : d.id)}>{openDay === d.id ? '▲' : '▼'}</Button>}
            </div>
            {d.isRest && <div className="text-xs text-mute ps-8">{t('יום מנוחה', 'Rest day')}</div>}
            {openDay === d.id && !d.isRest && (
              <div className="mt-2 space-y-2">
                <SortableList items={d.exercises} onReorder={(exercises) => updDay(d.id, (y) => ({ ...y, exercises }))} render={(e, h, i) => (
                  <div className={cx('flex items-center gap-1 bg-surface-2 rounded-xl p-2 mb-2', e.supersetGroup && 'border-s-4 border-neon')}>
                    {h}
                    <button className="flex-1 text-start min-w-0" onClick={() => setEditEx({ dayId: d.id, ex: e, isNew: false })}>
                      <div className="font-semibold truncate text-start" dir="auto">{i + 1}. {xn(e.name)}{e.supersetGroup && <span className="text-neon text-xs ms-1">SS-{e.supersetGroup}</span>}</div>
                      <div className="text-xs text-mute truncate">
                        {muscleLabel(e.muscle, lang)} · {e.sets.map((s) => `${SET_TYPES[s.type].short}${s.reps ? ' ' + s.reps : ''}${s.weight ? ` @${unit.show(s.weight)}` : ''}`).join(' | ')}
                        {e.restSec ? ` · ${e.restSec}s` : ''}
                      </div>
                    </button>
                    <Button size="sm" variant="ghost" aria-label={t('שכפל תרגיל', 'Duplicate exercise')} onClick={() => setCopyEx({ ex: e })}>⧉</Button>
                  </div>
                )} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setPickFor(d.id)}>+ {t('תרגיל', 'Exercise')}</Button>
                  <Button size="sm" variant="outline" onClick={() => update((x) => ({ ...x, days: [...x.days, cloneDay(d, `${d.name} (copy)`)] }), true)}>{t('שכפל יום', 'Duplicate day')}</Button>
                  <Button size="sm" variant="danger" onClick={async () => { if (await confirmAsk(t(`למחוק את היום "${d.name}"?`, `Delete day "${d.name}"?`), t('מחק', 'Delete'))) update((x) => ({ ...x, days: x.days.filter((y) => y.id !== d.id), weekMap: Object.fromEntries(Object.entries(x.weekMap).map(([k, v]) => [k, v === d.id ? undefined : v])) }), true) }}>{t('מחק יום', 'Delete day')}</Button>
                </div>
                <TextArea value={d.notes} onChange={(v) => update((x) => ({ ...x, days: x.days.map((y) => (y.id === d.id ? { ...y, notes: v } : y)) }))} rows={2} placeholder={t('הערות ליום זה', 'Notes for this day')} />
              </div>
            )}
            {d.isRest && <div className="flex justify-end"><Button size="sm" variant="ghost" className="text-bad" onClick={() => update((x) => ({ ...x, days: x.days.filter((y) => y.id !== d.id) }), true)}>{t('הסר', 'Remove')}</Button></div>}
          </Card>
        )} />
        </div>
        <Card title={<button className="w-full flex justify-between" onClick={() => setSchedOpen(!schedOpen)}><span>{t('שיבוץ לימי השבוע', 'Weekly schedule')}</span><span className="text-mute text-xs">{schedOpen ? '▲' : '▼'}</span></button>}>
          {schedOpen && <>
          <div className="space-y-2">
            {wd.map((name, i) => (
              <div key={i} className="grid grid-cols-[5rem_1fr] items-center gap-2">
                <span className="text-sm text-silver">{name}</span>
                <select className="field !py-2 text-sm" value={p.weekMap[i] ?? ''} onChange={(e) => update((x) => ({ ...x, weekMap: { ...x.weekMap, [i]: e.target.value || undefined } }), true)}>
                  {dayOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            ))}
          </div>
          <p className="text-xs text-mute mt-2">{t('שבת יכולה להישאר ללא שיבוץ — היא לא תיחשב כיום שהוחמץ.', 'Shabbat can stay unassigned — never counted as missed.')}</p>
          </>}
        </Card>

      </div>

      <Sheet open={!!editEx} onClose={() => setEditEx(null)} title={editEx?.isNew ? t('תרגיל חדש', 'New exercise') : t('עריכת תרגיל', 'Edit exercise')}>
        {editEx && <>
          <ExerciseForm value={editEx.ex} onCancel={() => setEditEx(null)} onSave={(e) => {
            updDay(editEx.dayId, (d) => ({ ...d, exercises: editEx.isNew ? [...d.exercises, e] : d.exercises.map((x) => (x.id === e.id ? e : x)) }))
            setEditEx(null)
          }} />
          {!editEx.isNew && <Button variant="danger" className="w-full mt-2" onClick={async () => {
            if (await confirmAsk(t('למחוק את התרגיל מהיום?', 'Remove exercise from this day?'), t('מחק', 'Delete'))) { updDay(editEx.dayId, (d) => ({ ...d, exercises: d.exercises.filter((x) => x.id !== editEx.ex.id) })); setEditEx(null) }
          }}>{t('מחק תרגיל', 'Delete exercise')}</Button>}
        </>}
      </Sheet>

      <Sheet open={!!pickFor} onClose={() => setPickFor(null)} title={`${t('הוספה ל', 'Add to ')}${p.days.find((x) => x.id === pickFor)?.name ?? ''}`}>
        {pickFor && <ExercisePicker onPick={(e) => { updDay(pickFor, (d) => ({ ...d, exercises: [...d.exercises, e] })); toast(`✓ ${e.name}`) }}
          onCustom={() => { const dayId = pickFor; setPickFor(null); setEditEx({ dayId, ex: newExercise(), isNew: true }) }} />}
      </Sheet>

      <Sheet open={!!copyEx} onClose={() => setCopyEx(null)} title={t('שכפל תרגיל אל…', 'Duplicate exercise to…')}>
        <div className="space-y-2">{p.days.filter((d) => !d.isRest).map((d) => (
          <Button key={d.id} variant="outline" className="w-full" onClick={() => { updDay(d.id, (y) => ({ ...y, exercises: [...y.exercises, cloneExercise(copyEx!.ex)] })); setCopyEx(null); toast(t('הועתק', 'Copied')) }}>{d.name}</Button>
        ))}</div>
      </Sheet>

      <Sheet open={metaOpen} onClose={() => setMetaOpen(false)} title={t('פרטי תוכנית', 'Program details')}>
        <div className="space-y-3">
          <Field label={t('שם', 'Name')}><TextInput value={p.name} onChange={(v) => update((x) => ({ ...x, name: v }))} /></Field>
          <Field label={t('מאמן', 'Coach')}><TextInput value={p.coach} onChange={(v) => update((x) => ({ ...x, coach: v }))} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('תאריך התחלה', 'Start')}><input type="date" className="field" value={p.startDate ?? ''} onChange={(e) => update((x) => ({ ...x, startDate: e.target.value || undefined }))} /></Field>
            <Field label={t('תאריך סיום', 'End')}><input type="date" className="field" value={p.endDate ?? ''} onChange={(e) => update((x) => ({ ...x, endDate: e.target.value || undefined }))} /></Field>
          </div>
          <Field label={t('שבועות Deload (מספרי שבוע מתחילת התוכנית, מופרדים בפסיק)', 'Deload weeks (week numbers, comma separated)')}>
            <TextInput dir="ltr" value={(p.deloadWeeks ?? []).join(', ')} onChange={(v) => update((x) => ({ ...x, deloadWeeks: v.split(/[,\s]+/).map(Number).filter((n) => n > 0) }))} placeholder="5, 10" />
          </Field>
          <Field label={t('הנחיות Deload', 'Deload instructions')}><TextArea value={p.deloadNote} onChange={(v) => update((x) => ({ ...x, deloadNote: v }))} rows={2} /></Field>
          <Field label={t('הערות', 'Notes')}><TextArea value={p.notes} onChange={(v) => update((x) => ({ ...x, notes: v }))} /></Field>
          <Select value={p.archived ? 'a' : 'n'} onChange={(v) => update((x) => ({ ...x, archived: v === 'a' }), true)} options={[{ value: 'n', label: t('פעילה', 'Active') }, { value: 'a', label: t('בארכיון', 'Archived') }]} />
          <Button className="w-full" onClick={() => { update((x) => x, true); setMetaOpen(false) }}>{t('שמור', 'Save')}</Button>
        </div>
      </Sheet>
    </div>
  )
}

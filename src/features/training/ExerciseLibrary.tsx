import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { LibraryExercise, PlanExercise } from '../../db/types'
import { newExercise, newSet } from '../../db/training'
import { useT, MUSCLES, muscleLabel } from '../../lib/i18n'
import { uid } from '../../lib/id'
import { Button, Field, NumInput, TextInput, TextArea, Select, Sheet, Empty, confirmAsk, toast, cx } from '../../components/ui'
import { Icon } from '../../components/Icons'
import { useSettings } from '../../db/settings'

export const EQUIPMENT: Record<string, { he: string; en: string }> = {
  barbell: { he: 'מוט', en: 'Barbell' }, dumbbell: { he: 'משקולות יד', en: 'Dumbbell' }, machine: { he: 'מכונה', en: 'Machine' },
  cable: { he: 'כבל', en: 'Cable' }, smith: { he: 'סמית׳', en: 'Smith' }, bodyweight: { he: 'משקל גוף', en: 'Bodyweight' },
  landmine: { he: 'לנדמיין', en: 'Landmine' }, other: { he: 'אחר', en: 'Other' },
}
export const equipLabel = (k: string | undefined, lang: 'he' | 'en') => (k ? EQUIPMENT[k]?.[lang] ?? k : '')

export const libReps = (x: LibraryExercise) =>
  x.durationMin !== undefined || x.durationMax !== undefined
    ? `${x.durationMin ?? ''}${x.durationMax !== undefined && x.durationMax !== x.durationMin ? `-${x.durationMax}` : ''}s`
    : x.repsMin !== undefined || x.repsMax !== undefined ? `${x.repsMin ?? ''}${x.repsMax !== undefined && x.repsMax !== x.repsMin ? `-${x.repsMax}` : ''}` : undefined
export const libSummary = (x: LibraryExercise) => [x.setsDefault !== undefined ? `${x.setsDefault} × ${libReps(x) ?? '—'}` : libReps(x), x.restDefault !== undefined ? `${x.restDefault}s` : undefined].filter(Boolean).join(' · ')

/** Library → plan exercise. A copy: changing it in a plan never touches the library. */
export function libToPlan(x: LibraryExercise): PlanExercise {
  const reps = libReps(x)
  return newExercise({
    name: x.name, muscle: x.muscle, equipment: x.equipment, restSec: x.restDefault, mediaUrl: x.mediaUrl, coachNotes: x.notes,
    sets: Array.from({ length: Math.max(1, x.setsDefault ?? 3) }, () => newSet({ reps })),
  })
}

const mIdx = (m?: string) => { const i = MUSCLES.findIndex((x) => x.key === m); return i < 0 ? 99 : i }

function useLibrary(q: string, muscle: string) {
  const all = useLiveQuery(() => db.exercises.toArray(), []) ?? []
  return useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter((x) => !x.archived && (!muscle || (muscle === 'fav' ? x.favorite : x.muscle === muscle)) &&
      (!s || x.name.toLowerCase().includes(s) || x.nameHe?.includes(s) || x.equipment?.includes(s)))
      .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || mIdx(a.muscle) - mIdx(b.muscle) || a.name.localeCompare(b.name))
  }, [all, q, muscle])
}

function Filters({ q, setQ, muscle, setMuscle, right }: { q: string; setQ: (v: string) => void; muscle: string; setMuscle: (v: string) => void; right?: React.ReactNode }) {
  const { t, lang } = useT()
  return (<>
    <div className="flex gap-2"><TextInput value={q} onChange={setQ} placeholder={t('חיפוש תרגיל (עברית / English)', 'Search exercise')} />{right}</div>
    <div className="flex gap-1.5 overflow-x-auto py-2 -mx-1 px-1">
      {[['', t('הכול', 'All')], ['fav', '⭐'], ...MUSCLES.filter((m) => m.key !== 'other').map((m) => [m.key, m[lang]])].map(([k, l]) => (
        <button key={k} onClick={() => setMuscle(k)} className={cx('shrink-0 text-xs px-3 py-1.5 rounded-full', muscle === k ? 'bg-venom text-white' : 'bg-surface-2 text-mute')}>{l}</button>
      ))}
    </div>
  </>)
}

function Row({ x, onClick, action }: { x: LibraryExercise; onClick: () => void; action?: React.ReactNode }) {
  const { lang } = useT()
  const s = useSettings()
  const he = lang === 'he' && s.exNamesHe !== false
  return (
    <div className="flex items-center gap-2 py-2.5 border-b border-line last:border-0">
      <button onClick={onClick} className="flex-1 min-w-0 text-start">
        <div className="font-semibold text-start truncate" dir="auto">{x.favorite && '⭐ '}{he && x.nameHe ? x.nameHe : x.name}</div>
        <div className="text-xs text-mute truncate">{x.nameHe && <span className="ltr inline-block">{he ? x.name : x.nameHe}</span>}{x.nameHe && ' · '}{muscleLabel(x.muscle, lang)}{x.equipment && ` · ${equipLabel(x.equipment, lang)}`}</div>
        <div className="text-[11px] text-silver num ltr text-start rtl:text-right">{libSummary(x)}</div>
      </button>
      {action}
    </div>
  )
}

/** Pick from the library into a plan / workout. */
export function ExercisePicker({ onPick, onCustom, muscle: initialMuscle = '', note }: { onPick: (e: PlanExercise) => void; onCustom: () => void; muscle?: string; note?: string }) {
  const { t } = useT()
  const [q, setQ] = useState(''), [muscle, setMuscle] = useState(initialMuscle)
  const list = useLibrary(q, muscle)
  return (
    <div>
      <Filters q={q} setQ={setQ} muscle={muscle} setMuscle={setMuscle} />
      <Button variant="outline" className="w-full mb-2" onClick={onCustom}>+ {t('תרגיל חדש שלא במאגר', 'Custom exercise')}</Button>
      {list.length ? list.slice(0, 200).map((x) => (
        <Row key={x.id} x={x} onClick={() => onPick(libToPlan(x))} action={<span className="text-neon"><Icon name="plus" className="size-5" /></span>} />
      )) : <Empty>{t('לא נמצא תרגיל.', 'No exercise found.')}</Empty>}
      <p className="text-[10px] text-mute mt-2">{note ?? t('הסטים, החזרות והמנוחה הם ברירת מחדל. אחרי ההוספה אפשר לשנות אותם בתוכנית, והמאגר לא משתנה.', 'Sets, reps and rest are defaults. Change them in the plan; the library stays the same.')}</p>
    </div>
  )
}

/** Library management tab (Training → Library). */
export function LibraryTab() {
  const { t } = useT()
  const [q, setQ] = useState(''), [muscle, setMuscle] = useState('')
  const [edit, setEdit] = useState<LibraryExercise | null>(null)
  const list = useLibrary(q, muscle)
  const total = useLiveQuery(() => db.exercises.count(), []) ?? 0
  const blank = (): LibraryExercise => ({ id: uid(), name: '', setsDefault: 3, createdAt: Date.now(), updatedAt: Date.now() })
  return (<>
    <Filters q={q} setQ={setQ} muscle={muscle} setMuscle={setMuscle} right={<Button onClick={() => setEdit(blank())}>+</Button>} />
    <div className="text-xs text-mute mb-1">{list.length} / {total} {t('תרגילים', 'exercises')}</div>
    <section className="card px-4 lg:grid lg:grid-cols-2 2xl:grid-cols-3 lg:gap-x-8">{list.map((x) => (
      <Row key={x.id} x={x} onClick={() => setEdit(structuredClone(x))}
        action={<button aria-label="favorite" onClick={() => db.exercises.update(x.id, { favorite: !x.favorite })} className={x.favorite ? 'text-amber-400' : 'text-mute'}>★</button>} />
    ))}{!list.length && <Empty>{t('לא נמצא תרגיל.', 'No exercise found.')}</Empty>}</section>
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.name || t('תרגיל חדש', 'New exercise')}>
      {edit && <LibForm value={edit} onDone={() => setEdit(null)} />}
    </Sheet>
  </>)
}

function LibForm({ value, onDone }: { value: LibraryExercise; onDone: () => void }) {
  const { t, lang } = useT()
  const [x, setX] = useState(value)
  const up = (p: Partial<LibraryExercise>) => setX((v) => ({ ...v, ...p }))
  const exists = useLiveQuery(() => db.exercises.get(value.id), [value.id])
  const timed = x.durationMin !== undefined || x.durationMax !== undefined || x.movement === 'timed'
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Name (English) *"><TextInput dir="ltr" value={x.name} onChange={(v) => up({ name: v })} /></Field>
        <Field label={t('שם בעברית', 'Hebrew name')}><TextInput value={x.nameHe} onChange={(v) => up({ nameHe: v || undefined })} /></Field>
        <Field label={t('שריר ראשי', 'Muscle')}><Select value={x.muscle} onChange={(v) => up({ muscle: v })} options={MUSCLES.map((m) => ({ value: m.key, label: m[lang] }))} /></Field>
        <Field label={t('ציוד', 'Equipment')}><Select value={x.equipment} onChange={(v) => up({ equipment: v })} options={Object.entries(EQUIPMENT).map(([k, v]) => ({ value: k, label: v[lang] }))} /></Field>
      </div>
      <div className="text-xs text-mute pt-1">{t('ברירות מחדל לתוכנית', 'Plan defaults')}</div>
      <div className="grid grid-cols-3 gap-2">
        <Field label={t('סטים', 'Sets')}><NumInput value={x.setsDefault} decimals={false} onChange={(v) => up({ setsDefault: v })} /></Field>
        {timed ? (<>
          <Field label={t('שניות מינ׳', 'Sec min')}><NumInput value={x.durationMin} decimals={false} onChange={(v) => up({ durationMin: v })} /></Field>
          <Field label={t('שניות מקס׳', 'Sec max')}><NumInput value={x.durationMax} decimals={false} onChange={(v) => up({ durationMax: v })} /></Field>
        </>) : (<>
          <Field label={t('חזרות מינ׳', 'Reps min')}><NumInput value={x.repsMin} decimals={false} onChange={(v) => up({ repsMin: v })} /></Field>
          <Field label={t('חזרות מקס׳', 'Reps max')}><NumInput value={x.repsMax} decimals={false} onChange={(v) => up({ repsMax: v })} /></Field>
        </>)}
        <Field label={t('מנוחה (שנ׳)', 'Rest (s)')}><NumInput value={x.restDefault} decimals={false} onChange={(v) => up({ restDefault: v })} /></Field>
      </div>
      {(x.setsMin !== undefined || x.restMin !== undefined) && <p className="text-[11px] text-mute num">{t('טווח מומלץ במאגר', 'Library range')}: {x.setsMin}-{x.setsMax} {t('סטים', 'sets')} · {x.restMin}-{x.restMax}s</p>}
      <Field label={t('קישור להדגמה', 'Demo link')}><TextInput dir="ltr" value={x.mediaUrl} onChange={(v) => up({ mediaUrl: v || undefined })} placeholder="https://" /></Field>
      <Field label={t('הערות טכניקה', 'Technique notes')}><TextArea dir="auto" value={x.notes} onChange={(v) => up({ notes: v || undefined })} rows={2} /></Field>
      <Button size="lg" className="w-full" disabled={!x.name.trim()} onClick={async () => { await db.exercises.put({ ...x, name: x.name.trim(), updatedAt: Date.now() }); toast(t('נשמר', 'Saved')); onDone() }}>{t('שמור', 'Save')}</Button>
      {exists && <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק את התרגיל מהמאגר? תוכניות והיסטוריה לא ייפגעו.', 'Delete from library? Plans and history are not affected.'), t('מחק', 'Delete'))) { await db.exercises.delete(x.id); onDone() } }}>{t('מחק מהמאגר', 'Delete from library')}</Button>}
    </div>
  )
}

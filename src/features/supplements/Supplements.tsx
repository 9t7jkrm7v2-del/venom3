import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Supplement, SuppSlot } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { todayKey, addDays, formatKey } from '../../lib/dates'
import { patchDay } from '../../db/nutrition'
import { useIsTrainee } from '../../db/role'
import { PageHeader, Card, Button, Sheet, TextInput, Field, Select, Toggle, TextArea, Empty, Ring, confirmAsk, cx } from '../../components/ui'

export default function Supplements() {
  const { t, lang } = useT()
  const trainee = useIsTrainee()
  const [date, setDate] = useState(todayKey())
  const [edit, setEdit] = useState<Supplement | null>(null)
  const supps = useLiveQuery(() => db.supplements.orderBy('order').toArray(), []) ?? []
  const day = useLiveQuery(() => db.days.get(date), [date])
  const SLOTS: [SuppSlot, string, string][] = [['morning', t('בוקר', 'Morning'), 'Morning'], ['noon', t('צהריים', 'Noon'), 'Noon'], ['preworkout', t('לפני אימון', 'Pre Workout'), 'Pre Workout'], ['postworkout', t('אחרי אימון', 'Post Workout'), 'Post Workout'], ['evening', t('ערב', 'Evening'), 'Evening'], ['night', t('לפני השינה', 'Before Bed'), 'Before Bed']]
  const activeS = supps.filter((x) => x.active)
  const takenN = activeS.filter((x) => day?.supplementsTaken?.includes(x.id)).length
  const pct = activeS.length ? Math.round((takenN / activeS.length) * 100) : undefined
  const setMany = (ids: string[], on: boolean) => patchDay(date, (d) => ({ supplementsTaken: on ? [...new Set([...(d.supplementsTaken ?? []), ...ids])] : (d.supplementsTaken ?? []).filter((x) => !ids.includes(x)) }))
  const toggle = (id: string) => patchDay(date, (d) => ({ supplementsTaken: d.supplementsTaken?.includes(id) ? d.supplementsTaken.filter((x) => x !== id) : [...(d.supplementsTaken ?? []), id] }))
  return (
    <div>
      <PageHeader title={t('תוספים', 'Supplements')} sub={t('תיעוד ותזכורת בלבד — לא המלצה על מינונים', 'Tracking only — no dosing advice')} action={trainee ? undefined : <Button size="sm" onClick={() => setEdit({ id: uid(), name: '', slot: 'morning', active: true, order: supps.length })}>+</Button>} />
      <div className="px-4 space-y-3 desk-2">
        <div className="desk-full flex items-center justify-between">
          <Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, -1))}>{lang === 'he' ? '→' : '←'}</Button>
          <div className="font-bold">{formatKey(date, lang)}</div>
          <Button size="sm" variant="ghost" disabled={date >= todayKey()} onClick={() => setDate(addDays(date, 1))}>{lang === 'he' ? '←' : '→'}</Button>
        </div>
        {activeS.length > 0 && (
          <section className="desk-full card p-4 flex items-center gap-4">
            <Ring value={pct ?? 0} max={100} size={76} stroke={8}><div className="font-black num">{pct}%</div></Ring>
            <div><div className="text-xs text-mute font-semibold tracking-wider uppercase">{t('נלקח היום', 'Taken today')}</div><div className="text-lg font-bold num">{takenN}/{activeS.length}</div></div>
          </section>
        )}
        {!supps.length && <Empty>{t('הוסף את התוספים שלך כדי לסמן מה נלקח בכל יום.', 'Add your supplements to tick them off daily.')}</Empty>}
        {SLOTS.map(([slot, label]) => {
          const list = supps.filter((s) => s.slot === slot && s.active)
          if (!list.length) return null
          const all = list.every((x) => day?.supplementsTaken?.includes(x.id))
          return (
            <Card key={slot} title={label}
              action={<button className={cx('text-xs px-2.5 py-1 rounded-full', all ? 'bg-venom/30 text-neon' : 'bg-surface-2 text-mute')} onClick={() => setMany(list.map((x) => x.id), !all)}>{all ? '✓ ' + t('הכול', 'All') : t('סמן הכול', 'Mark all')}</button>}>
              {list.map((s) => { const taken = day?.supplementsTaken?.includes(s.id); return (
                <div key={s.id} className="flex items-center gap-3 py-2 border-b border-line last:border-0">
                  <button onClick={() => toggle(s.id)} className={cx('size-8 rounded-lg border grid place-items-center shrink-0', taken ? 'bg-venom border-venom' : 'border-line')} aria-label="taken">{taken && '✓'}</button>
                  <button className="flex-1 text-start" onClick={() => (trainee ? toggle(s.id) : setEdit(structuredClone(s)))}>
                    <div className={cx(taken && 'text-mute line-through')}>{s.name}</div>
                    <div className="text-xs text-mute">{[s.amount, s.time, s.frequency].filter(Boolean).join(' · ')}</div>
                  </button>
                </div>) })}
            </Card>
          )
        })}
        {!trainee && supps.some((s) => !s.active) && <Card title={t('לא פעילים', 'Inactive')}>{supps.filter((s) => !s.active).map((s) => <button key={s.id} className="block py-1.5 text-mute" onClick={() => setEdit(structuredClone(s))}>{s.name}</button>)}</Card>}
      </div>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={t('תוסף', 'Supplement')}>
        {edit && <div className="space-y-3">
          <Field label={t('שם', 'Name')}><TextInput value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('כמות (כפי שנרשם)', 'Amount (as written)')}><TextInput value={edit.amount} onChange={(v) => setEdit({ ...edit, amount: v })} /></Field>
            <Field label={t('מתי', 'When')}><Select value={edit.slot} onChange={(v) => setEdit({ ...edit, slot: v })} options={SLOTS.filter(([v]) => v !== 'noon' || edit.slot === 'noon').map(([v, l]) => ({ value: v, label: l }))} /></Field>
            <Field label={t('שעה', 'Time')}><input type="time" className="field" value={edit.time ?? ''} onChange={(e) => setEdit({ ...edit, time: e.target.value || undefined })} /></Field>
            <Field label={t('תדירות', 'Frequency')}><TextInput value={edit.frequency} onChange={(v) => setEdit({ ...edit, frequency: v })} /></Field>
          </div>
          <TextArea value={edit.notes} onChange={(v) => setEdit({ ...edit, notes: v })} placeholder={t('הערות', 'Notes')} rows={2} />
          <Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label={t('פעיל', 'Active')} />
          <Button className="w-full" disabled={!edit.name.trim()} onClick={async () => { await db.supplements.put(edit); setEdit(null) }}>{t('שמור', 'Save')}</Button>
          {supps.some((s) => s.id === edit.id) && <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק?', 'Delete?'), t('מחק', 'Delete'))) { await db.supplements.delete(edit.id); setEdit(null) } }}>{t('מחק', 'Delete')}</Button>}
        </div>}
      </Sheet>
    </div>
  )
}

import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Competition, Phase, PhaseName } from '../../db/types'
import { uid } from '../../lib/id'
import { useT, PHASES } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { todayKey, diffDays, addDays } from '../../lib/dates'
import { PageHeader, Card, Button, Sheet, TextInput, NumInput, Field, Select, TextArea, Empty, Chip, confirmAsk, fmt, cx } from '../../components/ui'

const PHASE_COLOR: Record<PhaseName, string> = {
  'Recovery': '#64748b', 'Off Season': '#38bdf8', 'Mass Phase': '#8B5CF6', 'Maintenance': '#22c55e', 'Mini Cut': '#f59e0b',
  'Contest Prep': '#ef4444', 'Peak Week': '#f43f5e', 'Show Day': '#A855F7', 'Post Show': '#94a3b8',
}

export default function RoadToPro() {
  const { t } = useT()
  const unit = useUnit()
  const today = todayKey()
  const comps = useLiveQuery(() => db.competitions.toArray(), []) ?? []
  const [edit, setEdit] = useState<Competition | null>(null)
  const [showArchive, setShowArchive] = useState(false)
  const list = comps.filter((c) => !!c.archived === showArchive).sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'))
  return (
    <div>
      <PageHeader title="ROAD TO PRO" sub={t('תחרויות, מטרות ושלבי הכנה', 'Competitions, goals & phases')} action={<Button size="sm" onClick={() => setEdit({ id: uid(), name: '', phases: [], createdAt: Date.now() })}>+</Button>} />
      <div className="px-4 space-y-3 desk-2">
        <div className="desk-full flex gap-2"><Chip active={!showArchive} onClick={() => setShowArchive(false)}>{t('פעילות', 'Active')}</Chip><Chip active={showArchive} onClick={() => setShowArchive(true)}>{t('היסטוריה', 'History')}</Chip></div>
        {!list.length && <Empty>{t('הוסף תחרות או מטרה. התאריכים והשלבים הם מה שאתה והמאמן קובעים — האפליקציה רק מתעדת, לא בונה פרוטוקולים.', 'Add a competition or goal. The app documents your coach\'s plan; it never generates prep protocols.')}</Empty>}
        {list.map((c) => {
          const days = c.date ? diffDays(c.date, today) : undefined
          const start = c.phases.map((p) => p.start).sort()[0], end = [...c.phases.map((p) => p.end), c.date ?? ''].sort().at(-1)
          const total = start && end ? Math.max(1, diffDays(end, start)) : 1
          return (
            <Card key={c.id} onClick={() => setEdit(structuredClone(c))}>
              <div className="flex justify-between items-start gap-2">
                <div><div className="display text-xl">{c.name}</div>
                  <div className="text-xs text-mute">{[c.date, c.location, c.federation, c.category].filter(Boolean).join(' · ')}</div></div>
                {days !== undefined && days >= 0 && <div className="text-center shrink-0"><div className="text-3xl font-black num text-neon text-glow">{days}</div><div className="text-[10px] text-mute">{t('ימים', 'days')}</div></div>}
              </div>
              {c.goals && <p className="text-sm text-silver mt-2 whitespace-pre-wrap" dir="auto">{c.goals}</p>}
              {c.targetWeightKg !== undefined && <div className="text-xs text-mute mt-1">{t('משקל יעד', 'Target weight')}: {fmt(unit.show(c.targetWeightKg), 1)} {unit.label}{c.weightLimit && ` · ${t('מגבלה', 'limit')}: ${c.weightLimit}`}</div>}
              {c.phases.length > 0 && start && (
                <div className="mt-3">
                  <div className="relative h-7 rounded-lg overflow-hidden bg-surface-2 ltr">
                    {c.phases.map((p) => (
                      <div key={p.id} title={p.name} className="absolute inset-y-0 grid place-items-center text-[9px] font-bold text-white/90 overflow-hidden whitespace-nowrap"
                        style={{ left: `${(diffDays(p.start, start) / total) * 100}%`, width: `${Math.max(1, (diffDays(p.end, p.start) + 1) / total * 100)}%`, background: PHASE_COLOR[p.name] }}>{p.name}</div>
                    ))}
                    {today >= start && today <= (end ?? today) && <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_white]" style={{ left: `${(diffDays(today, start) / total) * 100}%` }} />}
                  </div>
                  <div className="flex justify-between text-[10px] text-mute mt-1 ltr num"><span>{start}</span><span>{end}</span></div>
                </div>
              )}
              {c.result && <div className="text-sm mt-2">🏅 {c.result}</div>}
            </Card>
          )
        })}
      </div>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.name || t('תחרות / מטרה', 'Competition / goal')} wide>
        {edit && <div className="space-y-3">
          <Field label={t('שם', 'Name')}><TextInput value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('תאריך', 'Date')}><input type="date" className="field" value={edit.date ?? ''} onChange={(e) => setEdit({ ...edit, date: e.target.value || undefined })} /></Field>
            <Field label={t('מיקום', 'Location')}><TextInput value={edit.location} onChange={(v) => setEdit({ ...edit, location: v })} /></Field>
            <Field label={t('פדרציה', 'Federation')}><TextInput value={edit.federation} onChange={(v) => setEdit({ ...edit, federation: v })} /></Field>
            <Field label={t('קטגוריה', 'Category')}><TextInput value={edit.category} onChange={(v) => setEdit({ ...edit, category: v })} /></Field>
            <Field label={t('מגבלת משקל', 'Weight limit')}><TextInput value={edit.weightLimit} onChange={(v) => setEdit({ ...edit, weightLimit: v })} /></Field>
            <Field label={`${t('משקל יעד', 'Target weight')} (${unit.label})`}><NumInput value={unit.show(edit.targetWeightKg, 2)} onChange={(v) => setEdit({ ...edit, targetWeightKg: unit.toKg(v) })} /></Field>
          </div>
          <Field label={t('מטרות אישיות', 'Personal goals')}><TextArea dir="auto" value={edit.goals} onChange={(v) => setEdit({ ...edit, goals: v })} /></Field>
          <div className="flex items-center justify-between"><span className="text-xs font-bold text-mute tracking-widest">{t('שלבי הכנה', 'PHASES')}</span>
            <Button size="sm" variant="soft" onClick={() => { const last = edit.phases.at(-1); const s = last ? addDays(last.end, 1) : todayKey(); setEdit({ ...edit, phases: [...edit.phases, { id: uid(), name: 'Mass Phase', start: s, end: addDays(s, 27) }] }) }}>+ {t('שלב', 'Phase')}</Button></div>
          {edit.phases.map((p) => {
            const upP = (patch: Partial<Phase>) => setEdit({ ...edit, phases: edit.phases.map((x) => (x.id === p.id ? { ...x, ...patch } : x)) })
            return (
              <div key={p.id} className="bg-surface-2 rounded-xl p-2 grid grid-cols-[1fr_auto] gap-2">
                <Select value={p.name} onChange={(v) => upP({ name: v })} options={PHASES.map((x) => ({ value: x, label: x }))} className="!py-2 text-sm" />
                <button className="text-mute px-2" onClick={() => setEdit({ ...edit, phases: edit.phases.filter((x) => x.id !== p.id) })}>✕</button>
                <div className="grid grid-cols-2 gap-2 col-span-2">
                  <input type="date" className="field !py-1.5 text-sm" value={p.start} onChange={(e) => upP({ start: e.target.value })} />
                  <input type="date" className="field !py-1.5 text-sm" value={p.end} onChange={(e) => upP({ end: e.target.value })} />
                </div>
                <TextInput className="col-span-2 !py-1.5 text-sm" value={p.notes} onChange={(v) => upP({ notes: v })} placeholder={t('הערות / הנחיות המאמן', 'Notes / coach instructions')} />
                {p.end < p.start && <div className="col-span-2 text-xs text-bad">{t('תאריך סיום לפני תאריך התחלה', 'End before start')}</div>}
              </div>
            )
          })}
          <Field label={t('תוצאה (אחרי התחרות)', 'Result (after the show)')}><TextInput value={edit.result} onChange={(v) => setEdit({ ...edit, result: v })} /></Field>
          <Button className="w-full" disabled={!edit.name.trim() || edit.phases.some((p) => p.end < p.start)} onClick={async () => { await db.competitions.put(edit); setEdit(null) }}>{t('שמור', 'Save')}</Button>
          <div className={cx('grid gap-2', comps.some((c) => c.id === edit.id) ? 'grid-cols-2' : 'hidden')}>
            <Button variant="outline" onClick={async () => { await db.competitions.put({ ...edit, archived: !edit.archived }); setEdit(null) }}>{edit.archived ? t('החזר לפעילות', 'Unarchive') : t('העבר להיסטוריה', 'Move to history')}</Button>
            <Button variant="danger" onClick={async () => { if (await confirmAsk(t('למחוק לצמיתות?', 'Delete permanently?'), t('מחק', 'Delete'))) { await db.competitions.delete(edit.id); setEdit(null) } }}>{t('מחק', 'Delete')}</Button>
          </div>
        </div>}
      </Sheet>
    </div>
  )
}

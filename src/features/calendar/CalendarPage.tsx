import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { dayFor, pickProgram } from '../../db/training'
import type { CalEvent, EventType } from '../../db/types'
import { uid } from '../../lib/id'
import { useT, WEEKDAYS_HE, WEEKDAYS_EN } from '../../lib/i18n'
import { useSettings } from '../../db/settings'
import { accessState } from '../../lib/access'
import { todayKey, addDays, weekStart, monthStart, monthEnd, rangeKeys, weekdayOfKey, formatKey } from '../../lib/dates'
import { PageHeader, Card, Button, Sheet, TextInput, Field, Select, TextArea, Chip, Toggle, confirmAsk, cx } from '../../components/ui'

type Item = { key: string; date: string; type: EventType; title: string; done?: boolean; event?: CalEvent }
const ICON: Record<EventType, string> = { training: '🏋️', rest: '🛌', menu: '🍽', cardio: '🏃', checkin: '📋', measure: '📏', photos: '📸', posing: '🕺', competition: '🏆', bloodwork: '🩸', task: '✅' }

export default function CalendarPage() {
  const { t, lang } = useT()
  const s = useSettings()
  const [view, setView] = useState<'day' | 'week' | 'month'>('week')
  const [anchor, setAnchor] = useState(todayKey())
  const [edit, setEdit] = useState<CalEvent | null>(null)
  const range = view === 'day' ? { from: anchor, to: anchor } : view === 'week' ? { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) } : { from: weekStart(monthStart(anchor)), to: addDays(weekStart(monthEnd(anchor)), 6) }
  const locked = accessState(s).locked // coaching ended: the coach's plan and menus are not shown
  const items = useLiveQuery(async () => {
    const b = { from: range.from, to: range.to }
    const [events, programs, sessions, days, plans, cardio, meas, photos, comps, checkins] = await Promise.all([
      db.events.where('date').between(b.from, b.to, true, true).toArray(), db.programs.toArray(), db.sessions.where('date').between(b.from, b.to, true, true).toArray(),
      db.days.where('date').between(b.from, b.to, true, true).toArray(), db.mealPlans.toArray(), db.cardio.where('date').between(b.from, b.to, true, true).toArray(),
      db.measurements.where('date').between(b.from, b.to, true, true).toArray(), db.photos.where('date').between(b.from, b.to, true, true).toArray(),
      db.competitions.toArray(), db.checkins.where('date').between(b.from, b.to, true, true).toArray(),
    ])
    const out: Item[] = []
    for (const d of rangeKeys(b.from, b.to)) {
      // the workout planned for this date, from the active plan's rotation (or its weekly map)
      const day = locked ? undefined : dayFor(pickProgram(programs, s.activeProgramId, d), d)
      const sess = sessions.filter((x) => x.date === d && x.status === 'done')
      if (sess.length) sess.forEach((x) => out.push({ key: x.id, date: d, type: 'training', title: x.name, done: true }))
      else if (day) out.push({ key: `p${d}`, date: d, type: day.isRest ? 'rest' : 'training', title: day.name })
      const dm = days.find((x) => x.date === d)
      const menu = plans.find((p) => p.id === dm?.mealPlanId)
      if (menu && !locked) out.push({ key: `m${d}`, date: d, type: 'menu', title: menu.name })
      cardio.filter((c) => c.date === d).forEach((c) => out.push({ key: c.id, date: d, type: 'cardio', title: `${c.type} ${c.minutes ?? ''}′`, done: true }))
      if (!locked && weekdayOfKey(d) === s.checkInWeekday) out.push({ key: `c${d}`, date: d, type: 'checkin', title: 'Check-in', done: checkins.some((c) => c.date === d && c.status === 'sent') })
      if (meas.some((m) => m.date === d)) out.push({ key: `me${d}`, date: d, type: 'measure', title: t('מדידות', 'Measurements'), done: true })
      if (photos.some((p) => p.date === d && !['meal', 'background', 'avatar'].includes(p.category))) out.push({ key: `ph${d}`, date: d, type: 'photos', title: t('תמונות', 'Photos'), done: true })
      comps.filter((c) => c.date === d).forEach((c) => out.push({ key: c.id, date: d, type: 'competition', title: c.name }))
    }
    events.forEach((e) => out.push({ key: e.id, date: e.date, type: e.type, title: `${e.time ? e.time + ' ' : ''}${e.title}`, done: e.done, event: e }))
    return out
  }, [range.from, range.to, s.checkInWeekday, s.activeProgramId, locked]) ?? []
  const wd = lang === 'he' ? WEEKDAYS_HE : WEEKDAYS_EN
  const step = (n: number) => setAnchor(view === 'day' ? addDays(anchor, n) : view === 'week' ? addDays(anchor, 7 * n) : (() => { const d = new Date(anchor + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10) })())
  const ItemRow = ({ i, compact }: { i: Item; compact?: boolean }) => (
    <button onClick={() => i.event && setEdit(structuredClone(i.event))} className={cx('w-full text-start truncate rounded-md', compact ? 'text-[10px] px-1' : 'text-sm px-2 py-1.5 bg-surface-2 mb-1', i.done && 'opacity-60', !i.event && 'cursor-default')}>
      {ICON[i.type]} {i.done && !compact && '✓ '}{i.title}
    </button>
  )
  const TYPES: [EventType, string][] = [['posing', t('אימון פוזינג', 'Posing')], ['bloodwork', t('בדיקות דם', 'Bloodwork')], ['task', t('משימה אישית', 'Personal task')], ['training', t('אימון', 'Training')], ['cardio', t('אירובי', 'Cardio')], ['checkin', t('צ׳ק אין', 'Check-in')], ['measure', t('מדידות', 'Measurements')], ['photos', t('תמונות', 'Photos')], ['competition', t('תחרות', 'Competition')], ['menu', t('תפריט', 'Menu')], ['rest', t('מנוחה', 'Rest')]]
  return (
    <div>
      <PageHeader title={t('לוח שנה', 'Calendar')} action={<Button size="sm" onClick={() => setEdit({ id: uid(), date: anchor, type: 'posing', title: '' })}>+</Button>} />
      <div className="px-4 space-y-3">
        <div className="flex gap-2">{(['day', 'week', 'month'] as const).map((v) => <Chip key={v} active={view === v} onClick={() => setView(v)}>{{ day: t('יום', 'Day'), week: t('שבוע', 'Week'), month: t('חודש', 'Month') }[v]}</Chip>)}</div>
        <div className="flex items-center justify-between">
          <Button size="sm" variant="ghost" onClick={() => step(-1)}>{lang === 'he' ? '→' : '←'}</Button>
          <button className="font-bold" onClick={() => setAnchor(todayKey())}>{view === 'month' ? formatKey(anchor, lang, { month: 'long', year: 'numeric' }) : view === 'week' ? `${range.from.slice(5)} – ${range.to.slice(5)}` : formatKey(anchor, lang)}</button>
          <Button size="sm" variant="ghost" onClick={() => step(1)}>{lang === 'he' ? '←' : '→'}</Button>
        </div>
        {view === 'month' ? (
          <div className="grid grid-cols-7 gap-1">
            {wd.map((n) => <div key={n} className="text-[10px] text-mute text-center"><span className="lg:hidden">{n.slice(0, lang === 'he' ? 1 : 3)}</span><span className="hidden lg:inline text-xs">{n}</span></div>)}
            {rangeKeys(range.from, range.to).map((d) => (
              <button key={d} onClick={() => { setAnchor(d); setView('day') }} className={cx('card !rounded-lg min-h-16 lg:min-h-[7.5rem] lg:p-2 lg:flex lg:flex-col p-1 text-start', d.slice(0, 7) !== anchor.slice(0, 7) && 'opacity-40', d === todayKey() && 'border-neon')}>
                <div className="text-[11px] num font-bold">{+d.slice(8)}</div>
                {items.filter((i) => i.date === d).slice(0, 3).map((i) => <div key={i.key} className="text-[9px] lg:text-xs truncate w-full">{ICON[i.type]}<span className="hidden lg:inline"> {i.title}</span></div>)}
              </button>
            ))}
          </div>
        ) : <div className={cx('space-y-3 lg:space-y-0 lg:grid lg:gap-3', view === 'week' && 'lg:grid-cols-4 2xl:grid-cols-7')}>{rangeKeys(range.from, range.to).map((d) => (
          <Card key={d} className={cx('!p-3', d === todayKey() && 'border-neon')}>
            <div className="flex justify-between items-center mb-1.5"><span className="font-bold text-sm">{formatKey(d, lang, { weekday: 'long', day: 'numeric', month: 'short' })}</span>
              <button className="text-neon text-sm" onClick={() => setEdit({ id: uid(), date: d, type: 'task', title: '' })}>+</button></div>
            {items.filter((i) => i.date === d).map((i) => <ItemRow key={i.key} i={i} />)}
            {!items.some((i) => i.date === d) && <div className="text-xs text-mute">—</div>}
          </Card>
        ))}</div>}
        <p className="text-[11px] text-mute">{t('אימונים, תפריטים, אירובי, צ׳ק אין, מדידות ותמונות מוצגים אוטומטית מהנתונים. אירועים שהוספת ידנית ניתנים לעריכה, הזזה ושכפול.', 'Training, menus, cardio, check-ins, measurements and photos appear automatically. Your own events can be edited, moved and duplicated.')}</p>
      </div>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={t('אירוע', 'Event')}>
        {edit && <div className="space-y-3">
          <Field label={t('כותרת', 'Title')}><TextInput value={edit.title} onChange={(v) => setEdit({ ...edit, title: v })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('סוג', 'Type')}><Select value={edit.type} onChange={(v) => setEdit({ ...edit, type: v })} options={TYPES.map(([v, l]) => ({ value: v, label: `${ICON[v]} ${l}` }))} /></Field>
            <Field label={t('תאריך (להזזה)', 'Date (move)')}><input type="date" className="field" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></Field>
            <Field label={t('שעה', 'Time')}><input type="time" className="field" value={edit.time ?? ''} onChange={(e) => setEdit({ ...edit, time: e.target.value || undefined })} /></Field>
            <div className="pt-5"><Toggle checked={!!edit.done} onChange={(v) => setEdit({ ...edit, done: v })} label={t('בוצע', 'Done')} /></div>
          </div>
          <TextArea value={edit.notes} onChange={(v) => setEdit({ ...edit, notes: v })} placeholder={t('הערות', 'Notes')} rows={2} />
          <Button className="w-full" disabled={!edit.title.trim()} onClick={async () => { await db.events.put(edit); setEdit(null) }}>{t('שמור', 'Save')}</Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={async () => { await db.events.put({ ...edit, id: uid(), date: addDays(edit.date, 7) }); setEdit(null) }}>⧉ {t('שכפל לשבוע הבא', 'Duplicate +1 week')}</Button>
            <Button variant="danger" onClick={async () => { if (await confirmAsk(t('למחוק את האירוע?', 'Delete event?'), t('מחק', 'Delete'))) { await db.events.delete(edit.id); setEdit(null) } }}>{t('מחק', 'Delete')}</Button>
          </div>
        </div>}
      </Sheet>
    </div>
  )
}

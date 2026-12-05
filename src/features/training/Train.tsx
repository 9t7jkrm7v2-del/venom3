import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { newProgram, saveProgram, cloneProgram, startWorkout, activeProgram, dayFor } from '../../db/training'
import { todayKey, fmtDuration, shortDate } from '../../lib/dates'
import { useT, WEEKDAYS_HE, WEEKDAYS_EN } from '../../lib/i18n'
import { PageHeader, Card, Button, Sheet, TextInput, Empty, confirmAsk, toast, Chip, cx } from '../../components/ui'
import { Icon } from '../../components/Icons'
import { LibraryTab } from './ExerciseLibrary'
import type { PlanExercise } from '../../db/types'
import { setVolume, sum } from '../../lib/calc'

export default function Train() {
  const { t, lang } = useT()
  const nav = useNavigate()
  const [tab, setTab] = useState<'days' | 'programs' | 'library' | 'history' | 'exercises'>('days')
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [name, setName] = useState('')
  const programs = useLiveQuery(() => db.programs.orderBy('name').toArray(), []) ?? []
  const current = useLiveQuery(() => activeProgram(todayKey()), [programs.length])
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().limit(60).toArray(), []) ?? []
  const allSets = useLiveQuery(() => db.sets.toArray(), []) ?? []
  const exercises = [...new Map(allSets.map((s) => [s.exerciseKey, s.exerciseName])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  const active = programs.filter((p) => !p.archived)
  const archived = programs.filter((p) => p.archived)
  const todayDay = dayFor(current, todayKey())
  useEffect(() => { if (todayDay && openDay === null) setOpenDay(todayDay.id) }, [todayDay?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const wdn = lang === 'he' ? WEEKDAYS_HE : WEEKDAYS_EN
  const weekdaysOf = (dayId: string) => Object.entries(current?.weekMap ?? {}).filter(([, v]) => v === dayId).map(([k]) => wdn[+k]).join(', ')

  return (
    <div>
      <PageHeader title={t('אימונים', 'Training')} sub={current ? current.name : undefined}
        action={current ? <Button size="sm" variant="soft" onClick={() => nav(`/train/program/${current.id}`)}><Icon name="edit" className="size-4 inline" /> {t('עריכה', 'Edit')}</Button> : undefined} />
      <div className="px-4 space-y-3">
        {tab === 'days' && (<>
          {!current && <Empty action={<Button onClick={() => { setName(''); setNewOpen(true) }}>+ {t('צור תוכנית', 'Create plan')}</Button>}>{t('אין תוכנית פעילה. צור תוכנית חדשה או ייבא מהפרופיל ← ייבוא.', 'No active plan. Create one or import from Profile → Import.')}</Empty>}
          {current?.days.filter((d) => !d.isRest).map((d) => {
            const open = openDay === d.id
            const isToday = todayDay?.id === d.id
            return (
              <section key={d.id} className={cx('card overflow-hidden', isToday && 'border-venom/70')}>
                <button className="w-full flex items-center gap-3 p-4 text-start" onClick={() => setOpenDay(open ? null : d.id)}>
                  <div className="flex-1 min-w-0">
                    <div className="display text-xl truncate">{d.name}</div>
                    <div className="text-xs text-mute truncate">{d.exercises.length} {t('תרגילים', 'exercises')} · {d.exercises.reduce((a, e) => a + e.sets.length, 0)} {t('סטים', 'sets')}{weekdaysOf(d.id) && ` · ${weekdaysOf(d.id)}`}</div>
                  </div>
                  {isToday && <span className="text-[10px] px-2 py-1 rounded-full bg-venom/25 text-neon font-bold">{t('היום', 'TODAY')}</span>}
                  <Icon name="chevron" className={cx('size-5 text-mute transition', open ? 'rotate-90' : 'rtl:rotate-180')} />
                </button>
                {open && (
                  <div className="px-4 pb-4 space-y-2">
                    {d.exercises.map((e, i) => (
                      <div key={e.id} className="flex gap-3 rounded-xl bg-surface-2/70 p-2.5">
                        <ExThumb url={e.mediaUrl} n={i + 1} />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold ltr text-start truncate">{e.name}</div>
                          <div className="text-xs text-silver num">{e.sets.length} × {repRange(e) ?? '—'}{e.restSec ? ` · ${e.restSec}s` : ''}</div>
                          {e.coachNotes && <div className="text-xs text-mute mt-0.5 line-clamp-2" dir="auto">📝 {e.coachNotes}</div>}
                        </div>
                      </div>
                    ))}
                    {d.notes && <p className="text-xs text-mute" dir="auto">{d.notes}</p>}
                    <Button size="lg" className="w-full" disabled={!d.exercises.length} onClick={async () => { await startWorkout({ program: current, day: d }); nav('/train/live') }}>Start Workout</Button>
                  </div>
                )}
              </section>
            )
          })}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="soft" onClick={async () => { await startWorkout({ name: t('אימון חופשי', 'Free workout') }); nav('/train/live') }}>{t('אימון חופשי', 'Free workout')}</Button>
            <Button variant="soft" onClick={() => setTab('programs')}>{t('כל התוכניות', 'All plans')}</Button>
          </div>
        </>)}
        <div className="flex gap-2 overflow-x-auto pt-1">
          <Chip active={tab === 'days'} onClick={() => setTab('days')}>{t('ימי אימון', 'Days')}</Chip>
          <Chip active={tab === 'programs'} onClick={() => setTab('programs')}>{t('תוכניות', 'Plans')}</Chip>
          <Chip active={tab === 'library'} onClick={() => setTab('library')}>{t('מאגר תרגילים', 'Library')}</Chip>
          <Chip active={tab === 'history'} onClick={() => setTab('history')}>{t('היסטוריה', 'History')}</Chip>
          <Chip active={tab === 'exercises'} onClick={() => setTab('exercises')}>{t('שיאים', 'PRs')}</Chip>
        </div>

        {tab === 'programs' && (<>
          <Button className="w-full" onClick={() => { setName(''); setNewOpen(true) }}>+ {t('תוכנית חדשה', 'New plan')}</Button>
          {!active.length && <Empty action={<Button onClick={() => setNewOpen(true)}>{t('צור תוכנית ראשונה', 'Create first program')}</Button>}>{t('אין עדיין תוכניות. אפשר ליצור ידנית או לייבא מ-MORE ← ייבוא.', 'No programs yet. Create one or import from MORE → Import.')}</Empty>}
          {active.map((p) => (
            <Card key={p.id} onClick={() => nav(`/train/program/${p.id}`)}>
              <div className="flex justify-between items-start gap-2">
                <div>
                  <div className="display text-xl">{p.name}</div>
                  <div className="text-xs text-mute">{p.days.filter((d) => !d.isRest).length} {t('ימי אימון', 'training days')}{p.startDate && ` · ${p.startDate}${p.endDate ? ` → ${p.endDate}` : ''}`}{p.coach && ` · ${p.coach}`}</div>
                </div>
                {current?.id === p.id && <span className="text-[10px] px-2 py-1 rounded-full bg-venom/25 text-neon font-bold">ACTIVE</span>}
              </div>
              <div className="flex gap-2 mt-3" onClick={(e) => e.stopPropagation()}>
                <Button size="sm" variant="outline" onClick={async () => { await saveProgram(cloneProgram(p, `${p.name} (copy)`)); toast(t('שוכפל', 'Duplicated')) }}>{t('שכפל', 'Duplicate')}</Button>
                <Button size="sm" variant="outline" onClick={async () => { await saveProgram({ ...p, archived: true }); toast(t('הועבר לארכיון', 'Archived')) }}>{t('לארכיון', 'Archive')}</Button>
              </div>
            </Card>
          ))}
          {archived.length > 0 && (
            <Card title={t('ארכיון', 'Archive')}>
              {archived.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 border-b border-line last:border-0">
                  <button className="text-start" onClick={() => nav(`/train/program/${p.id}`)}>{p.name}</button>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => saveProgram({ ...p, archived: false })}>{t('שחזר', 'Restore')}</Button>
                    <Button size="sm" variant="ghost" className="text-bad" onClick={async () => { if (await confirmAsk(t(`למחוק את "${p.name}" לצמיתות? היסטוריית האימונים תישמר.`, `Delete "${p.name}"? Workout history is kept.`), t('מחק', 'Delete'))) await db.programs.delete(p.id) }}>{t('מחק', 'Delete')}</Button>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </>)}

        {tab === 'library' && <LibraryTab />}

        {tab === 'history' && (
          sessions.length ? sessions.map((s) => {
            const sets = allSets.filter((x) => x.sessionId === s.id && x.completed && !x.skipped)
            const vol = sum(sets.map(setVolume))
            return (
              <Card key={s.id} onClick={() => nav(s.status === 'active' ? '/train/live' : `/train/session/${s.id}`)}>
                <div className="flex justify-between"><div className="font-bold">{s.name}</div><div className="text-xs text-mute num">{shortDate(s.date)}</div></div>
                <div className="text-xs text-mute mt-1 num">
                  {s.status === 'active' ? '⚡ ' + t('פעיל', 'active') : s.endedAt ? fmtDuration(s.endedAt - s.startedAt) : ''} · {sets.length} {t('סטים', 'sets')}{vol !== undefined && ` · ${Math.round(vol).toLocaleString()} kg ${t('נפח', 'volume')}`}
                  {sets.some((x) => x.isPR) && ' · 🏆 PR'}
                </div>
              </Card>
            )
          }) : <Empty>{t('עוד לא נשמרו אימונים.', 'No workouts yet.')}</Empty>
        )}

        {tab === 'exercises' && (
          exercises.length ? <Card>{exercises.map(([k, n]) => (
            <button key={k} onClick={() => nav(`/train/exercise/${encodeURIComponent(k)}`)} className="w-full flex justify-between py-2.5 border-b border-line last:border-0 text-start">
              <span className="ltr">{n}</span><span className="text-mute">›</span>
            </button>))}</Card> : <Empty>{t('שיאים וגרפים יופיעו אחרי האימון הראשון.', 'PRs and charts appear after your first workout.')}</Empty>
        )}
      </div>

      <Sheet open={newOpen} onClose={() => setNewOpen(false)} title={t('תוכנית חדשה', 'New program')}>
        <TextInput value={name} onChange={setName} placeholder={t('שם התוכנית', 'Program name')} autoFocus />
        <Button className="w-full mt-3" disabled={!name.trim()} onClick={async () => { const p = newProgram(name.trim()); await saveProgram(p); setNewOpen(false); nav(`/train/program/${p.id}`) }}>{t('צור', 'Create')}</Button>
      </Sheet>
    </div>
  )
}

function repRange(e: PlanExercise): string | undefined {
  const r = [...new Set(e.sets.filter((s) => s.type !== 'warmup').map((s) => s.reps).filter(Boolean))]
  return r.length ? r.join(' / ') : undefined
}
const isImg = (u?: string) => !!u && /\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(u)
function ExThumb({ url, n }: { url?: string; n: number }) {
  if (isImg(url)) return <img src={url} alt="" loading="lazy" className="size-12 rounded-lg object-cover shrink-0 bg-surface" />
  return <span className="size-12 rounded-lg shrink-0 grid place-items-center bg-venom/15 text-neon font-black num">{n}</span>
}

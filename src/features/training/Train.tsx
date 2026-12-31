import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { newProgram, newDay, saveProgram, cloneProgram, startWorkout, activeProgram, dayFor, rotationIndex } from '../../db/training'
import { todayKey, fmtDuration, shortDate, addDays } from '../../lib/dates'
import { useT, WEEKDAYS_HE, WEEKDAYS_EN } from '../../lib/i18n'
import { PageHeader, Card, Button, Sheet, TextInput, Field, Empty, confirmAsk, toast, Chip, fmt, cx } from '../../components/ui'
import { Icon } from '../../components/Icons'
import { LibraryTab } from './ExerciseLibrary'
import type { PlanExercise, SetLog } from '../../db/types'
import { setVolume, sum, isNum, estimate1RM } from '../../lib/calc'
import { useUnit } from '../../lib/units'
import { useIsTrainee } from '../../db/role'
import { useExName } from '../../lib/exName'
import { saveSettings } from '../../db/settings'

export default function Train() {
  const xn = useExName()
  const { t, lang } = useT()
  const nav = useNavigate()
  const trainee = useIsTrainee()
  const unit = useUnit()
  const [tab, setTab] = useState<'days' | 'programs' | 'library' | 'history' | 'exercises'>('days')
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [rotOpen, setRotOpen] = useState(false)
  const [name, setName] = useState('')
  const [trainN, setTrainN] = useState(5)
  const [restN, setRestN] = useState(2)
  const programs = useLiveQuery(() => db.programs.orderBy('name').toArray(), []) ?? []
  const current = useLiveQuery(() => activeProgram(todayKey()), [programs.length])
  const sessions = useLiveQuery(() => db.sessions.orderBy('startedAt').reverse().limit(60).toArray(), []) ?? []
  const allSets = useLiveQuery(() => db.sets.toArray(), []) ?? []
  const exercises = [...new Map(allSets.map((s) => [s.exerciseKey, s.exerciseName])).entries()].sort((a, b) => a[1].localeCompare(b[1]))
  // best set per exercise: heaviest weight (ties → more reps), with its date and estimated 1RM
  const best = new Map<string, SetLog>()
  for (const x of allSets) {
    if (!x.completed || x.skipped || !isNum(x.weight) || !x.reps) continue
    const b = best.get(x.exerciseKey)
    if (!b || x.weight! > b.weight! || (x.weight === b.weight && x.reps > (b.reps ?? 0))) best.set(x.exerciseKey, x)
  }
  const active = programs.filter((p) => !p.archived)
  const archived = programs.filter((p) => p.archived)
  const todayDay = dayFor(current, todayKey())
  useEffect(() => { if (todayDay && openDay === null) setOpenDay(todayDay.id) }, [todayDay?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const wdn = lang === 'he' ? WEEKDAYS_HE : WEEKDAYS_EN
  const rIdx = current ? rotationIndex(current, todayKey()) : undefined
  const weekdaysOf = (dayId: string) => current?.rotation ? current.rotation.order.map((id, i) => (id === dayId ? `${t('יום', 'Day')} ${i + 1}` : '')).filter(Boolean).join(', ') : Object.entries(current?.weekMap ?? {}).filter(([, v]) => v === dayId).map(([k]) => wdn[+k]).join(', ')

  return (
    <div>
      <PageHeader title={t('אימונים', 'Training')} sub={current ? current.name : undefined}
        action={current && !trainee ? <Button size="sm" variant="soft" onClick={() => nav(`/train/program/${current.id}`)}><Icon name="edit" className="size-4 inline" /> {t('עריכה', 'Edit')}</Button> : undefined} />
      <div className="px-4 space-y-3 desk-2">
        {tab === 'days' && (<>
          {current?.rotation && rIdx !== undefined && (
            <button onClick={() => !trainee && setRotOpen(true)} className="desk-full w-full card p-3 flex items-center justify-between text-start">
              <span className="text-sm">🔁 {t('סבב של', 'Rotation of')} {current.rotation.order.length} {t('ימים', 'days')} · {t('היום', 'Today')}: <b>{t('יום', 'Day')} {rIdx + 1}</b> — {current.days.find((d) => d.id === current.rotation!.order[rIdx])?.name}</span>
              {!trainee && <span className="text-xs text-neon">{t('שנה', 'Change')}</span>}
            </button>
          )}
          {!current && <div className="desk-full">{trainee ? <Empty>{t('המאמן עוד לא הגדיר לך תוכנית אימון.', 'Your coach has not set a plan yet.')}</Empty> : <Empty action={<div className="flex gap-2 justify-center flex-wrap"><Button onClick={() => setTab('programs')}>{t('בחירה מהתוכניות', 'Pick a plan')}</Button><Button variant="soft" onClick={() => nav('/more/import')}>{t('ייבוא', 'Import')}</Button></div>}>{t('אין תוכנית פעילה. בחר תוכנית מהמאגר שלך, בנה חדשה, או ייבא קובץ.', 'No active plan. Pick one, build one, or import a file.')}</Empty>}</div>}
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
                          <div className="font-semibold text-start truncate" dir="auto">{xn(e.name)}</div>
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
          <div className="grid grid-cols-2 gap-2 desk-full lg:max-w-xl">
            <Button variant="soft" onClick={async () => { await startWorkout({ name: t('אימון חופשי', 'Free workout') }); nav('/train/live') }}>{t('אימון חופשי', 'Free workout')}</Button>
            {trainee ? <Button variant="soft" onClick={() => setTab('history')}>{t('היסטוריה', 'History')}</Button> : <Button variant="soft" onClick={() => setTab('programs')}>{t('כל התוכניות', 'All plans')}</Button>}
          </div>
          {!trainee && <Button variant="outline" className="w-full desk-full lg:max-w-xl" onClick={() => { setName(''); setNewOpen(true) }}>+ {t('בניית תוכנית חדשה', 'Build a new plan')}</Button>}
        </>)}
        <div className="desk-full lg:order-first flex gap-2 overflow-x-auto pt-1">
          <Chip active={tab === 'days'} onClick={() => setTab('days')}>{t('ימי אימון', 'Days')}</Chip>
          {!trainee && <Chip active={tab === 'programs'} onClick={() => setTab('programs')}>{t('תוכניות', 'Plans')}</Chip>}
          {!trainee && <Chip active={tab === 'library'} onClick={() => setTab('library')}>{t('מאגר תרגילים', 'Library')}</Chip>}
          <Chip active={tab === 'history'} onClick={() => setTab('history')}>{t('היסטוריה', 'History')}</Chip>
          <Chip active={tab === 'exercises'} onClick={() => setTab('exercises')}>{t('שיאים', 'PRs')}</Chip>
        </div>

        {tab === 'programs' && !trainee && (<>
          <Button size="lg" className="w-full desk-full lg:w-auto lg:justify-self-start" onClick={() => { setName(''); setNewOpen(true) }}>+ {t('בניית תוכנית', 'Build a plan')}</Button>
          {!active.length && <Empty action={<Button variant="soft" onClick={() => nav('/more/import')}>{t('ייבוא קובץ', 'Import a file')}</Button>}>{t('אין עדיין תוכניות. בנה אחת בכפתור למעלה, או ייבא קובץ.', 'No plans yet. Build one above or import a file.')}</Empty>}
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
                {current?.id !== p.id && <Button size="sm" onClick={async () => { await saveSettings({ activeProgramId: p.id }); toast(t('זו התוכנית הפעילה שלך עכשיו', 'This is your active plan now')) }}>{t('הפעל כתוכנית שלי', 'Make it my plan')}</Button>}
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

        {tab === 'library' && !trainee && <div className="desk-full space-y-3"><LibraryTab /></div>}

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
          exercises.length ? <Card className="desk-full lg:grid lg:grid-cols-2 lg:gap-x-10">{exercises.map(([k, n]) => (
            <button key={k} onClick={() => nav(`/train/exercise/${encodeURIComponent(k)}`)} className="w-full flex items-center justify-between gap-3 py-3 border-b border-line last:border-0 text-start">
              <span className="min-w-0"><span className="block font-semibold truncate" dir="auto">{xn(n)}</span>
                {best.get(k) && <span className="block text-[11px] text-mute num">{shortDate(best.get(k)!.date)}{isNum(estimate1RM(best.get(k)!.weight, best.get(k)!.reps)) && ` · 1RM ${t('משוער', 'est.')} ${fmt(unit.show(estimate1RM(best.get(k)!.weight, best.get(k)!.reps)), 0)} ${unit.label}`}</span>}</span>
              {best.get(k) ? <span className="shrink-0 text-end"><b className="num text-lg ltr inline-block">{fmt(unit.show(best.get(k)!.weight), 1)} <span className="text-xs text-mute">{unit.label}</span> × {best.get(k)!.reps}</b></span> : <span className="text-mute">›</span>}
            </button>))}</Card> : <Empty>{t('שיאים וגרפים יופיעו אחרי האימון הראשון.', 'PRs and charts appear after your first workout.')}</Empty>
        )}
      </div>

      <Sheet open={rotOpen} onClose={() => setRotOpen(false)} title={t('איזה יום בסבב היום?', 'Which rotation day is today?')}>
        <div className="space-y-2">
          {current?.rotation?.order.map((id, i) => { const d = current.days.find((x) => x.id === id); return (
            <button key={i} className={cx('w-full p-3 rounded-2xl text-start flex justify-between', i === rIdx ? 'bg-venom/25 border border-venom' : 'bg-surface-2')}
              onClick={async () => { await saveProgram({ ...current, rotation: { ...current.rotation!, anchor: addDays(todayKey(), -i) } }); setRotOpen(false); toast(t('עודכן', 'Updated')) }}>
              <span>{t('יום', 'Day')} {i + 1}</span><span className="font-bold">{d?.name ?? '—'}</span>
            </button>) })}
        </div>
      </Sheet>
      <Sheet open={newOpen} onClose={() => setNewOpen(false)} title={t('בניית תוכנית', 'Build a plan')}>
        <div className="space-y-4">
          <Field label={t('שם התוכנית', 'Plan name')}><TextInput value={name} onChange={setName} placeholder={t('למשל: מסה — שלב 1', 'e.g. Mass — phase 1')} autoFocus /></Field>
          {([[t('ימי אימון', 'Training days'), trainN, setTrainN, 1, 7], [t('ימי מנוחה', 'Rest days'), restN, setRestN, 0, 6]] as const).map(([label, v, setV, min, max]) => (
            <div key={label} className="flex items-center justify-between">
              <span className="font-semibold">{label}</span>
              <div className="flex items-center gap-3">
                <button className="size-11 rounded-xl bg-surface-2 text-xl" onClick={() => setV(Math.max(min, v - 1))} aria-label="-">−</button>
                <span className="w-8 text-center text-2xl font-black num">{v}</span>
                <button className="size-11 rounded-xl bg-surface-2 text-xl" onClick={() => setV(Math.min(max, v + 1))} aria-label="+">+</button>
              </div>
            </div>
          ))}
          <div className="flex gap-1 ltr">{planLayout(trainN, restN).map((r, i) => <span key={i} className={cx('flex-1 h-8 rounded-lg grid place-items-center text-[10px] font-bold', r ? 'bg-surface-2 text-mute' : 'bg-venom/30 text-neon')}>{r ? 'R' : 'T'}</span>)}</div>
          <p className="text-xs text-mute">{trainN + restN === 7 ? t('7 ימים: הימים ישובצו אוטומטית מראשון עד שבת, ושבת תהיה יום מנוחה. אפשר לשנות אחר כך.', '7 days: auto-assigned Sunday→Saturday with Saturday as rest. You can change it later.') : t('אחרי האישור תוכל לשבץ את הימים לימי השבוע בעריכת התוכנית.', 'You can assign days to weekdays in the plan editor.')}</p>
          <Button size="lg" className="w-full" disabled={!name.trim()} onClick={async () => {
            const layout = planLayout(trainN, restN)
            let n = 0
            const days = layout.map((rest) => (rest ? newDay(t('מנוחה', 'Rest'), true) : newDay(`${t('יום', 'Day')} ${++n}`)))
            const p = newProgram(name.trim())
            p.days = days
            if (days.length === 7) p.weekMap = Object.fromEntries(days.map((d, i) => [i, d.id]))
            await saveProgram(p); setNewOpen(false); nav(`/train/program/${p.id}?open=${days.find((d) => !d.isRest)?.id ?? ''}`)
          }}>{t('אישור — בנה את התוכנית', 'Confirm — build plan')}</Button>
        </div>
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

/** Spread rest days evenly through the week; when there is a rest day, the last slot (Saturday) is rest. true = rest. */
export function planLayout(train: number, rest: number): boolean[] {
  const total = train + rest
  const out = Array<boolean>(total).fill(false)
  for (let k = 0; k < rest; k++) out[Math.round(total - 1 - (k * total) / rest)] = true
  return out
}

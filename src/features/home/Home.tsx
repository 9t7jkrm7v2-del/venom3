import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ResponsiveContainer, AreaChart, Area, YAxis } from 'recharts'
import { db } from '../../db/db'
import { useSettings } from '../../db/settings'
import { activeProgram, dayFor, startWorkout } from '../../db/training'
import { patchDay, menuFor } from '../../db/nutrition'
import { currentPhase } from '../../db/competition'
import { todayKey, addDays, timeHM, formatKey, inShabbatWindow } from '../../lib/dates'
import { totals, sum, mean, isNum, dairyAllowedAt } from '../../lib/calc'
import { useT, muscleLabel } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { uid } from '../../lib/id'
import { Button, Ring, Bar, NumInput, Sheet, fmt, cx } from '../../components/ui'
import { Icon } from '../../components/Icons'
import { useNow } from '../../lib/timers'

function Tile({ title, icon, children, onClick, className }: { title: string; icon?: string; children: React.ReactNode; onClick?: () => void; className?: string }) {
  return (
    <section onClick={onClick} className={cx('card p-4 animate-rise', onClick && 'cursor-pointer active:scale-[.99] transition', className)}>
      <div className="flex items-center gap-2 mb-3 text-mute">
        {icon && <Icon name={icon} className="size-4" />}
        <h3 className="text-xs font-semibold tracking-wider uppercase">{title}</h3>
      </div>
      {children}
    </section>
  )
}

export default function Home() {
  const { t, lang } = useT()
  const s = useSettings()
  const nav = useNavigate()
  const unit = useUnit()
  const today = todayKey()
  const now = useNow()
  const [sheet, setSheet] = useState<null | 'steps' | 'weight'>(null)
  const [val, setVal] = useState<number | undefined>()

  const d = useLiveQuery(async () => {
    const [prog, day, logs, cardio, weights, comps, tasks, supps, menu, sessions, events] = await Promise.all([
      activeProgram(today), db.days.get(today), db.foodLogs.where('date').equals(today).toArray(),
      db.cardio.where('date').equals(today).toArray(), db.weights.where('date').between(addDays(today, -30), today, true, true).sortBy('date'),
      db.competitions.toArray(), db.tasks.toArray(), db.supplements.filter((x) => x.active).toArray(), menuFor(today),
      db.sessions.where('date').equals(today).toArray(), db.events.where('date').between(today, addDays(today, 30), true, true).toArray(),
    ])
    return { prog, day, logs, cardio, weights, comps, tasks, supps, menu, sessions, events }
  }, [today])
  if (!d) return <div className="p-10" />
  const { prog, day, logs, cardio, weights, comps, tasks, supps, menu, sessions, events } = d
  const wd = dayFor(prog, today)
  const active = sessions.find((x) => x.status === 'active')
  const done = sessions.find((x) => x.status === 'done')
  const eaten = totals(logs.map((l) => l.item))
  const goal = { kcal: menu?.kcal ?? s.goals.kcal, protein: menu?.protein ?? s.goals.protein, carbs: menu?.carbs ?? s.goals.carbs, fat: menu?.fat ?? s.goals.fat }
  const burned = sum(cardio.map((c) => c.kcal))
  const cardioMin = sum(cardio.map((c) => c.minutes))
  const phase = currentPhase(comps, today)

  // Daily progress = share of today's planned items that are done (only things that are actually planned count)
  const items: { label: string; done: boolean }[] = []
  if (wd && !wd.isRest) items.push({ label: t('אימון', 'Workout'), done: !!done })
  for (const m of menu?.meals ?? []) items.push({ label: m.name, done: !!day?.completedMeals?.includes(m.id) })
  for (const x of supps) items.push({ label: x.name, done: !!day?.supplementsTaken?.includes(x.id) })
  for (const x of tasks.filter((x) => x.active && (x.daily || x.date === today))) items.push({ label: x.title, done: !!day?.tasksDone?.includes(x.id) })
  if (s.goals.waterMl) items.push({ label: t('מים', 'Water'), done: (day?.waterMl ?? 0) >= s.goals.waterMl })
  const pct = items.length ? Math.round((items.filter((i) => i.done).length / items.length) * 100) : undefined

  const wChart = weights.map((w) => ({ date: w.date, kg: unit.show(w.kg, 2) }))
  const thisW = mean(weights.filter((w) => w.date > addDays(today, -7)).map((w) => w.kg))
  const prevW = mean(weights.filter((w) => w.date > addDays(today, -14) && w.date <= addDays(today, -7)).map((w) => w.kg))
  const delta = isNum(thisW) && isNum(prevW) ? thisW - prevW : undefined
  const muscles = [...new Set((wd?.exercises ?? []).map((e) => e.muscle).filter(Boolean))].map((m) => muscleLabel(m, lang))

  // Next session: next timed calendar event, else next scheduled training day
  const nowHM = timeHM(now)
  const nextEvent = events.filter((e) => !e.done && (e.date > today || (e.date === today && (!e.time || e.time >= nowHM)))).sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))[0]
  let nextTrain: { date: string; name: string } | undefined
  for (let i = 1; i <= 7 && prog; i++) { const k = addDays(today, i); const x = dayFor(prog, k); if (x && !x.isRest) { nextTrain = { date: k, name: x.name }; break } }
  const dairyAt = day?.lastMeatTs ? dairyAllowedAt(day.lastMeatTs, s.meatDairyWaitH) : undefined

  return (
    <div className="px-4 space-y-3 pt-1">
      {inShabbatWindow(s.shabbat, new Date(now)) && <div className="card p-3 text-sm">🕯️ {t('שבת שלום — התזכורות מושתקות. אפשר להשלים הכול אחרי צאת השבת.', 'Shabbat mode — reminders paused.')}</div>}
      {!s.onboarded && (
        <section className="card p-4 border-venom/60">
          <div className="font-bold mb-1">{t('בוא נתחיל 👋', "Let's start 👋")}</div>
          <p className="text-sm text-silver mb-3">{t('3 צעדים קצרים: הפרופיל שלך, תוכנית אימון, תפריט.', '3 quick steps: profile, training plan, menu.')}</p>
          <div className="grid grid-cols-3 gap-2">
            <Button size="sm" onClick={() => nav('/profile')}>{t('פרופיל', 'Profile')}</Button>
            <Button size="sm" variant="soft" onClick={() => nav('/train')}>{t('אימונים', 'Training')}</Button>
            <Button size="sm" variant="soft" onClick={() => nav('/fuel')}>{t('תפריט', 'Menu')}</Button>
          </div>
        </section>
      )}

      {/* Daily progress */}
      <section className="card p-4 flex items-center gap-4 animate-rise">
        <Ring value={pct ?? 0} max={100} size={84} stroke={9}>
          <div className="font-black text-xl num">{pct !== undefined ? `${pct}%` : '—'}</div>
        </Ring>
        <div className="flex-1 min-w-0">
          <div className="text-xs text-mute font-semibold tracking-wider uppercase">Daily Progress</div>
          <div className="text-sm mt-1">{items.length ? `${items.filter((i) => i.done).length}/${items.length} ${t('הושלמו היום', 'done today')}` : t('אין עדיין משימות מתוכננות להיום', 'Nothing planned for today yet')}</div>
          {phase && <div className="text-xs text-neon mt-1 truncate">{phase.phase.name} · {phase.comp.name}</div>}
        </div>
      </section>

      {/* Today's workout */}
      <Tile title={t('האימון של היום', "Today's Workout")} icon="training">
        {active ? (
          <Button size="lg" className="w-full" onClick={() => nav('/train/live')}>{t('המשך אימון', 'Resume Workout')} · {active.name}</Button>
        ) : done ? (
          <button onClick={() => nav(`/train/session/${done.id}`)} className="w-full flex items-center justify-between">
            <span className="font-bold">✓ {done.name}</span><span className="text-sm text-neon">{t('סיכום', 'Summary')}</span>
          </button>
        ) : wd && !wd.isRest ? (<>
          <div className="display text-2xl">{wd.name}</div>
          <div className="text-sm text-mute mb-3">{muscles.join(' · ') || `${wd.exercises.length} ${t('תרגילים', 'exercises')}`}</div>
          <Button size="lg" className="w-full" onClick={async () => { await startWorkout({ program: prog, day: wd }); nav('/train/live') }}>Start Workout</Button>
        </>) : (
          <button onClick={() => nav('/train')} className="w-full flex items-center justify-between text-start">
            <span className="text-silver">{wd?.isRest ? t('יום מנוחה 🛌', 'Rest day 🛌') : prog ? t('אין אימון משובץ להיום', 'No workout today') : t('עוד אין תוכנית — צור אחת', 'No plan yet — create one')}</span>
            <Icon name="chevron" className="size-5 text-mute rtl:rotate-180" />
          </button>
        )}
      </Tile>

      {/* Nutrition */}
      <Tile title={t('תזונה', 'Nutrition')} icon="nutrition" onClick={() => nav('/fuel')}>
        <div className="flex items-center gap-4">
          <Ring value={eaten.kcal} max={goal.kcal} size={88} stroke={9}>
            <div><div className="font-black num leading-none">{fmt(eaten.kcal)}</div><div className="text-[10px] text-mute num">/ {fmt(goal.kcal)}</div></div>
          </Ring>
          <div className="flex-1 space-y-2">
            {([['protein', 'Protein', 'bg-neon'], ['carbs', 'Carbs', 'bg-sky-400'], ['fat', 'Fat', 'bg-amber-400']] as const).map(([k, l, c]) => (
              <div key={k}><div className="flex justify-between text-xs mb-1"><span>{l}</span><span className="num text-mute ltr">{fmt(eaten[k])}/{fmt(goal[k])}g</span></div><Bar value={eaten[k]} max={goal[k]} color={c} /></div>
            ))}
          </div>
        </div>
        {dairyAt && dairyAt > now && <div className="text-xs text-mute mt-3">🥩 {t('חלבי מ-', 'Dairy from ')}<b className="num text-silver">{timeHM(dairyAt)}</b></div>}
      </Tile>

      {/* Activity */}
      <Tile title={t('פעילות', 'Activity')} icon="cardio">
        <div className="grid grid-cols-4 gap-2 text-center">
          <button onClick={() => { setVal(day?.steps); setSheet('steps') }} className="rounded-2xl bg-surface-2 py-3">
            <Icon name="steps" className="size-5 mx-auto text-emerald-400" /><div className="font-bold num mt-1 text-sm">{fmt(day?.steps)}</div><div className="text-[10px] text-mute">{t('צעדים', 'Steps')}</div>
          </button>
          <button onClick={() => nav('/more/cardio')} className="rounded-2xl bg-surface-2 py-3">
            <Icon name="flame" className="size-5 mx-auto text-orange-400" /><div className="font-bold num mt-1 text-sm">{fmt(burned)}</div><div className="text-[10px] text-mute">{t('נשרפו', 'Burned')}</div>
          </button>
          <button onClick={() => nav('/more/cardio')} className="rounded-2xl bg-surface-2 py-3">
            <Icon name="cardio" className="size-5 mx-auto text-rose-400" /><div className="font-bold num mt-1 text-sm">{fmt(cardioMin)}</div><div className="text-[10px] text-mute">{t('אירובי דק׳', 'Cardio min')}</div>
          </button>
          <button onClick={() => patchDay(today, (x) => ({ waterMl: (x.waterMl ?? 0) + 250 }))} className="rounded-2xl bg-surface-2 py-3" aria-label="+250ml">
            <Icon name="water" className="size-5 mx-auto text-sky-400" /><div className="font-bold num mt-1 text-sm">{fmt(day?.waterMl ? day.waterMl / 1000 : undefined, 2)}L</div><div className="text-[10px] text-neon">+250</div>
          </button>
        </div>
        {burned === undefined && <p className="text-[10px] text-mute mt-2">{t('"נשרפו" מוצג רק לפי קלוריות שהזנת באירובי.', '"Burned" only shows calories you logged.')}</p>}
      </Tile>

      {/* Progress */}
      <Tile title={t('משקל', 'Progress')} icon="scale">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-3xl font-black num ltr">{fmt(unit.show(weights.at(-1)?.kg), 1)}<span className="text-sm text-mute ms-1">{unit.label}</span></div>
            <div className={cx('text-xs num ltr', delta === undefined ? 'text-mute' : 'text-silver')}>{delta !== undefined ? `${delta > 0 ? '+' : ''}${fmt(unit.show(delta), 2)} ${unit.label} / ${t('שבוע', 'week')}` : t('אין מספיק נתונים לשינוי שבועי', 'not enough data for weekly change')}</div>
          </div>
          <Button size="sm" onClick={() => { setVal(undefined); setSheet('weight') }}>+ {t('שקילה', 'Weigh-in')}</Button>
        </div>
        {wChart.length > 1 && (
          <div className="h-20 mt-2 ltr" onClick={() => nav('/body')}>
            <ResponsiveContainer><AreaChart data={wChart} margin={{ top: 4, bottom: 0, left: 0, right: 0 }}>
              <defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A855F7" stopOpacity={0.45} /><stop offset="1" stopColor="#A855F7" stopOpacity={0} /></linearGradient></defs>
              <YAxis hide domain={['dataMin - 0.5', 'dataMax + 0.5']} />
              <Area type="monotone" dataKey="kg" stroke="#A855F7" strokeWidth={2} fill="url(#wg)" />
            </AreaChart></ResponsiveContainer>
          </div>
        )}
      </Tile>

      {/* Next session */}
      <Tile title={t('הבא ביומן', 'Next Session')} icon="schedule" onClick={() => nav('/schedule')}>
        {nextEvent ? <div><div className="font-bold">{nextEvent.title}</div><div className="text-sm text-mute">{formatKey(nextEvent.date, lang, { weekday: 'long', day: 'numeric', month: 'short' })}{nextEvent.time && ` · ${nextEvent.time}`}</div></div>
          : nextTrain ? <div><div className="font-bold">{nextTrain.name}</div><div className="text-sm text-mute">{formatKey(nextTrain.date, lang, { weekday: 'long', day: 'numeric', month: 'short' })}</div></div>
          : <div className="text-sm text-mute">{t('אין משהו מתוכנן', 'Nothing scheduled')}</div>}
      </Tile>

      <div className="text-center text-[10px] tracking-[.5em] text-mute py-3 ltr">BUILT TO EVOLVE</div>

      <Sheet open={sheet === 'steps'} onClose={() => setSheet(null)} title={t('צעדים היום', 'Steps today')}>
        <NumInput value={val} onChange={setVal} decimals={false} autoFocus className="!text-2xl !py-4" />
        <Button size="lg" className="w-full mt-3" onClick={async () => { await patchDay(today, { steps: val }); setSheet(null) }}>{t('שמור', 'Save')}</Button>
      </Sheet>
      <Sheet open={sheet === 'weight'} onClose={() => setSheet(null)} title={`${t('שקילת בוקר', 'Morning weigh-in')} (${unit.label})`}>
        <NumInput value={val} onChange={setVal} autoFocus className="!text-3xl !py-4 font-black" />
        <Button size="lg" className="w-full mt-3" disabled={!val} onClick={async () => { await db.weights.add({ id: uid(), date: today, kg: unit.toKg(val)!, ts: Date.now() }); setSheet(null) }}>{t('שמור', 'Save')}</Button>
      </Sheet>
    </div>
  )
}

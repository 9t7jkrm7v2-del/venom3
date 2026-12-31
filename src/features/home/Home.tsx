import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { useSettings } from '../../db/settings'
import { activeProgram, dayFor, startWorkout } from '../../db/training'
import { patchDay, menuFor } from '../../db/nutrition'
import { currentPhase, nextCompetition } from '../../db/competition'
import { todayKey, formatKey, inShabbatWindow, weekdayOfKey } from '../../lib/dates'
import { totals, sum } from '../../lib/calc'
import { useT, muscleLabel } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { uid } from '../../lib/id'
import { Button, Ring, NumInput, Sheet, fmt, cx } from '../../components/ui'
import { useTools } from '../more/tools'
import { Icon } from '../../components/Icons'
import { Avatar } from '../../components/Avatar'
import { useDesktop } from '../../lib/useDesktop'
import { useNow } from '../../lib/timers'
import logo from '../../assets/logo.svg'
import { useIsTrainee } from '../../db/role'
import { isIOSApp } from '../../native/platform'

const HomeKpis = lazy(() => import('../../cloud/CoachDesk').then((m) => ({ default: m.HomeKpis })))
const HealthStepsCard = lazy(() => import('../../native/HealthStepsCard'))

/**
 * Cover page ("עמוד שער"). Everything shown comes from the user's own data;
 * a widget with no data says so and links to where it is entered.
 */
export default function Home() {
  const { t, lang } = useT()
  const s = useSettings()
  const nav = useNavigate()
  const replyNew = useLiveQuery(() => db.checkins.filter((c) => !!c.coachReplyNew).count(), []) ?? 0
  const unit = useUnit()
  const trainee = useIsTrainee()
  const tools = useTools()
  const wide = useDesktop()
  const today = todayKey()
  const now = useNow()
  const [sheet, setSheet] = useState<null | 'steps' | 'weight'>(null)
  const [val, setVal] = useState<number | undefined>()

  const d = useLiveQuery(async () => {
    const [prog, day, logs, cardio, lastW, comps, supps, menu, sessions, meas] = await Promise.all([
      activeProgram(today), db.days.get(today), db.foodLogs.where('date').equals(today).toArray(),
      db.cardio.where('date').equals(today).toArray(), db.weights.orderBy('date').last(),
      db.competitions.toArray(), db.supplements.filter((x) => x.active).toArray(), menuFor(today),
      db.sessions.where('date').equals(today).toArray(), db.measurements.orderBy('date').reverse().toArray(),
    ])
    const ciSent = (await db.checkins.where('date').equals(today).toArray()).some((c) => c.status === 'sent' && c.kind !== 'daily')
    return { prog, day, logs, cardio, lastW, comps, supps, menu, sessions, meas, ciSent }
  }, [today])
  if (!d) return <div className="min-h-dvh" />
  const { prog, day, logs, cardio, lastW, comps, supps, menu, sessions, meas, ciSent } = d
  const ciDay = weekdayOfKey(today) === s.checkInWeekday

  const wd = dayFor(prog, today)
  const active = sessions.find((x) => x.status === 'active')
  const done = sessions.find((x) => x.status === 'done')
  const eaten = totals(logs.map((l) => l.item))
  const kcalGoal = menu?.kcal ?? s.goals.kcal
  const burned = sum(cardio.map((c) => c.kcal))
  const cardioMin = sum(cardio.map((c) => c.minutes))
  const phase = currentPhase(comps, today)
  const comp = nextCompetition(comps, today)
  const bfM = meas.find((m) => m.bfManual !== undefined || m.bfJP7 !== undefined)
  const bf = bfM ? (bfM.bfMethod === 'manual' ? bfM.bfManual : bfM.bfJP7 ?? bfM.bfManual) : undefined
  const age = s.birthYear ? new Date(now).getFullYear() - s.birthYear : undefined
  const muscles = [...new Set((wd?.exercises ?? []).map((e) => e.muscle).filter(Boolean))].map((m) => muscleLabel(m, lang))
  const suppDone = supps.filter((x) => day?.supplementsTaken?.includes(x.id)).length
  const mealsDone = (menu?.meals ?? []).filter((m) => day?.completedMeals?.includes(m.id)).length
  const hour = new Date(now).getHours()
  const hello = hour < 5 ? t('לילה טוב', 'Good night') : hour < 12 ? t('בוקר טוב', 'Good morning') : hour < 18 ? t('צהריים טובים', 'Good afternoon') : t('ערב טוב', 'Good evening')

  // countdown to the next competition (local midnight of the show day)
  let cd: { d: number; h: number; m: number; s: number } | undefined
  if (comp?.date) {
    const ms = Math.max(0, new Date(`${comp.date}T00:00:00`).getTime() - now)
    cd = { d: Math.floor(ms / 864e5), h: Math.floor(ms / 36e5) % 24, m: Math.floor(ms / 6e4) % 60, s: Math.floor(ms / 1e3) % 60 }
  }

  const stat = (label: string, v: string | undefined, u?: string) => (
    <div className="min-w-0 text-center rounded-xl bg-surface-2/60 py-2">
      <div className="num ltr font-black text-lg leading-none text-white">{v ?? '—'}{v && u && <span className="text-[10px] text-mute ms-0.5 font-semibold">{u}</span>}</div>
      <div className="text-[10px] text-mute mt-1 tracking-wide">{label}</div>
    </div>
  )

  return (
    <div className="gate relative min-h-dvh overflow-x-clip">
      {/* ── HERO ─────────────────────────────── */}
      <div className="gate-orb" aria-hidden />
      <section className="relative pt-[max(env(safe-area-inset-top),1rem)] px-5 pb-6 lg:pt-4">
        <div className="gate-grid" aria-hidden />
        <div className="relative z-10 flex items-center justify-between lg:hidden">
          <div className="flex items-center gap-2">
            <img src={logo} alt="" className="size-7 rounded-lg animate-pulse-glow" />
            <span className="text-[11px] text-silver">{formatKey(today, lang, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            <span className={cx('text-[10px] font-bold px-2 py-0.5 rounded-full', trainee ? 'bg-emerald-400/15 text-emerald-300' : 'bg-venom/25 text-neon')}>{trainee ? t('מתאמן', 'TRAINEE') : t('מאמן', 'COACH')}</span>
          </div>
          <button onClick={() => nav('/profile')} aria-label={t('פרופיל', 'Profile')}><Avatar size={34} /></button>
        </div>

        <div className="gate-hero relative z-10 mt-8 ltr select-none" aria-label="VENOM 3.0">
          <div className="gate-echo display" aria-hidden>VENOM</div>
          <h1 className="gate-title display">VENOM</h1>
          <div className="flex items-end justify-between -mt-3 lg:flex-1 lg:flex-row-reverse lg:mt-0">
            <div className="text-[10px] tracking-[.45em] text-silver/80 pb-3">THE EVOLUTION<br />HAS BEGUN.</div>
            <div className="gate-ver display">3.0</div>
          </div>
        </div>

        <div className="relative z-10 mt-2 gate-marquee ltr" aria-hidden>
          <div>{Array.from({ length: 2 }, (_, k) => <span key={k}>BUILT TO EVOLVE ✦ UNSTOPPABLE ✦ NO DAYS OFF FROM THE PLAN ✦ VENOM 3.0 ✦&nbsp;</span>)}</div>
        </div>
      </section>

      <div className="relative z-10 px-4 space-y-3 -mt-2">
        {inShabbatWindow(s.shabbat, new Date(now)) && <div className="card p-3 text-sm">🕯️ {t('שבת שלום — התזכורות מושתקות.', 'Shabbat mode — reminders paused.')}</div>}

        {!!s.unreadMsgs && s.cloud?.role === 'trainee' && (
          <button onClick={() => nav('/messages')} className="gate-card w-full text-start p-4 flex items-center gap-3 animate-rise border-neon/60">
            <span className="size-11 rounded-2xl grid place-items-center bg-venom/25 text-neon shrink-0 text-xl">💬</span>
            <span className="flex-1 min-w-0"><span className="block font-bold">{s.unreadMsgs === 1 ? t('הודעה חדשה מהמאמן', 'New message from your coach') : t(`${s.unreadMsgs} הודעות חדשות מהמאמן`, `${s.unreadMsgs} new messages from your coach`)}</span><span className="block text-xs text-mute">{t('לחץ כדי לקרוא ולענות.', 'Tap to read and reply.')}</span></span>
            <Icon name="chevron" className="size-5 text-mute rtl:rotate-180" />
          </button>
        )}

        {replyNew > 0 && (
          <button onClick={() => nav('/more/checkin')} className="gate-card w-full text-start p-4 flex items-center gap-3 animate-rise border-neon/60">
            <span className="size-11 rounded-2xl grid place-items-center bg-venom/25 text-neon shrink-0"><Icon name="clipboard" className="size-6" /></span>
            <span className="flex-1 min-w-0"><span className="block font-bold">{t('קיבלת תגובה מהמאמן', 'Your coach replied')}</span><span className="block text-xs text-mute">{t('לחץ כדי לקרוא את התגובה לצ׳ק אין.', 'Tap to read the reply to your check-in.')}</span></span>
            <Icon name="chevron" className="size-5 text-mute rtl:rotate-180" />
          </button>
        )}

        {ciDay && !ciSent && (
          <button onClick={() => nav('/more/checkin')} className="gate-card w-full text-start p-4 flex items-center gap-3 animate-rise border-venom/60">
            <span className="size-11 rounded-2xl grid place-items-center bg-venom/25 text-neon shrink-0"><Icon name="clipboard" className="size-6" /></span>
            <span className="flex-1 min-w-0"><span className="block font-bold">{t('היום יום צ׳ק אין', 'Check-in day')}</span><span className="block text-xs text-mute">{t('הטופס כבר מתמלא מהנתונים שלך. לחץ להשלמה ושליחה.', 'Prefilled from your data. Tap to finish and send.')}</span></span>
            <Icon name="chevron" className="size-5 text-mute rtl:rotate-180" />
          </button>
        )}

        {wide && s.cloud?.role === 'coach' && <Suspense fallback={null}><HomeKpis /></Suspense>}
        <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 lg:items-start">
        <div className="space-y-3 lg:space-y-4">
        {/* ── ATHLETE ─────────────────────────── */}
        <button onClick={() => nav('/profile')} className="gate-card w-full text-start p-4 animate-rise">
          <div className="flex items-center gap-3">
            <span className="gate-avatar"><Avatar size={58} /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-mute">{hello}</div>
              <div className="font-black text-xl truncate" dir="auto">{s.profile.name || t('הוסף את השם שלך', 'Add your name')}</div>
              <div className="text-xs text-neon truncate" dir="auto">{phase ? `${phase.phase.name} · ${phase.comp.name}` : s.profile.goal || t('הגדר מטרה בפרופיל', 'Set a goal in profile')}</div>
            </div>
            <Icon name="chevron" className="size-5 text-mute rtl:rotate-180" />
          </div>
          <div className="grid grid-cols-4 gap-1.5 mt-4 pt-3 border-t border-line/70">
            {stat(t('גיל', 'Age'), age !== undefined ? String(age) : undefined)}
            {stat(t('גובה', 'Height'), s.heightCm ? String(s.heightCm) : undefined, 'cm')}
            {stat(t('משקל', 'Weight'), lastW ? fmt(unit.show(lastW.kg), 1) : undefined, unit.label)}
            {stat(t('שומן', 'Body fat'), bf !== undefined ? fmt(bf, 1) : undefined, '%')}
          </div>
        </button>

        {/* ── COUNTDOWN ───────────────────────── */}
        <section className="gate-card gate-count p-4 animate-rise" onClick={() => nav('/more/pro')}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-mute"><Icon name="trophy" className="size-4 text-neon" /><span className="text-[11px] font-semibold tracking-[.2em] uppercase ltr">Countdown</span></div>
            {comp && <span className="text-[11px] text-silver truncate max-w-[60%]" dir="auto">{comp.name}</span>}
          </div>
          {cd ? (<>
            <div className="mt-3 grid grid-cols-[1.45fr_1fr_1fr_1fr] gap-2 ltr">
              {([[cd.d, t('ימים', 'DAYS')], [cd.h, t('שעות', 'HRS')], [cd.m, t('דקות', 'MIN')], [cd.s, t('שניות', 'SEC')]] as const).map(([v, l], i) => (
                <div key={i} className={cx('rounded-2xl py-3 text-center', i === 0 ? 'bg-venom/25 border border-venom/50' : 'bg-surface-2/80')}>
                  <div className={cx('display num leading-none', i === 0 ? 'text-[2.1rem] text-white text-glow' : 'text-[1.7rem] text-silver')}>{String(v).padStart(2, '0')}</div>
                  <div className="text-[9px] text-mute mt-1.5 tracking-widest">{l}</div>
                </div>
              ))}
            </div>
            <div className="text-[11px] text-mute mt-2.5" dir="auto">{formatKey(comp!.date!, lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{comp!.location && ` · ${comp!.location}`}</div>
          </>) : (
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-sm text-silver">{t('עוד לא הוגדרה תחרות. הוסף תחרות כדי לראות ספירה לאחור.', 'No competition set yet. Add one to start the countdown.')}</span>
              <span className="shrink-0 text-xs px-3 py-1.5 rounded-full bg-venom text-white font-bold">+ {t('תחרות', 'Show')}</span>
            </div>
          )}
        </section>

        {/* ── ACTIVITY ────────────────────────── */}
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => { setVal(day?.steps); setSheet('steps') }} className="gate-card p-4 text-start animate-rise">
            <div className="flex items-center gap-1.5 text-mute text-[11px] font-semibold"><Icon name="steps" className="size-4 text-emerald-400" />{t('צעדים', 'Steps')}</div>
            <div className="flex items-center gap-3 mt-3">
              <Ring value={day?.steps} max={s.goals.steps} size={54} stroke={6} color="#34D399"><span className="text-[10px] num text-mute">{s.goals.steps && day?.steps ? `${Math.min(999, Math.round((day.steps / s.goals.steps) * 100))}%` : ''}</span></Ring>
              <div className="min-w-0">
                <div className="num font-black text-2xl leading-none">{fmt(day?.steps)}</div>
                <div className="text-[10px] text-mute mt-1 num">{s.goals.steps ? `/ ${fmt(s.goals.steps)}` : t('לחץ להזנה', 'Tap to enter')}</div>
              </div>
            </div>
          </button>
          <button onClick={() => nav('/more/cardio')} className="gate-card p-4 text-start animate-rise">
            <div className="flex items-center gap-1.5 text-mute text-[11px] font-semibold"><Icon name="flame" className="size-4 text-orange-400" />{t('קלוריות שנשרפו', 'Burned')}</div>
            <div className="flex items-center gap-3 mt-3">
              <div className="size-[54px] rounded-full grid place-items-center bg-orange-500/10 border border-orange-400/40"><Icon name="flame" className="size-6 text-orange-400" /></div>
              <div className="min-w-0">
                <div className="num font-black text-2xl leading-none">{fmt(burned)}</div>
                <div className="text-[10px] text-mute mt-1">{cardioMin ? `${fmt(cardioMin)} ${t('דק׳ אירובי', 'cardio min')}` : t('לפי האירובי שהזנת', 'from logged cardio')}</div>
              </div>
            </div>
          </button>
        </div>

        </div>
        <div className="space-y-3 lg:space-y-4">
        {/* ── TODAY'S PLAN ────────────────────── */}
        <section className="gate-card p-4 animate-rise">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-[11px] text-mute font-semibold tracking-[.2em] uppercase ltr">Today’s Plan</h3>
            <button onClick={() => nav('/schedule')} className="text-[11px] text-neon">{t('יומן ←', 'Schedule →')}</button>
          </div>

          {/* workout */}
          <div className="rounded-2xl bg-gradient-to-l from-venom/30 via-venom/10 to-transparent border border-venom/30 p-3.5">
            <div className="flex items-center gap-3">
              <span className="size-11 rounded-xl grid place-items-center bg-venom/30 text-neon shrink-0"><Icon name="training" className="size-6" /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] text-mute">{t('אימון', 'Workout')}</div>
                {active ? <div className="font-bold truncate">{active.name}</div>
                  : done ? <div className="font-bold truncate">✓ {done.name}</div>
                  : wd && !wd.isRest ? <><div className="display text-xl leading-tight truncate">{wd.name}</div><div className="text-[11px] text-silver truncate">{muscles.join(' · ') || `${wd.exercises.length} ${t('תרגילים', 'exercises')}`}</div></>
                  : <div className="font-semibold text-silver">{wd?.isRest ? t('יום מנוחה 🛌', 'Rest day 🛌') : prog ? t('אין אימון משובץ היום', 'No workout today') : trainee ? t('המאמן עוד לא שלח תוכנית', 'No plan from your coach yet') : t('עוד אין תוכנית', 'No plan yet')}</div>}
              </div>
            </div>
            {active ? <Button className="w-full mt-3" onClick={() => nav('/train/live')}>{t('המשך אימון', 'Resume')}</Button>
              : done ? <Button variant="soft" className="w-full mt-3" onClick={() => nav(`/train/session/${done.id}`)}>{t('סיכום האימון', 'Summary')}</Button>
              : wd && !wd.isRest && wd.exercises.length ? <Button className="w-full mt-3 glow" onClick={async () => { await startWorkout({ program: prog, day: wd }); nav('/train/live') }}>Start Workout</Button>
              : !prog && !trainee ? <Button variant="soft" className="w-full mt-3" onClick={() => nav('/train')}>+ {t('בניית תוכנית', 'Build a plan')}</Button> : null}
          </div>

          {/* menu + supplements */}
          <div className="grid grid-cols-2 gap-2 mt-2">
            <button onClick={() => nav('/fuel')} className="rounded-2xl bg-surface-2/80 p-3 text-start">
              <div className="flex items-center gap-1.5 text-[10px] text-mute"><Icon name="nutrition" className="size-4 text-sky-400" />{t('תזונה', 'Nutrition')}</div>
              <div className="num font-black text-lg mt-1 leading-none">{fmt(eaten.kcal ?? 0)}<span className="text-[10px] text-mute font-semibold"> / {fmt(kcalGoal)} kcal</span></div>
              <div className="text-[10px] text-silver mt-1 truncate" dir="auto">{menu ? `${menu.name} · ${mealsDone}/${menu.meals.length} ${t('ארוחות', 'meals')}` : t('לא הוגדר תפריט להיום', 'No menu for today')}</div>
            </button>
            <button onClick={() => nav('/supplements')} className="rounded-2xl bg-surface-2/80 p-3 text-start">
              <div className="flex items-center gap-1.5 text-[10px] text-mute"><Icon name="supplements" className="size-4 text-amber-400" />{t('תוספים', 'Supplements')}</div>
              <div className="num font-black text-lg mt-1 leading-none">{supps.length ? `${suppDone}/${supps.length}` : '—'}</div>
              <div className="text-[10px] text-silver mt-1">{supps.length ? (suppDone === supps.length ? t('הכול נלקח ✓', 'All taken ✓') : t('נלקחו היום', 'taken today')) : t('אין תוספים ברשימה', 'No supplements listed')}</div>
            </button>
          </div>
          <button onClick={() => { setVal(undefined); setSheet('weight') }} className="w-full mt-2 rounded-2xl bg-surface-2/80 p-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm"><Icon name="scale" className="size-4 text-neon" />{t('שקילת בוקר', 'Morning weigh-in')}</span>
            <span className="text-xs text-neon">{lastW?.date === today ? `✓ ${fmt(unit.show(lastW.kg), 1)} ${unit.label}` : `+ ${t('הוסף', 'Add')}`}</span>
          </button>
        </section>

        {/* ── TOOLS ───────────────────────────── */}
        <section className="gate-card p-4 animate-rise">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-semibold tracking-[.2em] uppercase text-mute ltr">Tools</span>
            <button onClick={() => nav('/tools')} className="text-[11px] text-neon">{t('כל הכלים ←', 'All tools →')}</button>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {tools.filter((x) => ['/more/checkin', '/supplements', '/more/timers', '/more/recovery'].includes(x.to)).map((x) => (
              <button key={x.to} onClick={() => nav(x.to)} className="rounded-2xl bg-surface-2/80 py-3 px-1 grid place-items-center gap-1 min-h-[72px] active:scale-95 transition">
                <Icon name={x.icon} className="size-6 text-neon" /><span className="text-[11px] text-silver text-center leading-tight">{x.title}</span>
              </button>))}
          </div>
        </section>

        </div>
        </div>

        <div className="text-center text-[10px] tracking-[.6em] text-mute py-4 ltr">BUILT TO EVOLVE</div>
      </div>

      <Sheet open={sheet === 'steps'} onClose={() => setSheet(null)} title={t('צעדים היום', 'Steps today')}>
        <NumInput value={val} onChange={setVal} decimals={false} autoFocus className="!text-2xl !py-4" />
        <Button size="lg" className="w-full mt-3" onClick={async () => { await patchDay(today, { steps: val }); setSheet(null) }}>{t('שמור', 'Save')}</Button>
        {isIOSApp() && <Suspense><HealthStepsCard onDone={() => setSheet(null)} /></Suspense>}
      </Sheet>
      <Sheet open={sheet === 'weight'} onClose={() => setSheet(null)} title={`${t('שקילת בוקר', 'Morning weigh-in')} (${unit.label})`}>
        <NumInput value={val} onChange={setVal} autoFocus className="!text-3xl !py-4 font-black" />
        <Button size="lg" className="w-full mt-3" disabled={!val} onClick={async () => { await db.weights.add({ id: uid(), date: today, kg: unit.toKg(val)!, ts: Date.now() }); setSheet(null) }}>{t('שמור', 'Save')}</Button>
      </Sheet>
    </div>
  )
}

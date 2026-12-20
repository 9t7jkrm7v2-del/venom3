import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { useT } from '../lib/i18n'
import { todayKey, addDays, shortDate } from '../lib/dates'
import { totals, sum } from '../lib/calc'
import { checkInText } from '../lib/checkin'
import { PageHeader, Card, Button, Empty, confirmAsk, toast, fmt, cx } from '../components/ui'
import { TrendChart } from '../components/Charts'
import type { CheckIn, FoodLog, SetLog, WorkoutSession, BodyWeight, DayMeta } from '../db/types'
import { cloud } from './client'
import { myTrainees, createInvite, traineeRecords, assignedContent, sendContent, unassignContent, type TraineeRow, type CoachKind } from './sync'
import { useExName } from '../lib/exName'

function useCoach() {
  const s = useSettings()
  return s.cloud?.role === 'coach' ? s.cloud : undefined
}

/** Coach home: trainees list + invite. */
export function CoachPage() {
  const { t } = useT()
  const nav = useNavigate()
  const me = useCoach()
  const [list, setList] = useState<(TraineeRow & { w?: number; lastW?: string; lastS?: string; lastC?: string })[] | null>(null)
  const [code, setCode] = useState<string>()
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!me) return
    void (async () => {
      try {
        const sb = await cloud()
        const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal?.currentLevel !== 'aal2') { setErr(t('לגישת מאמן צריך להשלים אימות דו-שלבי: פרופיל ← חשבון וסנכרון.', 'Coach access needs two-step verification: Profile → Account.')); setList([]); return }
        const tr = await myTrainees(sb, me.userId)
        const since = addDays(todayKey(), -60)
        const rows = await Promise.all(tr.map(async (x) => {
          const r = await traineeRecords(sb, x.id, ['weights', 'sessions', 'checkins'], since)
          const ws = r.filter((y) => y.tbl === 'weights').map((y) => y.data as unknown as BodyWeight).sort((a, b) => a.date.localeCompare(b.date))
          const last = (tbl: string) => r.filter((y) => y.tbl === tbl).map((y) => String(y.data.date)).sort().at(-1)
          return { ...x, w: ws.at(-1)?.kg, lastW: ws.at(-1)?.date, lastS: last('sessions'), lastC: last('checkins') }
        }))
        setList(rows)
      } catch (e) { setErr((e as Error).message); setList([]) }
    })()
  }, [me?.userId]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!me) return <div className="px-4"><Empty>{t('צריך להתחבר עם חשבון מאמן (פרופיל ← חשבון וסנכרון).', 'Sign in with a coach account (Profile → Account).')}</Empty></div>
  const share = async (c: string) => {
    const text = `${t('הצטרפות ל-VENOM 3.0', 'Join VENOM 3.0')}: https://9t7jkrm7v2-del.github.io/venom3/\n${t('פרופיל ← חשבון וסנכרון ← הרשמה, ואז קוד ההזמנה', 'Profile → Account → Sign up, then the invite code')}: ${c}`
    if (navigator.share) await navigator.share({ text }).catch(() => {}); else { await navigator.clipboard?.writeText(text); toast(t('הועתק', 'Copied')) }
  }
  return (
    <div>
      <PageHeader title={t('המתאמנים שלי', 'My trainees')} />
      <div className="px-4 space-y-3">
        <Card>
          <Button size="lg" className="w-full" onClick={async () => { try { setCode(await createInvite(await cloud(), me.userId)) } catch (e) { toast((e as Error).message, 'err') } }}>+ {t('הזמנת מתאמן', 'Invite a trainee')}</Button>
          {code && <div className="mt-3 text-center space-y-2">
            <div className="text-xs text-mute">{t('קוד הזמנה (חד-פעמי, בתוקף 14 יום)', 'Invite code (single use, 14 days)')}</div>
            <div className="display text-3xl tracking-[.3em] text-neon ltr">{code}</div>
            <Button variant="soft" onClick={() => share(code)}>{t('שלח בוואטסאפ / העתק', 'Share / copy')}</Button>
          </div>}
        </Card>
        {err && <Card><div className="text-sm text-warn">{err}</div>{err.includes('אימות') && <Button className="w-full mt-2" onClick={() => nav('/profile')}>{t('לפרופיל', 'Go to profile')}</Button>}</Card>}
        {list === null ? <div className="text-center text-mute py-6">…</div> : !list.length ? <Empty>{t('עוד אין מתאמנים. צור קוד הזמנה ושלח למתאמן.', 'No trainees yet. Create an invite code.')}</Empty>
          : list.map((x) => (
            <Card key={x.id} onClick={() => nav(`/coach/${x.id}`)}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-lg" dir="auto">{x.display_name || t('מתאמן', 'Trainee')}</div>
                {x.w !== undefined && <div className="num font-black ltr">{fmt(x.w, 1)}<span className="text-xs text-mute"> kg</span></div>}
              </div>
              <div className="text-xs text-mute mt-1 num">
                {t('אימון אחרון', 'Last workout')}: {x.lastS ? shortDate(x.lastS) : '—'} · {t('שקילה', 'Weigh-in')}: {x.lastW ? shortDate(x.lastW) : '—'} · {t('צ׳ק אין', 'Check-in')}: {x.lastC ? shortDate(x.lastC) : '—'}
              </div>
            </Card>
          ))}
      </div>
    </div>
  )
}

const KIND_LABEL: Record<CoachKind, [string, string]> = { programs: ['תוכנית אימון', 'Training plan'], mealPlans: ['תפריט', 'Menu'], supplements: ['תוספים', 'Supplements'] }

/** One trainee: what they logged + what I sent them. */
export function TraineePage() {
  const xn = useExName()
  const { id = '' } = useParams()
  const { t } = useT()
  const nav = useNavigate()
  const me = useCoach()
  const [recs, setRecs] = useState<Awaited<ReturnType<typeof traineeRecords>> | null>(null)
  const [assigned, setAssigned] = useState<Awaited<ReturnType<typeof assignedContent>>>([])
  const [name, setName] = useState('')
  const [tab, setTab] = useState<'summary' | 'workouts' | 'food' | 'checkins' | 'plan'>('summary')
  const [openC, setOpenC] = useState<string | null>(null)
  const programs = useLiveQuery(() => db.programs.filter((p) => !p.archived).toArray(), []) ?? []
  const menus = useLiveQuery(() => db.mealPlans.filter((p) => !p.archived).toArray(), []) ?? []
  const supps = useLiveQuery(() => db.supplements.filter((x) => x.active).toArray(), []) ?? []
  const load = async () => {
    const sb = await cloud()
    const { data } = await sb.from('profiles').select('display_name').eq('id', id).maybeSingle(); setName(data?.display_name ?? '')
    setRecs(await traineeRecords(sb, id, ['weights', 'sessions', 'sets', 'foodLogs', 'days', 'checkins', 'cardio'], addDays(todayKey(), -120)))
    setAssigned(await assignedContent(sb, id))
  }
  useEffect(() => { if (me) load().catch((e) => toast((e as Error).message, 'err')) }, [id, me?.userId]) // eslint-disable-line react-hooks/exhaustive-deps

  const d = useMemo(() => {
    const of = <T,>(tbl: string) => (recs ?? []).filter((r) => r.tbl === tbl).map((r) => r.data as unknown as T)
    const weights = of<BodyWeight>('weights').sort((a, b) => a.date.localeCompare(b.date))
    const sessions = of<WorkoutSession>('sessions').sort((a, b) => b.startedAt - a.startedAt)
    const sets = of<SetLog>('sets')
    const logs = of<FoodLog>('foodLogs')
    const days = of<DayMeta>('days')
    const checkins = of<CheckIn>('checkins').sort((a, b) => b.date.localeCompare(a.date))
    const food = Array.from({ length: 14 }, (_, i) => addDays(todayKey(), -i)).map((date) => ({ date, ...totals(logs.filter((l) => l.date === date).map((l) => l.item)), steps: days.find((x) => x.date === date)?.steps }))
    const wk = food.slice(0, 7).filter((f) => f.kcal)
    const avgKcal = wk.length ? Math.round((sum(wk.map((f) => f.kcal)) ?? 0) / wk.length) : undefined
    return { weights, sessions, sets, food, checkins, avgKcal }
  }, [recs])
  if (!me) return <div className="px-4"><Empty>{t('נדרש חשבון מאמן.', 'Coach account required.')}</Empty></div>

  const send = async (kind: CoachKind, rows: { id: string }[]) => {
    try { await sendContent(await cloud(), me.userId, id, kind, rows); toast(t('נשלח למתאמן ✓', 'Sent ✓')); setAssigned(await assignedContent(await cloud(), id)) } catch (e) { toast((e as Error).message, 'err') }
  }
  const isSent = (kind: CoachKind, x: { id: string }) => assigned.some((a) => a.kind === kind && a.id === x.id)
  return (
    <div>
      <PageHeader title={name || t('מתאמן', 'Trainee')} action={<Button size="sm" variant="ghost" onClick={() => nav('/coach')}>‹ {t('חזרה', 'Back')}</Button>} />
      <div className="px-4 flex gap-2 overflow-x-auto pb-3">
        {([['summary', t('סיכום', 'Summary')], ['workouts', t('אימונים', 'Workouts')], ['food', t('תזונה', 'Food')], ['checkins', t('צ׳ק אין', 'Check-ins')], ['plan', t('שליחת תוכנית', 'Send plan')]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cx('px-3 py-1.5 rounded-full text-sm whitespace-nowrap border', tab === k ? 'bg-venom/25 border-venom text-white' : 'border-line text-mute')}>{l}</button>))}
      </div>
      <div className="px-4 space-y-3">
        {recs === null && <div className="text-center text-mute py-6">…</div>}
        {recs && tab === 'summary' && (<>
          <Card title={t('משקל', 'Weight')}>{d.weights.length > 1 ? <TrendChart data={d.weights.map((w) => ({ date: w.date, kg: w.kg }))} lines={[{ key: 'kg', name: 'kg' }]} height={170} /> : <p className="text-sm text-mute">{d.weights.length ? `${fmt(d.weights[0].kg, 1)} kg · ${shortDate(d.weights[0].date)}` : t('אין שקילות', 'No weigh-ins')}</p>}</Card>
          <Card title={t('השבוע', 'This week')}>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><div className="font-black text-xl num">{d.sessions.filter((x) => x.date > addDays(todayKey(), -7)).length}</div><div className="text-[10px] text-mute">{t('אימונים', 'workouts')}</div></div>
              <div><div className="font-black text-xl num">{fmt(d.avgKcal)}</div><div className="text-[10px] text-mute">{t('ממוצע קלוריות ביום', 'avg kcal/day')}</div></div>
              <div><div className="font-black text-xl num">{d.checkins[0] ? shortDate(d.checkins[0].date) : '—'}</div><div className="text-[10px] text-mute">{t('צ׳ק אין אחרון', 'last check-in')}</div></div>
            </div>
          </Card>
        </>)}
        {recs && tab === 'workouts' && (d.sessions.length ? d.sessions.slice(0, 30).map((s) => {
          const ss = d.sets.filter((x) => x.sessionId === s.id && x.completed && !x.skipped)
          const byEx = [...new Map(ss.map((x) => [x.exerciseName, ss.filter((y) => y.exerciseName === x.exerciseName)])).entries()]
          return (
            <Card key={s.id}>
              <div className="flex justify-between"><b>{s.name}</b><span className="text-xs text-mute num">{shortDate(s.date)}</span></div>
              {byEx.map(([n, xs]) => <div key={n} className="text-xs mt-1 flex justify-between gap-2"><span className="truncate" dir="auto">{xn(n)}</span><span className="num text-silver ltr">{xs.sort((a, b) => a.setIndex - b.setIndex).map((x) => `${fmt(x.weight)}×${x.reps ?? '—'}`).join('  ')}{xs.some((x) => x.isPR) && ' 🏆'}</span></div>)}
              {!byEx.length && <div className="text-xs text-mute">{t('אין סטים שהושלמו', 'No completed sets')}</div>}
            </Card>)
        }) : <Empty>{t('עוד אין אימונים.', 'No workouts yet.')}</Empty>)}
        {recs && tab === 'food' && <Card>
          <div className="grid grid-cols-[3.5rem_1fr_1fr_1fr_1fr_1fr] gap-1 text-[11px] text-mute pb-1 border-b border-line ltr"><span>date</span><span>kcal</span><span>P</span><span>C</span><span>F</span><span>steps</span></div>
          {d.food.map((f) => <div key={f.date} className="grid grid-cols-[3.5rem_1fr_1fr_1fr_1fr_1fr] gap-1 text-sm num py-1.5 border-b border-line/50 last:border-0 ltr"><span className="text-mute">{shortDate(f.date)}</span><span>{fmt(f.kcal)}</span><span>{fmt(f.protein)}</span><span>{fmt(f.carbs)}</span><span>{fmt(f.fat)}</span><span>{fmt(f.steps)}</span></div>)}
        </Card>}
        {recs && tab === 'checkins' && (d.checkins.length ? d.checkins.map((c) => (
          <Card key={c.id} onClick={() => setOpenC(openC === c.id ? null : c.id)}>
            <div className="flex justify-between"><b>{t('צ׳ק אין', 'Check-in')} {shortDate(c.date)}</b><span className="text-xs text-mute">{c.status === 'sent' ? t('נשלח', 'sent') : t('טיוטה', 'draft')}</span></div>
            {openC === c.id && <pre className="whitespace-pre-wrap text-xs text-silver mt-2 font-sans" dir="auto">{checkInText(c.fields)}</pre>}
          </Card>)) : <Empty>{t('עוד אין צ׳ק אין.', 'No check-ins yet.')}</Empty>)}
        {tab === 'plan' && (<>
          <p className="text-xs text-mute">{t('בוחרים מה לשלוח מהתוכניות והתפריטים שבנית אצלך. אחרי עריכה — לוחצים "שלח שוב" כדי לעדכן אצל המתאמן.', 'Pick from your own plans/menus. After editing, tap "Send again" to update.')}</p>
          {([['programs', programs], ['mealPlans', menus]] as const).map(([kind, rows]) => (
            <Card key={kind} title={t(...KIND_LABEL[kind])}>
              {!rows.length && <div className="text-sm text-mute">{t('אין עדיין — בנה קודם אצלך.', 'None yet — build one first.')}</div>}
              {rows.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 py-2 border-b border-line last:border-0">
                  <span className="truncate" dir="auto">{r.name}</span>
                  <div className="flex gap-1 shrink-0">
                    <Button size="sm" variant={isSent(kind, r) ? 'soft' : 'primary'} onClick={() => send(kind, [r])}>{isSent(kind, r) ? t('שלח שוב', 'Send again') : t('שלח', 'Send')}</Button>
                    {isSent(kind, r) && <Button size="sm" variant="ghost" className="text-bad" onClick={async () => { if (await confirmAsk(t('להסיר מהמתאמן?', 'Remove from trainee?'), t('הסר', 'Remove'))) { await unassignContent(await cloud(), me.userId, id, kind, r.id); setAssigned(await assignedContent(await cloud(), id)) } }}>{t('הסר', 'Remove')}</Button>}
                  </div>
                </div>))}
            </Card>))}
          <Card title={t('תוספים', 'Supplements')}>
            <div className="text-sm text-silver mb-2">{supps.map((x) => x.name).join(' · ') || t('אין תוספים פעילים', 'No active supplements')}</div>
            <Button size="sm" disabled={!supps.length} onClick={() => send('supplements', supps)}>{t('שלח את רשימת התוספים', 'Send supplement list')}</Button>
          </Card>
        </>)}
      </div>
    </div>
  )
}

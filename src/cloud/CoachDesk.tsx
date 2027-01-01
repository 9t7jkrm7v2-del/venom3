import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useT } from '../lib/i18n'
import { todayKey, addDays, shortDate } from '../lib/dates'
import { PageHeader, Card, Button, Empty, Sheet, fmt, cx } from '../components/ui'
import { Icon } from '../components/Icons'
import { CheckInReport } from './CheckInReport'
import { Chat } from './Chat'
import { useTrainee } from './useTrainee'
import type { ClientStatus } from './sync'
import { useCoach, useCoachData, markReplied, refreshUnread, type Row, type CheckinLine } from './coachData'
import { accessInfo, AccessBadge, Initial, InviteCard, InviteCodeCard, ReplyBox, StatusBadge, useCoachError, type Filter } from './CoachPage'

/** The coach's screens on a computer. Phones keep CoachPage. */

function useName() {
  const { t } = useT()
  return (x?: { display_name: string | null }) => x?.display_name || t('מתאמן', 'Trainee')
}
const waiting = (rows: Row[]) => rows.filter((x) => x.status !== 'ended').flatMap((x) => (x.pending ?? []).map((c) => ({ ...c, who: x }))).sort((a, b) => b.date.localeCompare(a.date))

function Gate({ children }: { children: (rows: Row[], meId: string, meName?: string) => React.ReactNode }) {
  const { t } = useT()
  const nav = useNavigate()
  const me = useCoach()
  const { rows, err: raw } = useCoachData()
  const err = useCoachError(raw)
  if (!me) return <Empty>{t('צריך להתחבר עם חשבון מאמן (פרופיל ← חשבון וסנכרון).', 'Sign in with a coach account (Profile → Account).')}</Empty>
  return (<>
    {err && <Card className="mb-4"><div className="flex items-center justify-between gap-3 text-sm text-warn"><span>{err}</span>{raw === 'mfa' && <Button size="sm" onClick={() => nav('/profile')}>{t('לפרופיל', 'Go to profile')}</Button>}</div></Card>}
    {rows === null ? <div className="text-center text-mute py-16">…</div> : children(rows, me.userId, me.name)}
  </>)
}

function Kpi({ icon, label, value, sub, hot, onClick }: { icon: string; label: string; value: React.ReactNode; sub?: string; hot?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className={cx('card p-4 flex items-center gap-4 text-start transition hover:border-venom', hot && 'border-neon/60 glow')}>
      <span className="size-12 rounded-2xl grid place-items-center bg-venom/20 text-neon shrink-0"><Icon name={icon} className="size-6" /></span>
      <span className="min-w-0"><span className="block text-3xl font-black num leading-none">{value}</span><span className="block text-sm text-silver mt-1.5">{label}</span>{sub && <span className="block text-[11px] text-mute">{sub}</span>}</span>
    </button>
  )
}

/** Four numbers a coach wants first. Used on the board and on Home. */
export function CoachKpis({ rows }: { rows: Row[] }) {
  const { t } = useT()
  const nav = useNavigate()
  const active = rows.filter((x) => x.status === 'active')
  const inbox = waiting(rows), unread = rows.reduce((a, x) => a + (x.unread ?? 0), 0)
  const trained = active.filter((x) => x.week > 0).length
  return (
    <div className="grid grid-cols-4 gap-4">
      <Kpi icon="clipboard" label={t('צ׳ק אינים ממתינים', 'Check-ins waiting')} value={inbox.length} hot={inbox.length > 0} onClick={() => nav('/coach/checkins')} />
      <Kpi icon="chat" label={t('הודעות שלא נקראו', 'Unread messages')} value={unread} hot={unread > 0} onClick={() => nav('/coach/messages')} />
      <Kpi icon="user" label={t('מתאמנים פעילים', 'Active trainees')} value={active.length} onClick={() => nav('/coach')} />
      <Kpi icon="training" label={t('התאמנו השבוע', 'Trained this week')} value={<span className="ltr inline-block">{trained}/{active.length}</span>} onClick={() => nav('/coach')} />
    </div>
  )
}

/** Home on a computer: the coach's day at a glance. Shows nothing until there is something to show. */
export function HomeKpis() {
  const { rows } = useCoachData(false)
  return rows?.length ? <CoachKpis rows={rows} /> : null
}

const CHIP: Record<ClientStatus, [string, string]> = { active: ['פעילים', 'Active'], paused: ['מושהים', 'Paused'], ended: ['סיימו', 'Ended'] }
type SortKey = 'attention' | 'name' | 'w' | 'trend' | 'week' | 'lastS' | 'lastC'

export function CoachBoard() {
  const { t } = useT()
  const [invite, setInvite] = useState(false)
  return (
    <div>
      <PageHeader title={t('לוח המאמן', 'Coach board')} action={<Button onClick={() => setInvite(true)}>+ {t('הזמנת מתאמן', 'Invite a trainee')}</Button>} />
      <div className="px-4">
        <Gate>{(rows, meId, meName) => (<>
          {!rows.length ? <Empty action={<Button onClick={() => setInvite(true)}>{t('הזמנת מתאמן', 'Invite a trainee')}</Button>}>{t('עוד אין מתאמנים. שלח הזמנה בוואטסאפ או במייל.', 'No trainees yet. Send an invite by WhatsApp or email.')}</Empty>
            : <div className="space-y-4"><CoachKpis rows={rows} />
              <div className="grid xl:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_24rem] gap-4 items-start"><TraineeTable rows={rows} /><Side rows={rows} /></div></div>}
          <Sheet open={invite} onClose={() => setInvite(false)} title={t('הזמנת מתאמן', 'Invite a trainee')}><div className="space-y-3"><InviteCard coachId={meId} coachName={meName} /><InviteCodeCard coachId={meId} /></div></Sheet>
        </>)}</Gate>
      </div>
    </div>
  )
}

function TraineeTable({ rows }: { rows: Row[] }) {
  const { t } = useT()
  const nav = useNavigate(), nameOf = useName()
  const { hasCards } = useCoachData(false)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<{ k: SortKey; up: boolean }>({ k: 'attention', up: false })
  const fits = (x: Row, f: Filter) => (f === 'all' ? true : f === 'pending' ? !!x.pending?.length : x.status === f)
  const val = (x: Row): string | number | undefined => (sort.k === 'name' ? nameOf(x) : sort.k === 'attention' ? (x.pending?.length ?? 0) * 100 + (x.unread ?? 0) : x[sort.k])
  const shown = rows.filter((x) => fits(x, filter) && nameOf(x).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => {
    const ended = (a.status === 'ended' ? 1 : 0) - (b.status === 'ended' ? 1 : 0)
    if (ended) return ended
    const x = val(a), y = val(b)
    if (x === undefined || y === undefined) return (x === undefined ? 1 : 0) - (y === undefined ? 1 : 0) // nothing logged: always last
    return (typeof x === 'string' ? x.localeCompare(String(y), 'he') : x - (y as number)) * (sort.up ? 1 : -1) || nameOf(a).localeCompare(nameOf(b), 'he')
  })
  const chips: Filter[] = hasCards ? ['all', 'pending', 'active', 'paused', 'ended'] : ['all']
  const chipLabel = (f: Filter) => (f === 'all' ? t('הכול', 'All') : f === 'pending' ? t('ממתינים לתגובה', 'Awaiting reply') : t(...CHIP[f]))
  const Th = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th aria-sort={sort.k === k ? (sort.up ? 'ascending' : 'descending') : undefined} className={cx('font-semibold text-start py-2.5 px-3 max-xl:px-2 whitespace-nowrap', className)}>
      <button onClick={() => setSort((s) => ({ k, up: s.k === k ? !s.up : k === 'name' }))} className={cx('hover:text-white transition', sort.k === k && 'text-neon')}>{children}{sort.k === k && <span className="ms-1">{sort.up ? '▲' : '▼'}</span>}</button>
    </th>)
  return (
    <section className="card overflow-hidden">
      <div className="p-4 flex items-center gap-3 flex-wrap">
        <input className="field !w-56" dir="auto" placeholder={t('חיפוש מתאמן', 'Search trainee')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex gap-2 flex-wrap">{chips.map((f) => <button key={f} onClick={() => setFilter(f)} className={cx('px-3 py-1.5 rounded-full text-xs whitespace-nowrap border transition', filter === f ? 'bg-venom/25 border-venom text-white' : 'border-line text-mute hover:text-white')}>{chipLabel(f)} <span className="num">({rows.filter((x) => fits(x, f)).length})</span></button>)}</div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-mute border-y border-line bg-void/40"><tr>
            <Th k="name">{t('מתאמן', 'Trainee')}</Th><Th k="w">{t('משקל', 'Weight')}</Th><Th k="trend">{t('שינוי בשבוע', 'Weekly change')}</Th><Th k="week">{t('אימונים השבוע', 'Workouts / week')}</Th><Th k="lastS" className="max-xl:hidden">{t('אימון אחרון', 'Last workout')}</Th><Th k="lastC">{t('צ׳ק אין אחרון', 'Last check-in')}</Th><th className="px-3"><span className="sr-only">{t('הודעות', 'Messages')}</span></th>
          </tr></thead>
          <tbody>{shown.map((x) => (
            <tr key={x.id} onClick={() => nav(`/coach/${x.id}`)} className={cx('border-b border-line/60 last:border-0 cursor-pointer transition hover:bg-venom/10', x.status === 'ended' && 'opacity-55')}>
              <td className="py-2.5 px-3"><div className="flex items-center gap-3"><Initial name={x.display_name} big />
                <div className="min-w-0"><button className="block font-bold text-base text-start whitespace-nowrap hover:text-neon" dir="auto" onClick={(e) => { e.stopPropagation(); nav(`/coach/${x.id}`) }}>{nameOf(x)}</button><div className="flex gap-1 mt-0.5 empty:hidden"><StatusBadge s={x.status} /><AccessBadge until={x.until} /></div></div></div></td>
              <td className="px-3 max-xl:px-2 num whitespace-nowrap">{x.w !== undefined ? <span className="ltr inline-block"><b className="text-base">{fmt(x.w, 1)}</b> <span className="text-xs text-mute">kg</span></span> : <span className="text-mute">—</span>}</td>
              <td className="px-3 max-xl:px-2 num"><span className={cx('ltr inline-block font-semibold', !x.trend ? 'text-mute' : x.trend < 0 ? 'text-ok' : 'text-neon')}>{x.trend === undefined ? '—' : `${x.trend > 0 ? '+' : ''}${fmt(x.trend, 1)}`}</span></td>
              <td className="px-3 max-xl:px-2 num">{x.week || <span className="text-mute">0</span>}</td>
              <td className="max-xl:hidden px-3 num text-silver">{x.lastS ? shortDate(x.lastS) : '—'}</td>
              <td className="px-3 max-xl:px-2 num whitespace-nowrap">{x.pending?.length ? <button onClick={(e) => { e.stopPropagation(); nav(`/coach/checkins?t=${x.id}&c=${encodeURIComponent(x.pending![0].id)}`) }} className="px-2.5 py-1 rounded-full bg-venom/30 text-neon text-xs font-semibold hover:bg-venom/50">{shortDate(x.pending[0].date)} · {t('ממתין', 'waiting')}{x.pending.length > 1 && ` (${x.pending.length})`}</button> : <span className="text-silver">{x.lastC ? shortDate(x.lastC) : '—'}</span>}</td>
              <td className="px-3 max-xl:px-2 text-end"><button aria-label={`${t('הודעות', 'Messages')} · ${nameOf(x)}`} onClick={(e) => { e.stopPropagation(); nav(`/coach/messages?t=${x.id}`) }} className={cx('inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition', x.unread ? 'bg-neon/20 text-neon font-bold' : 'text-mute hover:text-white hover:bg-white/5')}><Icon name="chat" className="size-5" />{!!x.unread && <span className="num text-xs">{x.unread}</span>}</button></td>
            </tr>))}</tbody>
        </table>
      </div>
      {!shown.length && <Empty>{t('אין מתאמנים שמתאימים לחיפוש.', 'No trainees match.')}</Empty>}
    </section>
  )
}

/** what needs the coach today */
function Side({ rows }: { rows: Row[] }) {
  const { t } = useT()
  const nav = useNavigate(), nameOf = useName()
  const { hasCards } = useCoachData(false)
  const inbox = waiting(rows)
  const live = rows.filter((x) => x.status !== 'ended')
  const ending = live.map((x) => ({ x, a: accessInfo(x.until) })).filter(({ a }) => a.kind === 'locked' || (a.kind === 'active' && a.days <= 7))
  const quiet = live.filter((x) => x.status === 'active' && (!x.lastS || x.lastS <= addDays(todayKey(), -7)))
  const line = 'w-full flex items-center justify-between gap-2 py-2.5 border-b border-line last:border-0 text-start text-sm hover:text-neon transition'
  return (
    <div className="grid grid-cols-2 xl:grid-cols-1 gap-4 items-start">
      {hasCards && <Card title={t('ממתינים לתגובה שלך', 'Waiting for your reply')}>
        {!inbox.length ? <div className="text-sm text-mute">{t('הכול טופל ✓', 'All done ✓')}</div> : inbox.slice(0, 6).map((c) => (
          <button key={c.who.id + c.id} className={line} onClick={() => nav(`/coach/checkins?t=${c.who.id}&c=${encodeURIComponent(c.id)}`)}><b className="truncate" dir="auto">{nameOf(c.who)}</b><span className="text-xs text-mute shrink-0">{c.kind === 'daily' ? t('יומי', 'daily') : t('שבועי', 'weekly')} · <span className="num">{shortDate(c.date)}</span></span></button>))}
        {inbox.length > 6 && <button className="text-xs text-neon mt-2" onClick={() => nav('/coach/checkins')}>{t(`ועוד ${inbox.length - 6}`, `and ${inbox.length - 6} more`)}</button>}
      </Card>}
      {ending.length > 0 && <Card title={t('גישה שמסתיימת', 'Access ending')}>{ending.map(({ x }) => (
        <button key={x.id} className={line} onClick={() => nav(`/coach/${x.id}`)}><b className="truncate" dir="auto">{nameOf(x)}</b><AccessBadge until={x.until} /></button>))}</Card>}
      {quiet.length > 0 && <Card title={t('בלי אימון 7 ימים', 'No workout in 7 days')}>{quiet.map((x) => (
        <button key={x.id} className={line} onClick={() => nav(`/coach/${x.id}`)}><b className="truncate" dir="auto">{nameOf(x)}</b><span className="text-xs text-mute num shrink-0">{x.lastS ? shortDate(x.lastS) : t('עוד לא התאמן', 'none yet')}</span></button>))}</Card>}
    </div>
  )
}

/** All check-ins in one place: list, report and reply side by side. */
export function CoachCheckins() {
  const { t } = useT()
  return (
    <div>
      <PageHeader title={t('צ׳ק אינים', 'Check-ins')} sub={t('בוחרים מהרשימה, קוראים ועונים בלי לעזוב את המסך', 'Pick, read and reply on one screen')} />
      <div className="px-4"><Gate>{(rows, meId) => <CheckinDesk rows={rows} meId={meId} />}</Gate></div>
    </div>
  )
}

function CheckinDesk({ rows, meId }: { rows: Row[]; meId: string }) {
  const { t } = useT()
  const nav = useNavigate(), nameOf = useName()
  const [sp, setSp] = useSearchParams()
  const [view, setView] = useState<'waiting' | 'all'>(() => (waiting(rows).length ? 'waiting' : 'all'))
  const [q, setQ] = useState('')
  const inbox = waiting(rows)
  const all = useMemo(() => rows.flatMap((x) => x.sent.map((c) => ({ ...c, who: x }))).sort((a, b) => b.date.localeCompare(a.date)), [rows])
  const list = (view === 'waiting' ? inbox : all).filter((c) => nameOf(c.who).toLowerCase().includes(q.trim().toLowerCase()))
  const open = (c: CheckinLine & { who: Row }) => setSp({ t: c.who.id, c: c.id }, { replace: true })
  // the chosen one stays on screen after replying, even though it left the waiting list
  const cur = all.find((c) => c.who.id === sp.get('t') && c.id === sp.get('c')) ?? list[0]
  const next = inbox.find((c) => !(c.who.id === cur?.who.id && c.id === cur?.id))
  const tr = useTrainee(cur?.who.id ?? '', !!cur)
  const c = tr.d.checkins.find((x) => x.id === cur?.id)
  return (
    <div className="grid grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_21rem] 2xl:grid-cols-[20rem_minmax(0,1fr)_26rem] gap-4 items-start">
      <section className="card p-3 sticky top-16 max-h-[calc(100dvh-5.5rem)] flex flex-col">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-void/60 mb-2">{([['waiting', t('ממתינים', 'Waiting'), inbox.length], ['all', t('הכול', 'All'), all.length]] as const).map(([k, l, n]) => (
          <button key={k} onClick={() => setView(k)} className={cx('py-1.5 rounded-lg text-sm font-semibold transition', view === k ? 'bg-venom/40 text-white' : 'text-mute hover:text-white')}>{l} <span className="num text-xs">({n})</span></button>))}</div>
        <input className="field !py-2 mb-2" dir="auto" placeholder={t('חיפוש מתאמן', 'Search trainee')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="overflow-y-auto space-y-1 min-h-0">
          {list.map((x) => { const on = x.who.id === cur?.who.id && x.id === cur?.id, wait = !!x.who.pending?.some((p) => p.id === x.id); return (
            <button key={x.who.id + x.id} onClick={() => open(x)} aria-current={on} className={cx('w-full flex items-center gap-3 p-2.5 rounded-xl text-start transition', on ? 'bg-venom/25' : 'hover:bg-white/5')}>
              <Initial name={x.who.display_name} /><span className="flex-1 min-w-0"><b className="block truncate text-sm" dir="auto">{nameOf(x.who)}</b><span className="text-xs text-mute">{x.kind === 'daily' ? t('יומי', 'daily') : t('שבועי', 'weekly')} · <span className="num">{shortDate(x.date)}</span></span></span>
              {wait ? <span className="size-2 rounded-full bg-neon shrink-0" title={t('ממתין לתגובה', 'Awaiting reply')} /> : x.who.pending && <span className="text-ok text-xs" title={t('הגבת', 'Replied')}>✓</span>}
            </button>) })}
          {!list.length && <Empty>{view === 'waiting' ? t('אין צ׳ק אינים שממתינים. הכול טופל ✓', 'Nothing waiting. All done ✓') : t('עוד אין צ׳ק אין.', 'No check-ins yet.')}</Empty>}
        </div>
      </section>
      {!cur ? <Card className="xl:col-span-2"><Empty>{t('בחר צ׳ק אין מהרשימה.', 'Pick a check-in from the list.')}</Empty></Card> : !tr.recs ? <div className="text-center text-mute py-16 xl:col-span-2">…</div> : !c ? <Card className="xl:col-span-2"><Empty>{t('הצ׳ק אין לא נמצא.', 'Check-in not found.')}</Empty></Card> : (<>
        <div className="min-w-0"><div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="display text-xl truncate" dir="auto">{nameOf(cur.who)} · <span className="num">{shortDate(cur.date)}</span></h2>
          <Button size="sm" variant="ghost" onClick={() => nav(`/coach/${cur.who.id}`)}>{t('לכרטיס המתאמן ←', 'Open trainee →')}</Button></div>
          <CheckInReport c={c} data={tr.d.report} photos={tr.photos} /></div>
        <div className="max-xl:col-start-2 xl:sticky xl:top-16 [&>.card]:mt-0 xl:pt-11">
          {tr.replies !== null && <ReplyBox coachId={meId} traineeId={cur.who.id} checkinId={c.id} reply={tr.replyOf(c.id)} rows={wideRows} onSaved={(r) => { setSp({ t: cur.who.id, c: c.id }, { replace: true }); tr.addReply(r); markReplied(cur.who.id, c.id) }} />}
          {next && <Button variant="outline" className="w-full mt-3" onClick={() => open(next)}>{t('הבא בתור', 'Next')}: {nameOf(next.who)} ←</Button>}
        </div>
      </>)}
    </div>
  )
}
const wideRows = 9

/** All conversations: list beside the open chat. */
export function CoachMessages() {
  const { t } = useT()
  return (
    <div>
      <PageHeader title={t('הודעות', 'Messages')} />
      <div className="px-4"><Gate>{(rows, meId) => <MessageDesk rows={rows} meId={meId} />}</Gate></div>
    </div>
  )
}

function MessageDesk({ rows, meId }: { rows: Row[]; meId: string }) {
  const { t } = useT()
  const nav = useNavigate(), nameOf = useName()
  const { last } = useCoachData(false)
  const [sp, setSp] = useSearchParams()
  const [q, setQ] = useState('')
  const list = rows.filter((x) => x.status !== 'ended' || last[x.id]).filter((x) => nameOf(x).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (last[b.id]?.created_at ?? '').localeCompare(last[a.id]?.created_at ?? '') || nameOf(a).localeCompare(nameOf(b), 'he'))
  // nothing is opened on its own: opening a conversation marks it as read for the trainee
  const cur = rows.find((x) => x.id === sp.get('t'))
  const when = (iso: string) => { const d = new Date(iso); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }) }
  return (
    <div className="grid grid-cols-[18rem_minmax(0,1fr)] 2xl:grid-cols-[22rem_minmax(0,1fr)] gap-4 items-start">
      <section className="card p-3 h-[calc(100dvh-9rem)] flex flex-col">
        <input className="field !py-2 mb-2" dir="auto" placeholder={t('חיפוש מתאמן', 'Search trainee')} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="overflow-y-auto space-y-1 min-h-0">{list.map((x) => { const m = last[x.id]; return (
          <button key={x.id} onClick={() => setSp({ t: x.id }, { replace: true })} aria-current={x.id === cur?.id} className={cx('w-full flex items-center gap-3 p-2.5 rounded-xl text-start transition', x.id === cur?.id ? 'bg-venom/25' : 'hover:bg-white/5')}>
            <Initial name={x.display_name} big />
            <span className="flex-1 min-w-0"><span className="flex justify-between gap-2"><b className="truncate" dir="auto">{nameOf(x)}</b>{m && <span className="text-[11px] text-mute num shrink-0">{when(m.created_at)}</span>}</span>
              <span className="flex justify-between gap-2"><span className={cx('text-xs truncate', x.unread ? 'text-white font-semibold' : 'text-mute')}>{m ? `${m.sender_id === meId ? `${t('אתה', 'You')}: ` : ''}${m.body}` : t('עוד אין הודעות', 'No messages yet')}</span>{!!x.unread && <span className="min-w-5 h-5 px-1 rounded-full bg-neon text-white text-[11px] font-bold grid place-items-center num shrink-0">{x.unread}</span>}</span></span>
          </button>) })}
          {!list.length && <Empty>{t('אין מתאמנים שמתאימים לחיפוש.', 'No trainees match.')}</Empty>}</div>
      </section>
      {cur ? <div className="min-w-0">
        <div className="flex items-center justify-between gap-3 h-9 mb-3"><h2 className="display text-xl truncate" dir="auto">{nameOf(cur)}</h2><Button size="sm" variant="ghost" onClick={() => nav(`/coach/${cur.id}`)}>{t('לכרטיס המתאמן ←', 'Open trainee →')}</Button></div>
        <Chat key={cur.id} traineeId={cur.id} me={meId} otherName={nameOf(cur)} tall onRead={refreshUnread} onSent={refreshUnread} />
      </div> : <Card className="h-[calc(100dvh-9rem)] grid place-items-center"><Empty><Icon name="chat" className="size-12 mx-auto text-venom mb-3" />{t('בחר שיחה מהרשימה.', 'Pick a conversation.')}</Empty></Card>}
    </div>
  )
}

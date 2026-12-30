import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { useT } from '../lib/i18n'
import { todayKey, addDays, shortDate } from '../lib/dates'
import { totals, sum } from '../lib/calc'
import { checkInText } from '../lib/checkin'
import { PageHeader, Card, Button, Empty, Sheet, Field, confirmAsk, toast, fmt, cx } from '../components/ui'
import { uid } from '../lib/id'
import suppCatalog from '../data/supplements.catalog.json'
import { TrendChart } from '../components/Charts'
import { Icon } from '../components/Icons'
import { IntakeCard } from './IntakeCard'
import { CheckInReport, weightKg, type TraineeData } from './CheckInReport'
import type { CheckIn, FoodLog, SetLog, WorkoutSession, BodyWeight, DayMeta, Supplement, SuppSlot, Cardio } from '../db/types'
import { cloud } from './client'
import { myTrainees, createInvite, createInviteLink, pendingInvites, cancelInvite, type PendingInvite, traineeRecords, assignedContent, sendContent, unassignContent, type TraineeRow, type CoachKind, traineeAccessUntil, setTraineeAccess, fetchOnboarding, type OnboardingRow, clientCards, saveClientCard, checkinReplies, saveReply, type ClientCard, type ClientStatus, type CheckinReply, unreadMessages } from './sync'
import { Chat } from './Chat'
import { traineePhotos, type CloudPhoto } from './photos'
import { PhotoGrid } from './CheckInReport'
import { useExName } from '../lib/exName'
import { joinUrl, whatsappUrl, inviteMessage, mailtoUrl, waPhone } from './invite'

function useCoach() {
  const s = useSettings()
  return s.cloud?.role === 'coach' ? s.cloud : undefined
}

/** Coach home: trainees list + invite. */
export function CoachPage() {
  const { t } = useT()
  const nav = useNavigate()
  const me = useCoach()
  const [list, setList] = useState<Row[] | null>(null)
  const [code, setCode] = useState<string>()
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [hasCards, setHasCards] = useState(false)
  useEffect(() => {
    if (!me) return
    void (async () => {
      try {
        const sb = await cloud()
        const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
        if (aal?.currentLevel !== 'aal2') { setErr(t('לגישת מאמן צריך להשלים אימות דו-שלבי: פרופיל ← חשבון וסנכרון.', 'Coach access needs two-step verification: Profile → Account.')); setList([]); return }
        const tr = await myTrainees(sb, me.userId)
        const since = addDays(todayKey(), -60)
        const [cards, replies, acc, unread] = await Promise.all([clientCards(sb), checkinReplies(sb, tr.map((x) => x.id)), traineeAccessUntil(sb, tr.map((x) => x.id)), unreadMessages(sb, me.userId)])
        setHasCards(cards !== null && replies !== null)
        const rows = await Promise.all(tr.map(async (x) => {
          const r = await traineeRecords(sb, x.id, ['weights', 'sessions', 'checkins'], since)
          return summarize(x, r, cards?.[x.id], replies?.filter((y) => y.trainee_id === x.id) ?? (replies === null ? null : []), acc?.[x.id] ?? null)
        }))
        setList(rows.map((x) => ({ ...x, unread: unread?.[x.id] ?? 0 })))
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
        {err && <Card><div className="text-sm text-warn">{err}</div>{err.includes('אימות') && <Button className="w-full mt-2" onClick={() => nav('/profile')}>{t('לפרופיל', 'Go to profile')}</Button>}</Card>}
        {list === null ? <div className="text-center text-mute py-6">…</div> : !list.length ? <Empty>{t('עוד אין מתאמנים. שלח הזמנה בוואטסאפ או במייל.', 'No trainees yet. Send an invite by WhatsApp or email.')}</Empty>
          : <TraineeList list={list} q={q} setQ={setQ} filter={filter} setFilter={setFilter} hasCards={hasCards} />}
        <InviteCard coachId={me.userId} coachName={me.name} />
        <Card>
          <Button variant="soft" className="w-full" onClick={async () => { try { setCode(await createInvite(await cloud(), me.userId)) } catch (e) { toast((e as Error).message, 'err') } }}>🔑 {t('או: קוד הזמנה', 'Or: invite code')}</Button>
          {code && <div className="mt-3 text-center space-y-2">
            <div className="text-xs text-mute">{t('קוד הזמנה (חד-פעמי, בתוקף 14 יום)', 'Invite code (single use, 14 days)')}</div>
            <div className="display text-3xl tracking-[.3em] text-neon ltr">{code}</div>
            <Button variant="soft" onClick={() => share(code)}>{t('שתף / העתק', 'Share / copy')}</Button>
          </div>}
        </Card>
      </div>
    </div>
  )
}

type Row = TraineeRow & {
  w?: number; lastW?: string; trend?: number; lastS?: string; lastC?: string; week: number; until: string | null
  status: ClientStatus; pending: { id: string; date: string; kind?: string }[] | null; unread?: number
}
type Filter = 'all' | 'pending' | ClientStatus
const STATUS_LABEL: Record<ClientStatus, [string, string]> = { active: ['פעיל', 'Active'], paused: ['מושהה', 'Paused'], ended: ['סיים', 'Ended'] }
const STATUS_CLS: Record<ClientStatus, string> = { active: 'bg-emerald-400/15 text-emerald-300', paused: 'bg-warn/20 text-warn', ended: 'bg-surface-2 text-mute' }

/** one trainee's line on the dashboard, from their recent records */
export function summarize(x: TraineeRow, r: { tbl: string; data: Record<string, unknown> }[], card: ClientCard | undefined, replies: CheckinReply[] | null, until: string | null): Row {
  const ws = r.filter((y) => y.tbl === 'weights').map((y) => y.data as unknown as BodyWeight).sort((a, b) => a.date.localeCompare(b.date))
  const last = ws.at(-1)
  const ref = last && [...ws].reverse().find((w) => w.date <= addDays(last.date, -6))
  const sessions = r.filter((y) => y.tbl === 'sessions').map((y) => String(y.data.date))
  const cks = r.filter((y) => y.tbl === 'checkins').map((y) => y.data as unknown as CheckIn)
  const replied = new Set((replies ?? []).map((y) => y.checkin_id))
  return {
    ...x, w: last?.kg, lastW: last?.date, trend: last && ref ? Math.round((last.kg - ref.kg) * 10) / 10 : undefined,
    lastS: sessions.sort().at(-1), lastC: cks.map((c) => c.date).sort().at(-1), week: sessions.filter((d) => d > addDays(todayKey(), -7)).length, until,
    status: card?.status ?? 'active',
    pending: replies === null ? null : cks.filter((c) => c.status === 'sent' && !replied.has(c.id)).sort((a, b) => b.date.localeCompare(a.date)).map((c) => ({ id: c.id, date: c.date, kind: c.kind })),
  }
}

function StatusBadge({ s }: { s: ClientStatus }) {
  const { t } = useT()
  if (s === 'active') return null
  return <span className={cx('shrink-0 text-[11px] px-2 py-0.5 rounded-full', STATUS_CLS[s])}>{t(...STATUS_LABEL[s])}</span>
}

function TraineeList({ list, q, setQ, filter, setFilter, hasCards }: { list: Row[]; q: string; setQ: (v: string) => void; filter: Filter; setFilter: (f: Filter) => void; hasCards: boolean }) {
  const { t } = useT()
  const nav = useNavigate()
  const inbox = list.filter((x) => x.status !== 'ended').flatMap((x) => (x.pending ?? []).map((c) => ({ ...c, who: x }))).sort((a, b) => b.date.localeCompare(a.date))
  const count = (f: Filter) => list.filter((x) => (f === 'all' ? true : f === 'pending' ? !!x.pending?.length : x.status === f)).length
  const shown = list
    .filter((x) => !q.trim() || (x.display_name ?? '').toLowerCase().includes(q.trim().toLowerCase()))
    .filter((x) => (filter === 'all' ? true : filter === 'pending' ? !!x.pending?.length : x.status === filter))
    .sort((a, b) => (a.status === 'ended' ? 1 : 0) - (b.status === 'ended' ? 1 : 0) || (b.pending?.length ?? 0) - (a.pending?.length ?? 0) || (a.display_name ?? '').localeCompare(b.display_name ?? ''))
  const chips: [Filter, string][] = [['all', t('הכול', 'All')], ...(hasCards ? [['pending', t('ממתינים לתגובה', 'Awaiting reply')], ['active', t('פעילים', 'Active')], ['paused', t('מושהים', 'Paused')], ['ended', t('סיימו', 'Ended')]] as [Filter, string][] : [])]
  return (<>
    {hasCards && <Card title={t('צ׳ק אינים שממתינים לתגובה', 'Check-ins awaiting your reply')}>
      {!inbox.length ? <div className="text-sm text-mute">{t('אין צ׳ק אינים שממתינים. הכול טופל ✓', 'Nothing waiting. All done ✓')}</div>
        : inbox.slice(0, 8).map((c) => (
          <button key={c.who.id + c.id} onClick={() => nav(`/coach/${c.who.id}?c=${encodeURIComponent(c.id)}`)} className="w-full flex items-center justify-between gap-2 py-2 border-b border-line last:border-0 text-start">
            <span className="min-w-0 truncate"><b dir="auto">{c.who.display_name || t('מתאמן', 'Trainee')}</b> <span className="text-xs text-mute">· {c.kind === 'daily' ? t('יומי', 'daily') : t('שבועי', 'weekly')} · <span className="num">{shortDate(c.date)}</span></span></span>
            <span className="text-xs text-neon shrink-0">{t('להגיב', 'Reply')} ›</span>
          </button>))}
      {inbox.length > 8 && <div className="text-[11px] text-mute mt-1">{t(`ועוד ${inbox.length - 8}`, `and ${inbox.length - 8} more`)}</div>}
    </Card>}
    <input className="field w-full" dir="auto" placeholder={t('חיפוש מתאמן', 'Search trainee')} value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="flex gap-2 overflow-x-auto pb-1">
      {chips.map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={cx('px-3 py-1.5 rounded-full text-xs whitespace-nowrap border', filter === k ? 'bg-venom/25 border-venom text-white' : 'border-line text-mute')}>{l} <span className="num">({count(k)})</span></button>)}
    </div>
    {!shown.length && <Empty>{t('אין מתאמנים שמתאימים לחיפוש.', 'No trainees match.')}</Empty>}
    {shown.map((x) => (
      <Card key={x.id} onClick={() => nav(`/coach/${x.id}`)} className={x.status === 'ended' ? 'opacity-60' : ''}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0"><div className="font-bold text-lg truncate" dir="auto">{x.display_name || t('מתאמן', 'Trainee')}</div><StatusBadge s={x.status} /><AccessBadge until={x.until} />{!!x.pending?.length && <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-venom/30 text-neon num">{x.pending.length} {t('צ׳ק אין', 'check-in')}</span>}{!!x.unread && <button onClick={(e) => { e.stopPropagation(); nav(`/coach/${x.id}?tab=messages`) }} className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-neon/20 text-neon num">💬 {x.unread}</button>}</div>
          {x.w !== undefined && <div className="num font-black ltr text-end">{fmt(x.w, 1)}<span className="text-xs text-mute"> kg</span>{x.trend !== undefined && <div className={cx('text-[11px] font-semibold', x.trend < 0 ? 'text-ok' : x.trend > 0 ? 'text-neon' : 'text-mute')}>{x.trend > 0 ? '+' : ''}{fmt(x.trend, 1)} / {t('שבוע', 'wk')}</div>}</div>}
        </div>
        <div className="text-xs text-mute mt-1 num">
          {t('אימונים השבוע', 'Workouts this week')}: {x.week} · {t('אימון אחרון', 'Last workout')}: {x.lastS ? shortDate(x.lastS) : '—'} · {t('צ׳ק אין', 'Check-in')}: {x.lastC ? shortDate(x.lastC) : '—'}
        </div>
      </Card>
    ))}
  </>)
}

/** coach only: coaching status + private notes. The trainee can never see this (enforced on the server). */
function ClientCardEditor({ coachId, traineeId }: { coachId: string; traineeId: string }) {
  const { t } = useT()
  const [card, setCard] = useState<ClientCard | null | undefined>(undefined)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { void cloud().then(clientCards).then((m) => { const c = m ? m[traineeId] ?? { trainee_id: traineeId, status: 'active' as const, note: '' } : null; setCard(c); setNote(c?.note ?? '') }) }, [traineeId])
  if (card === undefined) return null
  if (card === null) return <Card title={t('סטטוס והערות פרטיות', 'Status & private notes')}><div className="text-sm text-mute">{t('השרת עוד לא עודכן לסטטוס והערות.', 'The server does not support notes yet.')}</div></Card>
  const save = async (patch: Partial<Pick<ClientCard, 'status' | 'note'>>, msg: string) => {
    setBusy(true)
    try { await saveClientCard(await cloud(), coachId, traineeId, { status: card.status, note: card.note, ...patch }); setCard({ ...card, ...patch }); toast(msg) } catch (e) { toast((e as Error).message, 'err') }
    setBusy(false)
  }
  return (
    <Card title={t('סטטוס והערות פרטיות', 'Status & private notes')}>
      <div className="grid grid-cols-3 gap-2">
        {(['active', 'paused', 'ended'] as const).map((k) => <button key={k} disabled={busy} onClick={() => k !== card.status && save({ status: k }, t(`סטטוס: ${STATUS_LABEL[k][0]}`, `Status: ${STATUS_LABEL[k][1]}`))} className={cx('py-2 rounded-xl text-sm font-semibold border', card.status === k ? 'bg-venom/25 border-venom text-white' : 'border-line text-mute')}>{t(...STATUS_LABEL[k])}</button>)}
      </div>
      <TextAreaRaw value={note} onChange={setNote} placeholder={t('הערות שרק אתה רואה: פציעות, העדפות, מה סוכם…', 'Notes only you can see: injuries, preferences, agreements…')} />
      <div className="flex items-center justify-between gap-2 mt-2">
        <span className="text-[11px] text-mute">🔒 {t('המתאמן לא רואה את ההערות. נאכף בשרת.', 'The trainee never sees these. Enforced on the server.')}</span>
        <Button size="sm" disabled={busy || note === card.note} onClick={() => save({ note }, t('ההערות נשמרו', 'Notes saved'))}>{t('שמור', 'Save')}</Button>
      </div>
    </Card>
  )
}

function TextAreaRaw({ value, onChange, placeholder, rows = 4 }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return <textarea className="field w-full mt-3 min-h-24" dir="auto" rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
}

/** coach's reply to one check-in; the trainee sees it as "Coach replied" */
function ReplyBox({ coachId, traineeId, checkinId, reply, onSaved }: { coachId: string; traineeId: string; checkinId: string; reply?: CheckinReply; onSaved: (r: CheckinReply) => void }) {
  const { t } = useT()
  const [body, setBody] = useState(reply?.body ?? '')
  const [busy, setBusy] = useState(false)
  useEffect(() => setBody(reply?.body ?? ''), [checkinId, reply?.body])
  const send = async () => {
    setBusy(true)
    try { await saveReply(await cloud(), coachId, traineeId, checkinId, body); onSaved({ trainee_id: traineeId, checkin_id: checkinId, body: body.trim(), read_at: null, updated_at: new Date().toISOString() }); toast(reply ? t('התגובה עודכנה ✓', 'Reply updated ✓') : t('התגובה נשלחה ✓', 'Reply sent ✓')) } catch (e) { toast((e as Error).message, 'err') }
    setBusy(false)
  }
  return (
    <Card title={t('התגובה שלך', 'Your reply')} className="mt-3">
      {reply && <div className="text-[11px] text-mute mb-1">{reply.read_at ? `✓ ${t('המתאמן קרא', 'Read by trainee')}` : t('נשלח, עוד לא נקרא', 'Sent, not read yet')}</div>}
      <TextAreaRaw value={body} onChange={setBody} placeholder={t('מה עבד, מה משנים לשבוע הבא…', 'What worked, what changes next week…')} />
      <div className="flex items-center justify-between gap-2 mt-2">
        <span className={cx('text-[11px] num', body.length > 4000 ? 'text-bad' : 'text-mute')}>{body.length}/4000</span>
        <Button size="sm" disabled={busy || !body.trim() || body.length > 4000 || body.trim() === reply?.body} onClick={send}>{reply ? t('עדכן תגובה', 'Update reply') : t('שלח תגובה', 'Send reply')}</Button>
      </div>
    </Card>
  )
}

const HOURS = [24, 72, 168] as const

/** WhatsApp / email invite: personal single-use link that expires. */
function InviteCard({ coachId, coachName }: { coachId: string; coachName?: string }) {
  const { t, lang } = useT()
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [hours, setHours] = useState<number>(72)
  const [made, setMade] = useState<{ url: string; text: string; phone?: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<PendingInvite[]>([])
  const load = () => void cloud().then((sb) => pendingInvites(sb, coachId)).then(setPending).catch(() => {})
  useEffect(load, [coachId]) // eslint-disable-line react-hooks/exhaustive-deps
  const make = async (channel: 'whatsapp' | 'email') => {
    setBusy(true)
    try {
      const r = await createInviteLink(await cloud(), name, hours, channel)
      const url = joinUrl(r.token)
      setMade({ url, phone, name, text: inviteMessage({ name, coach: coachName, url, expires: new Date(r.expires_at), lang }) })
      load()
    } catch (e) {
      const m = (e as Error).message
      toast(m.includes('two-step') ? t('צריך להשלים אימות דו-שלבי קודם (פרופיל ← חשבון וסנכרון).', 'Finish two-step verification first (Profile → Account).') : m, 'err')
    }
    setBusy(false)
  }
  const label = (c: string) => (c === 'whatsapp' ? 'WhatsApp' : c === 'email' ? t('מייל', 'Email') : t('קוד', 'Code'))
  return (
    <Card>
      <div className="flex items-center gap-2 mb-3"><span className="text-xl">💬</span><b>{t('הזמנת מתאמן', 'Invite a trainee')}</b></div>
      {!made ? (<div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <input className="field" dir="auto" placeholder={t('שם המתאמן', 'Trainee name')} value={name} onChange={(e) => setName(e.target.value)} />
          <input className="field ltr" inputMode="tel" placeholder={t('טלפון (לא חובה)', 'Phone (optional)')} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        {phone && !waPhone(phone) && <div className="text-xs text-warn">{t('מספר לא תקין. אפשר להשאיר ריק ולבחור איש קשר בוואטסאפ.', 'Invalid number. Leave empty to pick a contact in WhatsApp.')}</div>}
        <div className="flex items-center gap-2 text-xs"><span className="text-mute">{t('תוקף הקישור', 'Link valid for')}:</span>
          {HOURS.map((h) => <button key={h} onClick={() => setHours(h)} className={cx('px-3 py-1.5 rounded-full font-semibold', hours === h ? 'bg-venom text-white' : 'bg-surface-2 text-mute')}>{h === 24 ? t('יום', '1 day') : h === 72 ? t('3 ימים', '3 days') : t('שבוע', '1 week')}</button>)}
        </div>
        <button disabled={busy} onClick={() => make('whatsapp')} className="w-full rounded-2xl py-3.5 font-bold text-white bg-[#25D366] shadow-[0_0_24px_#25D36655] disabled:opacity-50 flex items-center justify-center gap-2">
          <WaIcon /> {t('הזמן מתאמן בוואטסאפ', 'Invite via WhatsApp')}
        </button>
        <Button variant="outline" className="w-full" disabled={busy} onClick={() => make('email')}>✉️ {t('הזמן במייל', 'Invite by email')}</Button>
        <p className="text-[11px] text-mute">{t('נוצר קישור הרשמה אישי וחד-פעמי. מי שנרשם דרכו משויך אליך אוטומטית כמתאמן, ורואה רק את הנתונים של עצמו.', 'Creates a personal single-use sign-up link. Whoever signs up with it is linked to you as a trainee and sees only their own data.')}</p>
      </div>) : (<div className="space-y-3">
        <div className="text-sm text-silver">{t('הקישור מוכן', 'Link ready')}{made.name && ` ${t('עבור', 'for')} ${made.name}`}. {t('לחץ כדי לשלוח:', 'Tap to send:')}</div>
        <a href={whatsappUrl(made.text, made.phone)} target="_blank" rel="noreferrer noopener" className="w-full rounded-2xl py-3.5 font-bold text-white bg-[#25D366] flex items-center justify-center gap-2"><WaIcon /> {t('פתח את ההודעה בוואטסאפ', 'Open in WhatsApp')}</a>
        <a href={mailtoUrl('VENOM 3.0', made.text)} className="block w-full text-center rounded-2xl py-3 font-semibold border border-line text-silver">✉️ {t('שלח במייל', 'Send by email')}</a>
        <Button variant="ghost" className="w-full" onClick={async () => { await navigator.clipboard?.writeText(made.text); toast(t('ההודעה הועתקה', 'Message copied')) }}>📋 {t('העתק הודעה', 'Copy message')}</Button>
        <button className="w-full text-xs text-mute underline underline-offset-4" onClick={() => { setMade(null); setName(''); setPhone('') }}>{t('הזמנה נוספת', 'Another invite')}</button>
      </div>)}
      {pending.length > 0 && <div className="mt-4 pt-3 border-t border-line space-y-1.5">
        <div className="text-xs text-mute">{t('הזמנות פתוחות', 'Open invites')}</div>
        {pending.map((x) => <div key={x.code} className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate" dir="auto">{x.label || '—'} <span className="text-[11px] text-mute">· {label(x.channel)} · {t('עד', 'until')} {new Date(x.expires_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></span>
          <button className="text-xs text-bad shrink-0" onClick={async () => { if (await confirmAsk(t('לבטל את ההזמנה? הקישור יפסיק לעבוד.', 'Cancel this invite? The link will stop working.'), t('בטל הזמנה', 'Cancel invite'))) { await cancelInvite(await cloud(), x.code).catch((e) => toast((e as Error).message, 'err')); load() } }}>{t('בטל', 'Cancel')}</button>
        </div>)}
      </div>}
    </Card>
  )
}

function accessInfo(until?: string | null) {
  if (!until) return { kind: 'open' as const }
  const ms = Date.parse(until) - Date.now()
  return ms <= 0 ? { kind: 'locked' as const, date: new Date(until) } : { kind: 'active' as const, date: new Date(until), days: Math.ceil(ms / 86400000) }
}
const dateHe = (d: Date) => d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' })

function AccessBadge({ until }: { until?: string | null }) {
  const { t } = useT()
  const a = accessInfo(until)
  if (a.kind === 'open') return null
  if (a.kind === 'locked') return <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-bad/20 text-bad">🔒 {t('נעול', 'Locked')}</span>
  return <span className={cx('shrink-0 text-[11px] px-2 py-0.5 rounded-full num', a.days <= 5 ? 'bg-warn/20 text-warn' : 'bg-venom/20 text-silver')}>{t(`עוד ${a.days} ימים`, `${a.days} days left`)}</span>
}

/** Coach sets how long the app stays open for a paying trainee. Enforced on the server. */
function AccessCard({ traineeId }: { traineeId: string }) {
  const { t } = useT()
  const [until, setUntil] = useState<string | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [pickDate, setPickDate] = useState('')
  useEffect(() => { void cloud().then((sb) => traineeAccessUntil(sb, [traineeId])).then((m) => setUntil(m ? m[traineeId] ?? null : null)) }, [traineeId])
  const a = accessInfo(until)
  const apply = async (d: Date | null, msg: string) => {
    setBusy(true)
    try { await setTraineeAccess(await cloud(), traineeId, d); setUntil(d ? d.toISOString() : null); toast(msg) } catch (e) { toast((e as Error).message, 'err') }
    setBusy(false)
  }
  const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 0, 0); return x }
  const extend = (months: number) => {
    const from = a.kind === 'active' ? a.date : new Date()
    const d = new Date(from); d.setMonth(d.getMonth() + months)
    void apply(endOfDay(d), t(`פעיל עד ${dateHe(d)}`, `Active until ${dateHe(d)}`))
  }
  if (until === undefined) return <Card title={t('תוקף גישה', 'Access')}><div className="text-sm text-mute">…</div></Card>
  return (
    <Card title={t('תוקף גישה', 'Access')}>
      <div className={cx('text-base font-bold', a.kind === 'locked' ? 'text-bad' : a.kind === 'active' && a.days <= 5 ? 'text-warn' : '')}>
        {a.kind === 'open' ? t('פתוח, ללא תאריך סיום', 'Open, no end date')
          : a.kind === 'locked' ? `🔒 ${t('נעול מאז', 'Locked since')} ${dateHe(a.date)}`
          : `${t('פעיל עד', 'Active until')} ${dateHe(a.date)} · ${t(`עוד ${a.days} ימים`, `${a.days} days left`)}`}
      </div>
      <div className="text-[11px] text-mute mb-3">{a.kind === 'locked' ? t('המתאמן רואה מסך נעילה. הנתונים שלו שמורים.', 'The trainee sees a lock screen. Their data is kept.') : t('כשהתאריך עובר, האפליקציה ננעלת אצלו עד שתאריך.', 'When the date passes, the app locks until you renew.')}</div>
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((m) => <Button key={m} size="sm" variant="soft" disabled={busy} onClick={() => extend(m)}>{m === 1 ? t('עוד חודש', '+1 mo') : t(`עוד ${m} חודשים`, `+${m} mo`)}</Button>)}
      </div>
      <div className="flex gap-2 mt-2">
        <input type="date" className="field ltr flex-1" value={pickDate} onChange={(e) => setPickDate(e.target.value)} />
        <Button size="sm" disabled={busy || !pickDate} onClick={() => { const d = endOfDay(new Date(pickDate + 'T12:00')); void apply(d, t(`פעיל עד ${dateHe(d)}`, `Active until ${dateHe(d)}`)) }}>{t('קבע תאריך', 'Set date')}</Button>
      </div>
      <div className="flex gap-2 mt-2">
        {a.kind !== 'locked' && <Button size="sm" variant="ghost" className="text-bad flex-1" disabled={busy} onClick={async () => { if (await confirmAsk(t('לנעול את האפליקציה אצל המתאמן עכשיו?', 'Lock the app for this trainee now?'), t('נעל', 'Lock'))) void apply(new Date(), t('ננעל', 'Locked')) }}>🔒 {t('נעל עכשיו', 'Lock now')}</Button>}
        {a.kind !== 'open' && <Button size="sm" variant="ghost" className="flex-1" disabled={busy} onClick={() => apply(null, t('פתוח ללא תאריך סיום', 'Open, no end date'))}>{t('ללא תאריך סיום', 'No end date')}</Button>}
      </div>
    </Card>
  )
}

function WaIcon() {
  return <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z" /></svg>
}

const SUPP_CATALOG = suppCatalog.items as { he: string; en: string; cat: string }[]
const SUPP_SLOTS: SuppSlot[] = ['morning', 'noon', 'preworkout', 'postworkout', 'evening', 'night']
const SLOT_HE: Record<SuppSlot, string> = { morning: 'בוקר', noon: 'צהריים', preworkout: 'לפני אימון', postworkout: 'אחרי אימון', evening: 'ערב', night: 'לפני השינה' }
const slotLabel = (s: SuppSlot) => SLOT_HE[s] ?? s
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
  const [lib, setLib] = useState<'programs' | 'mealPlans' | 'supplements' | null>(null)
  const [pick, setPick] = useState<Supplement | null>(null)
  const [q, setQ] = useState('')
  const [name, setName] = useState('')
  const [tab, setTab] = useState<'summary' | 'workouts' | 'food' | 'checkins' | 'photos' | 'messages' | 'plan'>('summary')
  const [photos, setPhotos] = useState<CloudPhoto[] | null | undefined>(undefined)
  const [sp] = useSearchParams()
  const [openC, setOpenC] = useState<string | null>(sp.get('c'))
  const [replies, setReplies] = useState<CheckinReply[] | null>(null)
  const [intake, setIntake] = useState<OnboardingRow | null | undefined>(undefined)
  const programs = useLiveQuery(() => db.programs.filter((p) => !p.archived).toArray(), []) ?? []
  const menus = useLiveQuery(() => db.mealPlans.filter((p) => !p.archived).toArray(), []) ?? []
  const supps = useLiveQuery(() => db.supplements.filter((x) => x.active).toArray(), []) ?? []
  const load = async () => {
    const sb = await cloud()
    const { data } = await sb.from('profiles').select('display_name').eq('id', id).maybeSingle(); setName(data?.display_name ?? '')
    setRecs(await traineeRecords(sb, id, ['weights', 'sessions', 'sets', 'foodLogs', 'days', 'checkins', 'cardio'], addDays(todayKey(), -120)))
    setAssigned(await assignedContent(sb, id))
    setIntake(await fetchOnboarding(sb, id).catch(() => undefined))
    setReplies(await checkinReplies(sb, [id]))
    setPhotos(await traineePhotos(sb, id).catch(() => null))
  }
  useEffect(() => { if (me) load().catch((e) => toast((e as Error).message, 'err')) }, [id, me?.userId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sp.get('c')) setTab('checkins'); else if (sp.get('tab') === 'messages') setTab('messages') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab === 'photos' && me) void cloud().then((sb) => traineePhotos(sb, id)).then(setPhotos).catch(() => setPhotos(null)) }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps
  const replyOf = (cid: string) => replies?.find((r) => r.checkin_id === cid)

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
    const report: TraineeData = { weights, sessions, sets, logs, days, cardio: of<Cardio>('cardio'), checkins }
    return { weights, sessions, sets, food, checkins, avgKcal, report }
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
        {([['summary', t('סיכום', 'Summary')], ['workouts', t('אימונים', 'Workouts')], ['food', t('תזונה', 'Food')], ['checkins', t('צ׳ק אין', 'Check-ins')], ['photos', t('תמונות', 'Photos')], ['messages', t('הודעות', 'Messages')], ['plan', t('שליחת תוכנית', 'Send plan')]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cx('px-3 py-1.5 rounded-full text-sm whitespace-nowrap border', tab === k ? 'bg-venom/25 border-venom text-white' : 'border-line text-mute')}>{l}</button>))}
      </div>
      <div className="px-4 space-y-3">
        {recs === null && <div className="text-center text-mute py-6">…</div>}
        {tab === 'photos' && (photos === undefined ? <div className="text-center text-mute py-6">…</div>
          : !photos?.length ? <Empty>{t('אין תמונות בענן. התמונות מופיעות כאן רק אם המתאמן הפעיל ״שיתוף תמונות התקדמות עם המאמן״.', 'No photos in the cloud. They appear only if the trainee turned on photo sharing.')}</Empty>
          : <>{[...new Set(photos.map((p) => p.date))].map((date) => <Card key={date} title={shortDate(date)}><PhotoGrid photos={photos.filter((p) => p.date === date)} /></Card>)}
            <p className="text-[11px] text-mute text-center">🔒 {t('תיקייה פרטית. הקישורים זמניים ופגים אחרי 10 דקות.', 'Private folder. Links expire after 10 minutes.')}</p></>)}
        {tab === 'messages' && <Chat traineeId={id} me={me.userId} otherName={name || t('המתאמן', 'the trainee')} />}
        {tab === 'summary' && <ClientCardEditor coachId={me.userId} traineeId={id} />}
        {tab === 'summary' && <AccessCard traineeId={id} />}
        {tab === 'summary' && <IntakeCard row={intake} />}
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
        {recs && tab === 'checkins' && (d.checkins.length ? d.checkins.map((c) => {
          const kg = weightKg(c), prevC = d.checkins.find((x) => x.date < c.date && (x.kind ?? 'weekly') === (c.kind ?? 'weekly')), pk = prevC && weightKg(prevC)
          return (
            <button key={c.id} onClick={() => setOpenC(c.id)} className="w-full card p-4 flex items-center gap-3 text-start active:scale-[.99] transition">
              <span className="size-11 rounded-2xl grid place-items-center bg-venom/15 text-neon shrink-0"><Icon name="clipboard" className="size-5" /></span>
              <span className="flex-1 min-w-0">
                <b className="block">{c.kind === 'daily' ? t('צ׳ק אין יומי', 'Daily check-in') : t('צ׳ק אין שבועי', 'Weekly check-in')} · <span className="num">{shortDate(c.date)}</span></b>
                <span className="text-xs text-mute">{c.status !== 'sent' ? t('טיוטה', 'draft') : replies === null ? t('נשלח', 'sent') : replyOf(c.id) ? <span className="text-ok">✓ {t('הגבת', 'Replied')}</span> : <span className="text-neon">{t('ממתין לתגובה', 'Awaiting reply')}</span>}{kg !== undefined && <> · <span className="num ltr inline-block">{fmt(kg, 1)} kg</span>{pk !== undefined && <span className={cx('num ltr inline-block ms-1', kg - pk < 0 ? 'text-ok' : kg - pk > 0 ? 'text-neon' : '')}>({kg - pk > 0 ? '+' : ''}{fmt(Math.round((kg - pk) * 10) / 10, 1)})</span>}</>}</span>
              </span>
              <Icon name="chevron" className="size-4 text-mute rtl:rotate-180" />
            </button>)
        }) : <Empty>{t('עוד אין צ׳ק אין.', 'No check-ins yet.')}</Empty>)}
        {(() => { const c = d.checkins.find((x) => x.id === openC); return (
          <Sheet open={!!c} onClose={() => setOpenC(null)} wide title={c ? `${c.kind === 'daily' ? t('צ׳ק אין יומי', 'Daily check-in') : t('צ׳ק אין שבועי', 'Weekly check-in')} · ${shortDate(c.date)}` : ''}>
            {c && <CheckInReport c={c} data={d.report} photos={photos} />}
            {c && replies !== null && c.status === 'sent' && <ReplyBox coachId={me.userId} traineeId={id} checkinId={c.id} reply={replyOf(c.id)} onSaved={(r) => setReplies([...(replies ?? []).filter((x) => x.checkin_id !== r.checkin_id), r])} />}
            {c && <details className="mt-3"><summary className="text-xs text-mute py-2 cursor-pointer">{t('הטקסט המלא כפי שנשלח', 'Full text as sent')}</summary><pre className="whitespace-pre-wrap text-xs text-silver mt-1 font-sans" dir="auto">{checkInText(c.fields, c.kind, c.format ?? 'en')}</pre></details>}
          </Sheet>) })()}
        {tab === 'plan' && (<>
          <Card title={t('מה נשלח למתאמן', 'Sent to this trainee')}>
            {!assigned.length && <div className="text-sm text-mute">{t('עוד לא נשלח כלום.', 'Nothing sent yet.')}</div>}
            {[...assigned].sort((a, b) => (a.kind === 'supplements' ? 1 : 0) - (b.kind === 'supplements' ? 1 : 0)).map((a) => {
              const local = a.kind === 'supplements' ? undefined : (a.kind === 'programs' ? programs : menus).find((r) => r.id === a.id)
              const sd = a.data as Partial<Supplement>
              return (
                <div key={a.kind + a.id} className="flex items-center justify-between gap-2 py-2 border-b border-line last:border-0">
                  <div className="min-w-0"><div className="truncate" dir="auto">{local?.name ?? a.data.name ?? '—'}</div><div className="text-[11px] text-mute" dir="auto">{a.kind === 'supplements' ? [t('תוסף', 'Supplement'), sd.amount, sd.slot && slotLabel(sd.slot), sd.time].filter(Boolean).join(' · ') : t(...KIND_LABEL[a.kind])}</div></div>
                  <div className="flex gap-1 shrink-0">
                    {local && <Button size="sm" variant="soft" onClick={() => send(a.kind, [local])}>{t('שלח שוב', 'Send again')}</Button>}
                    <Button size="sm" variant="ghost" className="text-bad" onClick={async () => { if (await confirmAsk(t('להסיר מהמתאמן?', 'Remove from trainee?'), t('הסר', 'Remove'))) { await unassignContent(await cloud(), me.userId, id, a.kind, a.id); setAssigned(await assignedContent(await cloud(), id)) } }}>{t('הסר', 'Remove')}</Button>
                  </div>
                </div>)
            })}
            <p className="text-[11px] text-mute mt-2">{t('ערכת תוכנית אצלך? "שלח שוב" מעדכן אותה אצל המתאמן.', 'Edited a plan? "Send again" updates it for the trainee.')}</p>
          </Card>
          <div className="grid grid-cols-3 gap-2">
            <button onClick={() => { setQ(''); setLib('programs') }} className="card p-3 text-center glow"><div className="text-2xl">🏋️</div><div className="font-bold text-sm mt-1">{t('מאגר התוכניות', 'Plan library')}</div><div className="text-[11px] text-mute num">{programs.length} {t('תוכניות', 'plans')}</div></button>
            <button onClick={() => { setQ(''); setLib('mealPlans') }} className="card p-3 text-center glow"><div className="text-2xl">🍽️</div><div className="font-bold text-sm mt-1">{t('מאגר התפריטים', 'Menu library')}</div><div className="text-[11px] text-mute num">{menus.length} {t('תפריטים', 'menus')}</div></button>
            <button onClick={() => { setQ(''); setPick(null); setLib('supplements') }} className="card p-3 text-center glow"><div className="text-2xl">💊</div><div className="font-bold text-sm mt-1">{t('מאגר התוספים', 'Supplement library')}</div><div className="text-[11px] text-mute num">{SUPP_CATALOG.length} {t('תוספים', 'items')}</div></button>
          </div>
          {!!supps.length && <Card title={t('התוספים שלי', 'My supplements')}>
            <div className="text-sm text-silver mb-2">{supps.map((x) => x.name).join(' · ')}</div>
            <Button size="sm" variant="soft" onClick={() => send('supplements', supps)}>{t('שלח לו את הרשימה שלי', 'Send my list')}</Button>
          </Card>}
          <Sheet open={lib === 'supplements'} onClose={() => { setLib(null); setPick(null) }} title={pick ? pick.name || t('תוסף', 'Supplement') : t('מאגר התוספים', 'Supplement library')}>
            {lib === 'supplements' && !pick && (() => {
              const qq = q.trim().toLowerCase()
              const rows = SUPP_CATALOG.filter((x) => !qq || x.he.toLowerCase().includes(qq) || x.en.toLowerCase().includes(qq))
              const sentNames = new Set(assigned.filter((a) => a.kind === 'supplements').map((a) => a.data.name))
              const cats = [...new Set(rows.map((x) => x.cat))]
              const start = (name: string) => setPick({ id: uid(), name, slot: 'morning', active: true, order: assigned.filter((a) => a.kind === 'supplements').length })
              return (<div className="space-y-3">
                <input className="field" dir="auto" placeholder={t('חיפוש תוסף…', 'Search…')} value={q} onChange={(e) => setQ(e.target.value)} />
                {qq && <button className="w-full text-start rounded-xl border border-dashed border-line p-3 text-sm" onClick={() => start(q.trim())}>+ {t('הוסף', 'Add')} "<span dir="auto">{q.trim()}</span>"</button>}
                {cats.map((c) => <div key={c}>
                  <div className="text-[11px] text-mute mb-1">{c}</div>
                  <div className="space-y-1.5">{rows.filter((x) => x.cat === c).map((x) => (
                    <button key={x.he} onClick={() => start(x.he)} className="w-full flex items-center justify-between gap-2 rounded-xl bg-surface-2/70 p-3 text-start">
                      <div className="min-w-0"><div className="font-semibold truncate">{x.he}</div><div className="text-[11px] text-mute ltr text-start">{x.en}</div></div>
                      {sentNames.has(x.he) ? <span className="text-xs text-neon shrink-0">✓ {t('נשלח', 'Sent')}</span> : <span className="text-venom text-lg shrink-0">+</span>}
                    </button>))}</div>
                </div>)}
              </div>)
            })()}
            {lib === 'supplements' && pick && (<div className="space-y-3">
              <Field label={t('שם', 'Name')}><input className="field" dir="auto" value={pick.name} onChange={(e) => setPick({ ...pick, name: e.target.value })} /></Field>
              <Field label={t('כמות (לפי ההנחיה שלך)', 'Amount (your instruction)')}><input className="field" dir="auto" placeholder={t('למשל: 2 כמוסות', 'e.g. 2 caps')} value={pick.amount ?? ''} onChange={(e) => setPick({ ...pick, amount: e.target.value })} /></Field>
              <Field label={t('מתי', 'When')}>
                <div className="flex flex-wrap gap-1.5">{SUPP_SLOTS.map((sl) => <button key={sl} onClick={() => setPick({ ...pick, slot: sl })} className={cx('px-3 py-1.5 rounded-full text-sm border', pick.slot === sl ? 'bg-venom/25 border-venom text-white' : 'border-line text-mute')}>{slotLabel(sl)}</button>)}</div>
              </Field>
              <Field label={t('שעה (לא חובה)', 'Time (optional)')}><input className="field ltr" type="time" value={pick.time ?? ''} onChange={(e) => setPick({ ...pick, time: e.target.value || undefined })} /></Field>
              <Field label={t('הערה', 'Note')}><input className="field" dir="auto" value={pick.notes ?? ''} onChange={(e) => setPick({ ...pick, notes: e.target.value || undefined })} /></Field>
              <div className="flex gap-2">
                <Button className="flex-1" disabled={!pick.name.trim()} onClick={async () => { await send('supplements', [{ ...pick, name: pick.name.trim() } as Supplement]); setPick(null); setQ('') }}>{t('שלח למתאמן', 'Send to trainee')}</Button>
                <Button variant="ghost" onClick={() => setPick(null)}>{t('חזרה', 'Back')}</Button>
              </div>
              <p className="text-[11px] text-mute">{t('נשלח רק למתאמן. לא נכנס לרשימת התוספים שלך.', 'Goes to the trainee only, not to your own list.')}</p>
            </div>)}
          </Sheet>
          <Sheet open={lib === 'programs' || lib === 'mealPlans'} onClose={() => setLib(null)} title={lib === 'programs' ? t('מאגר התוכניות', 'Plan library') : t('מאגר התפריטים', 'Menu library')}>
            {(lib === 'programs' || lib === 'mealPlans') && (() => {
              const rows = (lib === 'programs' ? programs : menus).filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()))
              return (<div className="space-y-2">
                <input className="field" dir="auto" placeholder={t('חיפוש…', 'Search…')} value={q} onChange={(e) => setQ(e.target.value)} />
                {!rows.length && <div className="text-sm text-mute py-4 text-center">{t('אין כאן עדיין. בנה אצלך תוכנית או תפריט.', 'Nothing here yet. Build one first.')}</div>}
                {rows.map((r) => {
                  const sent = isSent(lib, r)
                  const sub = lib === 'programs' ? `${(r as { days: { isRest: boolean }[] }).days.filter((d) => !d.isRest).length} ${t('ימי אימון', 'training days')}` : `${fmt((r as { kcal?: number }).kcal)} kcal`
                  return (
                    <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2/70 p-3">
                      <div className="min-w-0"><div className="font-semibold truncate" dir="auto">{r.name}</div><div className="text-[11px] text-mute num">{sub}</div></div>
                      {sent ? <span className="text-xs text-neon shrink-0">✓ {t('נשלח', 'Sent')}</span>
                        : <Button size="sm" className="shrink-0" onClick={async () => { await send(lib, [r]); setLib(null) }}>{t('שלח', 'Send')}</Button>}
                    </div>)
                })}
              </div>)
            })()}
          </Sheet>
        </>)}
      </div>
    </div>
  )
}

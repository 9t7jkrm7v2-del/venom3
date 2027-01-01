import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useT } from '../lib/i18n'
import { useSettings } from '../db/settings'
import { computeAlerts } from '../lib/notifications'
import { todayKey, formatKey } from '../lib/dates'
import { useNow } from '../lib/timers'
import { Icon } from './Icons'
import { Avatar } from './Avatar'
import { Sheet, cx } from './ui'
import { useDesktop } from '../lib/useDesktop'
import { useTools } from '../features/more/tools'
import { useCoachData, refreshUnread } from '../cloud/coachData'
import logo from '../assets/logo.svg'

export const DOCK = [
  { to: '/', icon: 'home', he: 'בית', en: 'Home' },
  { to: '/train', icon: 'training', he: 'אימונים', en: 'Training' },
  { to: '/fuel', icon: 'nutrition', he: 'תזונה', en: 'Nutrition' },
  { to: '/body', icon: 'body', he: 'גוף', en: 'Body' },
  { to: '/schedule', icon: 'schedule', he: 'יומן', en: 'Schedule' },
]

/** Top bar on every screen: logo → Home, date, notifications, profile avatar. */
const READ_KEY = 'venom.alerts.read'

export function TopBar() {
  const { t, lang } = useT()
  const s = useSettings()
  const nav = useNavigate()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const minute = Math.floor(useNow() / 60000)
  const alerts = useLiveQuery(() => computeAlerts(s), [s, minute, loc.pathname]) ?? []
  // read / unread: an alert counts as read for the day once tapped (a new day brings it back as new)
  const [read, setRead] = useState<Record<string, 1>>(() => { try { return JSON.parse(localStorage.getItem(READ_KEY) || '{}') } catch { return {} } })
  const rid = (id: string) => `${id}:${todayKey()}`
  const markRead = (ids: string[]) => { const n = { ...read }; ids.forEach((id) => { n[rid(id)] = 1 }); for (const k of Object.keys(n)) if (!k.endsWith(todayKey())) delete n[k]; setRead(n); localStorage.setItem(READ_KEY, JSON.stringify(n)) }
  const unread = alerts.filter((a) => !read[rid(a.id)])
  const wide = useDesktop()
  if (loc.pathname.startsWith('/train/live') || (loc.pathname === '/' && !wide)) return null
  return (
    <>
      <header className="no-print sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-void/70 backdrop-blur-xl">
        <div className="max-w-3xl lg:max-w-[2100px] mx-auto px-4 lg:px-8 h-14 flex items-center gap-3">
          <span className="hidden lg:block text-sm text-silver">{formatKey(todayKey(), lang, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <button onClick={() => nav('/')} className="lg:hidden flex items-center gap-2 min-w-0" aria-label={t('בית', 'Home')}>
            <img src={logo} alt="" className="size-8 rounded-lg" />
            <span className="leading-tight text-start">
              <span className="display text-sm block ltr text-start">VENOM <span className="text-neon">3.0</span></span>
              <span className="text-[11px] text-mute block">{formatKey(todayKey(), lang, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
            </span>
          </button>
          <div className="flex-1" />
          <button onClick={() => setOpen(true)} className="relative size-10 grid place-items-center rounded-full text-silver hover:text-white" aria-label={t('התראות', 'Notifications')}>
            <Icon name="bell" />
            {unread.length > 0 && <span className="absolute top-1.5 end-1.5 min-w-4 h-4 px-1 rounded-full bg-neon text-[10px] font-bold grid place-items-center text-white">{unread.length}</span>}
          </button>
          <button onClick={() => nav('/profile')} aria-label={t('פרופיל', 'Profile')}><Avatar size={36} /></button>
        </div>
      </header>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('התראות', 'Notifications')}>
        {alerts.length ? (
          <div className="space-y-2">
            {unread.length > 0 && <div className="flex justify-end"><button className="text-xs text-neon py-2" onClick={() => markRead(alerts.map((a) => a.id))}>{t('סמן הכול כנקרא', 'Mark all read')}</button></div>}
            {[...unread, ...alerts.filter((a) => read[rid(a.id)])].map((a) => (
              <button key={a.id} onClick={() => { markRead([a.id]); setOpen(false); nav(a.to) }} className={cx('w-full flex items-center gap-3 p-3 rounded-2xl text-start min-h-[56px] transition', read[rid(a.id)] ? 'bg-surface-2/40 opacity-60' : a.level === 'warn' ? 'bg-warn/10' : 'bg-surface-2')}>
                <span className={cx('size-9 rounded-xl grid place-items-center shrink-0', a.level === 'warn' ? 'text-warn bg-warn/10' : 'text-neon bg-venom/15')}><Icon name={a.icon} className="size-5" /></span>
                <span className="flex-1">{a.text[lang]}{!read[rid(a.id)] && <span className="inline-block size-2 rounded-full bg-neon ms-2 align-middle" aria-label={t('חדש', 'new')} />}</span>
                <Icon name="chevron" className="size-4 text-mute rtl:rotate-180" />
              </button>
            ))}
          </div>
        ) : <p className="text-center text-mute py-6">{t('אין התראות כרגע ✓', 'All clear ✓')}</p>}
        <p className="text-[11px] text-mute mt-4">{t('התראות בתוך האפליקציה מחושבות מהנתונים שלך ומושתקות בשבת. התראות Push כשהאפליקציה סגורה אינן נתמכות כרגע באייפון בלי שרת.', 'In-app alerts are computed from your data and silenced on Shabbat. Push alerts while closed need a server (not yet).')}</p>
      </Sheet>
    </>
  )
}

export function Dock() {
  const { lang } = useT()
  const loc = useLocation()
  if (loc.pathname.startsWith('/train/live')) return null
  return (
    <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 bg-void/85 backdrop-blur-xl border-t border-line pb-[env(safe-area-inset-bottom)]">
      <div className="max-w-3xl mx-auto grid grid-cols-5">
        {DOCK.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cx('flex flex-col items-center gap-1 pt-2.5 pb-2 text-[10px] font-semibold transition', isActive ? 'text-neon' : 'text-mute')}>
            {({ isActive }) => (<>
              <span className={cx('grid place-items-center h-8 w-14 rounded-full transition', isActive && 'bg-venom/20')}><Icon name={n.icon} className="size-6" /></span>
              <span>{n[lang]}</span>
            </>)}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

/** Side menu on a computer, instead of the phone's bottom bar. A coach's own work comes first. */
export function SideNav() {
  return useDesktop() ? <SideNavInner /> : null
}
function SideNavInner() {
  const { t, lang } = useT()
  const s = useSettings()
  const nav = useNavigate()
  const coach = s.cloud?.role === 'coach'
  const { rows } = useCoachData(false, coach)
  useEffect(() => {
    if (!coach) return
    const iv = setInterval(() => { if (document.visibilityState === 'visible') void refreshUnread().catch(() => {}) }, 60000)
    return () => clearInterval(iv)
  }, [coach])
  const waiting = (rows ?? []).filter((x) => x.status !== 'ended').reduce((a, x) => a + (x.pending?.length ?? 0), 0)
  const unread = (rows ?? []).reduce((a, x) => a + (x.unread ?? 0), 0)
  type Item = { to: string; icon: string; label: string; n?: number; end?: boolean }
  const tools = useTools().filter((x) => x.to !== '/coach').map((x): Item => ({ to: x.to, icon: x.icon, label: x.title, n: x.to === '/messages' ? s.unreadMsgs : undefined }))
  const groups: { title: string; items: Item[] }[] = [
    ...(coach ? [{ title: t('אימון מתאמנים', 'Coaching'), items: [
      { to: '/coach', icon: 'user', label: t('לוח המאמן', 'Coach board'), end: true },
      { to: '/coach/checkins', icon: 'clipboard', label: t('צ׳ק אינים', 'Check-ins'), n: waiting },
      { to: '/coach/messages', icon: 'chat', label: t('הודעות', 'Messages'), n: unread },
    ] }] : []),
    { title: coach ? t('האזור שלי', 'My area') : t('ראשי', 'Main'), items: DOCK.map((x) => ({ to: x.to, icon: x.icon, label: x[lang], end: x.to === '/' })) },
    { title: t('כלים', 'Tools'), items: tools.map((x) => (coach && x.to === '/more/checkin' ? { ...x, label: t('הצ׳ק אין שלי', 'My check-in') } : x)) },
  ]
  return (
    <aside className="no-print fixed inset-y-0 start-0 w-62 z-40 flex flex-col bg-void/85 backdrop-blur-xl border-e border-line">
      <button onClick={() => nav('/')} className="flex items-center gap-3 px-5 h-16 shrink-0" aria-label={t('בית', 'Home')}>
        <img src={logo} alt="" className="size-9 rounded-lg animate-pulse-glow" /><span className="display text-lg ltr">VENOM <span className="text-neon">3.0</span></span>
      </button>
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label={t('תפריט ראשי', 'Main menu')}>
        {groups.map((g) => (
          <div key={g.title} className="mt-3 first:mt-1">
            <div className="px-3 mb-1 text-[11px] font-bold tracking-[.14em] text-mute">{g.title}</div>
            {g.items.map((x) => (
              <NavLink key={x.to} to={x.to} end={x.end} className={({ isActive }) => cx('side-link flex items-center gap-3 px-3 py-[.45rem] rounded-xl text-sm font-semibold transition', isActive ? 'bg-venom/25 text-white glow [&>svg]:text-neon' : 'text-silver hover:bg-white/5 hover:text-white')}>
                <Icon name={x.icon} className="size-5 shrink-0 text-mute" /><span className="flex-1 truncate">{x.label}</span>
                {!!x.n && <span className="min-w-5 h-5 px-1.5 rounded-full bg-neon text-white text-[11px] font-bold grid place-items-center num">{x.n}</span>}
              </NavLink>))}
          </div>))}
      </nav>
    </aside>
  )
}

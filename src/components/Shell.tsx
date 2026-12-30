import { useState } from 'react'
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
  if (loc.pathname.startsWith('/train/live') || loc.pathname === '/') return null
  return (
    <>
      <header className="no-print sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-void/70 backdrop-blur-xl">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center gap-3">
          <button onClick={() => nav('/')} className="flex items-center gap-2 min-w-0" aria-label={t('בית', 'Home')}>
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
    <nav className="no-print fixed bottom-0 inset-x-0 z-40 bg-void/85 backdrop-blur-xl border-t border-line pb-[env(safe-area-inset-bottom)]">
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

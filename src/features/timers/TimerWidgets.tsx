import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { timers, useNow, useTimer, remainingMs, alarm, type TimerId } from '../../lib/timers'
import { fmtDuration } from '../../lib/dates'
import { useSettings, saveSettings } from '../../db/settings'
import { useT } from '../../lib/i18n'
import { Button, cx } from '../../components/ui'

/** Fires sound/vibration when any countdown ends — wherever the user is in the app. */
export function TimerWatcher() {
  const s = useSettings()
  const now = useNow()
  const ids: TimerId[] = ['rest', 'manual']
  useEffect(() => {
    for (const id of ids) {
      const t = timers.get(id)
      if (t?.mode === 'countdown' && t.running && t.endAt && now >= t.endAt && t.firedFor !== t.endAt) {
        timers.markFired(id)
        // only alert if it ended recently (not when reopening the app hours later)
        if (now - t.endAt < 15000) alarm({ sound: s.soundOn, vibrate: s.vibrateOn })
      }
    }
  })
  return null
}

export function CountdownRing({ id, size = 260 }: { id: TimerId; size?: number }) {
  const t = useTimer(id)
  const now = useNow()
  const left = remainingMs(t, now)
  const dur = t?.duration || 1
  const pct = t ? Math.min(1, left / dur) : 0
  const stroke = 14, r = (size - stroke) / 2, c = 2 * Math.PI * r
  const done = !!t && left === 0
  return (
    <div className="relative grid place-items-center mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#1C1727" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={done ? '#34D399' : '#A855F7'} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: 'stroke-dashoffset .25s linear', filter: 'drop-shadow(0 0 10px #A855F7)' }} />
      </svg>
      <div className="absolute text-center">
        <div className={cx('num ltr font-black text-glow', size > 200 ? 'text-6xl' : 'text-3xl', done && 'text-ok')}>{fmtDuration(left)}</div>
        {t?.label && <div className="text-xs text-mute mt-1 max-w-[70%] mx-auto truncate">{t.label}</div>}
      </div>
    </div>
  )
}

export function CountdownControls({ id, big }: { id: TimerId; big?: boolean }) {
  const { t: tr } = useT()
  const t = useTimer(id)
  const sz = big ? 'lg' : 'md'
  if (!t) return null
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2 ltr">
        {[-30, -15, 15, 30].map((d) => (
          <Button key={d} variant="soft" size={sz} onClick={() => timers.adjust(id, d * 1000)}>{d > 0 ? `+${d}` : d}s</Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {t.running
          ? <Button variant="outline" size={sz} onClick={() => timers.pause(id)}>⏸ {tr('השהה', 'Pause')}</Button>
          : <Button variant="outline" size={sz} onClick={() => timers.resume(id)}>▶ {tr('המשך', 'Resume')}</Button>}
        <Button size={sz} onClick={() => timers.clear(id)}>⏭ {tr('דלג / סיום', 'Skip / Done')}</Button>
      </div>
    </div>
  )
}

/** Floating chip so the rest timer keeps running when you leave the workout screen */
export function MiniRestTimer() {
  const t = useTimer('rest')
  const now = useNow()
  const loc = useLocation(); const nav = useNavigate()
  if (!t || loc.pathname.startsWith('/train/live')) return null
  const left = remainingMs(t, now)
  return (
    <button onClick={() => nav('/train/live')}
      className={cx('no-print fixed bottom-[calc(env(safe-area-inset-bottom)+8.4rem)] end-3 lg:bottom-20 lg:end-6 z-40 card px-3 py-1.5 num ltr font-bold glow text-sm', left === 0 ? 'text-ok' : 'text-neon')}>
      ⏱ {fmtDuration(left)}
    </button>
  )
}

/** Compact rest timer docked at the bottom of the live workout: time left, progress, +15s, pause, skip, sound toggle. */
export function RestBar() {
  const { t: tr } = useT()
  const s = useSettings()
  const t = useTimer('rest')
  const now = useNow()
  if (!t) return null
  const left = remainingMs(t, now)
  const pct = t.duration ? Math.min(100, (left / t.duration) * 100) : 0
  const done = left === 0
  const btn = 'size-11 grid place-items-center rounded-xl bg-surface-2 text-silver active:scale-95 transition'
  return (
    <div className="fixed inset-x-0 lg:start-62 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+.6rem)] pointer-events-none animate-rise">
      <div className="card glow pointer-events-auto max-w-xl mx-auto p-3 !bg-surface/95">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2">
              <span className={cx('num ltr font-black text-3xl leading-none', done ? 'text-ok' : 'text-neon')}>{fmtDuration(left)}</span>
              <span className="text-[11px] text-mute truncate">{done ? tr('מנוחה הסתיימה — לסט הבא', 'Rest done — next set') : t.label || tr('מנוחה', 'Rest')}</span>
            </div>
          </div>
          <button className={btn} onClick={() => timers.adjust('rest', 15000)} aria-label="+15s"><span className="text-xs font-bold ltr">+15</span></button>
          <button className={btn} onClick={() => (t.running ? timers.pause('rest') : timers.resume('rest'))} aria-label={t.running ? tr('השהה', 'Pause') : tr('המשך', 'Resume')}>{t.running ? '⏸' : '▶'}</button>
          <button className={btn} onClick={() => saveSettings({ soundOn: !s.soundOn })} aria-label={tr('צליל', 'Sound')}>{s.soundOn ? '🔔' : '🔕'}</button>
          <button className={cx(btn, '!bg-venom !text-white')} onClick={() => timers.clear('rest')} aria-label={tr('דלג', 'Skip')}>⏭</button>
        </div>
        <div className="h-1.5 rounded-full bg-line mt-2.5 overflow-hidden ltr">
          <div className={cx('h-full rounded-full transition-[width] duration-300 ease-linear', done ? 'bg-ok' : 'bg-neon')} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  )
}

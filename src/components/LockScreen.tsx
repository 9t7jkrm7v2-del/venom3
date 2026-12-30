import { useEffect, useState } from 'react'
import { useSettings } from '../db/settings'
import { useT } from '../lib/i18n'
import { useLocation, useNavigate } from 'react-router-dom'
import { accessState, openWhenLocked } from '../lib/access'
import { Button, toast } from './ui'
import { Logo } from './Splash'

/**
 * Coaching period ended: the coach's plan, menu and check-in are closed until the coach reopens them.
 * The person's own data stays saved and reachable. No mention of payment here (App Store guideline 3.1.3).
 */
export function LockScreen() {
  const s = useSettings()
  const { t } = useT()
  const loc = useLocation(); const nav = useNavigate()
  const [, tick] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(i) }, [])
  const st = accessState(s)
  if (!st.locked || openWhenLocked(loc.pathname)) return null
  const check = async () => {
    setBusy(true)
    try {
      const [{ cloud }, { syncNow }] = await Promise.all([import('../cloud/client'), import('../cloud/sync')])
      await syncNow(await cloud())
    } catch { toast(t('אין חיבור. נסה שוב כשיש אינטרנט.', 'No connection. Try again online.'), 'err') }
    setBusy(false)
  }
  const coach = s.cloud?.coachName
  return (
    <div className="fixed inset-0 z-[200] bg-void flex flex-col items-center justify-center px-8 text-center" dir="rtl">
      <div className="mb-6"><Logo size={80} /></div>
      <div className="text-5xl mb-4">🔒</div>
      <h1 className="text-2xl font-black">{t('תקופת הליווי הסתיימה', 'Your coaching period has ended')}</h1>
      <p className="text-silver mt-3 leading-relaxed">
        {t('התוכנית, התפריט והצ׳ק אין ייפתחו שוב כשהמאמן יחדש את הליווי.', 'Your plan, menu and check-in open again when your coach renews the coaching.')}{' '}
        {coach ? t(`לחידוש, דבר עם ${coach}.`, `Talk to ${coach} about renewing.`) : t('לחידוש, דבר עם המאמן שלך.', 'Talk to your coach about renewing.')}
      </p>
      <p className="text-xs text-mute mt-2">{t('כל הנתונים שלך שמורים.', 'All your data is saved.')}</p>
      <Button className="mt-8 w-full max-w-xs" disabled={busy} onClick={check}>{busy ? '…' : t('המאמן חידש? בדוק שוב', 'Renewed? Check again')}</Button>
      <Button variant="ghost" className="mt-2 w-full max-w-xs" onClick={() => nav('/body')}>{t('לנתונים שלי', 'My data')}</Button>
    </div>
  )
}

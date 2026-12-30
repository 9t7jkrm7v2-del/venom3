import { useEffect, useState } from 'react'
import { useSettings } from '../db/settings'
import { useT } from '../lib/i18n'
import { accessState } from '../lib/access'
import { Button, toast } from './ui'
import { Logo } from './Splash'

/** Trainee whose paid period ended: everything stays saved, the app is locked until the coach renews. */
export function LockScreen() {
  const s = useSettings()
  const { t } = useT()
  const [, tick] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(i) }, [])
  const st = accessState(s)
  if (!st.locked || location.hash.startsWith('#/join/')) return null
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
      <h1 className="text-2xl font-black">{t('הגישה לאפליקציה הסתיימה', 'Your access has ended')}</h1>
      <p className="text-silver mt-3 leading-relaxed">
        {coach ? t(`כדי להמשיך, פנה ל${coach} לחידוש הליווי.`, `To continue, contact ${coach} to renew.`) : t('כדי להמשיך, פנה למאמן שלך לחידוש הליווי.', 'Contact your coach to renew.')}
      </p>
      <p className="text-xs text-mute mt-2">{t('כל הנתונים שלך שמורים ויחכו לך.', 'All your data is saved.')}</p>
      <Button className="mt-8 w-full max-w-xs" disabled={busy} onClick={check}>{busy ? '…' : t('המאמן חידש? בדוק שוב', 'Renewed? Check again')}</Button>
    </div>
  )
}

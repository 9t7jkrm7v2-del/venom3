import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'
import { Button } from './ui'
import { Logo } from './Splash'
import { isNative } from '../native/platform'

/**
 * Shown when the app is opened as a web page on a phone (not from the Home Screen).
 * Android/Chrome: one tap installs (beforeinstallprompt).
 * iPhone: Apple allows no automatic install, so we show the exact taps with an arrow.
 * In-app browsers (Instagram, Facebook…) can't install at all → "open in Safari/Chrome" + copy link.
 */

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let deferred: BIPEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; listeners.forEach((f) => f()) })
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()) })
}

const KEY = 'venom.install.skip'

/** Captured at load, before the app rewrites the URL: did we arrive from an email confirmation link? */
const AUTH_RETURN = typeof location !== 'undefined' ? (() => {
  const all = location.hash + '&' + location.search
  if (/type=recovery/.test(all)) return undefined // password reset has its own screen (AuthGate)
  if (/error_description=|error_code=/.test(all)) return 'error' as const
  if (/access_token=|type=signup|type=email|[?&]code=|token_hash=/.test(all)) return 'ok' as const
  return undefined
})() : undefined

export function detectPlatform(ua = navigator.userAgent, maxTouch = navigator.maxTouchPoints || 0) {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1)
  const android = /Android/i.test(ua)
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|TikTok|musical_ly|Twitter|LinkedInApp|GSA\//i.test(ua)
  return { ios, android, inApp, mobile: ios || android }
}

export function isStandalone() {
  return isNative() || window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function InstallGate() {
  const { t } = useT()
  const [, force] = useState(0)
  const [hidden, setHidden] = useState(() => {
    if (location.protocol === 'file:') return true
    if (location.hash.startsWith('#/join/')) return true // the invite page has its own install steps
    if (isStandalone()) return true
    if (!detectPlatform().mobile) return true
    return sessionStorage.getItem(KEY) === '1'
  })
  const [copied, setCopied] = useState(false)
  const [authBack, setAuthBack] = useState(AUTH_RETURN)
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => { listeners.delete(f) } }, [])
  if (authBack) return (
    <div className="fixed inset-0 z-[95] bg-void/95 backdrop-blur-md grid place-items-center px-6 text-center" role="dialog" aria-label="email">
      <div className="max-w-sm space-y-4">
        <div className="text-6xl">{authBack === 'ok' ? '✅' : '⚠️'}</div>
        <div className="display text-2xl text-white">{authBack === 'ok' ? t('המייל אושר', 'Email confirmed') : t('הקישור לא תקף', 'This link is not valid')}</div>
        <p className="text-silver text-sm">{authBack === 'ok'
          ? t('עכשיו סגור את הדפדפן, פתח את VENOM מהאייקון במסך הבית, והתחבר בפרופיל ← חשבון וסנכרון עם אותו מייל וסיסמה.', 'Now close the browser, open VENOM from your Home Screen icon and sign in under Profile → Account & sync with the same email and password.')
          : t('ייתכן שהקישור כבר נוצל או פג תוקפו. פתח את VENOM מהאייקון ונסה להתחבר. אם המייל עוד לא אושר, הירשם שוב לקבלת מייל חדש.', 'The link may be used or expired. Open VENOM from its icon and try signing in; if the email is not confirmed yet, sign up again to get a new email.')}</p>
        {isStandalone() && <Button className="w-full" onClick={() => setAuthBack(undefined)}>{t('המשך', 'Continue')}</Button>}
        {!isStandalone() && <button onClick={() => setAuthBack(undefined)} className="text-xs text-mute underline underline-offset-4">{t('המשך בדפדפן', 'Continue in the browser')}</button>}
      </div>
    </div>
  )
  if (hidden) return null

  const p = detectPlatform()
  const skip = () => { sessionStorage.setItem(KEY, '1'); setHidden(true) }
  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    const r = await deferred.userChoice
    deferred = null
    if (r.outcome === 'accepted') setHidden(true)
    else force((n) => n + 1)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.href.split('#')[0]); setCopied(true) } catch { /* clipboard blocked */ }
  }

  return (
    <div className="fixed inset-0 z-[90] bg-void/95 backdrop-blur-md overflow-y-auto" role="dialog" aria-label={t('התקנת האפליקציה', 'Install the app')}>
      <div className="min-h-full flex flex-col items-center justify-center text-center px-6 py-10 max-w-md mx-auto">
        <Logo size={96} />
        <div className="display text-3xl mt-5 text-white text-glow ltr">VENOM <span className="text-neon">3.0</span></div>
        <p className="mt-3 text-silver text-sm">{t('כדי שהאפליקציה תעבוד כמו אפליקציה רגילה, עם אייקון ובמסך מלא, מוסיפים אותה פעם אחת למסך הבית.', 'Add it to your Home Screen once so it works like a real app, full screen with its own icon.')}</p>

        {p.inApp ? (
          <div className="card p-4 mt-6 w-full text-start space-y-3">
            <div className="font-bold">{t('הקישור נפתח בתוך אפליקציה אחרת', 'This link opened inside another app')}</div>
            <p className="text-sm text-silver">{p.ios
              ? t('מכאן אי אפשר להתקין. לחץ על ⋯ או על סמל המצפן ובחר "פתח ב-Safari". אפשר גם להעתיק את הקישור ולהדביק אותו ב-Safari.', 'You can’t install from here. Tap ⋯ or the compass icon and choose “Open in Safari”, or copy the link and paste it into Safari.')
              : t('מכאן אי אפשר להתקין. לחץ על ⋮ ובחר "פתח ב-Chrome", או העתק את הקישור והדבק אותו ב-Chrome.', 'You can’t install from here. Tap ⋮ and choose “Open in Chrome”, or copy the link and paste it into Chrome.')}</p>
            <Button className="w-full" onClick={copy}>{copied ? t('הקישור הועתק ✓', 'Link copied ✓') : t('העתק קישור', 'Copy link')}</Button>
          </div>
        ) : p.android && deferred ? (
          <div className="w-full mt-6">
            <Button size="xl" className="w-full" onClick={install}>{t('התקן את האפליקציה', 'Install the app')}</Button>
          </div>
        ) : p.android ? (
          <ol className="card p-4 mt-6 w-full text-start space-y-2 text-sm list-decimal ps-8">
            <li>{t('לחץ על ⋮ בפינה העליונה של Chrome', 'Tap ⋮ at the top of Chrome')}</li>
            <li>{t('בחר "הוסף למסך הבית" או "התקן אפליקציה"', 'Choose “Add to Home screen” or “Install app”')}</li>
            <li>{t('פתח את VENOM מהאייקון החדש', 'Open VENOM from the new icon')}</li>
          </ol>
        ) : (
          <ol className="card p-4 mt-6 w-full text-start space-y-2.5 text-sm list-decimal ps-8">
            <li>{t('לחץ על כפתור השיתוף', 'Tap the Share button')} <ShareIcon /> {t('בסרגל של Safari. אם לא רואים אותו, לחץ קודם על ⋯', 'in Safari’s bar. If you don’t see it, tap ⋯ first')}</li>
            <li>{t('גלול ובחר "הוסף למסך הבית"', 'Scroll and choose “Add to Home Screen”')} <span className="inline-block border border-white/30 rounded px-1 text-xs">＋</span></li>
            <li>{t('לחץ "הוסף", ואז פתח את VENOM מהאייקון החדש', 'Tap “Add”, then open VENOM from the new icon')}</li>
          </ol>
        )}

        <button onClick={skip} className="mt-6 text-xs text-mute underline underline-offset-4">{t('המשך בדפדפן בינתיים', 'Continue in the browser for now')}</button>
      </div>
      {p.ios && !p.inApp && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] inset-x-0 flex justify-center pointer-events-none" aria-hidden>
          <div className="text-neon text-4xl animate-bounce drop-shadow-[0_0_12px_#a855f7]">↓</div>
        </div>
      )}
    </div>
  )
}

function ShareIcon() {
  return (
    <svg width="16" height="18" viewBox="0 0 16 20" className="inline -mt-1 mx-0.5 text-neon" fill="none" stroke="currentColor" strokeWidth="1.8" aria-label="share">
      <path d="M8 13V1M4 5l4-4 4 4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 8H2v11h12V8h-3" strokeLinejoin="round" />
    </svg>
  )
}

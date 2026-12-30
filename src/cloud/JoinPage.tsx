import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useParams } from 'react-router-dom'
import { useT } from '../lib/i18n'
import { useSettings } from '../db/settings'
import { Button, Field, TextInput, toast } from '../components/ui'
import { Logo } from '../components/Splash'
import { detectPlatform } from '../components/InstallGate'
import { cloud } from './client'
import { cloudConfigured } from './config'
import { startCloud } from './useCloud'
import { checkInviteLink, redeemInviteLink, syncNow, type InviteCheck } from './sync'
import { APP_URL, isToken } from './invite'

/** Landing page of a personal invite link (#/join/<token>): sign up (or sign in) and get linked to the coach. */
export default function JoinPage() {
  const { t } = useT()
  const nav = useNavigate()
  const { token = '' } = useParams()
  const s = useSettings()
  const [chk, setChk] = useState<InviteCheck | null>(null)
  const [mode, setMode] = useState<'up' | 'in'>('up')
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('')
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (!cloudConfigured() || !isToken(token)) { setChk({ valid: false }); return }
    void cloud().then((sb) => checkInviteLink(sb, token)).then((r) => { setChk(r); if (r.label) setName((n) => n || r.label!) }).catch(() => setChk({ valid: false }))
  }, [token])

  const run = async (f: () => Promise<void>) => { setBusy(true); setMsg(''); try { await f() } catch (e) { setMsg((e as Error).message) } setBusy(false) }
  const signedIn = !!s.cloud?.userId
  const p = detectPlatform()

  const shell = (children: React.ReactNode) => createPortal(
    <div className="fixed inset-0 z-[85] bg-void overflow-y-auto">
      <div className="gate-orb" aria-hidden />
      <div className="relative min-h-full flex flex-col items-center justify-center px-6 py-10 max-w-md mx-auto text-center">
        <Logo size={84} />
        <div className="display text-3xl mt-4 text-white text-glow ltr">VENOM <span className="text-neon">3.0</span></div>
        <div className="w-full mt-6">{children}</div>
      </div>
    </div>,
    document.body,
  )

  if (!chk) return shell(<div className="text-mute">…</div>)

  if (!chk.valid && !sent) return shell(
    <div className="card p-5 space-y-3">
      <div className="text-4xl">⛔</div>
      <div className="font-bold text-lg">{t('הקישור לא תקף', 'This link is not valid')}</div>
      <p className="text-sm text-silver">{t('ייתכן שכבר השתמשו בו או שפג תוקפו. בקש מהמאמן שלך קישור חדש.', 'It may have been used already or expired. Ask your coach for a new link.')}</p>
      <Button variant="ghost" className="w-full" onClick={() => nav('/')}>{t('לאפליקציה', 'Open the app')}</Button>
    </div>,
  )

  if (sent) return shell(
    <div className="card p-5 space-y-4 text-start">
      <div className="text-center text-4xl">📩</div>
      <div className="text-center font-bold text-lg">{t('נרשמת! כבר שויכת למאמן', 'Signed up! You are linked to your coach')}{chk.coach ? ` ${chk.coach}` : ''}</div>
      <ol className="list-decimal ps-6 space-y-2 text-sm text-silver">
        <li>{t('פתח את המייל ששלחנו ולחץ על קישור האישור. אם הוא לא מגיע תוך כמה דקות, בדוק בספאם.', 'Open the email we sent and tap the confirmation link. Check spam if it does not arrive.')}</li>
        <li>{p.ios
          ? t('הוסף את VENOM למסך הבית: ב-Safari לחץ על כפתור השיתוף ואז "הוסף למסך הבית".', 'Add VENOM to your Home Screen: in Safari tap Share, then “Add to Home Screen”.')
          : t('הוסף את VENOM למסך הבית: בתפריט ⋮ של Chrome בחר "התקן אפליקציה" או "הוסף למסך הבית".', 'Add VENOM to your Home Screen: Chrome menu ⋮ → “Install app” / “Add to Home screen”.')}</li>
        <li>{t('פתח את VENOM מהאייקון, ובפרופיל ← חשבון וסנכרון התחבר עם אותו מייל וסיסמה.', 'Open VENOM from the icon and sign in under Profile → Account & sync with the same email and password.')}</li>
      </ol>
    </div>,
  )

  // already signed in on this device
  if (signedIn) {
    const c = s.cloud!
    return shell(
      <div className="card p-5 space-y-3">
        <div className="font-bold text-lg">{chk.coach ? `${chk.coach} ${t('הזמין אותך', 'invited you')}` : t('הוזמנת ל-VENOM 3.0', 'You are invited to VENOM 3.0')}</div>
        {c.role === 'coach' ? <p className="text-sm text-silver">{t('אתה מחובר עם חשבון מאמן, ולכן אי אפשר להצטרף כמתאמן. שלח את הקישור למתאמן.', 'You are signed in as a coach, so you cannot join as a trainee. Send this link to your trainee.')}</p>
          : c.coachId ? <p className="text-sm text-silver">{t('החשבון הזה כבר משויך למאמן', 'This account is already linked to')} {c.coachName ?? ''}. {t('כדי לעבור מאמן, התנתק מהמאמן הנוכחי קודם.', 'Leave your current coach first to switch.')}</p>
          : <>
            <p className="text-sm text-silver">{t('אתה מחובר בתור', 'Signed in as')} <span className="ltr inline-block">{c.email}</span>.</p>
            <Button size="lg" className="w-full" disabled={busy} onClick={() => run(async () => {
              const sb = await cloud(); await redeemInviteLink(sb, token); await syncNow(sb); toast(t('הצטרפת למאמן ✓', 'Linked to your coach ✓')); nav('/')
            })}>{t('הצטרף למאמן', 'Join coach')}</Button>
          </>}
        {msg && <div className="text-sm text-bad">{t('הקישור לא תקף או שכבר נוצל.', 'The link is not valid or was used.')}</div>}
      </div>,
    )
  }

  return shell(
    <div className="card p-5 space-y-3 text-start">
      <div className="text-center">
        <div className="font-bold text-lg">{chk.coach ? `${chk.coach} ${t('הזמין אותך ל-VENOM 3.0', 'invited you to VENOM 3.0')}` : t('הוזמנת ל-VENOM 3.0', 'You are invited to VENOM 3.0')}</div>
        <p className="text-xs text-mute mt-1">{t('הקישור אישי וחד-פעמי', 'Personal, single-use link')}{chk.expires_at && ` · ${t('בתוקף עד', 'valid until')} ${new Date(chk.expires_at).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}`}</p>
      </div>
      <div className="flex gap-2">{(['up', 'in'] as const).map((m) => <button key={m} onClick={() => { setMode(m); setMsg('') }} className={`flex-1 py-2 rounded-xl text-sm font-semibold ${mode === m ? 'bg-venom text-white' : 'bg-surface-2 text-mute'}`}>{m === 'up' ? t('הרשמה', 'Sign up') : t('יש לי חשבון', 'I have an account')}</button>)}</div>
      {mode === 'up' && <Field label={t('שם', 'Name')}><TextInput value={name} onChange={setName} /></Field>}
      <Field label={t('אימייל', 'Email')}><input className="field ltr" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></Field>
      <Field label={mode === 'up' ? t('סיסמה (לפחות 10 תווים)', 'Password (10+ chars)') : t('סיסמה', 'Password')}><input className="field ltr" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      {mode === 'up' && <Field label={t('סיסמה שוב', 'Password again')}><input className="field ltr" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>}
      {mode === 'up' && pw2 && pw !== pw2 && <div className="text-xs text-warn">{t('הסיסמאות לא זהות', 'Passwords do not match')}</div>}
      {msg && <div className="text-sm text-bad">{msg}</div>}
      <Button size="lg" className="w-full" disabled={busy || !/^\S+@\S+\.\S+$/.test(email) || (mode === 'up' ? pw.length < 10 || pw !== pw2 : !pw)} onClick={() => run(async () => {
        const sb = await cloud()
        if (mode === 'up') {
          const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: APP_URL, data: { display_name: name.trim() || undefined, invite_token: token } } })
          if (error) throw error
          // Supabase answers a sign-up for an existing email without an error but with no identities
          if (data.user && !data.user.identities?.length) throw new Error(t('המייל הזה כבר רשום. בחר "יש לי חשבון".', 'This email is already registered. Choose “I have an account”.'))
          if (data.session) { await startCloud(true); toast(t('נרשמת ושויכת למאמן ✓', 'Signed up and linked ✓')); nav('/'); return }
          setSent(true)
        } else {
          const { error } = await sb.auth.signInWithPassword({ email, password: pw })
          if (error) throw new Error(t('מייל או סיסמה שגויים, או שהמייל עוד לא אושר.', 'Wrong email or password, or the email is not confirmed yet.'))
          try { await redeemInviteLink(sb, token) } catch { throw new Error(t('התחברת, אבל לא ניתן היה להצטרף עם הקישור הזה (ייתכן שהחשבון כבר משויך למאמן).', 'Signed in, but could not join with this link (the account may already have a coach).')) }
          await startCloud(true); toast(t('הצטרפת למאמן ✓', 'Linked to your coach ✓')); nav('/')
        }
      })}>{mode === 'up' ? t('יצירת חשבון והצטרפות', 'Create account & join') : t('כניסה והצטרפות', 'Sign in & join')}</Button>
      <p className="text-[11px] text-mute text-center">{t('המאמן יראה את האימונים, התזונה, המשקל והצ׳ק אין שתזין. תמונות גוף נשארות בטלפון שלך, אלא אם תבחר לשתף אותן עם המאמן.', 'Your coach will see the workouts, food, weight and check-ins you log. Body photos stay on your phone unless you choose to share them with your coach.')}</p>
    </div>,
  )
}

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSettings } from '../db/settings'
import { db } from '../db/db'
import { Button, Field, TextInput, Sheet, toast, cx } from '../components/ui'
import { Logo } from '../components/Splash'
import { LegalText } from '../features/legal/Legal'
import { cloud } from './client'
import { cloudConfigured } from './config'
import { startCloud } from './useCloud'
import { checkInviteCode, type InviteCodeCheck } from './sync'
import { APP_URL } from './invite'
import { authErrorHe, pendingAuthLink, clearAuthLink, type AuthLink } from './authHash'

const SKIP = 'venom.auth.skip'
const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e)
const codeOf = (v: string) => v.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 10)

export function GateShell({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return createPortal(
    <div className="fixed inset-0 z-[88] bg-void overflow-y-auto overflow-x-hidden overscroll-none" dir="rtl">
      {/* the glow is wider than the phone: clipped here and kept still, otherwise the whole screen slides sideways */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden><div className="gate-orb" style={{ animation: 'none' }} /></div>
      <div className="relative min-h-full flex flex-col items-center justify-center px-6 py-10 max-w-md mx-auto text-center">
        <Logo size={84} />
        <div className="display text-3xl mt-4 text-white text-glow ltr">VENOM <span className="text-neon">3.0</span></div>
        {sub && <div className="text-sm text-silver mt-1">{sub}</div>}
        <div className="w-full mt-6">{children}</div>
      </div>
    </div>,
    document.body,
  )
}

/** Set a new password after opening the reset link from the email. */
function Recovery({ link, onDone }: { link: AuthLink; onDone: () => void }) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(link.error ? authErrorHe(link.error) : '')
  const bad = !link.access_token
  return (
    <GateShell sub="סיסמה חדשה">
      <div className="card p-5 space-y-3 text-start">
        {bad ? <p className="text-sm text-warn">{msg || 'הקישור לא תקין. בקש קישור חדש במסך הכניסה.'}</p> : <>
          <Field label="סיסמה חדשה (לפחות 10 תווים)"><input className="field ltr" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="סיסמה חדשה שוב"><input className="field ltr" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          {pw2 && pw !== pw2 && <div className="text-xs text-warn">הסיסמאות לא זהות</div>}
          {msg && <div className="text-sm text-bad">{msg}</div>}
          <Button size="lg" className="w-full" disabled={busy || pw.length < 10 || pw !== pw2} onClick={async () => {
            setBusy(true); setMsg('')
            try {
              const sb = await cloud()
              const { error: e1 } = await sb.auth.setSession({ access_token: link.access_token!, refresh_token: link.refresh_token ?? '' })
              if (e1) throw e1
              const { error } = await sb.auth.updateUser({ password: pw })
              if (error) throw error
              clearAuthLink(); toast('הסיסמה עודכנה ✓'); await startCloud(true); onDone()
            } catch (e) { setMsg(authErrorHe(e)) }
            setBusy(false)
          }}>שמירת סיסמה</Button>
        </>}
        <Button variant="ghost" className="w-full" onClick={() => { clearAuthLink(); onDone() }}>{bad ? 'למסך הכניסה' : 'ביטול'}</Button>
      </div>
    </GateShell>
  )
}

/**
 * First screen on a device with no account: sign in, sign up with the coach's invite code, or reset the password.
 * Devices that already hold data from before accounts existed may continue without one (nothing is lost).
 */
export function AuthGate() {
  const s = useSettings()
  const [link, setLink] = useState<AuthLink | null>(() => pendingAuthLink())
  const [skipped, setSkipped] = useState(() => localStorage.getItem(SKIP) === '1')
  const hasLocalData = useLiveQuery(async () => (await db.sets.count()) + (await db.weights.count()) + (await db.foodLogs.count()) > 0, []) ?? false
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [name, setName] = useState('')
  const [code, setCode] = useState(''); const [chk, setChk] = useState<InviteCodeCheck | null>(null)
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [info, setInfo] = useState('')
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null)

  // email-confirmation link: sign straight in with it
  useEffect(() => {
    if (!link || link.type === 'recovery' || link.error) return
    clearAuthLink(); setLink(null)
    if (link.access_token) void cloud().then((sb) => sb.auth.setSession({ access_token: link.access_token!, refresh_token: link.refresh_token ?? '' }))
      .then(() => startCloud(true)).then(() => toast('המייל אושר, אתה מחובר ✓')).catch(() => {})
  }, [link])
  // live check of the invite code while typing (only says valid + coach name)
  useEffect(() => {
    setChk(null)
    if (mode !== 'up' || code.length !== 10) return
    const id = setTimeout(() => { void cloud().then((sb) => checkInviteCode(sb, code)).then(setChk).catch(() => setChk(null)) }, 300)
    return () => clearTimeout(id)
  }, [code, mode])

  if (!cloudConfigured()) return null
  if (link && (link.type === 'recovery' || link.error)) return <Recovery link={link} onDone={() => setLink(null)} />
  // a live sign-in whose local profile is still loading (e.g. right after switching accounts) is not a signed-out device
  if (s.cloud || localStorage.getItem('venom3-auth') || skipped || location.hash.startsWith('#/join/') || location.hash.startsWith('#/legal')) return null

  const run = async (f: () => Promise<void>) => { setBusy(true); setMsg(''); setInfo(''); try { await f() } catch (e) { setMsg(authErrorHe(e)) } setBusy(false) }
  const go = (m: typeof mode) => { setMode(m); setMsg(''); setInfo('') }
  const tabs = (
    <div className="flex gap-2">
      {([['in', 'כניסה'], ['up', 'הרשמה עם קוד']] as const).map(([m, l]) => (
        <button key={m} onClick={() => go(m)} className={cx('flex-1 min-h-[44px] rounded-xl text-sm font-semibold', mode === m ? 'bg-venom text-white' : 'bg-surface-2 text-mute')}>{l}</button>))}
    </div>
  )
  const emailField = <Field label="אימייל"><input className="field ltr" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></Field>

  return (
    <GateShell sub="ליווי אימונים ותזונה">
      <div className="card p-5 space-y-3 text-start">
        {mode !== 'forgot' && tabs}
        {mode === 'in' && (<>
          {emailField}
          <Field label="סיסמה"><input className="field ltr" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {msg && <div className="text-sm text-bad">{msg}</div>}
          <Button size="lg" className="w-full" disabled={busy || !emailOk(email) || !pw} onClick={() => run(async () => {
            const sb = await cloud()
            const { error } = await sb.auth.signInWithPassword({ email, password: pw })
            if (error) throw error
            setPw(''); await startCloud(true); toast('מחובר ✓')
          })}>{busy ? '…' : 'כניסה'}</Button>
          <button className="w-full text-sm text-neon min-h-[44px]" onClick={() => go('forgot')}>שכחתי סיסמה</button>
        </>)}

        {mode === 'up' && (<>
          <Field label="קוד הזמנה מהמאמן">
            <input className="field ltr text-center tracking-[.3em] uppercase num" value={code} onChange={(e) => setCode(codeOf(e.target.value))} maxLength={10} placeholder="XXXXXXXXXX" autoCapitalize="characters" />
          </Field>
          {code.length === 10 && chk && <div className={cx('text-xs', chk.valid ? 'text-ok' : 'text-bad')}>{chk.valid ? `✓ קוד תקף${chk.coach ? ` · המאמן: ${chk.coach}` : ''}` : 'הקוד לא תקף, כבר נוצל או שפג תוקפו.'}</div>}
          <Field label="שם"><TextInput value={name} onChange={setName} autoComplete="name" /></Field>
          {emailField}
          <Field label="סיסמה (לפחות 10 תווים)"><input className="field ltr" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="סיסמה שוב"><input className="field ltr" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          {pw2 && pw !== pw2 && <div className="text-xs text-warn">הסיסמאות לא זהות</div>}
          {msg && <div className="text-sm text-bad">{msg}</div>}
          {info && <div className="text-sm text-ok">{info}</div>}
          <Button size="lg" className="w-full" disabled={busy || code.length !== 10 || chk?.valid === false || !name.trim() || !emailOk(email) || pw.length < 10 || pw !== pw2} onClick={() => run(async () => {
            const sb = await cloud()
            const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: APP_URL, data: { display_name: name.trim(), invite_code: code } } })
            if (error) throw error
            if (data.user && !data.user.identities?.length) throw new Error('already registered')
            if (data.session) { setPw(''); setPw2(''); await startCloud(true); toast('נרשמת ושויכת למאמן ✓'); return }
            setInfo('נרשמת ושויכת למאמן ✓ שלחנו לך מייל אימות. לחץ על הקישור שבו, ואז חזור לכאן ובחר "כניסה".'); setPw(''); setPw2(''); setMode('in')
          })}>{busy ? '…' : 'יצירת חשבון'}</Button>
          <p className="text-[11px] text-mute text-center">בהרשמה אתה מאשר את <button className="underline" onClick={() => setLegal('terms')}>תנאי השימוש</button> ואת <button className="underline" onClick={() => setLegal('privacy')}>מדיניות הפרטיות</button>.</p>
        </>)}

        {mode === 'forgot' && (<>
          <div className="font-bold">איפוס סיסמה</div>
          <p className="text-xs text-silver">נשלח לך מייל עם קישור לבחירת סיסמה חדשה.</p>
          {emailField}
          {msg && <div className="text-sm text-bad">{msg}</div>}
          {info && <div className="text-sm text-ok">{info}</div>}
          <Button size="lg" className="w-full" disabled={busy || !emailOk(email)} onClick={() => run(async () => {
            const sb = await cloud()
            const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: APP_URL })
            if (error) throw error
            setInfo('אם המייל רשום אצלנו, נשלח אליו קישור לאיפוס. בדוק גם בספאם.')
          })}>{busy ? '…' : 'שליחת קישור'}</Button>
          <button className="w-full text-sm text-neon min-h-[44px]" onClick={() => go('in')}>חזרה לכניסה</button>
        </>)}
        {mode === 'in' && info && <div className="text-sm text-ok">{info}</div>}
      </div>
      <div className="mt-4 flex justify-center gap-4 text-xs text-mute">
        <button className="min-h-[44px]" onClick={() => setLegal('terms')}>תנאי שימוש</button>
        <button className="min-h-[44px]" onClick={() => setLegal('privacy')}>פרטיות</button>
      </div>
      <button className="mt-2 text-xs text-mute underline min-h-[44px]" onClick={() => { localStorage.setItem(SKIP, '1'); setSkipped(true) }}>{hasLocalData ? 'המשך בלי חשבון (הנתונים נשארים רק בטלפון הזה)' : 'שימוש אישי בלי מאמן (הנתונים נשמרים רק בטלפון הזה)'}</button>
      <Sheet open={!!legal} onClose={() => setLegal(null)} title={legal === 'privacy' ? 'מדיניות פרטיות' : 'תנאי שימוש'}>{legal && <LegalText which={legal} />}</Sheet>
    </GateShell>
  )
}

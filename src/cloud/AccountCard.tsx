import { PhotoCloudCard } from './PhotoCloudCard'
import { deleteMyCloudPhotos } from './photos'
import { PushCard } from './PushCard'
import { disablePush } from './push'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useT } from '../lib/i18n'
import { useSettings, saveSettings } from '../db/settings'
import { Button, Field, Toggle, Sheet, toast } from '../components/ui'
import { Icon } from '../components/Icons'
import { cloud } from './client'
import { cloudConfigured } from './config'
import { startCloud } from './useCloud'
import { unbindUser, eraseLocalAccount } from '../db/db'
import { syncNow, setTracking, outboxSize } from './sync'

/** Two-step sign-in (authenticator app). Required by the server for coach access. */
function MfaBox({ onDone }: { onDone: () => void }) {
  const { t } = useT()
  const [st, setSt] = useState<{ level?: string; next?: string; factorId?: string; qr?: string; secret?: string; uri?: string } | null>(null)
  const [code, setCode] = useState(''); const [err, setErr] = useState('')
  useEffect(() => { void (async () => {
    const sb = await cloud()
    const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    const { data: f } = await sb.auth.mfa.listFactors()
    setSt({ level: a?.currentLevel ?? undefined, next: a?.nextLevel ?? undefined, factorId: f?.totp?.[0]?.id })
  })() }, [])
  if (!st || st.level === 'aal2') return null
  const verify = async () => {
    setErr('')
    const sb = await cloud()
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: st.factorId!, code })
    if (error) { setErr(t('קוד שגוי', 'Wrong code')); return }
    setCode(''); setSt({ ...st, level: 'aal2' }); toast(t('אומת ✓', 'Verified ✓')); onDone()
  }
  return (
    <div className="rounded-2xl border border-warn/40 bg-warn/5 p-3 space-y-2">
      <div className="text-sm font-semibold">🔐 {t('אימות דו-שלבי', 'Two-step verification')}</div>
      {!st.factorId && !st.qr && (<>
        <p className="text-xs text-silver">{t('חשבון מאמן רואה את כל המתאמנים, אז השרת דורש קוד מאפליקציית אימות (Google Authenticator / אפליקציית הסיסמאות של אייפון) בכל כניסה.', 'A coach account sees all trainees, so the server requires a code from an authenticator app.')}</p>
        <Button size="sm" onClick={async () => {
          const sb = await cloud()
          const { data: fl } = await sb.auth.mfa.listFactors()
          for (const f of fl?.all ?? []) if (f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id })
          const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'VENOM 3.0' })
          if (error) { setErr(error.message); return }
          setSt({ ...st, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri })
        }}>{t('הפעלה', 'Set up')}</Button>
      </>)}
      {st.qr && (<div className="text-center space-y-2">
        {st.uri && <a href={st.uri} className="block w-full rounded-xl bg-venom text-white font-semibold py-2.5 text-sm">{t('הוסף לאפליקציית הסיסמאות / האימות', 'Add to Passwords / authenticator app')}</a>}
        <p className="text-xs text-silver">{t('אם הכפתור לא פותח כלום: העתק את הקוד הסודי והדבק אותו באפליקציית האימות, או סרוק את הברקוד ממכשיר אחר.', 'If the button does nothing: copy the secret into your authenticator app, or scan the QR from another device.')}</p>
        <img src={st.qr} alt="QR" className="mx-auto size-40 bg-white rounded-xl p-2" />
        <button onClick={() => { void navigator.clipboard?.writeText(st.secret ?? '').then(() => toast(t('הועתק', 'Copied'))) }} className="text-[11px] ltr break-all text-mute underline underline-offset-2">{st.secret}</button>
        <p className="text-xs text-silver">{t('אחרי ההוספה, הקלד כאן את הקוד בן 6 הספרות שמופיע שם:', 'Then type the 6-digit code shown there:')}</p>
      </div>)}
      {st.factorId && (<>
        {!st.qr && <p className="text-xs text-silver">{t('הקלד את 6 הספרות של VENOM מאפליקציית הסיסמאות / האימות.', 'Type the 6-digit VENOM code from your Passwords / authenticator app.')}</p>}
        <input className="field num ltr text-center text-2xl tracking-[.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" />
        <Button className="w-full" disabled={code.length !== 6} onClick={verify}>{t('אימות', 'Verify')}</Button>
      </>)}
      {err && <div className="text-xs text-bad">{err}</div>}
    </div>
  )
}

/** Is there a live sign-in on this device? (undefined = still checking). Follows sign-in / sign-out / expiry. */
function useHasSession(): boolean | undefined {
  const [has, setHas] = useState<boolean>()
  useEffect(() => {
    if (!cloudConfigured()) return
    let off: (() => void) | undefined
    void cloud().then(async (sb) => {
      const { data } = await sb.auth.getSession(); setHas(!!data.session)
      off = sb.auth.onAuthStateChange((_e, session) => setHas(!!session)).data.subscription.unsubscribe
    }).catch(() => setHas(false))
    return () => off?.()
  }, [])
  return has
}

/** Account + sync (Profile). Hidden until a Supabase project is configured. */
export function AccountCard() {
  const { t } = useT()
  const s = useSettings()
  const nav = useNavigate()
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false)
  const [msg, setMsg] = useState('')
  const hasSession = useHasSession()
  if (!cloudConfigured()) return null
  const c = s.cloud
  const run = async (f: () => Promise<void>) => { setBusy(true); setMsg(''); try { await f() } catch (e) { setMsg((e as Error).message) } setBusy(false) }

  if (!c) return (
    <section className="card p-4 space-y-3">
      <div className="flex items-center gap-2"><Icon name="user" className="size-5 text-neon" /><b>{t('חשבון וסנכרון', 'Account & sync')}</b></div>
      <p className="text-xs text-mute">{t('מתחברים כדי לקבל תוכנית מהמאמן ולשלוח לו את האימונים, האוכל, המשקל והצ׳ק אין. הרשמה אפשרית עם קוד הזמנה מהמאמן.', 'Sign in to get your plan from your coach and share your logs. Sign-up needs an invite code from your coach.')}</p>
      <Button size="lg" className="w-full" onClick={() => { localStorage.removeItem('venom.auth.skip'); location.reload() }}>{t('כניסה / הרשמה', 'Sign in / sign up')}</Button>
    </section>
  )

  // the account is remembered on this device but the sign-in expired / was ended → ask to sign in again (local data stays)
  if (hasSession === false) return (
    <section className="card p-4 space-y-3">
      <div className="flex items-center gap-3">
        <span className="size-11 rounded-2xl grid place-items-center bg-warn/15 text-warn"><Icon name="user" className="size-6" /></span>
        <div className="flex-1 min-w-0">
          <div className="font-bold truncate">{c.name || c.email}</div>
          <div className="text-xs text-warn">{t('החיבור לחשבון פג במכשיר הזה', 'Your sign-in on this device has expired')}</div>
        </div>
      </div>
      <p className="text-xs text-silver">{t('התחבר שוב כדי להמשיך לסנכרן. כל מה שבטלפון נשמר, שום דבר לא נמחק.', 'Sign in again to keep syncing. Everything on this phone is kept.')}</p>
      <Field label={t('אימייל', 'Email')}><input className="field ltr" type="email" autoComplete="email" value={email || c.email || ''} onChange={(e) => setEmail(e.target.value.trim())} /></Field>
      <Field label={t('סיסמה', 'Password')}><input className="field ltr" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      {msg && <div className="text-sm text-warn">{msg}</div>}
      <Button size="lg" className="w-full" disabled={busy || !pw} onClick={() => run(async () => {
        const sb = await cloud()
        const { error } = await sb.auth.signInWithPassword({ email: email || c.email || '', password: pw })
        if (error) throw new Error(t('מייל או סיסמה שגויים', 'Wrong email or password'))
        setPw(''); await startCloud(false); toast(t('מחובר ✓', 'Signed in ✓'))
      })}>{t('התחברות מחדש', 'Sign in again')}</Button>
    </section>
  )

  return (
    <section className="card p-4 space-y-3">
      <div className="flex items-center gap-3">
        <span className="size-11 rounded-2xl grid place-items-center bg-venom/20 text-neon"><Icon name="user" className="size-6" /></span>
        <div className="flex-1 min-w-0">
          <div className="font-bold truncate">{c.name || c.email}</div>
          <div className="text-xs text-silver">{c.role === 'coach' ? t('חשבון מאמן', 'Coach account') : c.coachId ? `${t('מתאמן אצל', 'Coached by')} ${c.coachName ?? t('המאמן', 'your coach')}` : t('מתאמן — עוד לא מחובר למאמן', 'Trainee — not linked to a coach yet')}</div>
          <div className="text-[11px] text-mute num">{c.lastPush ? `${t('סונכרן', 'Synced')} ${new Date(c.lastPush).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}` : t('עוד לא סונכרן', 'Not synced yet')}{outboxSize() ? ` · ${outboxSize()} ${t('ממתינים', 'pending')}` : ''}</div>
        </div>
      </div>
      {c.role === 'coach' && <MfaBox onDone={() => void cloud().then((sb) => syncNow(sb)).catch(() => {})} />}
      {c.role === 'trainee' && !c.coachId && (<div className="space-y-2">
        <Field label={t('קוד הזמנה מהמאמן', 'Invite code from your coach')}><input className="field ltr text-center tracking-widest uppercase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^0-9A-F]/g, ''))} maxLength={10} /></Field>
        <Button className="w-full" disabled={busy || code.length < 6} onClick={() => run(async () => {
          const sb = await cloud(); const { error } = await sb.rpc('redeem_invite', { invite_code: code }); if (error) throw new Error(t('קוד לא תקין או שכבר נוצל', 'Invalid or used code'))
          setCode(''); await syncNow(sb); toast(t('מחובר למאמן ✓', 'Linked to coach ✓'))
        })}>{t('התחבר למאמן', 'Link to coach')}</Button>
      </div>)}
      {!c.coachId && <div className="rounded-xl bg-surface-2 p-3 space-y-1">
        <Toggle checked={!!s.cloudBackupSelf} onChange={(v) => void saveSettings({ cloudBackupSelf: v }).then(async () => { if (v) await syncNow(await cloud()) }).catch(() => {})} label={t('גיבוי הנתונים שלי לשרת', 'Back up my own data to the server')} />
        <p className="text-[11px] text-mute">{t('כבוי: האימונים, האוכל, המשקל והצ׳ק אין שלך נשארים רק בטלפון. דולק: נשמר גם בשרת, רק אתה רואה אותם. תמונות גוף לא עולות בכל מקרה.', 'Off: your workouts, food, weight and check-ins stay on this phone. On: also kept on the server, visible only to you. Body photos are never uploaded.')}</p>
      </div>}
      {c.role === 'trainee' && c.coachId && <PhotoCloudCard userId={c.userId} coachName={c.coachName} />}
      <PushCard userId={c.userId} role={c.role} linked={!!c.coachId} />
      {msg && <div className="text-sm text-warn">{msg}</div>}
      <div className="grid grid-cols-2 gap-2">
        {c.role === 'coach' ? <Button onClick={() => nav('/coach')}>{t('המתאמנים שלי', 'My trainees')}</Button>
          : <Button variant="soft" disabled={busy} onClick={() => run(async () => { const r = await syncNow(await cloud()); toast(`${t('סונכרן', 'Synced')} ${r}`) })}>{t('סנכרן עכשיו', 'Sync now')}</Button>}
        <Button variant="outline" disabled={busy} onClick={() => run(async () => {
          const sb = await cloud(); try { await syncNow(sb) } catch { /* sign out anyway */ }
          await disablePush(sb, c.userId)
          await sb.auth.signOut(); setTracking(false); await saveSettings({ cloud: undefined }); toast(t('התנתקת', 'Signed out'))
          if (unbindUser()) setTimeout(() => location.reload(), 400)
        })}>{t('התנתקות', 'Sign out')}</Button>
      </div>
      {c.role !== 'coach' && <button className="w-full text-xs text-bad min-h-[44px]" onClick={() => setDel(true)}>{t('מחיקת החשבון וכל הנתונים', 'Delete account and all data')}</button>}
      <Sheet open={del} onClose={() => { setDel(false); setPw(''); setMsg('') }} title={t('מחיקת חשבון', 'Delete account')}>
        <div className="space-y-3">
          <p className="text-sm text-silver">{t('המחיקה סופית ואי אפשר לבטל אותה. יימחקו מהשרת ומהטלפון: החשבון, האימונים, התזונה, המשקל, הצ׳ק אינים, שאלון הפתיחה והתוכניות שהמאמן שלח לך. המאמן לא יראה יותר את הנתונים שלך.', 'This is permanent. Your account and all its data are deleted from the server and this phone.')}</p>
          <p className="text-xs text-mute">{t('רוצה עותק לפני? גבה קודם בכלים ← גיבוי.', 'Want a copy first? Use Tools → Backup.')}</p>
          <Field label={t('הסיסמה שלך, לאישור', 'Your password, to confirm')}><input className="field ltr" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          {msg && <div className="text-sm text-bad">{msg}</div>}
          <Button variant="danger" size="lg" className="w-full" disabled={busy || !pw} onClick={() => run(async () => {
            const sb = await cloud()
            const { error: e1 } = await sb.auth.signInWithPassword({ email: c.email ?? '', password: pw })
            if (e1) throw new Error(t('הסיסמה שגויה.', 'Wrong password.'))
            // photos live in storage, not in the tables: remove them first so nothing is left behind
            try { await deleteMyCloudPhotos(sb, c.userId) } catch (e) { if (!/not found|Bucket/i.test((e as Error).message)) throw new Error(t('מחיקת התמונות מהשרת לא הצליחה. בדוק חיבור ונסה שוב.', 'Could not delete your photos from the server. Check your connection and try again.')) }
            const { error } = await sb.rpc('delete_my_account')
            if (error) throw new Error(t('המחיקה לא הצליחה. בדוק חיבור ונסה שוב.', 'Could not delete. Check your connection and try again.'))
            setTracking(false); await sb.auth.signOut({ scope: 'local' }).catch(() => {})
            await eraseLocalAccount(c.userId); localStorage.setItem('venom.auth.skip', '0')
            toast(t('החשבון נמחק', 'Account deleted')); setTimeout(() => location.reload(), 600)
          })}>{busy ? '…' : t('מחק לצמיתות', 'Delete permanently')}</Button>
        </div>
      </Sheet>
    </section>
  )
}

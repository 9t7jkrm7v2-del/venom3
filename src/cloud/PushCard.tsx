import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'
import { Button, Toggle, toast } from '../components/ui'
import { cloud } from './client'
import { isNative } from '../native/platform'
import { pushSupported, needsHomeScreen, enablePush, disablePush, savePushPrefs, myPushPrefs, DEFAULT_PREFS, type PushPrefs } from './push'

/** Turn push notifications on/off for this phone and pick what to get. */
export function PushCard({ userId, role, linked }: { userId: string; role: 'coach' | 'trainee'; linked: boolean }) {
  const { t } = useT()
  const [prefs, setPrefs] = useState<PushPrefs | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (pushSupported()) void cloud().then((sb) => myPushPrefs(sb, userId)).then(setPrefs).catch(() => setPrefs(null)); else setPrefs(null) }, [userId])
  if (isNative() || (role === 'trainee' && !linked)) return null // the store app has no web push yet
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f() } catch (e) { toast((e as Error).message, 'err') } setBusy(false) }
  const set = (k: keyof PushPrefs, v: boolean) => run(async () => { const p = { ...(prefs ?? DEFAULT_PREFS), [k]: v }; await savePushPrefs(await cloud(), userId, p); setPrefs(p) })
  return (
    <div className="rounded-xl bg-surface-2 p-3 space-y-2">
      <div className="font-semibold text-sm">🔔 {t('התראות כשהאפליקציה סגורה', 'Notifications when the app is closed')}</div>
      {!pushSupported() ? <p className="text-[11px] text-mute">{t('הדפדפן הזה לא תומך בהתראות.', 'This browser does not support notifications.')}</p>
        : needsHomeScreen() ? <p className="text-[11px] text-mute">{t('באייפון צריך קודם להוסיף את VENOM למסך הבית (שיתוף ← הוסף למסך הבית), ולפתוח משם.', 'On iPhone, first add VENOM to the home screen (Share → Add to Home Screen) and open it from there.')}</p>
        : prefs === undefined ? <p className="text-[11px] text-mute">…</p>
        : prefs === null ? <Button size="sm" className="w-full" disabled={busy} onClick={() => run(async () => { await enablePush(await cloud(), userId, DEFAULT_PREFS); setPrefs(DEFAULT_PREFS); toast(t('ההתראות הופעלו בטלפון הזה', 'Notifications on for this phone')) })}>{t('הפעל התראות בטלפון הזה', 'Turn on for this phone')}</Button>
        : <>
          <Toggle checked={prefs.messages} onChange={(v) => set('messages', v)} label={role === 'coach' ? t('הודעה ממתאמן', 'Message from a trainee') : t('הודעה מהמאמן', 'Message from my coach')} />
          {role === 'trainee' && <Toggle checked={prefs.replies} onChange={(v) => set('replies', v)} label={t('תגובה לצ׳ק אין', 'Reply to my check-in')} />}
          {role === 'coach' && <Toggle checked={prefs.checkins} onChange={(v) => set('checkins', v)} label={t('צ׳ק אין חדש ממתאמן', 'New check-in from a trainee')} />}
          <button className="text-xs text-mute underline underline-offset-4" disabled={busy} onClick={() => run(async () => { await disablePush(await cloud(), userId); setPrefs(null); toast(t('ההתראות כובו בטלפון הזה', 'Notifications off for this phone')) })}>{t('כבה התראות בטלפון הזה', 'Turn off for this phone')}</button>
        </>}
      <p className="text-[11px] text-mute">{t('בשבת לא נשלחות התראות. ההתראה עצמה לא כוללת את תוכן ההודעה או שמות, רק ״הודעה חדשה״.', 'No notifications on Shabbat. A notice never includes the message text or names.')}</p>
    </div>
  )
}

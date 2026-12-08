import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useT } from '../lib/i18n'
import { useIsTrainee, lockAsTrainee, unlockCoach } from '../db/role'
import { Button, Sheet, Field, toast, cx } from './ui'
import { Icon } from './Icons'

/** Coach / trainee switch (Profile). */
export function RoleCard() {
  const { t } = useT()
  const nav = useNavigate()
  const trainee = useIsTrainee()
  const [open, setOpen] = useState(false)
  const [a, setA] = useState(''); const [b, setB] = useState('')
  const [err, setErr] = useState('')
  const reset = () => { setA(''); setB(''); setErr('') }
  const pin = (v: string, set: (s: string) => void) => (
    <input className="field num ltr text-center text-2xl tracking-[.5em] !py-3" inputMode="numeric" type="password" autoComplete="off" maxLength={8} value={v} onChange={(e) => set(e.target.value.replace(/\D/g, ''))} />
  )
  return (
    <section className={cx('card p-4', trainee ? 'border-emerald-400/40' : 'border-venom/50')}>
      <div className="flex items-center gap-3">
        <span className={cx('size-11 rounded-2xl grid place-items-center shrink-0', trainee ? 'bg-emerald-400/15 text-emerald-300' : 'bg-venom/20 text-neon')}><Icon name={trainee ? 'user' : 'clipboard'} className="size-6" /></span>
        <div className="flex-1 min-w-0">
          <div className="text-[11px] text-mute">{t('גרסה', 'Version')}</div>
          <div className="font-black text-lg">{trainee ? t('מתאמן', 'Trainee') : t('מאמן', 'Coach')}</div>
          <div className="text-xs text-silver">{trainee ? t('מזינים אימונים, אוכל, משקל וצ׳ק אין. התוכנית, התפריט והתוספים נעולים.', 'Log workouts, food, weight and check-ins. Plan, menu and supplements are locked.') : t('עריכה מלאה של תוכניות, תפריטים ותוספים.', 'Full editing of plans, menus and supplements.')}</div>
        </div>
      </div>
      <Button variant={trainee ? 'outline' : 'soft'} className="w-full mt-3" onClick={() => { reset(); setOpen(true) }}>{trainee ? `🔒 ${t('כניסת מאמן', 'Coach login')}` : t('מעבר לגרסת מתאמן', 'Switch to trainee version')}</Button>

      <Sheet open={open} onClose={() => setOpen(false)} title={trainee ? t('כניסת מאמן', 'Coach login') : t('מעבר לגרסת מתאמן', 'Switch to trainee version')}>
        {trainee ? (
          <div className="space-y-3">
            <Field label={t('קוד מאמן', 'Coach code')}>{pin(a, setA)}</Field>
            {err && <div className="text-sm text-bad">{err}</div>}
            <Button size="lg" className="w-full" disabled={a.length < 4} onClick={async () => {
              if (await unlockCoach(a)) { setOpen(false); toast(t('מצב מאמן — עריכה פתוחה', 'Coach mode — editing unlocked')) } else { setErr(t('קוד שגוי', 'Wrong code')); setA('') }
            }}>{t('כניסה', 'Unlock')}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-surface-2 p-3 text-sm space-y-1">
              <div>✅ {t('המתאמן יכול: להתאמן ולהזין סטים, לסמן ארוחות ולהזין אוכל, תוספים, משקל, צעדים, מדידות, תמונות וצ׳ק אין.', 'Trainee can: train and log sets, mark meals and log food, supplements, weight, steps, measurements, photos and check-ins.')}</div>
              <div>🔒 {t('נעול: בנייה ועריכה של תוכניות אימון, תפריטים ורשימת התוספים, וייבוא.', 'Locked: building/editing training plans, menus, the supplement list, and import.')}</div>
            </div>
            <Field label={t('בחר קוד מאמן (4–8 ספרות)', 'Choose a coach code (4–8 digits)')}>{pin(a, setA)}</Field>
            <Field label={t('הקלד שוב', 'Repeat')}>{pin(b, setB)}</Field>
            <p className="text-[11px] text-mute">{t('הקוד נדרש כדי לחזור לגרסת מאמן. שמור אותו — אין דרך לשחזר אותו.', 'The code is needed to switch back. Keep it — it cannot be recovered.')}</p>
            {err && <div className="text-sm text-bad">{err}</div>}
            <Button size="lg" className="w-full" disabled={a.length < 4 || a !== b} onClick={async () => {
              try { await lockAsTrainee(a); setOpen(false); toast(t('עברת לגרסת מתאמן', 'Trainee version on')); nav('/') } catch (e) { setErr(String((e as Error).message)) }
            }}>{t('אישור — עבור לגרסת מתאמן', 'Confirm — switch')}</Button>
          </div>
        )}
      </Sheet>
    </section>
  )
}

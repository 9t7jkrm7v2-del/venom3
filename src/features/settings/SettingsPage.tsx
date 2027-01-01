import { useSettings, saveSettings } from '../../db/settings'
import type { HomeWidget } from '../../db/types'
import { useT, WEEKDAYS_HE, WEEKDAYS_EN } from '../../lib/i18n'
import { PageHeader, Card, Field, NumInput, Select, Toggle, Chip, Button, TextInput } from '../../components/ui'
import { useNavigate } from 'react-router-dom'
import { db } from '../../db/db'
import { uid } from '../../lib/id'
import { todayKey } from '../../lib/dates'
import { compressImage } from '../../lib/image'
import defaultBg from '../../assets/defaultBg'
import { isNative } from '../../native/platform'

export default function SettingsPage() {
  const { t, lang } = useT()
  const s = useSettings()
  const nav = useNavigate()
  const wd = (lang === 'he' ? WEEKDAYS_HE : WEEKDAYS_EN).map((n, i) => ({ value: String(i), label: n }))
  const goal = (k: keyof typeof s.goals) => (v: number | undefined) => saveSettings({ goals: { ...s.goals, [k]: v } })
  const W: [HomeWidget, string][] = [['phase', t('שלב הכנה', 'Phase')], ['workout', t('אימון היום', 'Workout')], ['weight', t('משקל', 'Weight')], ['calories', t('קלוריות', 'Calories')], ['macros', t('מאקרו', 'Macros')], ['water', t('מים', 'Water')], ['steps', t('צעדים', 'Steps')], ['cardio', t('אירובי', 'Cardio')], ['sleep', t('שינה', 'Sleep')], ['tasks', t('משימות', 'Tasks')], ['checkin', t('צ׳ק אין', 'Check-in')], ['countdown', t('ספירה לאחור', 'Countdown')], ['supplements', t('תוספים', 'Supplements')], ['kosher', t('בשרי/חלבי', 'Meat/Dairy')]]
  return (
    <div>
      <PageHeader title={t('הגדרות', 'Settings')} />
      <div className="px-4 space-y-3 desk-2">
        <Card title={t('כללי', 'General')}>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('שפה', 'Language')}><Select value={s.lang} onChange={(v) => saveSettings({ lang: v })} options={[{ value: 'he', label: 'עברית' }, { value: 'en', label: 'English' }]} /></Field>
            <Field label={t('יחידת משקל', 'Weight unit')}><Select value={s.unit} onChange={(v) => saveSettings({ unit: v })} options={[{ value: 'kg', label: 'kg' }, { value: 'lbs', label: 'lb' }]} /></Field>
            <Field label={t('גובה (ס״מ)', 'Height (cm)')}><NumInput value={s.heightCm} onChange={(v) => saveSettings({ heightCm: v })} /></Field>
            <Field label={t('שנת לידה (לנוסחת קליפר)', 'Birth year (caliper formula)')}><NumInput value={s.birthYear} onChange={(v) => saveSettings({ birthYear: v })} decimals={false} /></Field>
            <Field label={t('מנוחה ברירת מחדל (שנ׳)', 'Default rest (s)')}><NumInput value={s.defaultRestSec} onChange={(v) => saveSettings({ defaultRestSec: v ?? 120 })} decimals={false} /></Field>
            <Field label={t('שם המאמן', 'Coach name')}><TextInput value={s.coachName} onChange={(v) => saveSettings({ coachName: v || undefined })} /></Field>
          </div>
          <Toggle checked={s.exNamesHe === false} onChange={(v) => saveSettings({ exNamesHe: !v })} label={t('שמות תרגילים נשארים באנגלית', 'Keep exercise names in English')} />
          <Toggle checked={s.soundOn} onChange={(v) => saveSettings({ soundOn: v })} label={t('צליל בסיום טיימר', 'Timer sound')} />
          <Toggle checked={s.vibrateOn} onChange={(v) => saveSettings({ vibrateOn: v })} label={isNative() ? t('רטט בסיום טיימר', 'Vibrate when a timer ends') : t('רטט (אנדרואיד בלבד — לא נתמך ב-iPhone)', 'Vibration (not supported on iPhone)')} />
        </Card>
        <Card title={t('תמונת רקע', 'Background photo')}>
          <div className="flex flex-wrap gap-2">
            {defaultBg && <Chip active={s.bgMode === 'default'} onClick={() => saveSettings({ bgMode: 'default' })}>{t('תמונת הבמה', 'Stage photo')}</Chip>}
            {s.bgPhotoId && <Chip active={s.bgMode === 'custom'} onClick={() => saveSettings({ bgMode: 'custom' })}>{t('התמונה שבחרתי', 'My photo')}</Chip>}
            <Chip active={s.bgMode === 'none' || (s.bgMode === 'default' && !defaultBg)} onClick={() => saveSettings({ bgMode: 'none' })}>{t('ללא', 'None')}</Chip>
          </div>
          <label className="block mt-3 text-center border border-line rounded-xl py-2.5 cursor-pointer text-sm">📷 {t('בחר תמונת רקע מהמכשיר', 'Pick a photo from this device')}
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return
              const id = uid()
              await db.photos.add({ id, date: todayKey(), category: 'background', blob: await compressImage(f, 1600, 0.82), ts: Date.now() })
              if (s.bgPhotoId) await db.photos.delete(s.bgPhotoId)
              await saveSettings({ bgMode: 'custom', bgPhotoId: id })
            }} /></label>
          <Field label={`${t('עוצמת התמונה', 'Photo strength')}: ${s.bgStrength}%`} className="mt-3">
            <input type="range" min={10} max={90} value={s.bgStrength} onChange={(e) => saveSettings({ bgStrength: +e.target.value })} className="w-full accent-[#A855F7]" />
          </Field>
          <p className="text-[11px] text-mute mt-1">🔒 {t('התמונה נשמרת רק במכשיר הזה.', 'Stored on this device only.')}</p>
        </Card>
        <Card title={t('יעדים יומיים כלליים', 'Daily goals')}>
          <p className="text-xs text-mute mb-2">{t('כשמשובץ תפריט ליום, היעדים שלו גוברים על אלה.', 'A menu assigned to a day overrides these.')}</p>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('קלוריות', 'Calories')}><NumInput value={s.goals.kcal} onChange={goal('kcal')} /></Field>
            <Field label={t('חלבון (ג׳)', 'Protein (g)')}><NumInput value={s.goals.protein} onChange={goal('protein')} /></Field>
            <Field label={t('פחמימה (ג׳)', 'Carbs (g)')}><NumInput value={s.goals.carbs} onChange={goal('carbs')} /></Field>
            <Field label={t('שומן (ג׳)', 'Fat (g)')}><NumInput value={s.goals.fat} onChange={goal('fat')} /></Field>
            <Field label={t('מים (מ״ל)', 'Water (ml)')}><NumInput value={s.goals.waterMl} onChange={goal('waterMl')} /></Field>
            <Field label={t('צעדים', 'Steps')}><NumInput value={s.goals.steps} onChange={goal('steps')} /></Field>
            <Field label={t('אירובי (דק׳)', 'Cardio (min)')}><NumInput value={s.goals.cardioMin} onChange={goal('cardioMin')} /></Field>
            <Field label={t('שינה (שעות)', 'Sleep (h)')}><NumInput value={s.goals.sleepH} onChange={goal('sleepH')} /></Field>
          </div>
        </Card>
        <Card title={t('כשרות ושבת', 'Kashrut & Shabbat')}>
          <Field label={t('המתנה בין בשרי לחלבי (שעות)', 'Meat → dairy wait (hours)')}><NumInput value={s.meatDairyWaitH} onChange={(v) => saveSettings({ meatDairyWaitH: v ?? 6 })} /></Field>
          <Toggle checked={s.shabbat.enabled} onChange={(v) => saveSettings({ shabbat: { ...s.shabbat, enabled: v } })} label={t('מצב שבת (משתיק תזכורות בחלון הזמן)', 'Shabbat mode (silences reminders)')} />
          {s.shabbat.enabled && <div className="grid grid-cols-2 gap-2">
            <Field label={t('מתחיל ביום', 'Starts')}><Select value={String(s.shabbat.startDay)} onChange={(v) => saveSettings({ shabbat: { ...s.shabbat, startDay: +v } })} options={wd} /></Field>
            <Field label={t('בשעה', 'At')}><input type="time" className="field" value={s.shabbat.startTime} onChange={(e) => saveSettings({ shabbat: { ...s.shabbat, startTime: e.target.value } })} /></Field>
            <Field label={t('מסתיים ביום', 'Ends')}><Select value={String(s.shabbat.endDay)} onChange={(v) => saveSettings({ shabbat: { ...s.shabbat, endDay: +v } })} options={wd} /></Field>
            <Field label={t('בשעה', 'At')}><input type="time" className="field" value={s.shabbat.endTime} onChange={(e) => saveSettings({ shabbat: { ...s.shabbat, endTime: e.target.value } })} /></Field>
          </div>}
          <p className="text-xs text-mute mt-2">{t('שעות כניסת/צאת שבת משתנות לאורך השנה — עדכן לפי הצורך. שבת לעולם לא נספרת כיום של חוסר התמדה.', 'Times change through the year. Shabbat is never counted as a missed day.')}</p>
          <Field label={t('יום צ׳ק אין שבועי', 'Weekly check-in day')}><Select value={String(s.checkInWeekday)} onChange={(v) => saveSettings({ checkInWeekday: +v })} options={wd} /></Field>
        </Card>
        <Card title={t('מה יוצג במסך הבית', 'Home screen widgets')}>
          <div className="flex flex-wrap gap-2">{W.map(([k, l]) => <Chip key={k} active={s.homeWidgets.includes(k)} onClick={() => saveSettings({ homeWidgets: s.homeWidgets.includes(k) ? s.homeWidgets.filter((x) => x !== k) : [...s.homeWidgets, k] })}>{l}</Chip>)}</div>
        </Card>
        <Card title={t('פרטיות', 'Privacy')}>
          <p className="text-xs text-mute leading-relaxed">{t('כל הנתונים והתמונות נשמרים רק במכשיר הזה (IndexedDB). שום דבר לא נשלח לשרת. מומלץ לגבות באופן קבוע ממסך הגיבוי, כי מחיקת נתוני Safari או האפליקציה תמחק גם את המידע.', 'All data stays on this device. Nothing is sent to any server. Back up regularly.')}</p>
          <Button variant="soft" className="w-full mt-2" onClick={() => nav('/more/backup')}>{t('לגיבוי', 'Backup')}</Button>
        </Card>
        {!s.onboarded && <Button className="w-full" onClick={() => { saveSettings({ onboarded: true }); nav('/') }}>{t('סיימתי הגדרה ראשונית ✓', 'Finish setup ✓')}</Button>}
        <div className="desk-full flex justify-center gap-6 text-xs text-mute">
          <button className="min-h-[44px]" onClick={() => nav('/legal/terms')}>{t('תנאי שימוש', 'Terms')}</button>
          <button className="min-h-[44px]" onClick={() => nav('/legal/privacy')}>{t('מדיניות פרטיות', 'Privacy')}</button>
        </div>
        <div className="desk-full text-center text-xs text-mute py-4 ltr">VENOM 3.0 · BUILT TO EVOLVE</div>
      </div>
    </div>
  )
}

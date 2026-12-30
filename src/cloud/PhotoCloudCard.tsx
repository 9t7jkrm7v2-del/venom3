import { useState } from 'react'
import { useT } from '../lib/i18n'
import { useSettings } from '../db/settings'
import { Button, Sheet, toast } from '../components/ui'
import { cloud } from './client'
import { enablePhotoCloud, disablePhotoCloud } from './photos'

/** Trainee's explicit consent to keep progress photos in a private cloud folder that only their coach can see. */
export function PhotoCloudCard({ userId, coachName }: { userId: string; coachName?: string }) {
  const { t } = useT()
  const s = useSettings()
  const [ask, setAsk] = useState<'on' | 'off' | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); setAsk(null) } catch (e) { toast((e as Error).message.includes('Bucket') || (e as Error).message.includes('not found') ? t('השרת עוד לא עודכן לתמונות', 'The server does not support photos yet') : (e as Error).message, 'err') } setBusy(false) }
  return (
    <div className="rounded-xl bg-surface-2 p-3 space-y-2">
      <div className="font-semibold text-sm">📷 {t('שיתוף תמונות התקדמות עם המאמן', 'Share progress photos with my coach')}</div>
      <p className="text-[11px] text-mute">{s.photoCloud
        ? t('פעיל. תמונות ההתקדמות שלך נשמרות בתיקייה פרטית שרק אתה והמאמן שלך רואים.', 'On. Your progress photos are kept in a private folder only you and your coach can see.')
        : t('כבוי. תמונות הגוף נשארות רק בטלפון שלך.', 'Off. Body photos stay only on your phone.')}</p>
      <Button size="sm" variant={s.photoCloud ? 'outline' : 'soft'} className="w-full" disabled={busy} onClick={() => setAsk(s.photoCloud ? 'off' : 'on')}>{s.photoCloud ? t('הפסק לשתף ומחק מהענן', 'Stop sharing and delete from the cloud') : t('הפעל שיתוף תמונות', 'Turn on photo sharing')}</Button>
      <Sheet open={ask === 'on'} onClose={() => setAsk(null)} title={t('שיתוף תמונות עם המאמן', 'Share photos with your coach')}>
        <div className="space-y-2 text-sm text-silver">
          <p>{t(`אם תאשר, תמונות ההתקדמות שלך (חזית, צד, גב, פוזות וצ׳ק אין) יעלו לתיקייה פרטית בשרת, כדי ש${coachName ?? 'המאמן שלך'} יוכל לראות אותן.`, `If you agree, your progress photos (front, side, back, poses and check-in) go to a private folder so ${coachName ?? 'your coach'} can see them.`)}</p>
          <ul className="list-disc ps-5 space-y-1 text-[13px]">
            <li>{t('רק אתה והמאמן שלך רואים אותן. אין קישור ציבורי.', 'Only you and your coach can see them. No public links.')}</li>
            <li>{t('תמונת פרופיל, אוכל ורקע לא עולות.', 'Profile, meal and background pictures are not uploaded.')}</li>
            <li>{t('גם התמונות שכבר צילמת יעלו. הן מוקטנות לפני העלאה.', 'Photos you already took are uploaded too, shrunk first.')}</li>
            <li>{t('אפשר לבטל בכל רגע, והביטול מוחק אותן מהשרת.', 'You can stop anytime; stopping deletes them from the server.')}</li>
          </ul>
          <Button className="w-full mt-2" disabled={busy} onClick={() => run(async () => { const n = await enablePhotoCloud(await cloud(), userId); toast(t(`השיתוף הופעל · ${n} תמונות עלו`, `Sharing on · ${n} photos uploaded`)) })}>{busy ? '…' : t('אני מסכים, הפעל', 'I agree, turn on')}</Button>
        </div>
      </Sheet>
      <Sheet open={ask === 'off'} onClose={() => setAsk(null)} title={t('הפסקת שיתוף התמונות', 'Stop sharing photos')}>
        <div className="space-y-2 text-sm text-silver">
          <p>{t('כל התמונות שעלו יימחקו מהשרת, והמאמן לא יראה אותן יותר. בטלפון שלך הן נשארות.', 'All uploaded photos are deleted from the server and your coach will no longer see them. They stay on your phone.')}</p>
          <Button variant="danger" className="w-full mt-2" disabled={busy} onClick={() => run(async () => { const n = await disablePhotoCloud(await cloud(), userId); toast(t(`השיתוף כובה · ${n} תמונות נמחקו מהשרת`, `Sharing off · ${n} photos deleted from the server`)) })}>{busy ? '…' : t('הפסק ומחק מהשרת', 'Stop and delete from the server')}</Button>
        </div>
      </Sheet>
    </div>
  )
}

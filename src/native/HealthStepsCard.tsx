import { useState } from 'react'
import { useT } from '../lib/i18n'
import { useSettings } from '../db/settings'
import { Button, toast } from '../components/ui'
import { connectHealth, disconnectHealth, healthOn } from './health'

/** Shown in the steps sheet of the iPhone app: connect Apple Health so steps fill in by themselves. */
export default function HealthStepsCard({ onDone }: { onDone: () => void }) {
  const { t } = useT()
  const s = useSettings()
  const [on, setOn] = useState(healthOn)
  const [busy, setBusy] = useState(false)
  const connect = async () => {
    setBusy(true)
    try {
      const n = await connectHealth()
      setOn(true)
      if (n) { toast(t('הצעדים מתעדכנים מ-Apple Health ✓', 'Steps now come from Apple Health ✓')); onDone() }
      // iOS never tells an app that reading was refused, it just returns nothing
      else toast(t('לא התקבלו צעדים. בדוק באפליקציית Health ← שיתוף ← אפליקציות שהגישה לצעדים פתוחה.', 'No steps received. In the Health app → Sharing → Apps, check that Steps is allowed.'), 'err')
    } catch { toast(t('Apple Health לא זמין במכשיר הזה', 'Apple Health is not available on this device'), 'err') }
    setBusy(false)
  }
  return (
    <div className="mt-4 rounded-2xl bg-surface-2 p-3 space-y-2">
      <div className="text-sm font-semibold">Apple Health</div>
      <p className="text-xs text-silver">{t('האפליקציה קוראת רק את מספר הצעדים היומי ורושמת אותו ביומן שלך.', 'The app reads only your daily step count and writes it to your diary.')}
        {s.cloud?.coachId ? ' ' + t('המאמן שלך יראה אותו.', 'Your coach will see it.') : ''}</p>
      {on
        ? <Button variant="outline" className="w-full" onClick={() => { disconnectHealth(); setOn(false) }}>{t('הפסק לעדכן צעדים אוטומטית', 'Stop updating steps')}</Button>
        : <Button className="w-full" disabled={busy} onClick={connect}>{busy ? '…' : t('חבר את Apple Health', 'Connect Apple Health')}</Button>}
    </div>
  )
}

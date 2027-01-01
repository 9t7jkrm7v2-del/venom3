import { useRegisterSW } from 'virtual:pwa-register/react'
import { useT } from '../lib/i18n'
import { Button } from './ui'

/** New version available → ask before reloading (never interrupts a workout silently). */
export function UpdatePrompt() {
  const { t } = useT()
  const { needRefresh: [need, setNeed], updateServiceWorker } = useRegisterSW()
  if (!need) return null
  return (
    <div className="no-print fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] lg:bottom-6 inset-x-3 z-50 card p-3 flex items-center gap-3 max-w-md mx-auto">
      <span className="text-sm flex-1">{t('גרסה חדשה זמינה', 'New version available')}</span>
      <Button size="sm" onClick={() => updateServiceWorker(true)}>{t('עדכן', 'Update')}</Button>
      <Button size="sm" variant="ghost" onClick={() => setNeed(false)}>{t('אחר כך', 'Later')}</Button>
    </div>
  )
}

import { App } from '@capacitor/app'
import { LocalNotifications } from '@capacitor/local-notifications'
import { getSettings } from '../db/settings'
import { db } from '../db/db'
import { liveQuery } from 'dexie'
import { toast } from '../components/ui'
import { installRestAlerts, type AlertPrefs, type Scheduler } from './restAlerts'
import { pullSteps } from './health'

let warned = false
const phone: Scheduler = {
  async schedule(n) {
    const p = await LocalNotifications.requestPermissions()
    if (p.display !== 'granted') {
      if (!warned) { warned = true; toast('כדי שהטיימר יתריע במסך נעול, אפשר התראות בהגדרות האייפון', 'err') }
      return
    }
    await LocalNotifications.removeDeliveredNotificationsById({ ids: [n.id] }).catch(() => {}) // the previous rest's alert
    await LocalNotifications.schedule({ notifications: [{
      id: n.id, title: n.title, body: n.body, schedule: { at: n.at },
      ...(n.sound ? { sound: 'rest_end.wav' } : {}),
      interruptionLevel: 'timeSensitive',
      foreground: false, // inside the app the timer already beeps by itself
    }] })
  },
  async cancel(id) {
    await LocalNotifications.cancel({ notifications: [{ id }] })
    await LocalNotifications.removeDeliveredNotificationsById({ ids: [id] }).catch(() => {})
  },
}

/** Called once at launch, only in the store build. */
export async function initNative() {
  const s = await getSettings()
  let prefs: AlertPrefs = { sound: s.soundOn, lang: s.lang }
  const alerts = installRestAlerts(phone, () => prefs, (e) => console.warn('rest alert', e))
  liveQuery(() => db.settings.toArray()).subscribe(() => {
    void getSettings().then((n) => { prefs = { sound: n.soundOn, lang: n.lang }; alerts.sync() })
  })
  await LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    if (a.notification.id === 1001) location.hash = '#/train/live'
    if (a.notification.id === 1002) location.hash = '#/more/timers'
  })
  const steps = () => void pullSteps().catch((e) => console.warn('steps', e))
  steps()
  await App.addListener('appStateChange', ({ isActive }) => { if (isActive) steps() })
}

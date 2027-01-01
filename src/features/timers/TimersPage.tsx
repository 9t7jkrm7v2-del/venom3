import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { PageHeader, Card, Button, NumInput, Field } from '../../components/ui'
import { useT } from '../../lib/i18n'
import { timers, useTimer, useNow, elapsedMs } from '../../lib/timers'
import { fmtDuration } from '../../lib/dates'
import { CountdownRing, CountdownControls } from './TimerWidgets'
import { db } from '../../db/db'
import { isNative } from '../../native/platform'

export default function TimersPage() {
  const { t } = useT()
  const [min, setMin] = useState<number | undefined>(1)
  const [sec, setSec] = useState<number | undefined>(30)
  const manual = useTimer('manual')
  const cardio = useTimer('cardio')
  const now = useNow()
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').first(), [])
  return (
    <div>
      <PageHeader title={t('טיימרים', 'Timers')} />
      <div className="px-4 space-y-4 desk-2">
        <Card title={t('טיימר מנוחה', 'Rest timer')}>
          {useTimer('rest') ? (<><CountdownRing id="rest" size={200} /><div className="mt-3"><CountdownControls id="rest" /></div></>)
            : <p className="text-sm text-mute">{t('מתחיל אוטומטית כשמסמנים סט כבוצע באימון חי.', 'Starts automatically when you complete a set in Live Workout.')}</p>}
        </Card>
        <Card title={t('משך אימון', 'Workout duration')}>
          {active ? <div className="text-4xl font-black num ltr text-neon">{fmtDuration(now - active.startedAt)}</div> : <p className="text-sm text-mute">{t('אין אימון פעיל', 'No active workout')}</p>}
        </Card>
        <Card title={t('טיימר ידני', 'Manual timer')}>
          {manual ? (<><CountdownRing id="manual" size={200} /><div className="mt-3"><CountdownControls id="manual" /></div></>) : (
            <div className="flex items-end gap-2">
              <Field label={t('דקות', 'min')} className="flex-1"><NumInput value={min} onChange={setMin} decimals={false} /></Field>
              <Field label={t('שניות', 'sec')} className="flex-1"><NumInput value={sec} onChange={setSec} decimals={false} /></Field>
              <Button onClick={() => { const ms = ((min ?? 0) * 60 + (sec ?? 0)) * 1000; if (ms > 0) timers.startCountdown('manual', ms, t('טיימר ידני', 'Manual')) }}>{t('התחל', 'Start')}</Button>
            </div>
          )}
        </Card>
        <Card title={t('טיימר אירובי (סטופר)', 'Cardio stopwatch')}>
          <div className="text-5xl font-black num ltr text-center my-3 text-glow">{fmtDuration(elapsedMs(cardio, now))}</div>
          <div className="grid grid-cols-2 gap-2">
            {!cardio && <Button className="col-span-2" onClick={() => timers.startStopwatch('cardio', 'Cardio')}>▶ {t('התחל', 'Start')}</Button>}
            {cardio && (cardio.running
              ? <Button variant="outline" onClick={() => timers.pause('cardio')}>⏸ {t('השהה', 'Pause')}</Button>
              : <Button variant="outline" onClick={() => timers.resume('cardio')}>▶ {t('המשך', 'Resume')}</Button>)}
            {cardio && <Button variant="danger" onClick={() => timers.clear('cardio')}>{t('איפוס', 'Reset')}</Button>}
          </div>
          <p className="text-xs text-mute mt-3">{t('כשמסיימים, רשום את הדקות במסך אירובי.', 'When done, log the minutes in the Cardio screen.')}</p>
        </Card>
        {isNative() ? <Card title={t('התראה בסוף המנוחה', 'Alert when rest ends')}>
          <p className="text-xs text-mute leading-relaxed">{t('הטלפון מתריע גם כשהמסך נעול או כשהאפליקציה סגורה. צריך לאשר התראות. במצב שקט יהיה רטט בלי צליל, לפי הגדרות הטלפון.', 'Your phone alerts you even when it is locked or the app is closed. Notifications must be allowed. In silent mode it vibrates without sound, depending on your phone settings.')}</p>
        </Card> : <Card title={t('מגבלות iPhone — חשוב לדעת', 'iPhone limitations')}>
          <p className="text-xs text-mute leading-relaxed">{t(
            'הזמן נשמר כחותמת זמן, כך שאחרי נעילת מסך או מעבר אפליקציה הטיימר מציג את הזמן הנכון. אבל iOS לא מאפשר לאפליקציית ווב להשמיע צליל או התראה כשהמסך נעול או כשהאפליקציה ברקע, ו-Safari לא תומך ברטט. הצליל יישמע רק כשהאפליקציה פתוחה על המסך. טיפ: השאר את המסך דולק בזמן מנוחה, או הגדר במקביל טיימר בשעון של האייפון.',
            'Time is stored as a timestamp, so after locking the screen the timer shows the correct time. iOS does not let web apps play sound or show alerts while locked/in background, and Safari does not support vibration. Sound plays only while the app is on screen.')}</p>
        </Card>}
      </div>
    </div>
  )
}

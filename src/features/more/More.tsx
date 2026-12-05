import { useNavigate } from 'react-router-dom'
import { useT } from '../../lib/i18n'
import { PageHeader, Card } from '../../components/ui'

export default function More() {
  const { t } = useT()
  const nav = useNavigate()
  const items = [
    ['/more/checkin', '📋', 'COACH CHECK-IN', t('צ׳ק אין שבועי למאמן', 'Weekly check-in')],
    ['/more/pro', '🏆', 'ROAD TO PRO', t('תחרויות, שלבים וספירה לאחור', 'Competitions & phases')],
    ['/more/calendar', '📅', t('לוח שנה', 'CALENDAR'), t('יומי, שבועי, חודשי', 'Day / week / month')],
    ['/more/timers', '⏱', t('טיימרים', 'TIMERS'), t('מנוחה, ידני, אירובי', 'Rest, manual, cardio')],
    ['/more/cardio', '🏃', t('אירובי וצעדים', 'CARDIO'), t('ביצוע מול תכנון', 'Done vs plan')],
    ['/more/recovery', '🌙', 'RECOVERY', t('שינה, אנרגיה, עיכול, לחץ דם', 'Sleep, energy, digestion')],
    ['/more/supplements', '💊', t('תוספים', 'SUPPLEMENTS'), t('תיעוד ותזכורת בלבד', 'Tracking only')],
    ['/more/tasks', '✅', t('משימות יומיות', 'DAILY TASKS'), t('הרגלים וצ׳קליסט', 'Habits & checklist')],
    ['/evolve/analytics', '📊', 'ANALYTICS', t('גרפים ודוחות', 'Charts & reports')],
    ['/more/import', '📥', t('ייבוא תוכניות', 'IMPORT'), 'PDF · Excel · CSV · ' + t('טקסט', 'Text')],
    ['/more/backup', '💾', t('גיבוי וייצוא', 'BACKUP & EXPORT'), 'JSON · CSV'],
    ['/more/settings', '⚙️', t('הגדרות', 'SETTINGS'), t('יעדים, שבת, יחידות, שפה', 'Goals, Shabbat, units, language')],
  ]
  return (
    <div>
      <PageHeader title="MORE" />
      <div className="px-4 grid grid-cols-2 gap-3">
        {items.map(([to, icon, title, sub]) => (
          <Card key={to} onClick={() => nav(to)} className="!p-3.5">
            <div className="text-2xl">{icon}</div>
            <div className="display text-base mt-1">{title}</div>
            <div className="text-xs text-mute">{sub}</div>
          </Card>
        ))}
      </div>
    </div>
  )
}

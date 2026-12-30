import { useSettings } from '../../db/settings'
import { useIsTrainee } from '../../db/role'
import { useT } from '../../lib/i18n'

export type Tool = { to: string; icon: string; title: string; sub: string }
/** Every tool in one list, in Hebrew. Used by the Tools screen, Home shortcuts and Profile. */
export function useTools(): Tool[] {
  const { t } = useT()
  const s = useSettings()
  const trainee = useIsTrainee()
  return [
    ...(s.cloud?.role === 'coach' ? [{ to: '/coach', icon: 'user', title: t('המתאמנים שלי', 'My trainees'), sub: t('מעקב ושליחת תוכניות', 'Track & send plans') }] : []),
    ...(s.cloud?.role === 'trainee' && s.cloud.coachId ? [{ to: '/messages', icon: 'chat', title: t('הודעות למאמן', 'Messages'), sub: s.unreadMsgs ? t(`${s.unreadMsgs} חדשות`, `${s.unreadMsgs} new`) : t('שיחה עם המאמן', 'Chat with your coach') }] : []),
    { to: '/more/checkin', icon: 'clipboard', title: t('צ׳ק אין', 'Check-in'), sub: t('שבועי ויומי למאמן', 'Weekly & daily') },
    { to: '/supplements', icon: 'supplements', title: t('תוספים', 'Supplements'), sub: t('רשימה ותזכורת', 'List & reminders') },
    { to: '/more/timers', icon: 'clock', title: t('טיימרים', 'Timers'), sub: t('מנוחה, ידני, אירובי', 'Rest, manual, cardio') },
    { to: '/more/cardio', icon: 'cardio', title: t('אירובי וצעדים', 'Cardio'), sub: t('ביצוע מול תכנון', 'Done vs plan') },
    { to: '/more/recovery', icon: 'moon', title: t('התאוששות', 'Recovery'), sub: t('שינה, אנרגיה, עיכול', 'Sleep, energy, digestion') },
    { to: '/more/tasks', icon: 'list', title: t('משימות יומיות', 'Daily tasks'), sub: t('הרגלים וצ׳קליסט', 'Habits') },
    { to: '/evolve/analytics', icon: 'chart', title: t('גרפים ודוחות', 'Analytics'), sub: t('משקל, נפח, התמדה', 'Weight, volume, consistency') },
    { to: '/more/pro', icon: 'trophy', title: t('תחרויות', 'Competitions'), sub: t('שלבים וספירה לאחור', 'Phases & countdown') },
    ...(trainee ? [] : [{ to: '/more/import', icon: 'import', title: t('ייבוא', 'Import'), sub: 'PDF · Excel · CSV' }]),
    { to: '/more/backup', icon: 'save', title: t('גיבוי וייצוא', 'Backup'), sub: 'JSON · CSV' },
    { to: '/more/settings', icon: 'settings', title: t('הגדרות', 'Settings'), sub: t('יעדים, שבת, יחידות', 'Goals, Shabbat, units') },
  ]
}

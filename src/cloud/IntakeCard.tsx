import { Fragment } from 'react'
import { Card } from '../components/ui'
import { HEALTH_Q, type Intake, type Health } from './Onboarding'
import type { OnboardingRow } from './sync'

/** Coach view of a trainee's intake + health declaration. */
export function IntakeCard({ row }: { row: OnboardingRow | null | undefined }) {
  if (row === undefined) return null
  if (row === null) return <Card title="שאלון פתיחה"><p className="text-sm text-mute">המתאמן עוד לא מילא את שאלון הפתיחה. הוא יתבקש למלא אותו בכניסה הבאה לאפליקציה.</p></Card>
  const x = row.intake as Intake, h = row.health as Health
  const age = x.birthYear ? new Date().getFullYear() - x.birthYear : undefined
  const yes = HEALTH_Q.filter(([k]) => h[k] === true)
  const rows: [string, string | number | undefined][] = [
    ['גיל', age], ['גובה', x.heightCm && `${x.heightCm} ס״מ`], ['משקל בפתיחה', x.weightKg && `${x.weightKg} ק״ג`], ['מטרה', x.goal], ['ניסיון', x.experience],
    ['ימי אימון', x.days], ['איפה', x.gym], ['ציוד', x.equipment], ['עבודה', x.work], ['שינה', x.sleepH && `${x.sleepH} שעות`],
    ['פציעות ומגבלות', x.injuries], ['אלרגיות ורגישויות', x.allergies], ['כשרות', x.kosher], ['הערות', x.notes],
  ]
  return (
    <Card title="שאלון פתיחה">
      <div className={yes.length ? 'rounded-xl bg-warn/10 border border-warn/40 p-3 mb-3' : 'rounded-xl bg-ok/10 p-3 mb-3'}>
        <div className="text-sm font-semibold">{yes.length ? `הצהרת בריאות: ${yes.length} תשובות "כן"` : 'הצהרת בריאות: הכול "לא" ✓'}</div>
        {yes.map(([k, q]) => <div key={k} className="text-xs mt-1">• {q}</div>)}
        {yes.length > 0 && h.details && <div className="text-xs mt-2 whitespace-pre-wrap rtl:text-right" dir="auto"><b>פירוט:</b> {String(h.details)}</div>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
        {rows.filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => <Fragment key={k}><dt className="text-mute">{k}</dt><dd className="whitespace-pre-wrap rtl:text-right" dir="auto">{v}</dd></Fragment>)}
      </dl>
      <p className="text-[11px] text-mute mt-3 num">אישר תנאים (גרסה {row.terms_version}) ב-{new Date(row.terms_accepted_at).toLocaleDateString('he-IL')}</p>
    </Card>
  )
}

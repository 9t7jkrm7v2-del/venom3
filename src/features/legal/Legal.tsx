import { useNavigate, useParams } from 'react-router-dom'
import { PageHeader, Card, Button } from '../../components/ui'
import { TERMS, PRIVACY, TERMS_VERSION, type LegalSection } from './legalText'

export function LegalText({ which }: { which: 'terms' | 'privacy' }) {
  const list: LegalSection[] = which === 'terms' ? TERMS : PRIVACY
  return (
    <div className="space-y-4 text-start" dir="rtl">
      {list.map((s) => (
        <section key={s.h}>
          <h3 className="font-bold mb-1">{s.h}</h3>
          {s.p.map((x) => <p key={x} className="text-sm text-silver leading-relaxed mb-1">{x}</p>)}
        </section>
      ))}
      <p className="text-[11px] text-mute num">גרסה {TERMS_VERSION}</p>
    </div>
  )
}

export default function Legal() {
  const { which = 'terms' } = useParams()
  const nav = useNavigate()
  const w = which === 'privacy' ? 'privacy' : 'terms'
  return (
    <div>
      <PageHeader title={w === 'terms' ? 'תנאי שימוש' : 'מדיניות פרטיות'} action={<Button size="sm" variant="ghost" onClick={() => nav(-1)}>‹ חזרה</Button>} />
      <div className="px-4 space-y-3 lg:max-w-4xl">
        <div className="flex gap-2">
          <Button size="sm" variant={w === 'terms' ? 'primary' : 'soft'} onClick={() => nav('/legal/terms', { replace: true })}>תנאי שימוש</Button>
          <Button size="sm" variant={w === 'privacy' ? 'primary' : 'soft'} onClick={() => nav('/legal/privacy', { replace: true })}>פרטיות</Button>
        </div>
        <Card><LegalText which={w} /></Card>
      </div>
    </div>
  )
}

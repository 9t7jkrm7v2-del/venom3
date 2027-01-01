import { useParams, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { useT } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { fmtDuration } from '../../lib/dates'
import { setVolume, sum } from '../../lib/calc'
import { PageHeader, Card, Stat, Button, Empty, confirmAsk, fmt } from '../../components/ui'
import { discardWorkout } from '../../db/training'
import { useExName } from '../../lib/exName'

export default function SessionView() {
  const xn = useExName()
  const { id = '' } = useParams()
  const { t } = useT()
  const nav = useNavigate()
  const unit = useUnit()
  const s = useLiveQuery(() => db.sessions.get(id), [id])
  const sets = useLiveQuery(() => db.sets.where('sessionId').equals(id).toArray(), [id]) ?? []
  if (s === undefined) return null
  if (!s) return <Empty>{t('לא נמצא', 'Not found')}</Empty>
  const done = sets.filter((x) => x.completed && !x.skipped)
  return (
    <div>
      <PageHeader title={s.name} sub={s.date} action={<Button size="sm" variant="ghost" onClick={() => nav('/train')}>‹</Button>} />
      <div className="px-4 space-y-3 desk-2">
        <div className="desk-full grid grid-cols-3 gap-3">
          <Card><Stat label={t('משך', 'Duration')} value={s.endedAt ? fmtDuration(s.endedAt - s.startedAt) : '—'} /></Card>
          <Card><Stat label={t('סטים', 'Sets')} value={done.length} /></Card>
          <Card><Stat label={t('נפח', 'Volume')} value={fmt(sum(done.map(setVolume)))} unit="kg" /></Card>
        </div>
        {done.some((x) => x.isPR) && <Card className="desk-full border-neon text-center"><div className="display text-neon">🏆 {done.filter((x) => x.isPR).length} PR</div></Card>}
        {s.exercises.map((e) => {
          const es = sets.filter((x) => x.sessionExerciseId === e.id).sort((a, b) => a.setIndex - b.setIndex)
          return (
            <Card key={e.id}>
              <div className="font-bold text-start" dir="auto">{xn(e.name)}{e.skipped && <span className="text-xs text-mute"> (skipped)</span>}</div>
              {es.length ? es.map((x) => (
                <div key={x.id} className="text-sm ltr text-start text-silver num">
                  {x.setIndex + 1}. {x.skipped ? 'skipped' : `${unit.show(x.weight) ?? '—'} ${unit.label} × ${x.reps ?? '—'}${x.rir !== undefined ? ` · RIR ${x.rir}` : ''}${x.rpe !== undefined ? ` · RPE ${x.rpe}` : ''}`}{x.pain ? ' ⚠' : ''}{x.isPR ? ' 🏆' : ''}{x.notes ? ` — ${x.notes}` : ''}
                </div>
              )) : <div className="text-xs text-mute">{t('לא נרשמו סטים', 'No sets logged')}</div>}
            </Card>
          )
        })}
        {s.notes && <Card title={t('הערות', 'Notes')}><p className="text-sm whitespace-pre-wrap" dir="auto">{s.notes}</p></Card>}
        <Button variant="danger" className="w-full desk-full lg:w-auto lg:justify-self-start" onClick={async () => { if (await confirmAsk(t('למחוק את האימון הזה מההיסטוריה?', 'Delete this workout from history?'), t('מחק', 'Delete'))) { await discardWorkout(s.id); nav('/train') } }}>{t('מחק אימון', 'Delete workout')}</Button>
      </div>
    </div>
  )
}

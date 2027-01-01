import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { todayKey } from '../../lib/dates'
import { PageHeader, Card, Button, TextInput, Toggle, Empty } from '../../components/ui'
import { SortableList } from '../../components/Sortable'

export default function TasksPage() {
  const { t } = useT()
  const tasks = useLiveQuery(() => db.tasks.orderBy('order').toArray(), []) ?? []
  const [title, setTitle] = useState('')
  const [daily, setDaily] = useState(true)
  const [date, setDate] = useState(todayKey())
  return (
    <div>
      <PageHeader title={t('משימות', 'Tasks')} sub={t('משימות יומיות קבועות או חד-פעמיות', 'Daily habits or one-off tasks')} />
      <div className="px-4 space-y-3 lg:max-w-4xl">
        <Card>
          <TextInput value={title} onChange={setTitle} placeholder={t('למשל: שקילת בוקר, 4 ליטר מים, פוזינג 10 דק׳', 'e.g. morning weigh-in')} />
          <Toggle checked={daily} onChange={setDaily} label={t('חוזרת כל יום', 'Repeats daily')} />
          {!daily && <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />}
          <Button className="w-full mt-2" disabled={!title.trim()} onClick={async () => { await db.tasks.add({ id: uid(), title: title.trim(), daily, date: daily ? undefined : date, active: true, order: tasks.length }); setTitle('') }}>{t('הוסף', 'Add')}</Button>
        </Card>
        {!tasks.length && <Empty>{t('אין משימות עדיין.', 'No tasks yet.')}</Empty>}
        <SortableList items={tasks} onReorder={(n) => n.forEach((x, i) => db.tasks.update(x.id, { order: i }))} render={(x, h) => (
          <div className="card !rounded-xl p-2 mb-2 flex items-center gap-2">{h}
            <span className="flex-1">{x.title} <span className="text-xs text-mute">{x.daily ? t('יומית', 'daily') : x.date}</span></span>
            <Toggle checked={x.active} onChange={(v) => db.tasks.update(x.id, { active: v })} />
            <button className="text-mute px-2" onClick={() => db.tasks.delete(x.id)} aria-label="delete">✕</button>
          </div>
        )} />
      </div>
    </div>
  )
}

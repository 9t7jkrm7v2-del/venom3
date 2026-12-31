import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Food } from '../../db/types'
import { useT } from '../../lib/i18n'
import { Card, Button, Sheet, TextInput, Empty, Chip, confirmAsk, fmt } from '../../components/ui'
import { FoodForm, emptyFood } from './FoodForm'
import { KOSHER_LABEL } from './foodUtils'

export function FoodsTab() {
  const { t, lang } = useT()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'fav' | 'excluded' | 'protein' | 'carbohydrate' | 'fat' | 'mixed'>('all')
  const [kosher, setKosher] = useState<'all' | 'meat' | 'dairy' | 'parve'>('all')
  const [edit, setEdit] = useState<Food | null>(null)
  const foods = useLiveQuery(() => db.foods.orderBy('name').toArray(), []) ?? []
  const ql = q.trim().toLowerCase()
  const list = foods.filter((f) => (!ql || f.name.toLowerCase().includes(ql) || f.nameEn?.toLowerCase().includes(ql) || f.barcode === q) &&
    (filter === 'all' ? !f.excluded : filter === 'fav' ? f.favorite : filter === 'excluded' ? f.excluded : f.category === filter && !f.excluded) &&
    (kosher === 'all' || f.kosher === kosher))
  return (<>
    <div className="flex gap-2"><TextInput value={q} onChange={setQ} placeholder={t('חיפוש מזון', 'Search foods')} /><Button onClick={() => setEdit(emptyFood())}>+</Button></div>
    <div className="text-xs text-mute">{list.length} {t('מזונות', 'foods')} · {t('ערכים ל-100 ג׳ אלא אם צוין אחרת', 'per 100 g unless noted')}</div>
    <div className="flex gap-2 overflow-x-auto">
      {([['all', t('הכול', 'All')], ['fav', '⭐'], ['protein', t('חלבונים', 'Protein')], ['carbohydrate', t('פחמימות', 'Carbs')], ['fat', t('שומנים', 'Fats')], ['mixed', t('מעורב', 'Mixed')], ['excluded', t('לא אוכל', 'Excluded')]] as const).map(([k, l]) => <Chip key={k} active={filter === k} onClick={() => setFilter(k)}>{l}</Chip>)}
    </div>
    <div className="flex gap-2 overflow-x-auto items-center"><span className="text-xs text-mute shrink-0">{t('כשרות:', 'Kosher:')}</span>
      {([['all', t('הכול', 'All')], ['meat', `${KOSHER_LABEL.meat.icon} ${KOSHER_LABEL.meat[lang]}`], ['dairy', `${KOSHER_LABEL.dairy.icon} ${KOSHER_LABEL.dairy[lang]}`], ['parve', `${KOSHER_LABEL.parve.icon} ${KOSHER_LABEL.parve[lang]}`]] as const).map(([k, l]) => <Chip key={k} active={kosher === k} onClick={() => setKosher(k)}>{l}</Chip>)}
    </div>
    {!list.length ? <Empty>{t('לא נמצאו מזונות. אפשר להוסיף לפי תווית המזון.', 'No foods found.')}</Empty> : (
      <Card className="!p-2 lg:grid lg:grid-cols-2 lg:gap-x-6">{list.map((f) => (
        <button key={f.id} onClick={() => setEdit(f)} className="w-full flex justify-between gap-2 p-2.5 border-b border-line last:border-0 text-start">
          <span dir="auto">{f.favorite && '⭐ '}{f.name}{f.brand && <span className="text-xs text-mute"> · {f.brand}</span>}{f.nameEn && <span className="block text-[10px] text-mute ltr text-start">{f.nameEn}</span>}</span>
          <span className="text-xs text-mute num shrink-0 ltr">{KOSHER_LABEL[f.kosher].icon} {fmt(f.kcal)}kcal P{fmt(f.protein)} C{fmt(f.carbs)} F{fmt(f.fat)} /{f.basis === 'per100' ? '100g' : f.servingName || 'srv'}</span>
        </button>))}</Card>
    )}
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.name || t('מזון חדש', 'New food')}>
      {edit && <>
        <FoodForm value={edit} onCancel={() => setEdit(null)} onSave={async (f) => { await db.foods.put(f); setEdit(null) }} />
        {foods.some((f) => f.id === edit.id) && <Button variant="danger" className="w-full mt-2" onClick={async () => { if (await confirmAsk(t(`למחוק את "${edit.name}" מהמאגר? רישומים קיימים ביומן לא יימחקו.`, `Delete "${edit.name}"? Existing log entries stay.`), t('מחק', 'Delete'))) { await db.foods.delete(edit.id); setEdit(null) } }}>{t('מחק מזון', 'Delete food')}</Button>}
      </>}
    </Sheet>
  </>)
}

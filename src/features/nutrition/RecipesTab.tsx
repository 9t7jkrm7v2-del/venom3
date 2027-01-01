import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Recipe } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { totals } from '../../lib/calc'
import { Card, Button, Sheet, TextInput, NumInput, Field, TextArea, Empty, confirmAsk, fmt } from '../../components/ui'
import { FoodPicker } from './FoodPicker'

export function RecipesTab() {
  const { t } = useT()
  const recipes = useLiveQuery(() => db.recipes.toArray(), []) ?? []
  const saved = useLiveQuery(() => db.savedMeals.toArray(), []) ?? []
  const [edit, setEdit] = useState<Recipe | null>(null)
  const [pick, setPick] = useState(false)
  const tot = edit ? totals(edit.items) : undefined
  return (<>
    <Button className="w-full desk-full lg:w-auto lg:justify-self-start" onClick={() => setEdit({ id: uid(), name: '', items: [], createdAt: Date.now() })}>+ {t('מתכון חדש', 'New recipe')}</Button>
    {!recipes.length && <Empty>{t('מתכון = רשימת מרכיבים + משקל סופי אחרי בישול. כך אפשר לרשום ביומן לפי גרמים או מנות.', 'Recipe = ingredients + final cooked weight.')}</Empty>}
    {recipes.map((r) => { const x = totals(r.items); return (
      <Card key={r.id} onClick={() => setEdit(structuredClone(r))}>
        <div className="font-bold">{r.name}</div>
        <div className="text-xs text-mute num">{r.items.length} {t('מרכיבים', 'ingredients')} · {fmt(x.kcal)} kcal{r.totalCookedG ? ` · ${r.totalCookedG}g ${t('סופי', 'final')}` : ''}{r.servings ? ` · ${r.servings} ${t('מנות', 'servings')}` : ''}</div>
      </Card>) })}
    {saved.length > 0 && <Card title={t('ארוחות מועדפות', 'Favorite meals')}>
      {saved.map((m) => <div key={m.id} className="flex justify-between py-2 border-b border-line last:border-0 text-sm"><span>{m.name} <span className="text-xs text-mute">({m.items.length})</span></span>
        <button className="text-mute" onClick={async () => { if (await confirmAsk(t(`למחוק את "${m.name}"?`, `Delete "${m.name}"?`), t('מחק', 'Delete'))) await db.savedMeals.delete(m.id) }}>✕</button></div>)}
    </Card>}
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={t('מתכון', 'Recipe')}>
      {edit && <div className="space-y-3">
        <TextInput value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} placeholder={t('שם המתכון', 'Recipe name')} />
        {edit.items.map((i) => <div key={i.id} className="flex justify-between text-sm py-1 border-b border-line"><span>{i.name} {i.grams !== undefined && <span className="num text-mute">{i.grams}g</span>}</span><span className="num text-mute">{fmt(i.kcal)} <button onClick={() => setEdit({ ...edit, items: edit.items.filter((x) => x.id !== i.id) })}>✕</button></span></div>)}
        <Button variant="soft" className="w-full" onClick={() => setPick(true)}>+ {t('מרכיב', 'Ingredient')}</Button>
        <div className="text-xs text-mute num ltr text-start rtl:text-right">Σ {fmt(tot?.kcal)} kcal · P {fmt(tot?.protein)} · C {fmt(tot?.carbs)} · F {fmt(tot?.fat)}</div>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('משקל סופי אחרי בישול (ג׳)', 'Final cooked weight (g)')}><NumInput value={edit.totalCookedG} onChange={(v) => setEdit({ ...edit, totalCookedG: v })} /></Field>
          <Field label={t('מספר מנות', 'Servings')}><NumInput value={edit.servings} onChange={(v) => setEdit({ ...edit, servings: v })} /></Field>
        </div>
        <TextArea value={edit.notes} onChange={(v) => setEdit({ ...edit, notes: v })} placeholder={t('הערות', 'Notes')} rows={2} />
        <Button className="w-full" disabled={!edit.name.trim() || !edit.items.length} onClick={async () => { await db.recipes.put(edit); setEdit(null) }}>{t('שמור מתכון', 'Save recipe')}</Button>
        {recipes.some((r) => r.id === edit.id) && <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק את המתכון?', 'Delete recipe?'), t('מחק', 'Delete'))) { await db.recipes.delete(edit.id); setEdit(null) } }}>{t('מחק', 'Delete')}</Button>}
      </div>}
    </Sheet>
    <Sheet open={pick} onClose={() => setPick(false)} title={t('הוסף מרכיב', 'Add ingredient')}>
      <FoodPicker onPick={(items) => { setEdit((e) => (e ? { ...e, items: [...e.items, ...items] } : e)); setPick(false) }} />
    </Sheet>
  </>)
}

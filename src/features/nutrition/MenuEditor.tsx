import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { db } from '../../db/db'
import type { MealPlan } from '../../db/types'
import { newMeal, planTotals } from '../../db/nutrition'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { isNum } from '../../lib/calc'
import { PageHeader, Card, Button, Sheet, TextInput, NumInput, Field, TextArea, Empty, confirmAsk, toast, fmt, cx } from '../../components/ui'
import { SortableList } from '../../components/Sortable'
import { FoodPicker } from './FoodPicker'
import { KOSHER_LABEL, itemKosher } from './foodUtils'

export default function MenuEditor() {
  const { id = '' } = useParams()
  const { t } = useT()
  const nav = useNavigate()
  const [p, setP] = useState<MealPlan | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const latest = useRef<MealPlan | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => { db.mealPlans.get(id).then((x) => { setP(x ?? null); latest.current = x ?? null }) }, [id])
  useEffect(() => () => { if (timer.current && latest.current) { clearTimeout(timer.current); void db.mealPlans.put(latest.current) } }, [])
  if (!p) return <Empty>…</Empty>
  const up = (fn: (x: MealPlan) => MealPlan) => {
    const n = fn(structuredClone(latest.current ?? p)); setP(n); latest.current = n
    clearTimeout(timer.current); timer.current = setTimeout(() => void db.mealPlans.put(n), 350)
  }
  const tot = planTotals(p)
  const diff = (a?: number, b?: number) => (isNum(a) && isNum(b) ? a - b : undefined)
  return (
    <div>
      <PageHeader title={p.name || t('תפריט', 'Menu')} action={<Button size="sm" variant="ghost" onClick={() => { if (latest.current) void db.mealPlans.put(latest.current); nav('/fuel') }}>{t('סיום', 'Done')}</Button>} />
      <div className="px-4 space-y-3">
        <Card>
          <Field label={t('שם התפריט', 'Menu name')}><TextInput value={p.name} onChange={(v) => up((x) => ({ ...x, name: v }))} /></Field>
          <div className="grid grid-cols-4 gap-2 mt-3">
            {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (
              <Field key={k} label={{ kcal: t('קלוריות', 'kcal'), protein: t('חלבון', 'P'), carbs: t('פחמ׳', 'C'), fat: t('שומן', 'F') }[k]}><NumInput value={p[k]} onChange={(v) => up((x) => ({ ...x, [k]: v }))} /></Field>
            ))}
          </div>
          <div className="text-xs text-mute mt-2 num ltr text-start">{t('סכום הארוחות', 'Meals sum')}: {fmt(tot.kcal)} kcal · P {fmt(tot.protein)} · C {fmt(tot.carbs)} · F {fmt(tot.fat)}
            {isNum(diff(tot.kcal, p.kcal)) && <span className={cx('ms-2', Math.abs(diff(tot.kcal, p.kcal)!) > 50 ? 'text-warn' : 'text-ok')}>({diff(tot.kcal, p.kcal)! > 0 ? '+' : ''}{fmt(diff(tot.kcal, p.kcal))})</span>}</div>
          <Field label={t('הערות מהמאמן', 'Coach notes')} className="mt-3"><TextArea value={p.coachNotes} onChange={(v) => up((x) => ({ ...x, coachNotes: v }))} dir="auto" /></Field>
        </Card>
        <SortableList items={p.meals} onReorder={(meals) => up((x) => ({ ...x, meals }))} render={(m, h) => {
          const mt = planTotals({ ...p, meals: [m] }); const k = itemKosher(m.items)
          return (
            <Card className="!p-3 mb-3">
              <div className="flex items-center gap-2">
                {h}
                <input className="bg-transparent font-bold flex-1 min-w-0 outline-none" value={m.name} onChange={(e) => up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === m.id ? { ...y, name: e.target.value } : y)) }))} />
                <input type="time" className="field !w-28 !py-1.5 text-sm" value={m.time ?? ''} onChange={(e) => up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === m.id ? { ...y, time: e.target.value || undefined } : y)) }))} />
              </div>
              <div className="text-xs text-mute num ps-8 ltr text-start">{KOSHER_LABEL[k].icon} {fmt(mt.kcal)} kcal · P {fmt(mt.protein)} · C {fmt(mt.carbs)} · F {fmt(mt.fat)}</div>
              {m.items.map((i) => (
                <div key={i.id} className="flex items-center gap-2 text-sm py-1.5 border-t border-line mt-1">
                  <span className="flex-1" dir="auto">{i.name}</span>
                  <span className="num text-mute text-xs">{i.grams !== undefined ? `${i.grams}g` : i.servings !== undefined ? `×${i.servings}` : ''} · {fmt(i.kcal)}</span>
                  <button className="text-mute" onClick={() => up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === m.id ? { ...y, items: y.items.filter((z) => z.id !== i.id) } : y)) }))}>✕</button>
                </div>
              ))}
              <div className="flex gap-2 mt-2">
                <Button size="sm" variant="soft" onClick={() => setPick(m.id)}>+ {t('מזון', 'Food')}</Button>
                <Button size="sm" variant="ghost" onClick={() => up((x) => ({ ...x, meals: [...x.meals, { ...structuredClone(m), id: uid(), name: `${m.name} (2)`, items: m.items.map((i) => ({ ...i, id: uid() })) }] }))}>⧉ {t('שכפל', 'Duplicate')}</Button>
                <Button size="sm" variant="ghost" className="text-bad" onClick={async () => { if (await confirmAsk(t(`למחוק את "${m.name}"?`, `Delete "${m.name}"?`), t('מחק', 'Delete'))) up((x) => ({ ...x, meals: x.meals.filter((y) => y.id !== m.id) })) }}>{t('מחק', 'Delete')}</Button>
              </div>
            </Card>
          )
        }} />
        <Button className="w-full" onClick={() => up((x) => ({ ...x, meals: [...x.meals, newMeal(`${t('ארוחה', 'Meal')} ${x.meals.length + 1}`)] }))}>+ {t('ארוחה', 'Meal')}</Button>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={async () => { const c = { ...structuredClone(p), id: uid(), name: `${p.name} (copy)`, createdAt: Date.now(), importHash: undefined }; await db.mealPlans.add(c); toast(t('שוכפל', 'Duplicated')); nav(`/fuel/menu/${c.id}`) }}>{t('שכפל תפריט', 'Duplicate menu')}</Button>
          <Button variant="outline" className="flex-1" onClick={() => up((x) => ({ ...x, archived: !x.archived }))}>{p.archived ? t('הוצא מארכיון', 'Unarchive') : t('לארכיון', 'Archive')}</Button>
        </div>
        <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק את התפריט לצמיתות? יומן האכילה לא יימחק.', 'Delete menu? Food log stays.'), t('מחק', 'Delete'))) { clearTimeout(timer.current); latest.current = null; await db.mealPlans.delete(p.id); nav('/fuel') } }}>{t('מחק תפריט', 'Delete menu')}</Button>
      </div>
      <Sheet open={!!pick} onClose={() => setPick(null)} title={t('הוסף לארוחה', 'Add to meal')}>
        <FoodPicker onPick={(items) => { up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === pick ? { ...y, items: [...y.items, ...items] } : y)) })); setPick(null) }} />
      </Sheet>
    </div>
  )
}

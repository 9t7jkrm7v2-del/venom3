import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { db } from '../../db/db'
import type { MealPlan, PlanMeal, FoodItem } from '../../db/types'
import { useLiveQuery } from 'dexie-react-hooks'
import { todayKey } from '../../lib/dates'
import { rescaleItem } from '../../lib/swap'
import { SwapPanel } from './SwapPanel'
import { Icon } from '../../components/Icons'
import { newMeal, planTotals, completeMeal, uncompleteMeal, patchDay } from '../../db/nutrition'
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
  const [swap, setSwap] = useState<{ mealId: string; item: FoodItem } | null>(null)
  const [editItem, setEditItem] = useState<{ mealId: string; item: FoodItem } | null>(null)
  const today = todayKey()
  const day = useLiveQuery(() => db.days.get(today), [today])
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
  async function toggleEaten(m: PlanMeal, eaten: boolean) {
    if (!p) return
    if (latest.current) await db.mealPlans.put(latest.current)
    if (eaten) {
      if (await confirmAsk(t('לבטל את הסימון? הפריטים של הארוחה יימחקו מהיומן של היום.', 'Unmark? This meal is removed from today\'s log.'), t('בטל סימון', 'Unmark'), false)) await uncompleteMeal(today, m.id)
      return
    }
    if (day?.mealPlanId !== p.id) { await patchDay(today, { mealPlanId: p.id }); toast(t('התפריט הוגדר לתפריט של היום', 'Set as today\'s menu')) }
    await completeMeal(today, m)
  }
  const diff = (a?: number, b?: number) => (isNum(a) && isNum(b) ? a - b : undefined)
  return (
    <div>
      <PageHeader title={p.name || t('תפריט', 'Menu')} action={<Button size="sm" variant="ghost" onClick={() => { if (latest.current) void db.mealPlans.put(latest.current); nav('/fuel') }}>{t('סיום', 'Done')}</Button>} />
      <div className="px-4 space-y-3 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-4 lg:space-y-0 lg:items-start">
        <Card className="lg:col-start-2 lg:sticky lg:top-16">
          <Field label={t('שם התפריט', 'Menu name')}><TextInput value={p.name} onChange={(v) => up((x) => ({ ...x, name: v }))} /></Field>
          <div className="grid grid-cols-4 gap-2 mt-3">
            {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (
              <Field key={k} label={{ kcal: t('קלוריות', 'kcal'), protein: t('חלבון', 'P'), carbs: t('פחמ׳', 'C'), fat: t('שומן', 'F') }[k]}><NumInput value={p[k]} onChange={(v) => up((x) => ({ ...x, [k]: v }))} /></Field>
            ))}
          </div>
          <div className="text-xs text-mute mt-2 num ltr text-start rtl:text-right">{t('סכום הארוחות', 'Meals sum')}: {fmt(tot.kcal)} kcal · P {fmt(tot.protein)} · C {fmt(tot.carbs)} · F {fmt(tot.fat)}
            {isNum(diff(tot.kcal, p.kcal)) && <span className={cx('ms-2', Math.abs(diff(tot.kcal, p.kcal)!) > 50 ? 'text-warn' : 'text-ok')}>({diff(tot.kcal, p.kcal)! > 0 ? '+' : ''}{fmt(diff(tot.kcal, p.kcal))})</span>}</div>
          <Field label={t('הערות מהמאמן', 'Coach notes')} className="mt-3"><TextArea value={p.coachNotes} onChange={(v) => up((x) => ({ ...x, coachNotes: v }))} dir="auto" /></Field>
        </Card>
        <div className="space-y-3 lg:col-start-1 lg:row-start-1">
        <SortableList items={p.meals} onReorder={(meals) => up((x) => ({ ...x, meals }))} render={(m, h) => {
          const mt = planTotals({ ...p, meals: [m] }); const k = itemKosher(m.items)
          const eaten = !!day?.completedMeals?.includes(m.id)
          const upMeal = (fn: (y: PlanMeal) => PlanMeal) => up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === m.id ? fn(y) : y)) }))
          const upItem = (id: string, fn: (i: FoodItem) => FoodItem) => upMeal((y) => ({ ...y, items: y.items.map((z) => (z.id === id ? fn(z) : z)) }))
          return (
            <section className={cx('card !p-3 mb-3', eaten && 'border-venom/60')}>
              <div className="flex items-center gap-2">
                {h}
                <input aria-label={t('שם הארוחה', 'Meal name')} className="bg-transparent font-bold flex-1 min-w-0 outline-none focus:text-neon" value={m.name} onChange={(e) => upMeal((y) => ({ ...y, name: e.target.value }))} />
                <input aria-label={t('שעה', 'Time')} type="time" className="field !w-[6.5rem] !py-1.5 text-sm" value={m.time ?? ''} onChange={(e) => upMeal((y) => ({ ...y, time: e.target.value || undefined }))} />
                <button aria-label={t('אכלתי', 'Eaten')} onClick={() => toggleEaten(m, eaten)} className={cx('shrink-0 size-9 rounded-full grid place-items-center border-2 transition active:scale-90', eaten ? 'bg-venom border-venom text-white glow' : 'border-line text-mute')}><Icon name="check" className="size-4" /></button>
              </div>
              <div className="flex justify-between text-[11px] text-mute mt-1 ps-8"><span className="num ltr">{KOSHER_LABEL[k].icon} <b className="text-white">{fmt(mt.kcal)}</b> kcal · P {fmt(mt.protein)} · C {fmt(mt.carbs)} · F {fmt(mt.fat)}</span><span>{eaten ? t('אכלתי היום ✓', 'Eaten today ✓') : t('לא אכלתי', 'Not eaten')}</span></div>
              {m.items.map((i) => (
                <div key={i.id} className="border-t border-line mt-2 pt-2">
                  <div className="flex items-center gap-2">
                    <button className="flex-1 min-w-0 text-start" onClick={() => setEditItem({ mealId: m.id, item: i })}>
                      <div className="text-sm truncate" dir="auto">{i.name}{i.alternatives?.length ? <span className="text-[10px] text-neon ms-1">⇄{i.alternatives.length}</span> : null}</div>
                      <div className="text-[11px] text-mute num ltr text-start rtl:text-right">{fmt(i.kcal)} kcal · P {fmt(i.protein, 1)} · C {fmt(i.carbs, 1)} · F {fmt(i.fat, 1)}</div>
                    </button>
                    <NumInput aria-label={t('כמות', 'Amount')} className="!w-[4.5rem] !py-1.5 !px-1 text-center text-sm" value={i.grams ?? i.servings} onChange={(v) => v !== undefined && v > 0 && upItem(i.id, (z) => rescaleItem(z, z.grams !== undefined || z.servings === undefined ? { grams: v } : { servings: v }))} />
                    <span className="text-[10px] text-mute w-3">{i.grams !== undefined || i.servings === undefined ? 'g' : '×'}</span>
                  </div>
                  <div className="flex gap-1 mt-1">
                    <button className="text-xs px-2.5 py-1 rounded-full bg-venom/15 text-neon" onClick={() => setSwap({ mealId: m.id, item: i })}>⇄ {t('תחלופות', 'Swaps')}</button>
                    <button className="text-xs px-2.5 py-1 rounded-full text-mute" onClick={() => setEditItem({ mealId: m.id, item: i })}>✎ {t('ערכים', 'Values')}</button>
                    <button className="text-xs px-2.5 py-1 rounded-full text-mute ms-auto" onClick={() => upMeal((y) => ({ ...y, items: y.items.filter((z) => z.id !== i.id) }))}>✕ {t('הסר', 'Remove')}</button>
                  </div>
                </div>
              ))}
              <div className="flex gap-2 mt-3">
                <Button size="sm" onClick={() => setPick(m.id)}>+ {t('מזון', 'Food')}</Button>
                <Button size="sm" variant="ghost" onClick={() => up((x) => ({ ...x, meals: [...x.meals, { ...structuredClone(m), id: uid(), name: `${m.name} (2)`, items: m.items.map((i) => ({ ...i, id: uid() })) }] }))}>⧉ {t('שכפל', 'Duplicate')}</Button>
                <Button size="sm" variant="ghost" className="text-bad" onClick={async () => { if (await confirmAsk(t(`למחוק את "${m.name}"?`, `Delete "${m.name}"?`), t('מחק', 'Delete'))) up((x) => ({ ...x, meals: x.meals.filter((y) => y.id !== m.id) })) }}>{t('מחק', 'Delete')}</Button>
              </div>
            </section>
          )
        }} />
        <Button className="w-full" onClick={() => up((x) => ({ ...x, meals: [...x.meals, newMeal(`${t('ארוחה', 'Meal')} ${x.meals.length + 1}`)] }))}>+ {t('ארוחה', 'Meal')}</Button>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={async () => { const c = { ...structuredClone(p), id: uid(), name: `${p.name} (copy)`, createdAt: Date.now(), importHash: undefined }; await db.mealPlans.add(c); toast(t('שוכפל', 'Duplicated')); nav(`/fuel/menu/${c.id}`) }}>{t('שכפל תפריט', 'Duplicate menu')}</Button>
          <Button variant="outline" className="flex-1" onClick={() => up((x) => ({ ...x, archived: !x.archived }))}>{p.archived ? t('הוצא מארכיון', 'Unarchive') : t('לארכיון', 'Archive')}</Button>
        </div>
        <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק את התפריט לצמיתות? יומן האכילה לא יימחק.', 'Delete menu? Food log stays.'), t('מחק', 'Delete'))) { clearTimeout(timer.current); latest.current = null; await db.mealPlans.delete(p.id); nav('/fuel') } }}>{t('מחק תפריט', 'Delete menu')}</Button>
        </div>
      </div>
      <Sheet open={!!swap} onClose={() => setSwap(null)} title={t('תחלופות', 'Swaps')}>
        {swap && <SwapPanel item={swap.item}
          onReplace={(n) => { up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === swap.mealId ? { ...y, items: y.items.map((z) => (z.id === swap.item.id ? n : z)) } : y)) })); setSwap(null); toast(`⇄ ${n.name}`) }}
          onToggleSaved={(fid) => { const alts = swap.item.alternatives ?? []; const next = { ...swap.item, alternatives: alts.includes(fid) ? alts.filter((a) => a !== fid) : [...alts, fid] }; up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === swap.mealId ? { ...y, items: y.items.map((z) => (z.id === swap.item.id ? next : z)) } : y)) })); setSwap({ ...swap, item: next }) }} />}
      </Sheet>
      <Sheet open={!!editItem} onClose={() => setEditItem(null)} title={t('עריכת ערכים', 'Edit values')}>
        {editItem && <ItemValues item={editItem.item} onSave={(n) => { up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === editItem.mealId ? { ...y, items: y.items.map((z) => (z.id === n.id ? n : z)) } : y)) })); setEditItem(null) }} />}
      </Sheet>
      <Sheet open={!!pick} onClose={() => setPick(null)} title={t('הוסף לארוחה', 'Add to meal')}>
        <FoodPicker onPick={(items) => { up((x) => ({ ...x, meals: x.meals.map((y) => (y.id === pick ? { ...y, items: [...y.items, ...items] } : y)) })); setPick(null) }} />
      </Sheet>
    </div>
  )
}

/** Edit an item's amount and values by hand (e.g. from a label). */
function ItemValues({ item, onSave }: { item: FoodItem; onSave: (i: FoodItem) => void }) {
  const { t } = useT()
  const [x, setX] = useState<FoodItem>(item)
  const set = (k: 'kcal' | 'protein' | 'carbs' | 'fat', v?: number) => setX({ ...x, [k]: v })
  return (
    <div className="space-y-3">
      <Field label={t('שם', 'Name')}><TextInput value={x.name} onChange={(v) => setX({ ...x, name: v })} /></Field>
      <Field label={x.grams !== undefined || x.servings === undefined ? t('כמות (גרם) — משנה את הערכים באופן יחסי', 'Amount (g) — rescales values') : t('מנות', 'Servings')}>
        <NumInput value={x.grams ?? x.servings} onChange={(v) => v !== undefined && v > 0 && setX(rescaleItem(x, x.grams !== undefined || x.servings === undefined ? { grams: v } : { servings: v }))} />
      </Field>
      <div className="grid grid-cols-4 gap-2">
        {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => <Field key={k} label={{ kcal: 'kcal', protein: t('חלבון', 'P'), carbs: t('פחמ׳', 'C'), fat: t('שומן', 'F') }[k]}><NumInput value={x[k]} onChange={(v) => set(k, v)} /></Field>)}
      </div>
      <Button size="lg" className="w-full" disabled={!x.name.trim()} onClick={() => onSave(x)}>{t('שמור', 'Save')}</Button>
    </div>
  )
}

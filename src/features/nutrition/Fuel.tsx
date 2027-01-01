import { useIsTrainee } from '../../db/role'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { db } from '../../db/db'
import type { FoodItem, FoodLog, PlanMeal } from '../../db/types'
import { useSettings, saveSettings } from '../../db/settings'
import { addLog, completeMeal, uncompleteMeal, copyDay, patchDay, newMealPlan, newMeal, planTotals } from '../../db/nutrition'
import { todayKey, addDays, formatKey, timeHM, rangeKeys, weekdayOfKey } from '../../lib/dates'
import { totals, mean, isNum, dairyAllowedAt, round, type Macros } from '../../lib/calc'
import { useT } from '../../lib/i18n'
import { uid } from '../../lib/id'
import { compressImage } from '../../lib/image'
import { PageHeader, Card, Button, Sheet, Chip, NumInput, TextInput, Field, Bar, Ring, Empty, confirmAsk, toast, fmt, cx } from '../../components/ui'
import { Icon } from '../../components/Icons'
import { FoodPicker } from './FoodPicker'
import { SwapPanel } from './SwapPanel'
import { FoodsTab } from './FoodsTab'
import { SwapTab } from './SwapTab'
import { RecipesTab } from './RecipesTab'
import { KOSHER_LABEL } from './foodUtils'
import { BlobImage } from '../../components/BlobImage'

export default function Fuel() {
  const { t } = useT()
  const trainee = useIsTrainee()
  const [tab, setTab] = useState<'log' | 'menus' | 'foods' | 'swap' | 'recipes'>('log')
  const lib = tab === 'foods' || tab === 'swap' || tab === 'recipes'
  return (
    <div>
      <PageHeader title={t('תזונה', 'Nutrition')} />
      <div className="px-4 flex gap-2 overflow-x-auto pb-3">
        <Chip active={tab === 'log'} onClick={() => setTab('log')}>{t('היום', 'Today')}</Chip>
        {!trainee && <Chip active={tab === 'menus'} onClick={() => setTab('menus')}>{t('תפריטים', 'Menus')}</Chip>}
        <Chip active={lib} onClick={() => setTab('foods')}>{t('ספרייה', 'Library')}</Chip>
      </div>
      {lib && <div className="px-4 flex gap-2 pb-3 -mt-1">
        {([['foods', t('מזונות', 'Foods')], ['swap', t('מחשבון החלפות', 'Swap calculator')], ['recipes', t('מתכונים ויחסי בישול', 'Recipes')]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cx('text-xs px-3 py-1.5 rounded-full', tab === k ? 'bg-surface-2 text-white' : 'text-mute')}>{l}</button>))}
      </div>}
      <div className="px-4 space-y-3">
        {tab === 'log' && <FoodLogTab />}
        {tab === 'menus' && !trainee && <div className="space-y-3 desk-2"><MenusTab /></div>}
        {tab === 'foods' && <FoodsTab />}
        {tab === 'swap' && <div className="space-y-3 desk-2"><SwapTab /></div>}
        {tab === 'recipes' && <div className="space-y-3 desk-2"><RecipesTab /></div>}
      </div>
    </div>
  )
}

function MacroRow({ eaten, target }: { eaten: Macros; target: Macros }) {
  const { t } = useT()
  const rows = [['kcal', t('קלוריות', 'Calories'), 'bg-neon', 0], ['protein', t('חלבון', 'Protein'), 'bg-violet-400', 1], ['carbs', t('פחמימה', 'Carbs'), 'bg-sky-400', 1], ['fat', t('שומן', 'Fat'), 'bg-amber-400', 1]] as const
  return (
    <div className="space-y-2.5">
      {rows.map(([k, label, color, d]) => {
        const e = eaten[k], g = target[k]
        const left = isNum(g) ? g - (e ?? 0) : undefined
        return (
          <div key={k}>
            <div className="flex justify-between text-sm mb-1"><span>{label}</span>
              <span className="num ltr"><b>{fmt(e, d)}</b><span className="text-mute"> / {fmt(g, d)}</span>{isNum(left) && <span className={cx('ms-2 text-xs', left < 0 ? 'text-bad' : 'text-ok')}>{left < 0 ? '+' + fmt(-left, d) : fmt(left, d) + ' ' + t('נותר', 'left')}</span>}</span></div>
            <Bar value={e} max={g} color={color} />
          </div>
        )
      })}
    </div>
  )
}

/** No menu and no goals yet: say what happens next instead of showing empty targets. */
function GoalsStart({ hasMenus }: { hasMenus: boolean }) {
  const { t } = useT()
  const s = useSettings()
  const trainee = useIsTrainee()
  const [g, setG] = useState<{ kcal?: number; protein?: number; waterMl?: number; steps?: number }>({})
  if (trainee) return (
    <section className="card p-5 text-center space-y-2">
      <div className="text-3xl">🍽️</div>
      <div className="font-bold text-lg">{t('התפריט שלך בדרך', 'Your menu is on its way')}</div>
      <p className="text-sm text-silver">{t(`${s.cloud?.coachName ?? 'המאמן'} מגדיר לך תפריט ויעדים. ברגע שיישלח, הוא יופיע כאן עם כל הארוחות.`, 'Your coach sets your menu and targets. It appears here once sent.')}</p>
      <p className="text-xs text-mute">{t('בינתיים אפשר לרשום מה אכלת בכפתור "+" למטה.', 'Meanwhile you can log what you ate below.')}</p>
    </section>
  )
  return (
    <section className="card p-4 space-y-3">
      <div><div className="font-bold text-lg">{t('בוא נגדיר יעדים יומיים', 'Set your daily targets')}</div>
        <p className="text-xs text-mute">{hasMenus ? t('אפשר גם לבחור תפריט ליום בכרטיס למטה, והיעד יילקח ממנו.', 'Or pick a menu for the day below; its targets will be used.') : t('אפשר לשנות אחר כך בהגדרות. תפריט מלא בונים בלשונית "תפריטים".', 'Change later in Settings. Build full menus in the Menus tab.')}</p></div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('קלוריות', 'Calories')}><NumInput value={g.kcal} onChange={(v) => setG({ ...g, kcal: v })} decimals={false} /></Field>
        <Field label={t('חלבון (ג׳)', 'Protein (g)')}><NumInput value={g.protein} onChange={(v) => setG({ ...g, protein: v })} decimals={false} /></Field>
        <Field label={t('מים (מ״ל)', 'Water (ml)')}><NumInput value={g.waterMl} onChange={(v) => setG({ ...g, waterMl: v })} decimals={false} /></Field>
        <Field label={t('צעדים', 'Steps')}><NumInput value={g.steps} onChange={(v) => setG({ ...g, steps: v })} decimals={false} /></Field>
      </div>
      <Button className="w-full" disabled={!g.kcal} onClick={async () => { await saveSettings({ goals: { ...s.goals, ...g } }); toast(t('היעדים נשמרו ✓', 'Targets saved ✓')) }}>{t('שמור יעדים', 'Save targets')}</Button>
    </section>
  )
}

function FoodLogTab() {
  const { t, lang } = useT()
  const s = useSettings()
  const [date, setDate] = useState(todayKey())
  const [picker, setPicker] = useState<null | { mealId?: string; mealName: string }>(null)
  const [newMealName, setNewMealName] = useState('')
  const [editLog, setEditLog] = useState<FoodLog | null>(null)
  const [saveMealName, setSaveMealName] = useState<string | null>(null)
  const [openMeals, setOpenMeals] = useState<Record<string, boolean>>({})

  const d = useLiveQuery(async () => {
    const [day, logs, plans, photos] = await Promise.all([db.days.get(date), db.foodLogs.where('date').equals(date).sortBy('ts'), db.mealPlans.toArray(), db.photos.where('date').equals(date).filter((p) => p.category === 'meal').toArray()])
    const menu = plans.find((p) => p.id === day?.mealPlanId)
    const from = addDays(date, -29)
    const monthLogs = await db.foodLogs.where('date').between(from, date, true, true).toArray()
    return { day, logs, plans, menu, photos, monthLogs }
  }, [date])
  if (!d) return null
  const { day, logs, plans, menu, photos, monthLogs } = d
  const eaten = totals(logs.map((l) => l.item))
  const target: Macros = { kcal: menu?.kcal ?? s.goals.kcal, protein: menu?.protein ?? s.goals.protein, carbs: menu?.carbs ?? s.goals.carbs, fat: menu?.fat ?? s.goals.fat }
  const planMeals: PlanMeal[] = menu?.meals ?? []
  const extraMealNames = [...new Set(logs.filter((l) => !l.mealId || !planMeals.some((m) => m.id === l.mealId)).map((l) => l.mealName))]
  const dairyAt = day?.lastMeatTs ? dairyAllowedAt(day.lastMeatTs, s.meatDairyWaitH) : undefined
  const warnDairy = dairyAt && dairyAt > Date.now() ? t(`אכלת בשרי — חלבי מותר מ-${timeHM(dairyAt)}`, `Meat eaten — dairy from ${timeHM(dairyAt)}`) : undefined
  // averages (only days that have logs; empty days are not zeros)
  const avg = (days: number) => {
    const keys = rangeKeys(addDays(date, -(days - 1)), date)
    const per = keys.map((k) => monthLogs.filter((l) => l.date === k)).filter((l) => l.length).map((l) => totals(l.map((x) => x.item)))
    return { n: per.length, kcal: mean(per.map((p) => p.kcal)), protein: mean(per.map((p) => p.protein)), carbs: mean(per.map((p) => p.carbs)), fat: mean(per.map((p) => p.fat)) }
  }
  const w = avg(7), m = avg(30)

  const add = async (mealName: string, mealId: string | undefined, items: FoodItem[], offPlan: boolean) => {
    for (const it of items) await addLog(date, { mealName, mealId, item: it, offPlan })
    toast(t('נוסף', 'Added'))
  }
  const addPhoto = async (file: File) => {
    const blob = await compressImage(file)
    await db.photos.add({ id: uid(), date, category: 'meal', blob, ts: Date.now() })
  }

  const MealBlock = ({ meal, name }: { meal?: PlanMeal; name: string }) => {
    const ml = logs.filter((l) => (meal ? l.mealId === meal.id : l.mealName === name && (!l.mealId || !planMeals.some((pm) => pm.id === l.mealId))))
    const done = !!meal && !!day?.completedMeals?.includes(meal.id)
    const mt = totals(ml.map((l) => l.item)), pt = meal ? totals(meal.items) : undefined
    const key = meal?.id ?? `x:${name}`
    const isOpen = openMeals[key] ?? (!done && !!meal && meal.id === nextMealId)
    const used = new Set<string>()
    const rows = (meal?.items ?? []).map((pi) => {
      const l = ml.find((x) => !used.has(x.id) && !x.offPlan && ((pi.foodId && x.item.foodId === pi.foodId) || x.item.name === pi.name))
      if (l) used.add(l.id)
      return { pi, l }
    })
    const extras = ml.filter((l) => !used.has(l.id))
    return (
      <section className={cx('card overflow-hidden', done && 'border-venom/60')}>
        <div className="flex items-center gap-3 p-3.5">
          {meal ? (
            <button aria-label={done ? t('בטל סימון', 'Unmark') : 'Mark as Completed'} onClick={async () => {
              if (!done) { await completeMeal(date, meal); toast('✓ ' + name) }
              else if (await confirmAsk(t('לבטל סימון? הפריטים שנרשמו לארוחה יימחקו מהיומן.', 'Unmark? Logged items for this meal are removed.'), t('בטל', 'Unmark'))) await uncompleteMeal(date, meal.id)
            }} className={cx('size-10 shrink-0 rounded-full grid place-items-center border-2 transition active:scale-90', done ? 'bg-venom border-venom text-white glow' : 'border-line text-mute')}>
              <Icon name="check" className="size-5" />
            </button>
          ) : <span className="size-10 shrink-0 rounded-full grid place-items-center bg-surface-2 text-mute"><Icon name="plus" className="size-4" /></span>}
          <button className="flex-1 min-w-0 text-start" onClick={() => setOpenMeals((o) => ({ ...o, [key]: !isOpen }))}>
            <div className="font-bold truncate">{name}{meal?.time && <span className="text-xs text-mute ms-2 num">{meal.time}</span>}</div>
            <div className="text-xs text-mute num ltr text-start rtl:text-right truncate">{ml.length ? `${fmt(mt.kcal)}` : '—'}{pt && ` / ${fmt(pt.kcal)}`} kcal · P {fmt(ml.length ? mt.protein : pt?.protein)} · C {fmt(ml.length ? mt.carbs : pt?.carbs)} · F {fmt(ml.length ? mt.fat : pt?.fat)}</div>
          </button>
          <button onClick={() => setOpenMeals((o) => ({ ...o, [key]: !isOpen }))} aria-label="toggle"><Icon name="chevron" className={cx('size-5 text-mute transition', isOpen ? 'rotate-90' : 'rtl:rotate-180')} /></button>
        </div>
        {isOpen && (
          <div className="px-3.5 pb-3.5">
            {rows.length > 0 && <div className="grid grid-cols-[1fr_3.6rem_3.6rem] gap-2 text-[10px] text-mute pb-1"><span /><span className="text-center">{t('מתוכנן', 'Plan')}</span><span className="text-center">{t('בפועל', 'Actual')}</span></div>}
            {rows.map(({ pi, l }) => (
              <button key={pi.id} disabled={!l} onClick={() => l && setEditLog(l)} className="w-full grid grid-cols-[1fr_3.6rem_3.6rem] gap-2 items-center text-sm py-2 border-t border-line text-start">
                <span className="min-w-0" dir="auto"><span className="block truncate">{pi.kosher && pi.kosher !== 'parve' && KOSHER_LABEL[pi.kosher].icon} {pi.name}</span>{cookTag(pi, lang === 'he') && <span className="block text-[10px] text-mute">{cookTag(pi, lang === 'he')}</span>}</span>
                <span className="text-center num text-mute text-xs">{amt(pi)}</span>
                <span className={cx('text-center num text-xs rounded-lg py-1', l ? 'bg-surface-2 text-white' : 'text-mute')}>{l ? amt(l.item) : '—'}</span>
              </button>
            ))}
            {extras.map((l) => (
              <button key={l.id} onClick={() => setEditLog(l)} className="w-full flex justify-between text-sm py-2 border-t border-line text-start">
                <span dir="auto">{l.item.kosher && l.item.kosher !== 'parve' && KOSHER_LABEL[l.item.kosher].icon} {l.item.name}{l.offPlan && <span className="text-[10px] text-warn ms-1">{t('מחוץ לתפריט', 'off-plan')}</span>}</span>
                <span className="num text-mute text-xs shrink-0">{amt(l.item)} · {fmt(l.item.kcal)} kcal</span>
              </button>
            ))}
            {done && rows.length > 0 && <p className="text-[10px] text-mute pt-1">{t('לחיצה על פריט משנה את הכמות שנאכלה בפועל.', 'Tap an item to change the actual amount.')}</p>}
            <div className="flex gap-2 mt-2 flex-wrap">
              <Button size="sm" variant="soft" onClick={() => setPicker({ mealId: meal?.id, mealName: name })}>+ {t('מזון', 'Food')}</Button>
              {ml.length > 0 && <Button size="sm" variant="ghost" onClick={() => setSaveMealName(name)}>☆ {t('שמור כמועדפת', 'Save as favorite')}</Button>}
              {ml.length > 0 && <Button size="sm" variant="ghost" onClick={async () => { for (const l of ml) await addLog(date, { mealName: `${name} +`, item: l.item, offPlan: true }); toast(t('שוכפל', 'Duplicated')) }}>⧉ {t('שכפל', 'Duplicate')}</Button>}
            </div>
          </div>
        )}
      </section>
    )
  }
  const nextMealId = planMeals.find((m) => !day?.completedMeals?.includes(m.id))?.id
  const doneCount = planMeals.filter((m) => day?.completedMeals?.includes(m.id)).length

  return (<>
    <div className="flex items-center justify-between">
      <Button size="sm" variant="ghost" onClick={() => setDate(addDays(date, -1))}>{lang === 'he' ? '→' : '←'}</Button>
      <div className="text-center"><div className="font-bold">{formatKey(date, lang)}</div>{date !== todayKey() && <button className="text-xs text-neon" onClick={() => setDate(todayKey())}>{t('להיום', 'Today')}</button>}
        {weekdayOfKey(date) === 6 && <div className="text-[10px] text-mute">{t('שבת — הזנה בדיעבד', 'Shabbat — logged afterwards')}</div>}</div>
      <Button size="sm" variant="ghost" disabled={date >= todayKey()} onClick={() => setDate(addDays(date, 1))}>{lang === 'he' ? '←' : '→'}</Button>
    </div>
    <div className="space-y-3 lg:grid lg:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-[auto_1fr] lg:gap-4 lg:space-y-0 lg:items-start">
    <div className="space-y-3 lg:space-y-4 lg:col-start-2 lg:row-start-1">
    {!menu && !isNum(s.goals.kcal) ? <GoalsStart hasMenus={plans.some((p) => !p.archived)} /> : <section className="card p-4">
      <div className="flex items-center gap-4">
        <Ring value={eaten.kcal} max={target.kcal} size={96} stroke={9}>
          <div><div className="font-black num leading-none text-lg">{fmt(eaten.kcal)}</div><div className="text-[10px] text-mute num">/ {fmt(target.kcal)} kcal</div></div>
        </Ring>
        <div className="flex-1 space-y-2">
          {([['protein', 'Protein', 'bg-violet-400'], ['carbs', 'Carbs', 'bg-sky-400'], ['fat', 'Fat', 'bg-amber-400']] as const).map(([k, l, c]) => (
            <div key={k}><div className="flex justify-between text-xs mb-1"><span>{l}</span><span className="num text-mute ltr">{fmt(eaten[k])}/{fmt(target[k])}g</span></div><Bar value={eaten[k]} max={target[k]} color={c} /></div>
          ))}
        </div>
      </div>
      <TargetPlanEaten target={target} planned={menu ? planTotals(menu) : undefined} eaten={eaten}
        targetFrom={menu && isNum(menu.kcal) ? t('היעד נקבע בתפריט. "בתפריט" = סך המזונות בארוחות. "נאכל" = מה שסימנת בפועל.', 'Target set in the menu. Menu = sum of the meals. Eaten = what you logged.') : t('היעד מהמטרות שבפרופיל. "נאכל" = מה שסימנת בפועל.', 'Target from your profile goals. Eaten = what you logged.')} />
      <div className="flex justify-between items-center mt-3 text-xs text-mute">
        <span>{menu ? menu.name : t('ללא תפריט — יעדים כלליים', 'No menu — general goals')}</span>
        {planMeals.length > 0 && <span className="num">{doneCount}/{planMeals.length} {t('ארוחות', 'meals')}</span>}
      </div>
      {warnDairy && <div className="text-xs text-warn mt-2">🥩 {warnDairy}</div>}
    </section>}
    {menu?.coachNotes && <Card title={t('הערות מאמן', 'Coach notes')}><p className="text-sm whitespace-pre-wrap" dir="auto">{menu.coachNotes}</p></Card>}

    </div>
    {planMeals.length + extraMealNames.length > 0 && <div className="space-y-3 lg:col-start-1 lg:row-start-1 lg:row-span-2">
    {planMeals.map((pm) => <MealBlock key={pm.id} meal={pm} name={pm.name} />)}
    {extraMealNames.map((n) => <MealBlock key={n} name={n} />)}
    </div>}

    <div className={cx('space-y-3 lg:space-y-4', planMeals.length + extraMealNames.length ? 'lg:col-start-2 lg:row-start-2' : 'lg:col-start-1 lg:row-start-1')}>
    <Card>
      <div className="flex gap-2 items-center mb-3">
        <span className="text-xs text-mute shrink-0">{t('תפריט ליום:', 'Menu for day:')}</span>
        <select className="field !py-2 text-sm" value={day?.mealPlanId ?? ''} onChange={(e) => patchDay(date, { mealPlanId: e.target.value || undefined })}>
          <option value="">{t('— ללא תפריט (יעדים כלליים) —', '— none (general goals) —')}</option>
          {plans.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      <div className="flex gap-2"><TextInput value={newMealName} onChange={setNewMealName} placeholder={t('מזון מחוץ לתפריט — שם ארוחה (למשל: נשנוש)', 'Off-menu food — meal name (e.g. snack)')} />
        <Button disabled={!newMealName.trim()} onClick={() => { setPicker({ mealName: newMealName.trim() }); setNewMealName('') }}>+</Button></div>
      <div className="flex flex-wrap gap-2 mt-3">
        <Button size="sm" variant="outline" onClick={async () => { if (logs.length && !(await confirmAsk(t('להוסיף את כל מה שנאכל אתמול ליום הזה?', 'Copy all of yesterday into this day?'), t('העתק', 'Copy'), false))) return; const n = await copyDay(addDays(date, -1), date); toast(`${n} ${t('פריטים הועתקו', 'items copied')}`) }}>{t('העתק יום קודם', 'Copy previous day')}</Button>
        <label className="px-3 py-1.5 text-sm rounded-lg border border-line text-silver cursor-pointer">📷 {t('תמונת ארוחה', 'Meal photo')}<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && addPhoto(e.target.files[0])} /></label>
      </div>
      {photos.length > 0 && <div className="flex gap-2 mt-3 overflow-x-auto">{photos.map((p) => <BlobImage key={p.id} blob={p.blob} className="h-20 w-20 object-cover rounded-xl shrink-0" />)}</div>}
    </Card>

    <Card title={t('פירוט וממוצעים', 'Details & averages')}>
      <MacroRow eaten={eaten} target={target} />
      {(isNum(eaten.fiber) || isNum(eaten.sodium)) && <div className="text-xs text-mute mt-2 num">{t('סיבים', 'Fiber')} {fmt(eaten.fiber, 1)}g · {t('נתרן', 'Sodium')} {fmt(eaten.sodium)}mg</div>}
      <div className="h-3" />
      <table className="w-full text-sm num"><thead className="text-xs text-mute"><tr><th className="text-start" /><th>kcal</th><th>P</th><th>C</th><th>F</th></tr></thead>
        <tbody>{[[t('7 ימים', '7 days'), w], [t('30 יום', '30 days'), m]].map(([l, a]) => { const x = a as ReturnType<typeof avg>; return (
          <tr key={l as string} className="border-t border-line"><td className="py-1.5">{l as string} <span className="text-[10px] text-mute">({x.n} {t('ימים מתועדים', 'logged days')})</span></td><td className="text-center">{fmt(x.kcal)}</td><td className="text-center">{fmt(x.protein)}</td><td className="text-center">{fmt(x.carbs)}</td><td className="text-center">{fmt(x.fat)}</td></tr>) })}</tbody></table>
      <p className="text-[10px] text-mute mt-2">{t('ימים בלי רישום לא נספרים כאפס.', 'Days without logs are not counted as zero.')}</p>
    </Card>
    </div>
    </div>

    <Sheet open={!!picker} onClose={() => setPicker(null)} title={picker?.mealName}>
      {picker && <FoodPicker warnDairy={warnDairy} onPick={async (items) => {
        await add(picker.mealName, picker.mealId, items, true)
        setPicker(null)
      }} />}
    </Sheet>
    <Sheet open={!!editLog} onClose={() => setEditLog(null)} title={editLog?.item.name}>
      {editLog && <EditLogItem log={editLog} onDone={() => setEditLog(null)} />}
    </Sheet>
    <Sheet open={saveMealName !== null} onClose={() => setSaveMealName(null)} title={t('שמירת ארוחה מועדפת', 'Save favorite meal')}>
      {saveMealName !== null && <SaveMeal date={date} mealName={saveMealName} logs={logs} onDone={() => setSaveMealName(null)} />}
    </Sheet>
  </>)
}

function SaveMeal({ mealName, logs, onDone }: { date: string; mealName: string; logs: FoodLog[]; onDone: () => void }) {
  const { t } = useT()
  const [name, setName] = useState(mealName)
  const items = logs.filter((l) => l.mealName === mealName).map((l) => ({ ...l.item, id: uid() }))
  return (<>
    <TextInput value={name} onChange={setName} />
    <Button className="w-full mt-3" onClick={async () => { await db.savedMeals.add({ id: uid(), name, items, createdAt: Date.now() }); toast(t('נשמר', 'Saved')); onDone() }}>{t('שמור', 'Save')}</Button>
  </>)
}

/** Change eaten amount in real time; macros rescale proportionally from the logged item. */
function EditLogItem({ log, onDone }: { log: FoodLog; onDone: () => void }) {
  const { t } = useT()
  const [g, setG] = useState<number | undefined>(log.item.grams)
  const [time, setTime] = useState(log.time ?? '')
  const [swapOpen, setSwapOpen] = useState(false)
  const { lang } = useT()
  const food = useLiveQuery(() => (log.item.foodId ? db.foods.get(log.item.foodId) : undefined), [log.item.foodId])
  const base = log.item
  if (swapOpen) return <SwapPanel item={log.item} onReplace={async (n) => { await db.foodLogs.update(log.id, { item: n }); toast(`⇄ ${n.name}`); onDone() }} />
  const factor = isNum(base.grams) && base.grams > 0 && isNum(g) ? g / base.grams : 1
  const sc = (v?: number) => (isNum(v) ? round(v * factor, 1) : undefined)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-mute">{t('גרמים', 'Grams')}<NumInput value={g} onChange={setG} disabled={!isNum(base.grams)} /></label>
        <label className="text-xs text-mute">{t('שעה', 'Time')}<input type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      </div>
      <div className="text-sm num ltr text-center bg-surface-2 rounded-xl p-2">{fmt(sc(base.kcal))} kcal · P {fmt(sc(base.protein), 1)} · C {fmt(sc(base.carbs), 1)} · F {fmt(sc(base.fat), 1)}</div>
      <div className="text-[11px] text-mute text-center">{[cookTag(base, lang === 'he') && `${t('משקל', 'Weight')}: ${cookTag(base, lang === 'he')}`, sourceText(food, lang === 'he')].filter(Boolean).join(' · ')}</div>
      <Button className="w-full" onClick={async () => { await db.foodLogs.update(log.id, { time: time || undefined, item: { ...base, grams: g, kcal: sc(base.kcal), protein: sc(base.protein), carbs: sc(base.carbs), fat: sc(base.fat), fiber: sc(base.fiber), sodium: sc(base.sodium) } }); onDone() }}>{t('עדכן', 'Update')}</Button>
      <Button variant="soft" className="w-full" onClick={() => setSwapOpen(true)}>⇄ {t('תחלופות — אכלתי משהו אחר', 'Swaps — ate something else')}</Button>
      <Button variant="danger" className="w-full" onClick={async () => { await db.foodLogs.delete(log.id); onDone() }}>{t('הסר מהיומן', 'Remove')}</Button>
    </div>
  )
}

function MenusTab() {
  const { t } = useT()
  const nav = useNavigate()
  const plans = useLiveQuery(() => db.mealPlans.toArray(), []) ?? []
  const [wiz, setWiz] = useState<{ name: string; meals: number; type: keyof typeof TYPES } | null>(null)
  const TYPES = { training: t('יום אימון', 'Training day'), rest: t('יום מנוחה', 'Rest day'), legs: t('יום רגליים', 'Leg day'), highcarb: t('פחמימות גבוה', 'High carb'), lowcarb: t('פחמימות נמוך', 'Low carb'), custom: t('מותאם אישית', 'Custom'), shabbat: t('שבת', 'Shabbat') }
  return (<>
    <Button size="xl" className="w-full desk-full lg:w-auto lg:justify-self-start" onClick={() => setWiz({ name: '', meals: 5, type: 'custom' })}>+ {t('יצירת תפריט', 'Create menu')}</Button>
    <Sheet open={!!wiz} onClose={() => setWiz(null)} title={t('יצירת תפריט', 'Create menu')}>
      {wiz && <div className="space-y-4">
        <Field label={t('שם התפריט', 'Menu name')}><TextInput value={wiz.name} onChange={(v) => setWiz({ ...wiz, name: v })} placeholder={t('למשל: יום אימון', 'e.g. Training day')} /></Field>
        <div>
          <div className="text-xs text-mute mb-2">{t('כמה ארוחות?', 'How many meals?')}</div>
          <div className="grid grid-cols-4 gap-2">{[2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
            <button key={n} onClick={() => setWiz({ ...wiz, meals: n })} className={cx('h-14 rounded-2xl text-xl font-black num transition', wiz.meals === n ? 'bg-venom text-white glow' : 'bg-surface-2 text-silver')}>{n}</button>))}</div>
        </div>
        <Field label={t('סוג יום (לא חובה)', 'Day type (optional)')}>
          <select className="field" value={wiz.type} onChange={(e) => setWiz({ ...wiz, type: e.target.value as keyof typeof TYPES })}>
            {(Object.keys(TYPES) as (keyof typeof TYPES)[]).map((k) => <option key={k} value={k}>{TYPES[k]}</option>)}
          </select>
        </Field>
        <Button size="lg" className="w-full" onClick={async () => {
          const p = newMealPlan(wiz.name.trim() || TYPES[wiz.type], wiz.type)
          p.meals = Array.from({ length: wiz.meals }, (_, i) => newMeal(`${t('ארוחה', 'Meal')} ${i + 1}`))
          await db.mealPlans.add(p); setWiz(null); nav(`/fuel/menu/${p.id}`)
        }}>{t('אישור — בנה', 'Confirm — build')} {wiz.meals} {t('ארוחות', 'meals')}</Button>
      </div>}
    </Sheet>
    {!plans.length && <Empty>{t('אין תפריטים. צור תפריט לפי סוג יום, או ייבא קובץ דרך כלים ← ייבוא.', 'No menus yet. Create one or import.')}</Empty>}
    {plans.map((p) => { const tot = planTotals(p); return (
      <Card key={p.id} onClick={() => nav(`/fuel/menu/${p.id}`)} className={cx(p.archived && 'opacity-50')}>
        <div className="flex justify-between"><div className="font-bold">{p.name}</div><span className="text-xs text-mute">{TYPES[p.type]}</span></div>
        <div className="text-xs text-mute num mt-1 ltr text-start">{t('יעד', 'Target')}: {fmt(p.kcal)} kcal · P {fmt(p.protein)} · C {fmt(p.carbs)} · F {fmt(p.fat)}</div>
        <div className="text-xs text-mute num ltr text-start rtl:text-right">{t('בפועל בתפריט', 'Menu sum')}: {fmt(tot.kcal)} kcal · P {fmt(tot.protein)} · C {fmt(tot.carbs)} · F {fmt(tot.fat)} · {p.meals.length} {t('ארוחות', 'meals')}</div>
      </Card>) })}
  </>)
}

const amt = (i: FoodItem) => (i.grams !== undefined ? `${fmt(i.grams)}g` : i.servings !== undefined ? `×${fmt(i.servings, 2)}` : '—')
/** dry / cooked marker shown next to the grams, so "80g rice" is never ambiguous */
const cookTag = (i: FoodItem, he: boolean) => (i.cookState === 'raw' ? (he ? 'יבש/לא מבושל' : 'raw/dry') : i.cookState === 'cooked' ? (he ? 'מבושל' : 'cooked') : '')

/** Target (from the menu or goals) vs what the menu's meals add up to vs what was actually eaten. */
function TargetPlanEaten({ target, planned, eaten, targetFrom }: { target: Macros; planned?: Macros; eaten: Macros; targetFrom: string }) {
  const { t } = useT()
  const rows = [['kcal', t('קלוריות', 'Calories'), 0], ['protein', t('חלבון (ג׳)', 'Protein (g)'), 0], ['carbs', t('פחמימה (ג׳)', 'Carbs (g)'), 0], ['fat', t('שומן (ג׳)', 'Fat (g)'), 0]] as const
  const gap = planned && isNum(target.kcal) && isNum(planned.kcal) && target.kcal > 0 ? planned.kcal - target.kcal : undefined
  return (
    <div className="mt-3 rounded-xl bg-surface-2/60 p-2.5">
      <div className={cx('grid gap-1 text-[11px] text-mute pb-1 border-b border-line', planned ? 'grid-cols-[1fr_4rem_4rem_4rem]' : 'grid-cols-[1fr_4rem_4rem]')}>
        <span /><span className="text-center">{t('יעד', 'Target')}</span>{planned && <span className="text-center">{t('בתפריט', 'Menu')}</span>}<span className="text-center">{t('נאכל', 'Eaten')}</span>
      </div>
      {rows.map(([k, l, d]) => (
        <div key={k} className={cx('grid gap-1 text-sm py-1 num', planned ? 'grid-cols-[1fr_4rem_4rem_4rem]' : 'grid-cols-[1fr_4rem_4rem]')}>
          <span className="text-silver">{l}</span><span className="text-center">{fmt(target[k], d)}</span>{planned && <span className="text-center text-silver">{fmt(planned[k], d)}</span>}<b className="text-center">{fmt(eaten[k], d)}</b>
        </div>))}
      <p className="text-[10px] text-mute mt-1">{targetFrom}</p>
      {isNum(gap) && Math.abs(gap) > Math.max(30, (target.kcal ?? 0) * 0.02) && <p className="text-[11px] text-warn mt-1">{t(`סך הארוחות בתפריט ${gap > 0 ? 'גבוה' : 'נמוך'} מהיעד ב-${fmt(Math.abs(gap))} קלוריות. היעד הוא מה שהמאמן קבע; הערכים של המזונות הם הערכה.`, `The menu's meals add up to ${fmt(Math.abs(gap))} kcal ${gap > 0 ? 'above' : 'below'} the target.`)}</p>}
    </div>
  )
}
const SOURCE_HE: Record<string, string> = { label: 'תווית המוצר', manual: 'הוזן ידנית' }
function sourceText(f: { source?: string; unverified?: boolean } | undefined, he: boolean): string {
  if (!f) return he ? 'הערך הגיע מהתפריט או הוזן ידנית' : 'From the menu or entered by hand'
  const src = f.source?.includes('Tzameret') || f.source?.includes('צמרת') ? (he ? 'מאגר צמרת, משרד הבריאות' : 'Tzameret (Ministry of Health)') : f.source?.startsWith('VENOM') ? (he ? 'מאגר VENOM' : 'VENOM library') : f.source ? (he ? SOURCE_HE[f.source] ?? f.source : f.source) : (he ? 'הוזן ידנית' : 'manual')
  return `${he ? 'מקור הערכים' : 'Source'}: ${src}${f.unverified ? (he ? ' · הערכה כללית, לא נבדק מול תווית' : ' · generic estimate') : ''}`
}

import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Food, FoodItem } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { foodItemFrom, scaleFood } from '../../lib/calc'
import { Button, Chip, NumInput, TextInput, Field, Select, fmt, cx } from '../../components/ui'
import { FoodForm, emptyFood } from './FoodForm'
import { recipeAsFood, KOSHER_LABEL } from './foodUtils'
import { BarcodeScan } from './BarcodeScan'

/** Pick a food (personal DB / recipe / saved meal / quick manual) and amount → FoodItem(s). */
export function FoodPicker({ onPick, warnDairy }: { onPick: (items: FoodItem[]) => void; warnDairy?: string }) {
  const { t, lang } = useT()
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<'foods' | 'recipes' | 'meals' | 'quick' | 'new'>('foods')
  const [sel, setSel] = useState<Food | null>(null)
  const [grams, setGrams] = useState<number | undefined>()
  const [servings, setServings] = useState<number | undefined>()
  const [quick, setQuick] = useState<FoodItem>({ id: uid(), name: '' })
  const foods = useLiveQuery(() => db.foods.toArray(), []) ?? []
  const recipes = useLiveQuery(() => db.recipes.toArray(), []) ?? []
  const meals = useLiveQuery(() => db.savedMeals.toArray(), []) ?? []
  const [cat, setCat] = useState('')
  const [kos, setKos] = useState('')
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    // ranking: name starts with the search → a word starts with it → contains it; favorites first, shorter names first
    const rank = (f: Food) => { const n = f.name.toLowerCase(); return !s ? 0 : n.startsWith(s) ? 0 : n.split(/[\s,]+/).some((w) => w.startsWith(s)) ? 1 : 2 }
    return foods.filter((f) => !f.excluded && (!cat || f.category === cat) && (!kos || f.kosher === kos) && (!s || f.name.toLowerCase().includes(s) || f.nameEn?.toLowerCase().includes(s) || f.brand?.toLowerCase().includes(s) || f.barcode === s))
      .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || rank(a) - rank(b) || a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, 80)
  }, [foods, q, cat, kos])

  if (sel) {
    const amount = sel.basis === 'perServing' && servings !== undefined ? { servings } : grams !== undefined ? { grams } : { servings }
    const m = scaleFood(sel, amount)
    return (
      <div className="space-y-3">
        <div className="font-bold text-lg" dir="auto">{sel.name} <span className="text-xs">{KOSHER_LABEL[sel.kosher].icon}</span></div>
        <div className="text-xs text-mute">{sel.basis === 'per100' ? t('ערכים ל-100 ג׳', 'per 100 g') : `${t('ערכים למנה', 'per serving')}${sel.servingG ? ` (${sel.servingG}g)` : ''}`} · {sel.cookState === 'raw' ? t('משקל לפני בישול', 'raw weight') : sel.cookState === 'cooked' ? t('משקל אחרי בישול', 'cooked weight') : ''}</div>
        {sel.source && !sel.unverified && sel.source !== 'manual' && <div className="text-[11px] text-mute">ⓘ {t('מקור', 'Source')}: {sel.source}{sel.servingName && sel.servingG ? ` · ${sel.servingName} = ${sel.servingG}g` : ''}</div>}
        {sel.unverified && <div className="text-[11px] text-mute">ⓘ {t('ערך משוער מהמאגר הכללי. למוצר ספציפי עדיף לפי התווית.', 'Generic estimate. Use the label for a specific product.')}</div>}
        {sel.kosher === 'verify' && <div className="text-[11px] text-warn">❔ {t('כשרות לא ידועה — לבדוק את המוצר.', 'Kosher status unknown — check the product.')}</div>}
        {sel.kosher === 'dairy' && warnDairy && <div className="text-xs text-warn">⚠ {warnDairy}</div>}
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('גרמים', 'Grams')}><NumInput value={grams} onChange={(v) => { setGrams(v); setServings(undefined) }} autoFocus /></Field>
          <Field label={sel.servingName || t('מנות/יחידות', 'Servings')}><NumInput value={servings} onChange={(v) => { setServings(v); setGrams(undefined) }} disabled={sel.basis === 'per100' && !sel.servingG} /></Field>
        </div>
        <div className="grid grid-cols-4 gap-2 text-center text-sm bg-surface-2 rounded-xl p-3 num">
          <div><div className="font-bold">{fmt(m.kcal)}</div><div className="text-[10px] text-mute">kcal</div></div>
          <div><div className="font-bold">{fmt(m.protein, 1)}</div><div className="text-[10px] text-mute">P</div></div>
          <div><div className="font-bold">{fmt(m.carbs, 1)}</div><div className="text-[10px] text-mute">C</div></div>
          <div><div className="font-bold">{fmt(m.fat, 1)}</div><div className="text-[10px] text-mute">F</div></div>
        </div>
        <div className="flex gap-2">
          <Button className="flex-1" disabled={grams === undefined && servings === undefined} onClick={() => onPick([foodItemFrom(sel, amount, uid())])}>{t('הוסף', 'Add')}</Button>
          <Button variant="outline" onClick={() => setSel(null)}>{t('חזרה', 'Back')}</Button>
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {([['foods', t('מאגר שלי', 'My foods')], ['recipes', t('מתכונים', 'Recipes')], ['meals', t('ארוחות שמורות', 'Saved meals')], ['quick', t('הזנה מהירה', 'Quick add')], ['new', t('+ מזון חדש', '+ New food')]] as const).map(([k, l]) => <Chip key={k} active={tab === k} onClick={() => setTab(k)}>{l}</Chip>)}
      </div>
      {tab === 'foods' && (<>
        <div className="flex gap-2"><TextInput value={q} onChange={setQ} placeholder={t('חיפוש לפי שם / מותג / ברקוד', 'Search name / brand / barcode')} autoFocus />
          <BarcodeScan onCode={(c) => setQ(c)} /></div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {([['', t('הכול', 'All')], ['protein', t('חלבון', 'Protein')], ['carbohydrate', t('פחמימה', 'Carbs')], ['fat', t('שומן', 'Fat')], ['mixed', t('מעורב', 'Mixed')]] as const).map(([k, l]) => <Chip key={'c' + k} active={cat === k} onClick={() => setCat(k)}>{l}</Chip>)}
          <span className="w-px bg-line shrink-0" />
          {(['meat', 'dairy', 'parve'] as const).map((k) => <Chip key={k} active={kos === k} onClick={() => setKos(kos === k ? '' : k)}>{KOSHER_LABEL[k].icon} {KOSHER_LABEL[k][lang]}</Chip>)}
        </div>
        {!foods.length && <p className="text-sm text-mute">{t('המאגר האישי ריק. הוסף מזונות לפי התווית (+ מזון חדש). הכול נשמר במכשיר ועובד גם בלי אינטרנט.', 'Your food DB is empty. Add foods from labels. Works offline.')}</p>}
        <div className="max-h-[45dvh] overflow-y-auto divide-y divide-line">
          {list.map((f) => (
            <button key={f.id} onClick={() => { setSel(f); setGrams(undefined); setServings(undefined) }} className="w-full text-start py-2.5 flex justify-between gap-2">
              <span dir="auto">{f.favorite && '⭐ '}{f.name}{f.brand && <span className="text-mute text-xs"> · {f.brand}</span>}</span>
              <span className="text-xs text-mute num shrink-0">{KOSHER_LABEL[f.kosher].icon} {fmt(f.kcal)} / {f.basis === 'per100' ? '100g' : f.servingName || 'srv'}</span>
            </button>
          ))}
        </div>
      </>)}
      {tab === 'recipes' && (recipes.length ? recipes.map((r) => (
        <Button key={r.id} variant="outline" className="w-full" onClick={() => setSel(recipeAsFood(r))}>{r.name}</Button>
      )) : <p className="text-sm text-mute">{t('אין מתכונים. צור מתכון בלשונית "מתכונים" במסך התזונה.', 'No recipes yet.')}</p>)}
      {tab === 'meals' && (meals.length ? meals.map((m) => (
        <Button key={m.id} variant="outline" className="w-full" onClick={() => onPick(m.items.map((i) => ({ ...i, id: uid() })))}>{m.name} · {m.items.length}</Button>
      )) : <p className="text-sm text-mute">{t('אין ארוחות שמורות. אפשר לשמור ארוחה מיומן האכילה.', 'No saved meals yet.')}</p>)}
      {tab === 'quick' && (
        <div className="space-y-2">
          <TextInput value={quick.name} onChange={(v) => setQuick({ ...quick, name: v })} placeholder={t('מה אכלת?', 'What did you eat?')} />
          <div className="grid grid-cols-4 gap-2">
            {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => <Field key={k} label={k === 'kcal' ? 'kcal' : k[0].toUpperCase()}><NumInput value={quick[k]} onChange={(v) => setQuick({ ...quick, [k]: v })} /></Field>)}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('גרמים (לא חובה)', 'Grams (optional)')}><NumInput value={quick.grams} onChange={(v) => setQuick({ ...quick, grams: v })} /></Field>
            <Field label={t('כשרות', 'Kosher')}><Select value={quick.kosher ?? 'parve'} onChange={(v) => setQuick({ ...quick, kosher: v })} options={(['parve', 'meat', 'dairy'] as const).map((k) => ({ value: k, label: KOSHER_LABEL[k][lang] }))} /></Field>
          </div>
          <p className="text-xs text-mute">{t('שדות שלא תמלא יישארו ריקים — לא נמציא ערכים.', 'Empty fields stay empty — nothing is invented.')}</p>
          <Button className="w-full" disabled={!quick.name.trim()} onClick={() => { onPick([{ ...quick, id: uid() }]); setQuick({ id: uid(), name: '' }) }}>{t('הוסף', 'Add')}</Button>
        </div>
      )}
      {tab === 'new' && <FoodForm value={emptyFood()} onSave={async (f) => { await db.foods.put(f); setSel(f); setTab('foods') }} />}
      <div className={cx('hidden')} />
    </div>
  )
}

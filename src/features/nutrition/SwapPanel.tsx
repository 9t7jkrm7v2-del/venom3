import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Food, FoodItem } from '../../db/types'
import { useT } from '../../lib/i18n'
import { uid } from '../../lib/id'
import type { SwapBasis } from '../../lib/calc'
import { dominantMacro, similarity, swapAmount, swapItem } from '../../lib/swap'
import { TextInput, fmt, cx } from '../../components/ui'
import { KOSHER_LABEL } from './foodUtils'

const LABEL: Record<SwapBasis, [string, string]> = { kcal: ['קלוריות', 'Calories'], protein: ['חלבון', 'Protein'], carbs: ['פחמימה', 'Carbs'], fat: ['שומן', 'Fat'] }

/**
 * "תחלופות": pick another food and get the amount that matches the original item.
 * Default match = the item's main macro (protein / carbs / fat); the other values are shown as a difference, never hidden.
 */
export function SwapPanel({ item, onReplace, onToggleSaved }: { item: FoodItem; onReplace: (n: FoodItem) => void; onToggleSaved?: (foodId: string) => void }) {
  const { t, lang } = useT()
  const main = dominantMacro(item) ?? 'kcal'
  const [basis, setBasis] = useState<SwapBasis>(main)
  const [q, setQ] = useState('')
  const foods = useLiveQuery(() => db.foods.toArray(), []) ?? []
  const saved = new Set(item.alternatives ?? [])
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    const pool = foods.filter((f) => !f.excluded && f.id !== item.foodId && f.basis === 'per100' && f.kcal !== undefined)
    if (s) return pool.filter((f) => f.name.toLowerCase().includes(s) || f.nameEn?.toLowerCase().includes(s)).slice(0, 40)
    const savedFoods = pool.filter((f) => saved.has(f.id))
    const dm = dominantMacro(item)
    const sugg = pool.filter((f) => !saved.has(f.id) && dominantMacro(f) === dm && (!item.kosher || item.kosher === 'parve' || f.kosher === item.kosher || f.kosher === 'parve'))
      .map((f) => [similarity(item, f) + (f.favorite ? 0.05 : 0) - (f.unverified ? 0.02 : 0), f] as const)
      .sort((a, b) => b[0] - a[0]).slice(0, 20).map((x) => x[1])
    return [...savedFoods, ...sugg]
  }, [foods, q, item]) // eslint-disable-line react-hooks/exhaustive-deps

  const row = (f: Food) => {
    const g = swapAmount(item, f, basis)
    const n = g !== undefined ? swapItem(item, f, basis, 'preview') : undefined
    const d = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => (n && item[k] !== undefined && n[k] !== undefined ? n[k]! - item[k]! : undefined)
    const diffs = (['kcal', 'protein', 'carbs', 'fat'] as const).filter((k) => k !== basis).map((k) => {
      const v = d(k); if (v === undefined) return null
      const tol = k === 'kcal' ? 15 : 2
      return <span key={k} className={cx(Math.abs(v) <= tol ? 'text-mute' : 'text-warn')}>{{ kcal: 'kcal', protein: 'P', carbs: 'C', fat: 'F' }[k]} {v > 0 ? '+' : ''}{fmt(v, k === 'kcal' ? 0 : 1)}</span>
    })
    return (
      <div key={f.id} className="flex items-center gap-2 py-2.5 border-b border-line last:border-0">
        <button disabled={!n} onClick={() => n && onReplace({ ...n, id: uid() })} className="flex-1 min-w-0 text-start disabled:opacity-40">
          <div className="text-sm truncate" dir="auto">{saved.has(f.id) && '⭐ '}{f.name} <span className="text-[10px]">{KOSHER_LABEL[f.kosher].icon}</span></div>
          <div className="text-[11px] num ltr text-start rtl:text-right flex gap-2 flex-wrap">{n ? <><b className="text-neon text-sm">{fmt(g)}g</b>{diffs}</> : <span className="text-mute">{t('אין נתון להשוואה', 'no value to match')}</span>}</div>
        </button>
        {onToggleSaved && <button className={cx('px-2 text-lg', saved.has(f.id) ? 'text-amber-400' : 'text-mute')} aria-label={t('שמור כתחליף', 'Save as substitute')} onClick={() => onToggleSaved(f.id)}>★</button>}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="rounded-xl bg-surface-2 p-3 text-sm">
        <div className="font-semibold" dir="auto">{item.name} · <span className="num">{item.grams !== undefined ? `${fmt(item.grams)}g` : item.servings !== undefined ? `×${fmt(item.servings, 2)}` : ''}</span></div>
        <div className="text-xs text-mute num ltr text-start rtl:text-right">{fmt(item.kcal)} kcal · P {fmt(item.protein, 1)} · C {fmt(item.carbs, 1)} · F {fmt(item.fat, 1)}</div>
      </div>
      <div className="text-xs text-mute">{t('התאמה לפי:', 'Match by:')}</div>
      <div className="flex gap-1.5 flex-wrap">
        {(['protein', 'carbs', 'fat', 'kcal'] as SwapBasis[]).map((b) => (
          <button key={b} onClick={() => setBasis(b)} className={cx('text-xs px-3 py-1.5 rounded-full', basis === b ? 'bg-venom text-white' : 'bg-surface-2 text-mute')}>
            {LABEL[b][lang === 'he' ? 0 : 1]}{b === main && ` (${t('עיקרי', 'main')})`}
          </button>))}
      </div>
      <TextInput value={q} onChange={setQ} placeholder={t('חיפוש מזון אחר…', 'Search another food…')} />
      <div className="text-[11px] text-mute">{q ? t('תוצאות חיפוש', 'Search results') : t('⭐ תחליפים שמורים, ואחריהם מזונות עם הרכב דומה', '⭐ saved substitutes, then foods with a similar profile')} · {t('לחיצה מחליפה. ★ שומר כתחליף קבוע.', 'Tap to swap. ★ saves as a substitute.')}</div>
      <div>{list.map(row)}{!list.length && <p className="text-sm text-mute py-4 text-center">{t('לא נמצאו מזונות', 'No foods found')}</p>}</div>
      <p className="text-[10px] text-mute">{t('מזון אחר כמעט אף פעם לא זהה בכל הערכים. הכמות מחושבת לפי הערך שבחרת, וההפרש בשאר הערכים מוצג ליד (כתום = הפרש משמעותי).', 'Another food rarely matches every value. The amount matches the chosen value; other differences are shown (orange = notable).')}</p>
    </div>
  )
}

import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Food } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { todayKey } from '../../lib/dates'
import { swapGrams, scaleFood, cookFactor, rawToCooked, cookedToRaw, round, type SwapBasis } from '../../lib/calc'
import { Card, Button, NumInput, TextInput, Field, Chip, Empty, fmt } from '../../components/ui'

const cookLabel = (f: Food, he: boolean) => (f.cookState === 'raw' ? (he ? 'לא מבושל' : 'raw') : f.cookState === 'cooked' ? (he ? 'מבושל' : 'cooked') : '')
/** type to search; best matches first. Before typing, shows foods from the same category as `near`. */
function FoodSearch({ foods, value, onChange, near }: { foods: Food[]; value: string; onChange: (id: string) => void; near?: Food }) {
  const { t, lang } = useT()
  const [q, setQ] = useState('')
  const cur = foods.find((f) => f.id === value)
  if (cur) return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 p-3">
      <span className="min-w-0"><span className="block font-semibold truncate" dir="auto">{cur.name}</span><span className="text-[11px] text-mute num">{fmt(cur.kcal)} {t('קל׳', 'kcal')} · {t('חלבון', 'P')} {fmt(cur.protein, 1)} / 100{t('ג׳', 'g')}{cookLabel(cur, lang === 'he') && ` · ${cookLabel(cur, lang === 'he')}`}</span></span>
      <Button size="sm" variant="ghost" onClick={() => { onChange(''); setQ('') }}>{t('שנה', 'Change')}</Button>
    </div>
  )
  const s = q.trim().toLowerCase()
  const rank = (f: Food) => { const n = f.name.toLowerCase(); return n.startsWith(s) ? 0 : n.split(/[\s,]+/).some((w) => w.startsWith(s)) ? 1 : 2 }
  const list = (s ? foods.filter((f) => !f.excluded && (f.name.toLowerCase().includes(s) || f.nameEn?.toLowerCase().includes(s))).sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length)
    : near ? foods.filter((f) => !f.excluded && f.id !== near.id && f.category === near.category && f.favorite).concat(foods.filter((f) => !f.excluded && f.id !== near.id && f.category === near.category && !f.favorite)) : []).slice(0, 8)
  return (
    <div className="space-y-1.5">
      <input className="field" dir="auto" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('הקלד שם מזון…', 'Type a food…')} />
      {!s && near && list.length > 0 && <div className="text-[11px] text-mute">{t('הצעות מאותה קטגוריה:', 'Same category:')}</div>}
      {list.map((f) => (
        <button key={f.id} onClick={() => onChange(f.id)} className="w-full flex justify-between gap-2 rounded-lg px-3 py-2.5 bg-surface-2/60 text-start min-h-[44px]">
          <span className="truncate" dir="auto">{f.name}{cookLabel(f, lang === 'he') && <span className="text-[10px] text-mute"> · {cookLabel(f, lang === 'he')}</span>}</span>
          <span className="text-[11px] text-mute num shrink-0">{fmt(f.kcal)} {t('קל׳', 'kcal')}</span>
        </button>))}
      {s && !list.length && <div className="text-xs text-mute">{t('לא נמצא. אפשר להוסיף מזון בלשונית "ספרייה".', 'Not found.')}</div>}
    </div>
  )
}

export function SwapTab() {
  const { t } = useT()
  const foods = useLiveQuery(() => db.foods.orderBy('name').toArray(), []) ?? []
  const ratios = useLiveQuery(() => db.cookRatios.toArray(), []) ?? []
  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  const [grams, setGrams] = useState<number | undefined>()
  const [basis, setBasis] = useState<SwapBasis>('kcal')
  const [r, setR] = useState<{ name: string; rawG?: number; cookedG?: number }>({ name: '' })
  const [conv, setConv] = useState<{ id: string; g?: number; dir: 'r2c' | 'c2r' }>({ id: '', dir: 'r2c' })
  const from = foods.find((f) => f.id === fromId), to = foods.find((f) => f.id === toId)
  const out = from && to && grams !== undefined ? swapGrams(from, grams, to, basis) : undefined
  const cmpA = from && grams !== undefined ? scaleFood(from, { grams }) : undefined
  const cmpB = to && out !== undefined ? scaleFood(to, { grams: out }) : undefined
  const ratio = ratios.find((x) => x.id === conv.id)
  const sel = (v: string, set: (s: string) => void, near?: Food) => <FoodSearch foods={foods} value={v} onChange={set} near={near} />
  return (<>
    <Card title={t('מחשבון החלפות', 'Food swap calculator')}>
      {foods.length < 2 ? <Empty>{t('הוסף לפחות שני מזונות למאגר כדי להשתמש במחשבון.', 'Add at least two foods.')}</Empty> : (
        <div className="space-y-3">
          <Field label={t('מזון בתפריט', 'Food in menu')}>{sel(fromId, setFromId)}</Field>
          <Field label={t('כמות (גרם)', 'Amount (g)')}><NumInput value={grams} onChange={setGrams} /></Field>
          <Field label={t('להחליף ב…', 'Replace with…')}>{sel(toId, setToId, from)}</Field>
          <div className="flex gap-2 flex-wrap">{([['kcal', t('קלוריות', 'Calories')], ['protein', t('חלבון', 'Protein')], ['carbs', t('פחמימה', 'Carbs')], ['fat', t('שומן', 'Fat')]] as const).map(([k, l]) => <Chip key={k} active={basis === k} onClick={() => setBasis(k)}>{t('לפי', 'by')} {l}</Chip>)}</div>
          {from && to && grams !== undefined && (out === undefined
            ? <div className="text-sm text-warn">{t('חסר ערך תזונתי באחד המזונות לבסיס שבחרת — השלם אותו במאגר.', 'A needed value is missing in one of the foods.')}</div>
            : <div className="bg-venom/10 border border-venom/30 rounded-xl p-3 text-center">
                <div className="text-3xl font-black num text-neon">{fmt(round(out, 0))} g</div>
                <div className="text-sm" dir="auto">{to.name}</div>
                <table className="w-full text-xs num mt-3 ltr"><thead className="text-mute"><tr><th /><th>{t('קל׳', 'kcal')}</th><th>{t('חלבון', 'P')}</th><th>{t('פחמ׳', 'C')}</th><th>{t('שומן', 'F')}</th></tr></thead><tbody>
                  <tr><td className="text-start">{grams}g {from.name}</td><td>{fmt(cmpA?.kcal)}</td><td>{fmt(cmpA?.protein, 1)}</td><td>{fmt(cmpA?.carbs, 1)}</td><td>{fmt(cmpA?.fat, 1)}</td></tr>
                  <tr><td className="text-start">{fmt(out)}g {to.name}</td><td>{fmt(cmpB?.kcal)}</td><td>{fmt(cmpB?.protein, 1)}</td><td>{fmt(cmpB?.carbs, 1)}</td><td>{fmt(cmpB?.fat, 1)}</td></tr>
                </tbody></table>
                {from.cookState !== to.cookState && from.cookState !== 'na' && to.cookState !== 'na' && <div className="text-[11px] text-warn mt-2">{t('שים לב: מזון אחד נשקל לפני בישול והשני אחרי.', 'Note: one food is raw weight, the other cooked.')}</div>}
              </div>)}
        </div>
      )}
    </Card>
    <Card title={t('יחסי בישול אישיים', 'Personal cooking ratios')}>
      <p className="text-xs text-mute mb-3">{t('שקול לפני ואחרי בישול ורשום כאן. אין יחס קבוע — כל מזון ואופן בישול שונה.', 'Weigh before and after cooking. No fixed ratio is assumed.')}</p>
      <div className="grid grid-cols-3 gap-2">
        <TextInput value={r.name} onChange={(v) => setR({ ...r, name: v })} placeholder={t('מזון', 'Food')} className="col-span-3" />
        <Field label={t('לפני (ג׳)', 'Raw g')}><NumInput value={r.rawG} onChange={(v) => setR({ ...r, rawG: v })} /></Field>
        <Field label={t('אחרי (ג׳)', 'Cooked g')}><NumInput value={r.cookedG} onChange={(v) => setR({ ...r, cookedG: v })} /></Field>
        <div className="flex items-end"><Button className="w-full" disabled={!r.name || !r.rawG || !r.cookedG} onClick={async () => { await db.cookRatios.add({ id: uid(), name: r.name, rawG: r.rawG!, cookedG: r.cookedG!, date: todayKey() }); setR({ name: '' }) }}>{t('שמור', 'Save')}</Button></div>
      </div>
      {ratios.map((x) => (
        <div key={x.id} className="flex justify-between text-sm py-2 border-b border-line last:border-0">
          <span>{x.name} <span className="text-xs text-mute">{x.date}</span></span>
          <span className="num ltr">{x.rawG}→{x.cookedG}g (×{fmt(cookFactor(x), 2)}) <button className="text-mute ms-2" onClick={() => db.cookRatios.delete(x.id)}>✕</button></span>
        </div>
      ))}
      {ratios.length > 0 && (
        <div className="mt-3 space-y-2">
          <select className="field" value={conv.id} onChange={(e) => setConv({ ...conv, id: e.target.value })}><option value="">{t('בחר יחס להמרה', 'Choose ratio')}</option>{ratios.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <div className="flex gap-2"><Chip active={conv.dir === 'r2c'} onClick={() => setConv({ ...conv, dir: 'r2c' })}>{t('לא מבושל → מבושל', 'raw → cooked')}</Chip><Chip active={conv.dir === 'c2r'} onClick={() => setConv({ ...conv, dir: 'c2r' })}>{t('מבושל → לא מבושל', 'cooked → raw')}</Chip></div>
          <NumInput value={conv.g} onChange={(v) => setConv({ ...conv, g: v })} placeholder={t('גרמים', 'grams')} />
          {ratio && conv.g !== undefined && <div className="text-center text-2xl font-black num text-neon">{fmt(conv.dir === 'r2c' ? rawToCooked(conv.g, ratio) : cookedToRaw(conv.g, ratio))} g</div>}
        </div>
      )}
    </Card>
  </>)
}

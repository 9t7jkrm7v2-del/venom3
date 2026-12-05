import { useState } from 'react'
import type { Food } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { kcalFromMacros, round } from '../../lib/calc'
import { Button, Field, NumInput, TextInput, Select, Toggle } from '../../components/ui'

export const emptyFood = (): Food => ({ id: uid(), name: '', basis: 'per100', cookState: 'na', kosher: 'parve', source: 'manual', createdAt: Date.now() })

/** Values are taken exactly as on the label; 4/4/9 is shown only as a hint. */
export function FoodForm({ value, onSave, onCancel }: { value: Food; onSave: (f: Food) => void; onCancel?: () => void }) {
  const { t } = useT()
  const [f, setF] = useState<Food>({ ...value })
  const up = (p: Partial<Food>) => setF((x) => ({ ...x, ...p }))
  const implied = kcalFromMacros(f)
  return (
    <div className="space-y-3">
      <Field label={t('שם המזון *', 'Food name *')}><TextInput value={f.name} onChange={(v) => up({ name: v })} dir="auto" /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('מותג', 'Brand')}><TextInput value={f.brand} onChange={(v) => up({ brand: v })} /></Field>
        <Field label={t('ברקוד', 'Barcode')}><TextInput dir="ltr" inputMode="numeric" value={f.barcode} onChange={(v) => up({ barcode: v.replace(/\D/g, '') || undefined })} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('הערכים הם ל…', 'Values are per…')}>
          <Select value={f.basis} onChange={(v) => up({ basis: v })} options={[{ value: 'per100', label: t('100 גרם', '100 g') }, { value: 'perServing', label: t('מנה / יחידה', 'serving / unit') }]} />
        </Field>
        <Field label={t('גרם במנה/יחידה', 'grams per serving')}><NumInput value={f.servingG} onChange={(v) => up({ servingG: v })} /></Field>
        {f.basis === 'perServing' && <Field label={t('שם המנה (פרוסה, כף…)', 'Serving name')} className="col-span-2"><TextInput value={f.servingName} onChange={(v) => up({ servingName: v })} /></Field>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label={t('קלוריות', 'kcal')}><NumInput value={f.kcal} onChange={(v) => up({ kcal: v })} /></Field>
        <Field label={t('חלבון ג׳', 'Protein g')}><NumInput value={f.protein} onChange={(v) => up({ protein: v })} /></Field>
        <Field label={t('פחמימה ג׳', 'Carbs g')}><NumInput value={f.carbs} onChange={(v) => up({ carbs: v })} /></Field>
        <Field label={t('שומן ג׳', 'Fat g')}><NumInput value={f.fat} onChange={(v) => up({ fat: v })} /></Field>
        <Field label={t('סיבים ג׳', 'Fiber g')}><NumInput value={f.fiber} onChange={(v) => up({ fiber: v })} /></Field>
        <Field label={t('נתרן מ״ג', 'Sodium mg')}><NumInput value={f.sodium} onChange={(v) => up({ sodium: v })} /></Field>
      </div>
      {implied !== undefined && f.kcal !== undefined && Math.abs(implied - f.kcal) > Math.max(10, f.kcal * 0.08) && (
        <p className="text-xs text-warn">{t(`לפי 4/4/9 יוצא ${round(implied, 0)} קק״ל. נשמר בדיוק כמו שהזנת (לפי התווית).`, `4/4/9 gives ${round(implied, 0)} kcal. Saved exactly as entered (label).`)}</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('מצב המשקל', 'Weighed')}>
          <Select value={f.cookState} onChange={(v) => up({ cookState: v })} options={[{ value: 'raw', label: t('לפני בישול (יבש/נא)', 'Raw / dry') }, { value: 'cooked', label: t('אחרי בישול', 'Cooked') }, { value: 'na', label: t('לא רלוונטי', 'N/A') }]} />
        </Field>
        <Field label={t('כשרות', 'Kosher')}>
          <Select value={f.kosher} onChange={(v) => up({ kosher: v })} options={[{ value: 'parve', label: t('פרווה', 'Parve') }, { value: 'meat', label: t('בשרי', 'Meat') }, { value: 'dairy', label: t('חלבי', 'Dairy') }, { value: 'verify', label: t('לבדוק כשרות', 'Check kosher') }]} />
        </Field>
      </div>
      <Toggle checked={!!f.favorite} onChange={(v) => up({ favorite: v })} label={t('מועדף ⭐', 'Favorite ⭐')} />
      <Toggle checked={!!f.excluded} onChange={(v) => up({ excluded: v })} label={t('מזון שאני לא אוכל (יוסתר מהחיפוש)', "I don't eat this (hidden in search)")} />
      <div className="flex gap-2">
        <Button className="flex-1" disabled={!f.name.trim()} onClick={() => onSave({ ...f, name: f.name.trim() })}>{t('שמור מזון', 'Save food')}</Button>
        {onCancel && <Button variant="outline" onClick={onCancel}>{t('ביטול', 'Cancel')}</Button>}
      </div>
    </div>
  )
}

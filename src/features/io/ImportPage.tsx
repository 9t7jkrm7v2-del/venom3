import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../../db/db'
import type { Program, MealPlan, PlanExercise } from '../../db/types'
import { useT } from '../../lib/i18n'
import { newSet } from '../../db/training'
import { programFromRows, programFromText, menuFromRows, menuFromText, parseCSV, type Cell } from '../../lib/importParse'
import { pdfToText, excelToRows } from '../../lib/fileText'
import { PageHeader, Card, Button, Chip, TextArea, TextInput, NumInput, Field, confirmAsk, toast } from '../../components/ui'

export default function ImportPage() {
  const { t } = useT()
  const nav = useNavigate()
  const [kind, setKind] = useState<'program' | 'menu'>('program')
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<Program | null>(null)
  const [menu, setMenu] = useState<MealPlan | null>(null)
  const [unparsed, setUnparsed] = useState<string[]>([])
  const [rawText, setRawText] = useState('')

  const fallbackName = () => name.trim() || t('תוכנית מיובאת', 'Imported')
  const fromRows = (rows: Cell[][]) => {
    if (kind === 'program') { const r = programFromRows(rows, fallbackName()); setProg(r.program); setUnparsed(r.unparsed) }
    else { const r = menuFromRows(rows, fallbackName()); setMenu(r.plan); setUnparsed(r.unparsed) }
  }
  const fromText = (s: string) => {
    setRawText(s)
    if (kind === 'program') { const r = programFromText(s, fallbackName()); setProg(r.program); setUnparsed(r.unparsed) }
    else { const r = menuFromText(s, fallbackName()); setMenu(r.plan); setUnparsed(r.unparsed) }
  }
  const onFile = async (f: File) => {
    setBusy(true); setProg(null); setMenu(null); setRawText('')
    try {
      if (!name) setName(f.name.replace(/\.[^.]+$/, ''))
      const ext = f.name.split('.').pop()?.toLowerCase()
      if (ext === 'pdf') {
        const s = await pdfToText(f)
        if (!s.trim()) toast(t('לא נמצא טקסט ב-PDF (כנראה סריקה/תמונה). הדבק את הטקסט ידנית.', 'No text in PDF (scanned?). Paste it manually.'), 'err')
        fromText(s)
      } else if (ext === 'xlsx') { const sheets = await excelToRows(f); fromRows(sheets.flatMap((s) => s.rows)) }
      else if (ext === 'csv' || ext === 'tsv') fromRows(parseCSV(await f.text()))
      else fromText(await f.text())
    } catch (e) { toast(`${t('שגיאה בקריאת הקובץ', 'Could not read file')}: ${(e as Error).message}`, 'err') }
    setBusy(false)
  }
  const save = async () => {
    if (prog) {
      const dup = await db.programs.where('importHash').equals(prog.importHash!).first()
      if (dup && !(await confirmAsk(t(`נראה שהתוכנית הזו כבר יובאה ("${dup.name}"). לייבא שוב בכל זאת?`, `Already imported ("${dup.name}"). Import again?`), t('ייבא בכל זאת', 'Import anyway'), false))) return
      await db.programs.add({ ...prog, name: fallbackName() })
      toast(t('התוכנית נשמרה. עכשיו שבץ ימים לשבוע.', 'Saved. Now assign weekdays.'))
      nav(`/train/program/${prog.id}`)
    } else if (menu) {
      const dup = await db.mealPlans.where('importHash').equals(menu.importHash!).first()
      if (dup && !(await confirmAsk(t(`התפריט הזה כבר יובא ("${dup.name}"). לייבא שוב?`, `Already imported ("${dup.name}"). Import again?`), t('ייבא בכל זאת', 'Import anyway'), false))) return
      await db.mealPlans.add({ ...menu, name: fallbackName() })
      toast(t('התפריט נשמר. השלם ערכים תזונתיים לפי התווית.', 'Saved. Complete the nutrition values.'))
      nav(`/fuel/menu/${menu.id}`)
    }
  }
  const updEx = (di: number, ei: number, p: Partial<PlanExercise>) =>
    setProg((x) => x && ({ ...x, days: x.days.map((d, i) => (i !== di ? d : { ...d, exercises: d.exercises.map((e, j) => (j !== ei ? e : { ...e, ...p })) })) }))

  return (
    <div>
      <PageHeader title={t('ייבוא מהמאמן', 'Import from coach')} sub="PDF · Excel · CSV · TXT" />
      <div className="px-4 space-y-3 lg:max-w-4xl">
        <div className="flex gap-2">
          <Chip active={kind === 'program'} onClick={() => { setKind('program'); setMenu(null) }}>{t('תוכנית אימונים', 'Training program')}</Chip>
          <Chip active={kind === 'menu'} onClick={() => { setKind('menu'); setProg(null) }}>{t('תפריט', 'Menu')}</Chip>
        </div>
        <Card>
          <Field label={t('שם', 'Name')}><TextInput value={name} onChange={setName} placeholder={kind === 'program' ? 'Program Dec 2026' : 'Training day menu'} /></Field>
          <label className="block mt-3 text-center bg-gradient-to-b from-neon to-venom rounded-xl py-3 font-semibold cursor-pointer glow">{busy ? '…' : `📄 ${t('בחר קובץ', 'Choose file')}`}
            <input type="file" accept=".pdf,.xlsx,.csv,.tsv,.txt,text/plain" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = '' }} /></label>
          <div className="text-xs text-mute text-center my-2">{t('או הדבק טקסט', 'or paste text')}</div>
          <TextArea value={text} onChange={setText} rows={5} dir="ltr" placeholder={kind === 'program' ? 'Day 1 - Legs\nLeg Press 4x10-12 rest 2 min\n- push through heels\nRDL 3x8 RIR 1' : 'Meal 1\n200g chicken breast\n80g rice (dry)\nMeal 2\n...'} />
          <Button variant="soft" className="w-full mt-2" disabled={!text.trim()} onClick={() => fromText(text)}>{t('נתח טקסט', 'Parse text')}</Button>
          <p className="text-[11px] text-mute mt-2">🔒 {t('הקבצים נקראים בתוך הדפדפן בלבד ולא נשלחים לשום שירות. שמות התרגילים, הכמויות וההוראות נשמרים בדיוק כפי שנכתבו. שום דבר לא נשמר בלי אישורך.', 'Files are read in the browser only. Names, amounts and instructions are kept exactly as written. Nothing is saved without your approval.')}</p>
        </Card>

        {(prog || menu) && (
          <Card title={t('תצוגה מקדימה: בדוק ותקן לפני שמירה', 'Preview: check & fix before saving')} className="border-neon">
            {prog && (prog.days.length ? prog.days.map((d, di) => (
              <div key={d.id} className="mb-4">
                <input className="field !py-1.5 font-bold mb-2" value={d.name} onChange={(e) => setProg({ ...prog, days: prog.days.map((x, i) => (i === di ? { ...x, name: e.target.value } : x)) })} />
                {d.isRest && <div className="text-xs text-mute mb-2">{t('יום מנוחה', 'Rest day')}</div>}
                {d.exercises.map((e, ei) => (
                  <div key={e.id} className="bg-surface-2 rounded-xl p-2 mb-2 space-y-1.5">
                    <div className="flex gap-1.5">
                      <input dir="ltr" className="field !py-1.5 flex-1" value={e.name} onChange={(ev) => updEx(di, ei, { name: ev.target.value })} />
                      <button className="text-mute px-2" aria-label="remove" onClick={() => setProg({ ...prog, days: prog.days.map((x, i) => (i === di ? { ...x, exercises: x.exercises.filter((_, j) => j !== ei) } : x)) })}>✕</button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="text-[10px] text-mute">{t('סטים', 'Sets')}<NumInput className="!py-1.5" decimals={false} value={e.sets.length} onChange={(v) => updEx(di, ei, { sets: Array.from({ length: Math.max(1, Math.min(15, v ?? 1)) }, (_, k) => e.sets[k] ?? newSet({ reps: e.sets[0]?.reps })) })} /></label>
                      <label className="text-[10px] text-mute">{t('חזרות', 'Reps')}<input dir="ltr" className="field !py-1.5 text-center" value={e.sets[0]?.reps ?? ''} onChange={(ev) => updEx(di, ei, { sets: e.sets.map((s) => ({ ...s, reps: ev.target.value || undefined })) })} /></label>
                      <label className="text-[10px] text-mute">{t('מנוחה (שנ׳)', 'Rest s')}<NumInput className="!py-1.5" decimals={false} value={e.restSec} onChange={(v) => updEx(di, ei, { restSec: v })} /></label>
                    </div>
                    <input dir="auto" className="field !py-1.5 text-sm" placeholder={t('הערות המאמן', 'Coach notes')} value={e.coachNotes ?? ''} onChange={(ev) => updEx(di, ei, { coachNotes: ev.target.value || undefined })} />
                  </div>
                ))}
              </div>
            )) : <p className="text-sm text-warn">{t('לא זוהו תרגילים. נסה פורמט כמו "Leg Press 4x10".', 'No exercises detected. Try "Leg Press 4x10".')}</p>)}

            {menu && (menu.meals.length ? menu.meals.map((m, mi) => (
              <div key={m.id} className="mb-4">
                <input className="field !py-1.5 font-bold mb-2" value={m.name} onChange={(e) => setMenu({ ...menu, meals: menu.meals.map((x, i) => (i === mi ? { ...x, name: e.target.value } : x)) })} />
                {m.items.map((it, ii) => (
                  <div key={it.id} className="grid grid-cols-[1fr_5rem_2rem] gap-1.5 mb-1.5">
                    <input dir="auto" className="field !py-1.5" value={it.name} onChange={(e) => setMenu({ ...menu, meals: menu.meals.map((x, i) => (i !== mi ? x : { ...x, items: x.items.map((y, j) => (j === ii ? { ...y, name: e.target.value } : y)) })) })} />
                    <NumInput className="!py-1.5" value={it.grams} placeholder="g" onChange={(v) => setMenu({ ...menu, meals: menu.meals.map((x, i) => (i !== mi ? x : { ...x, items: x.items.map((y, j) => (j === ii ? { ...y, grams: v } : y)) })) })} />
                    <button className="text-mute" aria-label="remove" onClick={() => setMenu({ ...menu, meals: menu.meals.map((x, i) => (i !== mi ? x : { ...x, items: x.items.filter((_, j) => j !== ii) })) })}>✕</button>
                  </div>
                ))}
              </div>
            )) : <p className="text-sm text-warn">{t('לא זוהו ארוחות.', 'No meals detected.')}</p>)}
            {menu && <p className="text-xs text-mute">{t('ערכים תזונתיים לא מנוחשים. אחרי השמירה אפשר להשלים אותם בעורך התפריט.', 'Nutrition values are never guessed. Complete them in the menu editor.')}</p>}

            {unparsed.length > 0 && (
              <details className="mt-2"><summary className="text-sm text-warn cursor-pointer">{unparsed.length} {t('שורות לא זוהו (לחץ לצפייה)', 'lines not recognized (tap to view)')}</summary>
                <pre className="text-xs text-mute whitespace-pre-wrap mt-2 bg-surface-2 rounded-xl p-2 max-h-60 overflow-auto" dir="auto">{unparsed.join('\n')}</pre></details>
            )}
            {rawText && <details className="mt-2"><summary className="text-xs text-mute cursor-pointer">{t('הטקסט המקורי', 'Original text')}</summary><pre className="text-xs text-mute whitespace-pre-wrap mt-2 max-h-60 overflow-auto" dir="auto">{rawText}</pre></details>}
            <Button size="lg" className="w-full mt-3" onClick={save}>✓ {t('אשר ושמור', 'Approve & save')}</Button>
          </Card>
        )}

        <Card title={t('הזנה ידנית', 'Manual entry')}>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => nav('/train')}>{t('תוכנית אימונים', 'Program')}</Button>
            <Button variant="outline" className="flex-1" onClick={() => nav('/fuel')}>{t('תפריט', 'Menu')}</Button>
          </div>
        </Card>
      </div>
    </div>
  )
}

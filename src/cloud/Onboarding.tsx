import { useEffect, useState } from 'react'
import { useSettings, saveSettings } from '../db/settings'
import { db } from '../db/db'
import { Button, Field, TextInput, TextArea, NumInput, Chip, Sheet, toast, cx } from '../components/ui'
import { LegalText } from '../features/legal/Legal'
import { TERMS_VERSION } from '../features/legal/legalText'
import { todayKey } from '../lib/dates'
import { uid } from '../lib/id'
import { compressImage } from '../lib/image'
import { cloud } from './client'
import { fetchOnboarding, saveOnboarding } from './sync'
import { GateShell } from './AuthGate'
import type { PhotoCategory } from '../db/types'

export const GOALS = ['מסה', 'חיטוב', 'שימור', 'הכנה לתחרות', 'כושר כללי'] as const
export const EXPERIENCE = ['פחות משנה', '1–3 שנים', 'יותר מ-3 שנים', 'מתחרה'] as const
export const GYM = ['חדר כושר מלא', 'חדר כושר קטן / קהילתי', 'בבית'] as const
export const KOSHER = ['לא שומר', 'כשר', 'כשר למהדרין'] as const
/** standard pre-exercise health questions (PAR-Q style) — yes means: get a doctor's OK first */
export const HEALTH_Q: [string, string][] = [
  ['heart', 'האם רופא אמר לך שיש לך בעיה בלב או לחץ דם גבוה?'],
  ['chestPain', 'האם הרגשת כאב בחזה במנוחה, בשגרה או במאמץ בשנה האחרונה?'],
  ['dizzy', 'האם איבדת שיווי משקל או הכרה בגלל סחרחורת בשנה האחרונה?'],
  ['chronic', 'האם אובחנת במחלה כרונית אחרת?'],
  ['meds', 'האם אתה נוטל תרופות קבועות למחלה כרונית?'],
  ['joints', 'האם יש לך בעיה בעצמות, במפרקים או בשרירים שעלולה להחמיר במאמץ?'],
  ['supervised', 'האם רופא אמר לך להתאמן רק בהשגחה רפואית?'],
]

export type Intake = {
  birthYear?: number; heightCm?: number; weightKg?: number; goal?: string; experience?: string
  days?: number; gym?: string; equipment?: string; work?: string; sleepH?: number
  injuries?: string; allergies?: string; kosher?: string; notes?: string
}
export type Health = { [k: string]: boolean | string | undefined }

const STEPS = ['עליך', 'אימונים ושגרה', 'מגבלות ותזונה', 'הצהרת בריאות', 'תנאים', 'תמונות פתיחה'] as const
const PHOTO_TIPS: [PhotoCategory, string, string][] = [
  ['front', 'חזית', 'עמידה ישרה מול המצלמה, ידיים מעט מהגוף'],
  ['side', 'צד', 'צד ימין למצלמה, ידיים לפנים'],
  ['back', 'גב', 'גב למצלמה, ידיים מעט מהגוף'],
]

export function stepErrors(step: number, x: Intake, h: Health, terms: boolean): string[] {
  const e: string[] = []
  if (step === 0) {
    const y = new Date().getFullYear()
    if (!x.birthYear || x.birthYear < y - 90 || x.birthYear > y - 12) e.push('שנת לידה')
    if (!x.heightCm || x.heightCm < 120 || x.heightCm > 230) e.push('גובה (ס״מ)')
    if (!x.weightKg || x.weightKg < 30 || x.weightKg > 250) e.push('משקל (ק״ג)')
    if (!x.goal) e.push('מטרה'); if (!x.experience) e.push('ניסיון')
  }
  if (step === 1) { if (!x.days) e.push('ימי אימון בשבוע'); if (!x.gym) e.push('איפה מתאמנים') }
  if (step === 2) { if (!x.kosher) e.push('כשרות') }
  if (step === 3) {
    for (const [k, q] of HEALTH_Q) if (typeof h[k] !== 'boolean') e.push(q)
    if (HEALTH_Q.some(([k]) => h[k] === true) && !String(h.details ?? '').trim()) e.push('פירוט לתשובות "כן"')
    if (h.declared !== true) e.push('אישור ההצהרה')
  }
  if (step === 4 && !terms) e.push('אישור התנאים')
  return e
}

/**
 * A trainee linked to a coach fills this once before using the app: intake, health declaration, terms.
 * Saved on the server (only the trainee and their coach can read it).
 */
export function Onboarding() {
  const s = useSettings()
  const c = s.cloud
  const need = !!c && c.role === 'trainee' && !!c.coachId && s.intakeDone !== `${c.userId}:${TERMS_VERSION}`
  const [state, setState] = useState<'checking' | 'full' | 'terms' | 'done'>('checking')
  const [step, setStep] = useState(0)
  const [x, setX] = useState<Intake>(() => ({ birthYear: s.birthYear, heightCm: s.heightCm }))
  const [h, setH] = useState<Health>({})
  const [terms, setTerms] = useState(false)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [shots, setShots] = useState<Partial<Record<PhotoCategory, string>>>({})
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null)

  useEffect(() => {
    if (!need || !c) return
    let live = true
    void cloud().then((sb) => fetchOnboarding(sb, c.userId)).then((row) => {
      if (!live) return
      if (!row) { setState('full'); return }
      if (row.terms_version !== TERMS_VERSION) { setX(row.intake as Intake); setH(row.health as Health); setState('terms'); setStep(4); return }
      void saveSettings({ intakeDone: `${c.userId}:${TERMS_VERSION}` }); setState('done')
    }).catch(() => { if (live) setState('done') }) // offline: don't block; asked again next launch
    return () => { live = false }
  }, [need, c?.userId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!need || state === 'checking' || state === 'done') return null
  const set = (p: Partial<Intake>) => setX((o) => ({ ...o, ...p }))
  const errs = stepErrors(step, x, h, terms)
  const next = async () => {
    setTried(true)
    if (errs.length) return
    setTried(false)
    if (step === 4) {
      setBusy(true)
      try {
        await saveOnboarding(await cloud(), c!.userId, { intake: x, health: h, terms_version: TERMS_VERSION })
        if (state === 'full') {
          await saveSettings({ birthYear: x.birthYear, heightCm: x.heightCm })
          if (x.weightKg) await db.weights.add({ id: uid(), date: todayKey(), kg: x.weightKg, ts: Date.now(), note: 'שאלון פתיחה' })
        }
        toast('נשמר ✓')
        if (state === 'terms') { await saveSettings({ intakeDone: `${c!.userId}:${TERMS_VERSION}` }); setState('done') } else setStep(5)
      } catch { toast('לא נשמר. בדוק חיבור לאינטרנט ונסה שוב.', 'err') }
      setBusy(false)
      return
    }
    if (step === 5) { await saveSettings({ intakeDone: `${c!.userId}:${TERMS_VERSION}` }); setState('done'); toast('ברוך הבא ל-VENOM ✓'); return }
    setStep(step + 1)
  }
  const anyYes = HEALTH_Q.some(([k]) => h[k] === true)
  const chips = <T extends string>(list: readonly T[], v: string | undefined, on: (v: T) => void) => (
    <div className="flex flex-wrap gap-2">{list.map((o) => <Chip key={o} active={v === o} onClick={() => on(o)}>{o}</Chip>)}</div>
  )

  return (
    <GateShell sub={state === 'terms' ? 'התנאים עודכנו' : 'שאלון פתיחה'}>
      {state === 'full' && <div className="flex gap-1 mb-3" aria-label={`שלב ${step + 1} מתוך ${STEPS.length}`}>{STEPS.map((_, i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-neon' : 'bg-line')} />)}</div>}
      <div className="card p-5 space-y-3 text-start">
        <div className="font-bold text-lg">{STEPS[step]}</div>
        {step === 0 && (<>
          <div className="grid grid-cols-3 gap-2">
            <Field label="שנת לידה *"><NumInput value={x.birthYear} onChange={(v) => set({ birthYear: v })} decimals={false} /></Field>
            <Field label="גובה ס״מ *"><NumInput value={x.heightCm} onChange={(v) => set({ heightCm: v })} decimals={false} /></Field>
            <Field label="משקל ק״ג *"><NumInput value={x.weightKg} onChange={(v) => set({ weightKg: v })} /></Field>
          </div>
          <Field label="מטרה *">{chips(GOALS, x.goal, (v) => set({ goal: v }))}</Field>
          <Field label="ניסיון באימוני כוח *">{chips(EXPERIENCE, x.experience, (v) => set({ experience: v }))}</Field>
        </>)}
        {step === 1 && (<>
          <Field label="כמה ימי אימון בשבוע? *"><div className="flex flex-wrap gap-2">{[2, 3, 4, 5, 6, 7].map((d) => <Chip key={d} active={x.days === d} onClick={() => set({ days: d })}>{d}</Chip>)}</div></Field>
          <Field label="איפה מתאמנים? *">{chips(GYM, x.gym, (v) => set({ gym: v }))}</Field>
          <Field label="ציוד חסר או מיוחד"><TextInput value={x.equipment} onChange={(v) => set({ equipment: v })} placeholder="למשל: אין מוט אולימפי" /></Field>
          <Field label="עבודה ומשמרות"><TextInput value={x.work} onChange={(v) => set({ work: v })} placeholder="למשל: 8–17, משמרות לילה פעם בשבוע" /></Field>
          <Field label="שינה בממוצע (שעות)"><NumInput value={x.sleepH} onChange={(v) => set({ sleepH: v })} /></Field>
        </>)}
        {step === 2 && (<>
          <Field label="פציעות ומגבלות"><TextArea value={x.injuries} onChange={(v) => set({ injuries: v })} rows={2} placeholder="אם אין, השאר ריק" /></Field>
          <Field label="אלרגיות ורגישויות במזון"><TextArea value={x.allergies} onChange={(v) => set({ allergies: v })} rows={2} placeholder="אם אין, השאר ריק" /></Field>
          <Field label="כשרות *">{chips(KOSHER, x.kosher, (v) => set({ kosher: v }))}</Field>
          <Field label="עוד משהו שהמאמן צריך לדעת"><TextArea value={x.notes} onChange={(v) => set({ notes: v })} rows={2} /></Field>
        </>)}
        {step === 3 && (<>
          <p className="text-xs text-silver">ענה על כל השאלות. המידע נשמר רק אצלך ואצל המאמן שלך.</p>
          {HEALTH_Q.map(([k, q]) => (
            <div key={k} className="py-1">
              <div className="text-sm mb-1.5">{q}</div>
              <div className="flex gap-2">{([[false, 'לא'], [true, 'כן']] as const).map(([v, l]) => <Chip key={l} active={h[k] === v} onClick={() => setH((o) => ({ ...o, [k]: v }))}>{l}</Chip>)}</div>
            </div>))}
          {anyYes && (<>
            <Field label="פרט על תשובות ה״כן״ *"><TextArea value={String(h.details ?? '')} onChange={(v) => setH((o) => ({ ...o, details: v }))} rows={3} /></Field>
            <p className="text-xs text-warn">ענית ״כן״ לפחות פעם אחת. לפני שמתחילים להתאמן, יש לקבל אישור מרופא.</p>
          </>)}
          <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
            <input type="checkbox" className="mt-1 size-5 accent-[#A855F7]" checked={h.declared === true} onChange={(e) => setH((o) => ({ ...o, declared: e.target.checked }))} />
            <span className="text-sm">אני מצהיר שהפרטים נכונים ומלאים, ושאעדכן את המאמן על כל שינוי במצב הבריאות. *</span>
          </label>
        </>)}
        {step === 4 && (<>
          <div className="max-h-[45vh] overflow-y-auto rounded-xl bg-surface-2 p-3"><LegalText which="terms" /></div>
          <button className="text-sm text-neon min-h-[44px]" onClick={() => setLegal('privacy')}>קרא את מדיניות הפרטיות</button>
          <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
            <input type="checkbox" className="mt-1 size-5 accent-[#A855F7]" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
            <span className="text-sm">קראתי ואני מאשר את תנאי השימוש ואת מדיניות הפרטיות. *</span>
          </label>
        </>)}
        {step === 5 && (<>
          <p className="text-sm text-silver">תמונות מצב התחלתיות עוזרות לראות התקדמות. הן נשמרות רק בטלפון שלך. אפשר לדלג ולצלם אחר כך במסך גוף.</p>
          <ul className="text-xs text-silver list-disc ps-5 space-y-0.5"><li>אור טבעי מלפנים, רקע חלק</li><li>אותו מקום ואותה שעה בכל פעם, רצוי בבוקר</li><li>הטלפון בגובה החזה, כל הגוף בתמונה</li></ul>
          <div className="grid grid-cols-3 gap-2">
            {PHOTO_TIPS.map(([cat, l, tip]) => (
              <label key={cat} className="rounded-2xl border border-line bg-surface-2 aspect-[3/4] grid place-items-center text-center p-2 cursor-pointer overflow-hidden relative">
                {shots[cat] ? <img src={shots[cat]} alt={l} className="absolute inset-0 size-full object-cover" /> : <span><b className="block">{l}</b><span className="text-[10px] text-mute">{tip}</span></span>}
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0]; if (!f) return
                  const blob = await compressImage(f, 2000, 0.88)
                  await db.photos.add({ id: uid(), date: todayKey(), category: cat, blob, weightKg: x.weightKg, note: 'פתיחה', ts: Date.now() })
                  setShots((o) => ({ ...o, [cat]: URL.createObjectURL(blob) })); toast('נשמר ✓')
                }} />
              </label>))}
          </div>
        </>)}
        {tried && errs.length > 0 && <div className="text-sm text-bad">חסר: {errs.length > 3 ? `${errs.length} שדות` : errs.join(', ')}</div>}
        <div className="flex gap-2 pt-1">
          {state === 'full' && step > 0 && step < 5 && <Button variant="soft" className="flex-1" onClick={() => { setTried(false); setStep(step - 1) }}>הקודם</Button>}
          <Button size="lg" className="flex-[2]" disabled={busy} onClick={next}>{busy ? '…' : step === 4 ? 'אישור ושמירה' : step === 5 ? (Object.keys(shots).length ? 'סיום' : 'דלג וסיים') : 'הבא'}</Button>
        </div>
      </div>
      <Sheet open={!!legal} onClose={() => setLegal(null)} title="מדיניות פרטיות">{legal && <LegalText which="privacy" />}</Sheet>
    </GateShell>
  )
}

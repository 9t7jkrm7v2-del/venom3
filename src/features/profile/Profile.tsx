import { Link } from 'react-router-dom'
import { useTools } from '../more/tools'
import { AccountCard } from '../../cloud/AccountCard'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { useSettings, saveSettings } from '../../db/settings'
import { currentPhase } from '../../db/competition'
import { todayKey, formatKey } from '../../lib/dates'
import { useT } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { uid } from '../../lib/id'
import { compressImage } from '../../lib/image'
import { isNum } from '../../lib/calc'
import { Button, Sheet, Field, NumInput, TextInput, Stat, fmt, toast } from '../../components/ui'
import { TrendChart } from '../../components/Charts'
import { Avatar } from '../../components/Avatar'
import { Icon } from '../../components/Icons'
import type { Settings } from '../../db/types'

export default function Profile() {
  const { t, lang } = useT()
  const s = useSettings()
  const nav = useNavigate()
  const unit = useUnit()
  const today = todayKey()
  const fileRef = useRef<HTMLInputElement>(null)
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState<{ p: Settings['profile']; heightCm?: number; birthYear?: number }>({ p: {} })
  const [chart, setChart] = useState<'weight' | 'waist' | 'bf'>('weight')

  const d = useLiveQuery(async () => {
    const [weights, meas, comps] = await Promise.all([db.weights.orderBy('date').toArray(), db.measurements.orderBy('date').toArray(), db.competitions.toArray()])
    return { weights, meas, comps }
  }, [])
  const weights = d?.weights ?? []
  const meas = d?.meas ?? []
  const cur = weights.at(-1)?.kg
  const start = s.profile.startWeightKg ?? weights[0]?.kg
  const change = isNum(cur) && isNum(start) ? cur - start : undefined
  const age = s.birthYear ? new Date().getFullYear() - s.birthYear : undefined
  const phase = d ? currentPhase(d.comps, today) : undefined
  const bfOf = (m: (typeof meas)[number]) => (m.bfMethod === 'manual' ? m.bfManual : m.bfJP7 ?? m.bfManual)

  const series = chart === 'weight' ? weights.map((w) => ({ date: w.date, v: unit.show(w.kg, 2) }))
    : chart === 'waist' ? meas.filter((m) => isNum(m.circ.waist)).map((m) => ({ date: m.date, v: m.circ.waist }))
    : meas.filter((m) => isNum(bfOf(m))).map((m) => ({ date: m.date, v: bfOf(m) }))

  async function pickAvatar(f?: File) {
    if (!f) return
    const blob = await compressImage(f, 800, 0.85)
    const id = uid()
    await db.photos.add({ id, date: today, category: 'avatar', blob, ts: Date.now() })
    const old = s.profile.avatarPhotoId
    await saveSettings({ profile: { ...s.profile, avatarPhotoId: id } })
    if (old) await db.photos.delete(old)
    toast(t('תמונת הפרופיל עודכנה', 'Profile photo updated'))
  }
  function openEdit() { setDraft({ p: { ...s.profile }, heightCm: s.heightCm, birthYear: s.birthYear }); setEdit(true) }
  async function saveEdit() {
    await saveSettings({ profile: draft.p, heightCm: draft.heightCm, birthYear: draft.birthYear })
    setEdit(false); toast(t('נשמר', 'Saved'))
  }

  const tools = useTools().map((x) => [x.to, x.icon, x.title, x.sub] as [string, string, string, string])

  return (
    <div className="px-4 space-y-3 pt-1 pb-4 desk-2">
      <section className="card p-5 text-center relative">
        <button onClick={openEdit} className="absolute top-3 end-3 p-2 rounded-full bg-surface-2 text-mute" aria-label={t('עריכה', 'Edit')}><Icon name="edit" className="size-4" /></button>
        <button onClick={() => fileRef.current?.click()} className="relative inline-block" aria-label={t('החלפת תמונה', 'Change photo')}>
          <Avatar size={112} />
          <span className="absolute bottom-1 end-1 grid place-items-center size-8 rounded-full bg-venom text-white border-2 border-void"><Icon name="camera" className="size-4" /></span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickAvatar(e.target.files?.[0]); e.target.value = '' }} />
        <div className="display text-2xl mt-3">{s.profile.name || 'VENOM'}</div>
        <div className="text-sm text-mute">{[s.profile.goal, phase?.phase.name].filter(Boolean).join(' · ') || t('הוסף מטרה בעריכה', 'Add a goal via edit')}</div>
      </section>

      <section className="card p-4 grid grid-cols-3 gap-3">
        <Stat label={t('גיל', 'Age')} value={fmt(age)} />
        <Stat label={t('גובה', 'Height')} value={fmt(s.heightCm)} unit="cm" />
        <Stat label={t('משקל נוכחי', 'Current')} value={fmt(unit.show(cur), 1)} unit={unit.label} />
        <Stat label={t('משקל התחלה', 'Start')} value={fmt(unit.show(start), 1)} unit={unit.label} />
        <Stat label={t('יעד', 'Target')} value={fmt(unit.show(s.profile.targetWeightKg), 1)} unit={unit.label} />
        <Stat label={t('שינוי מצטבר', 'Change')} value={change === undefined ? '—' : `${change > 0 ? '+' : ''}${fmt(unit.show(change), 1)}`} unit={change === undefined ? undefined : unit.label} />
        <div className="col-span-3 text-xs text-mute">{t('תאריך התחלה', 'Start date')}: <span className="text-silver">{s.profile.startDate ? formatKey(s.profile.startDate, lang, { day: 'numeric', month: 'short', year: 'numeric' }) : weights[0] ? formatKey(weights[0].date, lang, { day: 'numeric', month: 'short', year: 'numeric' }) + ` (${t('שקילה ראשונה', 'first weigh-in')})` : '—'}</span></div>
      </section>

      <AccountCard />

      <section className="card p-4">
        <div className="flex gap-2 mb-3">
          {([['weight', t('משקל', 'Weight')], ['waist', t('מותן', 'Waist')], ['bf', t('% שומן', 'BF %')]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setChart(k)} className={`px-3 py-1.5 rounded-full text-xs font-semibold ${chart === k ? 'bg-venom text-white' : 'bg-surface-2 text-mute'}`}>{l}</button>
          ))}
        </div>
        {series.length > 1 ? <TrendChart data={series} lines={[{ key: 'v', name: chart === 'weight' ? unit.label : chart === 'waist' ? 'cm' : '%' }]} height={170} />
          : <p className="text-sm text-mute py-6 text-center">{t('צריך לפחות 2 מדידות כדי להציג גרף', 'Need at least 2 entries for a chart')}</p>}
      </section>

      <section className="lg:hidden card divide-y divide-white/5">
        {tools.map(([to, icon, title, sub]) => (
          <button key={to} onClick={() => nav(to)} className="w-full flex items-center gap-3 px-4 py-3 text-start">
            <span className="grid place-items-center size-9 rounded-xl bg-surface-2 text-neon"><Icon name={icon} className="size-5" /></span>
            <span className="flex-1 min-w-0"><span className="block font-semibold text-sm">{title}</span><span className="block text-xs text-mute truncate">{sub}</span></span>
            <Icon name="chevron" className="size-4 text-mute rtl:rotate-180" />
          </button>
        ))}
      </section>

      <div className="desk-full flex justify-center gap-6 text-xs text-mute py-2">
        <Link to="/legal/terms" className="min-h-[44px] grid place-items-center">{t('תנאי שימוש', 'Terms')}</Link>
        <Link to="/legal/privacy" className="min-h-[44px] grid place-items-center">{t('מדיניות פרטיות', 'Privacy')}</Link>
      </div>
      <Sheet open={edit} onClose={() => setEdit(false)} title={t('עריכת פרופיל', 'Edit profile')}>
        <div className="space-y-3">
          <Field label={t('שם', 'Name')}><TextInput value={draft.p.name} onChange={(v) => setDraft({ ...draft, p: { ...draft.p, name: v || undefined } })} /></Field>
          <Field label={t('מטרה', 'Goal')}><TextInput value={draft.p.goal} placeholder={t('למשל: מסה נקייה', 'e.g. lean bulk')} onChange={(v) => setDraft({ ...draft, p: { ...draft.p, goal: v || undefined } })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('גובה (ס״מ)', 'Height (cm)')}><NumInput value={draft.heightCm} onChange={(v) => setDraft({ ...draft, heightCm: v })} /></Field>
            <Field label={t('שנת לידה', 'Birth year')}><NumInput value={draft.birthYear} decimals={false} onChange={(v) => setDraft({ ...draft, birthYear: v })} /></Field>
            <Field label={`${t('משקל התחלה', 'Start weight')} (${unit.label})`}><NumInput value={unit.show(draft.p.startWeightKg, 2)} onChange={(v) => setDraft({ ...draft, p: { ...draft.p, startWeightKg: unit.toKg(v) } })} /></Field>
            <Field label={`${t('משקל יעד', 'Target weight')} (${unit.label})`}><NumInput value={unit.show(draft.p.targetWeightKg, 2)} onChange={(v) => setDraft({ ...draft, p: { ...draft.p, targetWeightKg: unit.toKg(v) } })} /></Field>
          </div>
          <Field label={t('תאריך התחלה', 'Start date')}><input type="date" className="field" value={draft.p.startDate ?? ''} onChange={(e) => setDraft({ ...draft, p: { ...draft.p, startDate: e.target.value || undefined } })} /></Field>
          <p className="text-xs text-mute">{t('השלב הנוכחי נלקח מ-Road to Pro.', 'Phase comes from Road to Pro.')}</p>
          <Button size="lg" className="w-full" onClick={saveEdit}>{t('שמור', 'Save')}</Button>
        </div>
      </Sheet>
    </div>
  )
}

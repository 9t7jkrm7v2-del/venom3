import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { CheckIn } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { useSettings } from '../../db/settings'
import { todayKey, addDays } from '../../lib/dates'
import { prefillCheckIn, checkInText, checkInLabels, type CheckInKind } from '../../lib/checkin'
import { compressImage } from '../../lib/image'
import { PageHeader, Card, Button, Field, TextArea, TextInput, Chip, Empty, confirmAsk, toast } from '../../components/ui'
import { BlobImage } from '../../components/BlobImage'

const LONG = new Set(['feedback', 'training', 'food', 'cardio', 'sleep', 'energy', 'questions', 'extraSummary'])

export default function CheckInPage() {
  const { t } = useT()
  const s = useSettings()
  const [tab, setTab] = useState<'edit' | 'history'>('edit')
  const [ci, setCi] = useState<CheckIn | null>(null)
  const history = useLiveQuery(() => db.checkins.orderBy('date').reverse().toArray(), []) ?? []
  const photos = useLiveQuery(() => (ci ? db.photos.where('id').anyOf(ci.photoIds).toArray() : []), [ci?.photoIds.join()]) ?? []
  const weekPhotos = useLiveQuery(() => (ci ? db.photos.where('date').between(addDays(ci.date, -6), ci.date, true, true).filter((p) => !['meal', 'background', 'avatar'].includes(p.category)).toArray() : []), [ci?.date]) ?? []

  const [auto, setAuto] = useState(false)
  useEffect(() => {
    if (ci || auto || !history.length) return
    setAuto(true)
    const draft = history.find((h) => h.status === 'draft')
    if (draft) setCi(draft)
  }, [history, ci, auto])

  const startNew = async (kind: CheckInKind) => {
    const fields = await prefillCheckIn(todayKey(), s, kind)
    const n: CheckIn = { id: uid(), date: todayKey(), fields, photoIds: [], status: 'draft', kind, createdAt: Date.now(), updatedAt: Date.now() }
    await db.checkins.add(n); setCi(n)
  }
  const save = async (next: CheckIn) => { setCi(next); await db.checkins.put({ ...next, updatedAt: Date.now() }) }
  const refill = async () => {
    if (!ci) return
    if (!(await confirmAsk(t('למשוך מחדש את הנתונים מהשבוע? שדות שמילאת ידנית יוחלפו.', 'Re-pull this week\'s data? Manually edited fields will be replaced.'), t('משוך', 'Pull'), false))) return
    const fields = await prefillCheckIn(ci.date, s, ci.kind)
    await save({ ...ci, fields: { ...fields, feedback: ci.fields.feedback, questions: ci.fields.questions } })
  }
  const copy = async () => { if (!ci) return; await navigator.clipboard.writeText(checkInText(ci.fields, ci.kind)); toast(t('הועתק — אפשר להדביק למאמן', 'Copied — paste it to your coach')) }
  const share = async () => {
    if (!ci) return
    const files = await Promise.all(photos.map((p, i) => new File([p.blob], `checkin-${ci.date}-${i + 1}.jpg`, { type: 'image/jpeg' })))
    const data: ShareData = { title: `Check-in ${ci.date}`, text: checkInText(ci.fields, ci.kind) }
    if (files.length && navigator.canShare?.({ files })) data.files = files
    try { await navigator.share(data) } catch { /* cancelled */ }
  }

  return (
    <div>
      <div className="no-print"><PageHeader title="COACH CHECK-IN" sub={`${s.coachName ?? 'Coach'} · ${t('שום דבר לא נשלח בלי שתלחץ', 'Nothing is sent unless you tap')}`} /></div>
      <div className="px-4 space-y-3">
        <div className="flex gap-2 no-print"><Chip active={tab === 'edit'} onClick={() => setTab('edit')}>{t('צ׳ק אין נוכחי', 'Current')}</Chip><Chip active={tab === 'history'} onClick={() => setTab('history')}>{t('היסטוריה', 'History')} ({history.length})</Chip></div>
        {tab === 'edit' && (!ci ? (
          <Empty action={<div className="grid gap-2 w-full max-w-xs mx-auto"><Button size="lg" onClick={() => startNew('weekly')}>{t('צ׳ק אין שבועי', 'Weekly check-in')}</Button><Button size="lg" variant="soft" onClick={() => startNew('daily')}>{t('צ׳ק אין יומי', 'Daily check-in')}</Button></div>}>{t('הטופס מתמלא לבד ממה שהזנת: השבועי מ-7 הימים האחרונים, היומי מהיום. כל שדה ניתן לעריכה.', 'Prefilled from what you logged: weekly from the last 7 days, daily from today. Every field is editable.')}</Empty>
        ) : (
          <div className="print-area space-y-3">
            <Card>
              <div className="flex justify-between items-center no-print">
                <span className="text-xs text-mute">{ci.kind === 'daily' ? t('יומי · ', 'Daily · ') : t('שבועי · ', 'Weekly · ')}{ci.status === 'sent' ? '✓ ' + t('סומן כנשלח', 'marked sent') : t('טיוטה — נשמרת אוטומטית', 'Draft — autosaved')}</span>
                <Button size="sm" variant="ghost" onClick={refill}>↻ {t('משוך נתונים', 'Re-pull data')}</Button>
              </div>
              <h2 className="display text-xl mt-1 hidden print:block">{ci.kind === 'daily' ? 'Daily' : 'Weekly'} Check-in — {ci.fields.checkInDate}</h2>
              <div className="space-y-3 mt-2" dir="ltr">
                {checkInLabels(ci.kind).map(([k, label]) => (
                  <Field key={k} label={<span className="text-silver font-semibold">{label}</span>}>
                    {LONG.has(k) ? <TextArea dir="ltr" value={ci.fields[k]} onChange={(v) => save({ ...ci, fields: { ...ci.fields, [k]: v } })} rows={2} />
                      : <TextInput dir="ltr" value={ci.fields[k]} onChange={(v) => save({ ...ci, fields: { ...ci.fields, [k]: v } })} />}
                  </Field>
                ))}
                <Field label={<span className="text-silver font-semibold">Summary</span>}><TextArea dir="ltr" value={ci.fields.extraSummary} onChange={(v) => save({ ...ci, fields: { ...ci.fields, extraSummary: v } })} rows={2} /></Field>
              </div>
            </Card>
            <Card title={t('תמונות צ׳ק אין', 'Check-in photos')}>
              <div className="grid grid-cols-3 gap-2">
                {photos.map((p) => <div key={p.id} className="relative"><BlobImage blob={p.blob} className="aspect-[3/4] w-full object-cover rounded-xl" />
                  <button className="no-print absolute top-1 end-1 size-6 rounded-full bg-black/60 text-xs" onClick={() => save({ ...ci, photoIds: ci.photoIds.filter((x) => x !== p.id) })}>✕</button></div>)}
              </div>
              <div className="no-print mt-3 space-y-2">
                {weekPhotos.filter((p) => !ci.photoIds.includes(p.id)).length > 0 && <div className="text-xs text-mute">{t('תמונות מהשבוע (הקש לצירוף):', "This week's photos (tap to attach):")}</div>}
                <div className="flex gap-2 overflow-x-auto">{weekPhotos.filter((p) => !ci.photoIds.includes(p.id)).map((p) => <button key={p.id} onClick={() => save({ ...ci, photoIds: [...ci.photoIds, p.id] })}><BlobImage blob={p.blob} className="h-20 w-16 object-cover rounded-lg opacity-60 hover:opacity-100" /></button>)}</div>
                <label className="inline-block px-3 py-1.5 text-sm rounded-lg border border-line cursor-pointer">📷 {t('העלה תמונות', 'Upload photos')}<input type="file" accept="image/*" multiple className="hidden" onChange={async (e) => {
                  const ids: string[] = []
                  for (const f of Array.from(e.target.files ?? [])) { const id = uid(); await db.photos.add({ id, date: ci.date, category: 'checkin', blob: await compressImage(f, 2000, 0.88), ts: Date.now() }); ids.push(id) }
                  await save({ ...ci, photoIds: [...ci.photoIds, ...ids] })
                }} /></label>
              </div>
            </Card>
            <Card title={t('פידבק מהמאמן ושינויים בתוכנית', 'Coach feedback & program changes')} className="no-print">
              <Field label={t('פידבק שקיבלתי', 'Feedback received')}><TextArea dir="auto" value={ci.coachFeedback} onChange={(v) => save({ ...ci, coachFeedback: v })} rows={3} /></Field>
              <Field label={t('שינויים שהמאמן ביצע', 'Changes the coach made')} className="mt-2"><TextArea dir="auto" value={ci.coachChanges} onChange={(v) => save({ ...ci, coachChanges: v })} rows={3} /></Field>
            </Card>
            <div className="grid grid-cols-2 gap-2 no-print">
              <Button onClick={copy}>📋 {t('העתק טקסט', 'Copy text')}</Button>
              <Button variant="soft" onClick={() => window.print()}>📄 {t('ייצוא PDF', 'Export PDF')}</Button>
              {'share' in navigator && <Button variant="soft" onClick={share}>↗ {t('שתף…', 'Share…')}</Button>}
              <Button variant="outline" onClick={async () => { await save({ ...ci, status: ci.status === 'sent' ? 'draft' : 'sent' }); toast(t('עודכן', 'Updated')) }}>{ci.status === 'sent' ? t('החזר לטיוטה', 'Back to draft') : t('סמן כנשלח ✓', 'Mark as sent ✓')}</Button>
            </div>
            <p className="text-[11px] text-mute no-print">{t('ייצוא PDF: נפתח חלון הדפסה — ב-iPhone בחר "שתף ← שמור לקבצים", ב-Mac בחר "שמור כ-PDF". שליחה למאמן נעשית רק על ידך (העתקה/שיתוף).', 'PDF: the print dialog opens — choose Save as PDF. Sending is always done by you.')}</p>
            <Button variant="ghost" className="w-full no-print" onClick={() => setCi(null)}>{t('סגור', 'Close')}</Button>
          </div>
        ))}
        {tab === 'history' && (history.length ? history.map((h) => (
          <Card key={h.id} onClick={() => { setCi(h); setTab('edit') }}>
            <div className="flex justify-between"><b className="num">{h.date} <span className="text-xs font-normal text-mute">{h.kind === 'daily' ? t('יומי', 'daily') : t('שבועי', 'weekly')}</span></b><span className="text-xs text-mute">{h.status === 'sent' ? '✓ sent' : 'draft'}</span></div>
            <div className="text-xs text-mute ltr text-start">{h.fields.thisWeekLbs && `${h.fields.thisWeekLbs} lbs`}{h.coachFeedback && ' · 💬 feedback'}{h.coachChanges && ' · ✎ changes'}</div>
          </Card>)) : <Empty>{t('אין היסטוריה.', 'No history.')}</Empty>)}
      </div>
    </div>
  )
}

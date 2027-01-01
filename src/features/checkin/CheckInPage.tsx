import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { CheckIn, PhotoCategory } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { useSettings, saveSettings } from '../../db/settings'
import { todayKey } from '../../lib/dates'
import { prefillCheckIn, checkInText, checkInLabels, missingFields, REQUIRED, type CheckInKind, type CheckInFormat } from '../../lib/checkin'
import { compressImage } from '../../lib/image'
import { PageHeader, Card, Button, Field, TextArea, TextInput, Chip, Empty, confirmAsk, toast, cx } from '../../components/ui'
import { BlobImage } from '../../components/BlobImage'
import { markReplyRead } from '../../cloud/sync'

const LONG = new Set(['feedback', 'training', 'food', 'cardio', 'sleep', 'energy', 'questions', 'extraSummary'])
const POSES: [PhotoCategory, string, string][] = [['front', 'חזית', 'Front'], ['side', 'צד', 'Side'], ['back', 'גב', 'Back']]

export default function CheckInPage() {
  const { t } = useT()
  const s = useSettings()
  const [tab, setTab] = useState<'edit' | 'history'>('edit')
  const [ci, setCi] = useState<CheckIn | null>(null)
  const [tried, setTried] = useState(false)
  // opening a check-in with a new coach reply marks it read (here and on the server)
  useEffect(() => { if (ci?.coachReplyNew) { void markReplyRead(ci.id); setCi({ ...ci, coachReplyNew: undefined }) } }, [ci?.id, ci?.coachReplyNew]) // eslint-disable-line react-hooks/exhaustive-deps
  const history = useLiveQuery(() => db.checkins.orderBy('date').reverse().toArray(), []) ?? []
  const photos = useLiveQuery(() => (ci ? db.photos.where('id').anyOf(ci.photoIds).toArray() : []), [ci?.photoIds.join()]) ?? []
  const linked = !!s.cloud?.coachId
  const fmtOf = (c: CheckIn): CheckInFormat => c.format ?? 'en'

  const [auto, setAuto] = useState(false)
  useEffect(() => {
    if (ci || auto || !history.length) return
    setAuto(true)
    const draft = history.find((h) => h.status === 'draft')
    if (draft) setCi(draft)
  }, [history, ci, auto])

  const format: CheckInFormat = s.checkinFormat ?? 'he'
  const startNew = async (kind: CheckInKind) => {
    const fields = await prefillCheckIn(todayKey(), s, kind, format)
    const n: CheckIn = { id: uid(), date: todayKey(), fields, photoIds: [], status: 'draft', kind, format, createdAt: Date.now(), updatedAt: Date.now() }
    await db.checkins.add(n); setCi(n); setTried(false)
  }
  const save = async (next: CheckIn) => { setCi(next); await db.checkins.put({ ...next, updatedAt: Date.now() }) }
  const refill = async () => {
    if (!ci) return
    if (!(await confirmAsk(t('למשוך מחדש את הנתונים? שדות שמילאת ידנית יוחלפו.', 'Re-pull the data? Manually edited fields will be replaced.'), t('משוך', 'Pull'), false))) return
    const fields = await prefillCheckIn(ci.date, s, ci.kind, fmtOf(ci))
    await save({ ...ci, fields: { ...fields, feedback: ci.fields.feedback, questions: ci.fields.questions } })
  }
  const missing = ci ? missingFields(ci.fields) : []
  const ready = () => { setTried(true); if (missing.length) { toast(t('יש שדות חובה ריקים, הם מסומנים באדום', 'Some required fields are empty'), 'err'); return false } return true }
  const text = () => (ci ? checkInText(ci.fields, ci.kind, fmtOf(ci)) : '')
  const copy = async () => { if (!ci || !ready()) return; await navigator.clipboard.writeText(text()); toast(t('הועתק — אפשר להדביק למאמן', 'Copied — paste it to your coach')) }
  const share = async () => {
    if (!ci || !ready()) return
    const files = await Promise.all(photos.map((p, i) => new File([p.blob], `checkin-${ci.date}-${i + 1}.jpg`, { type: 'image/jpeg' })))
    const data: ShareData = { title: `Check-in ${ci.date}`, text: text() }
    if (files.length && navigator.canShare?.({ files })) data.files = files
    try { await navigator.share(data) } catch { /* cancelled */ }
  }
  const send = async () => {
    if (!ci || !ready()) return
    await save({ ...ci, status: 'sent' })
    toast(linked ? t('נשלח למאמן ✓', 'Sent to your coach ✓') : t('סומן כנשלח ✓', 'Marked as sent ✓'))
  }
  const addPose = async (cat: PhotoCategory, file?: File) => {
    if (!ci || !file) return
    const id = uid()
    await db.photos.add({ id, date: ci.date, category: cat, blob: await compressImage(file, 2000, 0.88), ts: Date.now() })
    await save({ ...ci, photoIds: [...ci.photoIds, id] })
    toast(t('התמונה נוספה', 'Photo added'))
  }
  const status = (c: CheckIn) => c.coachReplyNew ? t('תגובה חדשה מהמאמן', 'New coach reply') : c.coachFeedback ? t('קיבלת תגובה', 'Coach replied') : c.status === 'sent' ? (linked ? t('נשלח למאמן', 'Sent') : t('סומן כנשלח', 'Marked sent')) : t('טיוטה', 'Draft')

  return (
    <div className="pb-28">
      <div className="no-print"><PageHeader title={t('צ׳ק אין', 'Check-in')} sub={linked ? t(`נשלח ל${s.cloud?.coachName ?? 'מאמן'} רק כשתלחץ "שלח"`, 'Sent to your coach only when you tap Send') : t('שום דבר לא נשלח בלי שתלחץ', 'Nothing is sent unless you tap')} /></div>
      <div className="px-4 space-y-3">
        <div className="flex gap-2 no-print"><Chip active={tab === 'edit'} onClick={() => setTab('edit')}>{t('צ׳ק אין נוכחי', 'Current')}</Chip><Chip active={tab === 'history'} onClick={() => setTab('history')}>{t('היסטוריה', 'History')} ({history.length})</Chip></div>
        {tab === 'edit' && (!ci ? (<>
          <Empty action={<div className="grid gap-2 w-full max-w-xs mx-auto"><Button size="lg" onClick={() => startNew('weekly')}>{t('צ׳ק אין שבועי', 'Weekly check-in')}</Button><Button size="lg" variant="soft" onClick={() => startNew('daily')}>{t('צ׳ק אין יומי', 'Daily check-in')}</Button></div>}>{t('הטופס מתמלא לבד ממה שהזנת: השבועי מ-7 הימים האחרונים, היומי מהיום. כל שדה ניתן לעריכה.', 'Prefilled from what you logged. Every field is editable.')}</Empty>
          {!linked && <div className="flex items-center justify-center gap-2 text-xs text-mute">{t('פורמט:', 'Format:')}
            <Chip active={format === 'he'} onClick={() => saveSettings({ checkinFormat: 'he' })}>{t('עברית · ק״ג', 'Hebrew · kg')}</Chip>
            <Chip active={format === 'en'} onClick={() => saveSettings({ checkinFormat: 'en' })}>English · lbs</Chip></div>}
        </>) : (
          <div className="print-area space-y-3 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-4 lg:space-y-0 lg:items-start print:block">
            <Card>
              <div className="flex justify-between items-center no-print">
                <span className="text-xs text-mute">{ci.kind === 'daily' ? t('יומי', 'Daily') : t('שבועי', 'Weekly')} · {status(ci)}{ci.status === 'draft' && ` · ${t('נשמר אוטומטית', 'autosaved')}`}</span>
                <Button size="sm" variant="ghost" onClick={refill}>↻ {t('משוך נתונים', 'Re-pull data')}</Button>
              </div>
              <h2 className="display text-xl mt-1 hidden print:block">{ci.kind === 'daily' ? 'Daily' : 'Weekly'} Check-in — {ci.fields.checkInDate}</h2>
              <div className="space-y-3 mt-2 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 print:block" dir={fmtOf(ci) === 'he' ? 'rtl' : 'ltr'}>
                {checkInLabels(ci.kind, fmtOf(ci)).map(([k, label]) => {
                  const req = REQUIRED.includes(k), bad = tried && missing.includes(k)
                  return (
                    <Field key={k} label={<span className={cx('font-semibold', bad ? 'text-bad' : 'text-silver')}>{label}{req && <span className="text-neon"> *</span>}</span>}>
                      {LONG.has(k) ? <TextArea dir="auto" value={ci.fields[k]} onChange={(v) => save({ ...ci, fields: { ...ci.fields, [k]: v } })} rows={2} />
                        : <TextInput dir="auto" value={ci.fields[k]} onChange={(v) => save({ ...ci, fields: { ...ci.fields, [k]: v } })} />}
                      {bad && <div className="text-xs text-bad mt-1">{t('שדה חובה', 'Required')}</div>}
                    </Field>)
                })}
                <Field label={<span className="text-silver font-semibold">{fmtOf(ci) === 'he' ? 'סיכום' : 'Summary'}</span>}><TextArea dir="auto" value={ci.fields.extraSummary} onChange={(v) => save({ ...ci, fields: { ...ci.fields, extraSummary: v } })} rows={2} /></Field>
              </div>
            </Card>
            <div className="space-y-3 lg:space-y-4">
            <Card title={t('תמונות התקדמות', 'Progress photos')}>
              <div className="grid grid-cols-3 gap-2">
                {POSES.map(([cat, he, en]) => {
                  const p = photos.find((x) => x.category === cat)
                  return (
                    <div key={cat} className="text-center">
                      {p ? <div className="relative"><BlobImage blob={p.blob} className="aspect-[3/4] w-full object-cover rounded-xl" />
                        <button className="no-print absolute top-1 end-1 size-7 rounded-full bg-black/60 text-xs" aria-label={t('הסר', 'Remove')} onClick={() => save({ ...ci, photoIds: ci.photoIds.filter((x) => x !== p.id) })}>✕</button></div>
                        : <label className="aspect-[3/4] w-full rounded-xl border border-dashed border-line grid place-items-center cursor-pointer text-mute no-print">📷<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => addPose(cat, e.target.files?.[0])} /></label>}
                      <div className="text-xs text-silver mt-1">{t(he, en)}</div>
                    </div>)
                })}
              </div>
              <p className="text-[11px] text-mute mt-2 no-print">{t('אותה תאורה, אותו מקום, בבוקר לפני אוכל. התמונות נכנסות גם להיסטוריה של העמדה.', 'Same light and spot, in the morning. Photos join the station history.')} {s.photoCloud ? t('🔒 הן נשלחות גם למאמן שלך, בתיקייה פרטית.', '🔒 They also go to your coach, in a private folder.') : t('הן נשארות בטלפון. אפשר לשתף אותן עם המאמן בפרופיל ← חשבון.', 'They stay on your phone. You can share them with your coach in Profile → Account.')}</p>
            </Card>
            {(ci.coachFeedback || ci.coachChanges || !linked) && <Card title={t('תגובת המאמן', 'Coach reply')} className={cx('no-print', linked && ci.coachFeedback && 'border-neon/60')}>
              {linked ? <><p className="text-sm whitespace-pre-wrap" dir="auto">{ci.coachFeedback}</p>{ci.coachChanges && <p className="text-sm whitespace-pre-wrap mt-2 text-silver" dir="auto">{ci.coachChanges}</p>}</>
                : <><Field label={t('פידבק שקיבלתי', 'Feedback received')}><TextArea dir="auto" value={ci.coachFeedback} onChange={(v) => save({ ...ci, coachFeedback: v })} rows={3} /></Field>
                  <Field label={t('שינויים שהמאמן ביצע', 'Changes the coach made')} className="mt-2"><TextArea dir="auto" value={ci.coachChanges} onChange={(v) => save({ ...ci, coachChanges: v })} rows={3} /></Field></>}
            </Card>}
            <div className="space-y-2 no-print">
              {ci.status !== 'sent' && <Button size="lg" className="w-full" onClick={send}>{linked ? t('שלח למאמן', 'Send to coach') : t('סמן כנשלח ✓', 'Mark as sent ✓')}</Button>}
              {ci.status === 'sent' && <Button variant="outline" className="w-full" onClick={async () => { await save({ ...ci, status: 'draft' }); toast(t('הוחזר לטיוטה', 'Back to draft')) }}>{t('החזר לטיוטה לעריכה', 'Back to draft')}</Button>}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="soft" onClick={copy}>📋 {t('העתק טקסט', 'Copy text')}</Button>
                {'share' in navigator ? <Button variant="soft" onClick={share}>↗ {t('שתף', 'Share')}</Button> : <Button variant="soft" onClick={() => { if (ready()) window.print() }}>📄 PDF</Button>}
              </div>
            </div>
            <Button variant="ghost" className="w-full no-print" onClick={() => setCi(null)}>{t('סגור', 'Close')}</Button>
            </div>
          </div>
        ))}
        {tab === 'history' && (history.length ? history.map((h) => (
          <Card key={h.id} onClick={() => { setCi(h); setTab('edit'); setTried(false) }}>
            <div className="flex justify-between"><b className="num">{h.date} <span className="text-xs font-normal text-mute">{h.kind === 'daily' ? t('יומי', 'daily') : t('שבועי', 'weekly')}</span></b><span className={cx('text-xs', h.coachFeedback ? 'text-neon' : 'text-mute')}>{status(h)}</span></div>
            {h.fields.thisWeekLbs && <div className="text-xs text-mute num">{h.fields.thisWeekLbs} {fmtOf(h) === 'he' ? t('ק״ג', 'kg') : 'lbs'}</div>}
          </Card>)) : <Empty>{t('עוד אין צ׳ק אינים. הראשון שתמלא יופיע כאן.', 'No check-ins yet.')}</Empty>)}
      </div>
    </div>
  )
}

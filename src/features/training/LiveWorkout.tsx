import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { SessionExercise, SetLog, WorkoutSession } from '../../db/types'
import type { useUnit as UU } from '../../lib/units'
import { getActiveSession, logSet, previousSets, updateSession, finishWorkout, discardWorkout, newExercise, newSet, deleteSetLog } from '../../db/training'
import { useSettings } from '../../db/settings'
import { useIsTrainee } from '../../db/role'
import { useT, SET_TYPES, muscleLabel } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { timers, useNow, useTimer } from '../../lib/timers'
import { fmtDuration } from '../../lib/dates'
import { suggestProgression, isNum } from '../../lib/calc'
import { Button, Card, Sheet, NumInput, TextInput, TextArea, Toggle, Empty, confirmAsk, toast, cx } from '../../components/ui'
import { SortableList } from '../../components/Sortable'
import { RestBar } from '../timers/TimerWidgets'
import { ExerciseForm } from './ExerciseForm'
import { ExercisePicker } from './ExerciseLibrary'
import { Logo } from '../../components/Splash'
import { useExName } from '../../lib/exName'

type Draft = { weight?: number; reps?: number; rir?: number; rpe?: number; notes?: string; pain?: boolean }
const draftKey = (sid: string) => `venom.drafts.${sid}`

export default function LiveWorkout() {
  const xn = useExName()
  const { t, lang } = useT()
  const nav = useNavigate()
  const s = useSettings()
  const unit = useUnit()
  const now = useNow()
  const rest = useTimer('rest')
  const trainee = useIsTrainee()
  const session = useLiveQuery(() => getActiveSession(), [])
  const logs = useLiveQuery(() => (session ? db.sets.where('sessionId').equals(session.id).toArray() : []), [session?.id]) ?? []
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [prev, setPrev] = useState<SetLog[]>([])
  const [expanded, setExpanded] = useState<string | null>(null)
  const [pr, setPr] = useState<string[] | null>(null)
  const [sheet, setSheet] = useState<null | 'replace' | 'swapCustom' | 'add' | 'custom' | 'order' | 'finish' | 'notes'>(null)
  const [finishNotes, setFinishNotes] = useState('')
  const [customReplace, setCustomReplace] = useState('')

  useEffect(() => { if (session) try { setDrafts(JSON.parse(localStorage.getItem(draftKey(session.id)) || '{}')) } catch { /* ignore */ } }, [session?.id])
  const saveDraft = (k: string, d: Draft) => setDrafts((all) => { const n = { ...all, [k]: { ...all[k], ...d } }; if (session) localStorage.setItem(draftKey(session.id), JSON.stringify(n)); return n })

  const idx = session ? Math.min(session.currentIndex, Math.max(0, session.exercises.length - 1)) : 0
  const ex: SessionExercise | undefined = session?.exercises[idx]
  useEffect(() => { if (ex && session) previousSets(ex.name, session.id).then(setPrev) }, [ex?.name, session?.id])
  const suggestion = useMemo(() => (ex ? suggestProgression(prev, ex.sets.find((x) => x.type !== 'warmup')?.reps) : { kind: 'none' as const }), [prev, ex])

  // Auto rest: once weight + reps are typed for an open set, log it and start the rest timer
  // 1.5s after typing stops (or immediately when the reps field loses focus).
  const busy = useRef(new Set<string>())
  const autoRef = useRef<() => void>(() => {})
  useEffect(() => { const tm = setTimeout(() => autoRef.current(), 1500); return () => clearTimeout(tm) }, [drafts, logs.length, ex?.id])

  if (session === undefined) return <div className="p-10" />
  if (!session) return (
    <div className="p-6 pt-safe"><Empty action={<Button onClick={() => nav('/train')}>{t('לאימונים', 'Go to Train')}</Button>}>{t('אין אימון פעיל.', 'No active workout.')}</Empty></div>
  )
  const exs = session.exercises
  const patch = (p: Partial<WorkoutSession>) => updateSession(session.id, p)
  const setExs = (next: SessionExercise[], cur = idx) => patch({ exercises: next, currentIndex: Math.max(0, Math.min(cur, next.length - 1)) })
  const logFor = (exId: string, i: number) => logs.find((l) => l.sessionExerciseId === exId && l.setIndex === i)
  const totalDone = logs.filter((l) => l.completed).length

  // Auto rest (see hooks above the early returns).
  const readyIdx = (): number => {
    if (!ex) return -1
    return ex.sets.findIndex((_, i) => { const d = drafts[`${ex.id}:${i}`]; return !!d && isNum(d.weight) && isNum(d.reps) && !logFor(ex.id, i) })
  }
  autoRef.current = () => { const i = readyIdx(); if (i >= 0) void complete(i) }
  const autoNow = (i: number) => { if (!ex) return; const d = drafts[`${ex.id}:${i}`]; if (d && isNum(d.weight) && isNum(d.reps) && !logFor(ex.id, i)) void complete(i) }

  async function complete(i: number) {
    if (!ex || !session) return
    const k = `${ex.id}:${i}`
    if (busy.current.has(k)) return
    busy.current.add(k)
    try { await doComplete(i, k) } finally { setTimeout(() => busy.current.delete(k), 800) }
  }
  async function doComplete(i: number, k: string) {
    if (!ex || !session) return
    const existing = logFor(ex.id, i)
    const d = { ...drafts[k] }
    const plan = ex.sets[i]
    const weight = d.weight ?? existing?.weight ?? plan?.weight ?? prev[i]?.weight
    const reps = d.reps ?? existing?.reps
    if (!isNum(reps)) { toast(t('הזן מספר חזרות', 'Enter reps'), 'err'); return }
    const { prs } = await logSet(session, ex, i, { weight, reps, rir: d.rir ?? existing?.rir, rpe: d.rpe ?? existing?.rpe, notes: d.notes ?? existing?.notes, pain: d.pain ?? existing?.pain, completed: true, skipped: false, ts: Date.now() })
    setExpanded(null)
    if (prs.length) { setPr(prs); setTimeout(() => setPr(null), 3200) }
    const restSec = plan?.restSec ?? ex.restSec ?? s.defaultRestSec
    const nextInSuperset = ex.supersetGroup && exs[idx + 1]?.supersetGroup === ex.supersetGroup
    if (restSec > 0 && !nextInSuperset) { timers.startCountdown('rest', restSec * 1000, i + 1 < ex.sets.length ? `${xn(ex.name)} · ${t('סט', 'set')} ${i + 2}` : `${t('הבא', 'Next')}: ${exs[idx + 1] ? xn(exs[idx + 1].name) : '—'}`) }
    if (nextInSuperset) patch({ currentIndex: idx + 1 })
  }
  async function skip(i: number) {
    if (!ex) return
    await logSet(session!, ex, i, { completed: false, skipped: true, weight: undefined, reps: undefined })
  }
  const updEx = (p: Partial<SessionExercise>) => setExs(exs.map((x, j) => (j === idx ? { ...x, ...p } : x)))

  const showRir = !!(ex && (ex.rir || ex.sets.some((x) => x.rir !== undefined)))
  const cols = showRir ? 'grid-cols-[2.2rem_4.6rem_1fr_1fr_3rem_3.2rem]' : 'grid-cols-[2.2rem_4.8rem_1fr_1fr_3.4rem]'
  const isLast = idx >= exs.length - 1
  const exDone = !!ex && ex.sets.length > 0 && ex.sets.every((_, i) => logFor(ex.id, i))
  const target = ex ? targetText(ex, unit) : ''
  const isImg = (u?: string) => !!u && /\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(u)
  const openFinish = () => { setFinishNotes(session.notes ?? ''); setSheet('finish') }

  return (
    <div className={cx('min-h-dvh lg:max-w-4xl lg:mx-auto', rest ? 'pb-40' : 'pb-10')}>
      {/* header */}
      <header className="pt-safe px-4 pb-2 sticky top-0 z-20 bg-void/90 backdrop-blur border-b border-line">
        <div className="flex items-center justify-between gap-2">
          <button onClick={() => nav('/')} className="text-mute text-sm">‹ {t('בית', 'Home')}</button>
          <div className="text-center min-w-0">
            <div className="text-[11px] text-mute truncate">{session.name}{session.deload && ' · DELOAD'}</div>
            <div className="num ltr font-black text-lg text-neon leading-tight">{fmtDuration(now - session.startedAt)}</div>
          </div>
          <Button size="sm" variant="soft" onClick={openFinish}>{t('סיום', 'Finish')}</Button>
        </div>
        {exs.length > 0 && (
          <div className="flex gap-1 mt-2">{exs.map((x, j) => {
            const done = x.sets.length > 0 && x.sets.every((_, i) => logFor(x.id, i))
            return <button key={x.id} aria-label={x.name} onClick={() => patch({ currentIndex: j })} className={cx('h-1.5 flex-1 rounded-full transition', j === idx ? 'bg-neon glow' : done ? 'bg-venom/70' : x.skipped ? 'bg-line/40' : 'bg-line')} />
          })}</div>
        )}
      </header>

      <div className="px-4 pt-3 space-y-3">
        {!ex ? (
          <Empty action={<Button onClick={() => setSheet('add')}>+ {t('הוסף תרגיל', 'Add exercise')}</Button>}>{t('אימון ללא תרגילים. הוסף תרגיל כדי להתחיל.', 'No exercises yet. Add one to begin.')}</Empty>
        ) : (<>
          <Card className="!p-4">
            <div className="text-xs text-mute">{t('תרגיל', 'Exercise')} {idx + 1}/{exs.length}{ex.muscle && ` · ${muscleLabel(ex.muscle, lang)}`}{ex.supersetGroup && <span className="text-neon"> · SUPERSET {ex.supersetGroup}</span>}</div>
            <div className="flex items-start gap-3 mt-1">
              <div className="flex-1 min-w-0"><h2 className="display text-3xl leading-tight text-start break-words" dir="auto">{xn(ex.name)}</h2>{xn(ex.name) !== ex.name && <div className="text-xs text-mute ltr text-start mt-0.5">{ex.name}</div>}</div>
              {isImg(ex.mediaUrl) ? <a href={ex.mediaUrl} target="_blank" rel="noreferrer noopener"><img src={ex.mediaUrl} alt="" className="size-16 rounded-xl object-cover" /></a>
                : ex.mediaUrl && <a href={ex.mediaUrl} target="_blank" rel="noreferrer noopener" className="shrink-0 text-xs px-2.5 py-1.5 rounded-lg bg-venom/20 text-neon">▶ {t('הדגמה', 'Demo')}</a>}
            </div>
            {target && <div className="mt-2 text-sm"><span className="text-mute">{t('יעד', 'Target')}: </span><span className="num ltr inline-block font-semibold">{target}</span></div>}
            {(ex.tempo || ex.rpe || ex.rom || ex.perSide) && <div className="text-xs text-mute mt-1 ltr text-start">{[ex.tempo && `Tempo ${ex.tempo}`, ex.rpe && `RPE ${ex.rpe}`, ex.rom && `ROM ${ex.rom}`, ex.perSide && 'per side'].filter(Boolean).join(' · ')}</div>}
            {(ex.coachNotes || ex.personalNotes) && (
              <div className="mt-3 space-y-1.5 text-sm">
                {ex.coachNotes && <div className="bg-venom/10 border border-venom/25 rounded-xl p-2.5"><span className="text-neon text-xs font-bold">{t('טכניקה', 'Technique')}: </span><span dir="auto">{ex.coachNotes}</span></div>}
                {ex.personalNotes && <div className="bg-surface-2 rounded-xl p-2.5"><span className="text-mute text-xs font-bold">{t('שלי', 'Me')}: </span><span dir="auto">{ex.personalNotes}</span></div>}
              </div>
            )}
            {suggestion.kind !== 'none' && (
              <div className="mt-2 text-xs text-neon/80">💡 {suggestion.kind === 'weight'
                ? t(`הצעה בלבד: הגעת לראש הטווח בכל הסטים — אפשר לשקול ${unit.show(suggestion.weight)} ${unit.label}. התוכנית של המאמן לא משתנה.`, `Suggestion only: top of range on all sets — consider ${unit.show(suggestion.weight)} ${unit.label}. Coach plan unchanged.`)
                : t('הצעה בלבד: נסה להוסיף חזרה בטווח לפני העלאת משקל.', 'Suggestion only: add reps within range before adding weight.')}</div>
            )}
          </Card>

          {/* sets table */}
          <div className="space-y-1.5">
            <div className={cx('grid gap-1.5 px-2 text-[10px] text-mute tracking-wider text-center', cols)}>
              <span>SET</span><span>PREVIOUS</span><span>{unit.label.toUpperCase()}</span><span>REPS</span>{showRir && <span>RIR</span>}<span>✓</span>
            </div>
            {ex.sets.map((ps, i) => {
              const k = `${ex.id}:${i}`, log = logFor(ex.id, i), d = drafts[k] ?? {}
              const done = !!log?.completed, skipped = !!log?.skipped
              const editing = expanded === k
              const pv = prev.filter((p) => p.completed)[i]
              return (
                <div key={ps.id} className={cx('card !rounded-2xl p-1.5 transition', done && 'border-venom/60 bg-venom/10', skipped && 'opacity-50')}>
                  <div className={cx('grid gap-1.5 items-center', cols)}>
                    <button onClick={() => setExpanded(editing ? null : k)} className="text-center" aria-label={t('אפשרויות סט', 'Set options')}>
                      <div className="font-black num">{i + 1}</div>{ps.type !== 'working' && <div className="text-[9px] text-neon">{SET_TYPES[ps.type].short}</div>}
                    </button>
                    <button className="text-[11px] text-mute num ltr truncate" disabled={!pv} title={t('העתק', 'Copy')} onClick={() => pv && saveDraft(k, { weight: pv.weight, reps: pv.reps })}>
                      {pv ? `${unit.show(pv.weight) ?? '—'}×${pv.reps ?? '—'}` : '—'}
                    </button>
                    <NumInput aria-label="weight" className="!py-2.5 !px-1 text-center text-lg font-bold" value={d.weight !== undefined ? unit.show(d.weight, 2) : unit.show(log?.weight, 2)} placeholder={ps.weight !== undefined ? String(unit.show(ps.weight)) : '—'}
                      onChange={(v) => saveDraft(k, { weight: unit.toKg(v) })} />
                    <NumInput aria-label="reps" decimals={false} className="!py-2.5 !px-1 text-center text-lg font-bold" value={d.reps ?? log?.reps} placeholder={ps.reps || '—'} onChange={(v) => saveDraft(k, { reps: v })} onBlur={() => autoNow(i)} />
                    {showRir && <NumInput aria-label="RIR" className="!py-2.5 !px-1 text-center" value={d.rir ?? log?.rir} placeholder={ps.rir !== undefined ? String(ps.rir) : ex.rir || '—'} onChange={(v) => saveDraft(k, { rir: v })} />}
                    <button onClick={() => complete(i)} aria-label="complete set"
                      className={cx('h-11 rounded-xl text-xl font-black transition active:scale-90', done ? 'bg-venom text-white glow' : 'bg-surface-2 text-mute border border-line')}>✓</button>
                  </div>
                  {log?.isPR && <div className="text-[10px] text-neon text-center mt-1 font-bold tracking-widest">🏆 PERSONAL RECORD</div>}
                  {editing && (
                    <div className="mt-2 space-y-2 border-t border-line pt-2 px-1">
                      <div className="grid grid-cols-2 gap-2">
                        <label className="text-xs text-mute">RPE<NumInput value={d.rpe ?? log?.rpe} onChange={(v) => saveDraft(k, { rpe: v })} /></label>
                        <div className="pt-4"><Toggle checked={!!(d.pain ?? log?.pain)} onChange={(v) => saveDraft(k, { pain: v })} label={t('כאב/אי נוחות', 'Pain')} /></div>
                      </div>
                      <TextInput value={d.notes ?? log?.notes} onChange={(v) => saveDraft(k, { notes: v })} placeholder={t('הערה על הסט', 'Set note')} />
                      <div className="flex gap-2 flex-wrap">
                        <Button size="sm" variant="outline" onClick={() => skip(i)}>{t('דלג על סט', 'Skip set')}</Button>
                        {log && <Button size="sm" variant="ghost" onClick={() => deleteSetLog(log.id)}>{t('בטל רישום', 'Undo log')}</Button>}
                        <Button size="sm" variant="ghost" className="text-bad" onClick={() => updEx({ sets: ex.sets.filter((_, j) => j !== i) })} disabled={!!log}>{t('הסר סט', 'Remove')}</Button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
            <div className="text-[11px] text-mute text-center">{t('הזנת משקל וחזרות שומרת את הסט ומפעילה את טיימר המנוחה לבד. לחיצה על מספר הסט: RPE, הערה, דילוג. לחיצה על Previous מעתיקה.', 'Weight + reps saves the set and starts rest automatically. Tap set # for RPE/notes/skip. Tap Previous to copy.')}</div>
          </div>

          <div className="pt-1">
            {isLast
              ? <Button size="xl" className="w-full" onClick={openFinish}>✓ Finish Workout</Button>
              : <Button size="xl" className={cx('w-full', exDone && 'glow')} onClick={() => patch({ currentIndex: idx + 1 })}>Next Exercise {lang === 'he' ? '←' : '→'}</Button>}
          </div>
          <div className="flex flex-wrap gap-1 justify-center">
            {idx > 0 && <Button size="sm" variant="ghost" onClick={() => patch({ currentIndex: idx - 1 })}>{lang === 'he' ? '→' : '←'} {t('הקודם', 'Prev')}</Button>}
            <Button size="sm" variant="ghost" onClick={() => updEx({ sets: [...ex.sets, newSet({ type: ex.sets.at(-1)?.type ?? 'working', reps: ex.sets.at(-1)?.reps, weight: ex.sets.at(-1)?.weight, restSec: ex.sets.at(-1)?.restSec })] })}>+ {t('סט', 'Set')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setSheet('replace')}>⇄ {t('החלף', 'Swap')}</Button>
            {!trainee && <Button size="sm" variant="ghost" onClick={() => setSheet('add')}>+ {t('תרגיל', 'Exercise')}</Button>}
            <Button size="sm" variant="ghost" onClick={() => setSheet('order')}>↕ {t('סדר', 'Reorder')}</Button>
            <Button size="sm" variant="ghost" onClick={() => { updEx({ skipped: !ex.skipped }); if (!ex.skipped && !isLast) patch({ currentIndex: idx + 1 }) }}>{ex.skipped ? t('בטל דילוג', 'Unskip') : t('דלג', 'Skip')}</Button>
            <Button size="sm" variant="ghost" onClick={() => nav(`/train/exercise/${encodeURIComponent(ex.name.trim().toLowerCase().replace(/\s+/g, ' '))}`)}>📈 {t('היסטוריה', 'History')}</Button>
          </div>
        </>)}
        <div className="text-center text-xs text-mute pt-1">{totalDone} {t('סטים נשמרו', 'sets saved')} · {t('כל סט נשמר מיד', 'each set saves instantly')}</div>
      </div>

      {/* Compact rest timer — bottom bar, never covers the exercise */}
      {rest && <RestBar />}

      {/* PR celebration */}
      {pr && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-void/80 backdrop-blur-sm pointer-events-none">
          <div className="text-center animate-pop">
            <div className="flex justify-center mb-4"><Logo size={110} /></div>
            <div className="display text-3xl text-neon text-glow">NEW PERSONAL RECORD</div>
            <div className="display text-xl text-white mt-1 tracking-[.3em]">EVOLUTION UNLOCKED.</div>
            <div className="text-sm text-mute mt-3">{pr.map((k) => ({ weight: t('שיא משקל', 'Weight PR'), reps: t('שיא חזרות במשקל הזה', 'Rep PR at this weight'), e1rm: t('שיא 1RM משוער', 'Estimated 1RM PR') }[k])).join(' · ')}</div>
          </div>
        </div>
      )}

      <Sheet open={sheet === 'replace'} onClose={() => setSheet(null)} title={t('החלפת תרגיל', 'Swap exercise')}>
        {ex && <div className="space-y-2">
          <p className="text-xs text-mute">{trainee ? t('אפשר להחליף רק לחלופות שהמאמן אישר. ההחלפה חלה על האימון הזה בלבד.', 'Only coach-approved alternatives. Applies to this workout only.') : t('ההחלפה חלה רק על האימון הזה. התוכנית לא משתנה.', 'Applies to this workout only. The program is unchanged.')}</p>
          {(ex.alternatives ?? []).map((a) => <Button key={a} variant="outline" className="w-full" dir="auto" onClick={() => { updEx({ name: a, alternatives: [...new Set([ex.name, ...(ex.alternatives ?? []).filter((x) => x !== a)])] }); setSheet(null) }}>{xn(a)}</Button>)}
          {trainee && !(ex.alternatives ?? []).length && <div className="text-sm text-mute text-center py-3">{t('המאמן לא הגדיר חלופות לתרגיל הזה. אם המכשיר תפוס, אפשר לדלג או לשנות את הסדר.', 'Your coach set no alternatives for this exercise. You can skip it or change the order.')}</div>}
          {!trainee && <ExercisePicker muscle={ex.muscle ?? ''} note={t('ההצעות מסוננות לאותה קבוצת שריר. אפשר לשנות בסינון.', 'Filtered to the same muscle group.')}
            onPick={(e) => { updEx({ name: e.name, muscle: e.muscle ?? ex.muscle, alternatives: [...new Set([ex.name, ...(ex.alternatives ?? []).filter((x) => x !== e.name)])] }); setSheet(null) }}
            onCustom={() => setSheet('swapCustom')} />}
        </div>}
      </Sheet>
      <Sheet open={sheet === 'swapCustom'} onClose={() => setSheet(null)} title={t('תרגיל שלא במאגר', 'Custom exercise')}>
        {ex && <div className="flex gap-2"><TextInput dir="ltr" value={customReplace} onChange={setCustomReplace} placeholder={t('שם התרגיל…', 'Exercise name…')} />
          <Button disabled={!customReplace.trim()} onClick={() => { updEx({ name: customReplace.trim(), alternatives: [...new Set([ex.name, ...(ex.alternatives ?? [])])] }); setCustomReplace(''); setSheet(null) }}>{t('החלף', 'Swap')}</Button></div>}
      </Sheet>
      <Sheet open={sheet === 'add' || sheet === 'custom'} onClose={() => setSheet(null)} title={t('הוספת תרגיל', 'Add exercise')}>
        {sheet === 'add' ? <ExercisePicker onPick={(e) => { const next = [...exs, { ...e }]; setExs(next, next.length - 1); setSheet(null) }} onCustom={() => setSheet('custom')} />
          : <ExerciseForm value={newExercise()} saveLabel={t('הוסף לאימון', 'Add to workout')} onSave={(e) => { const next = [...exs, { ...e }]; setExs(next, next.length - 1); setSheet(null) }} />}
      </Sheet>
      <Sheet open={sheet === 'order'} onClose={() => setSheet(null)} title={t('סדר תרגילים', 'Reorder')}>
        <SortableList items={exs} onReorder={(next) => setExs(next, next.findIndex((x) => x.id === ex?.id))} render={(x, h, i) => (
          <div className="flex items-center gap-2 bg-surface-2 rounded-xl p-2 mb-2">{h}<span className="num text-mute">{i + 1}</span><span className="flex-1 text-start" dir="auto">{xn(x.name)}</span></div>
        )} />
      </Sheet>
      <Sheet open={sheet === 'finish'} onClose={() => setSheet(null)} title={t('סיום אימון', 'Finish workout')}>
        <div className="space-y-3">
          <div className="text-sm text-silver">{totalDone} {t('סטים הושלמו', 'sets completed')} · {fmtDuration(now - session.startedAt)}</div>
          <TextArea value={finishNotes} onChange={setFinishNotes} placeholder={t('הערות לאימון (תחושה, אנרגיה, פאמפ…)', 'Workout notes')} />
          <Button size="lg" className="w-full" onClick={async () => { await finishWorkout(session.id, finishNotes || undefined); timers.clear('rest'); localStorage.removeItem(draftKey(session.id)); toast('💜 ' + t('אימון נשמר', 'Workout saved')); nav(`/train/session/${session.id}`) }}>✓ {t('שמור וסיים', 'Save & finish')}</Button>
          <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק את האימון וכל הסטים שנרשמו בו? לא ניתן לשחזר.', 'Discard this workout and all its sets? This cannot be undone.'), t('מחק אימון', 'Discard'))) { await discardWorkout(session.id); timers.clear('rest'); nav('/train') } }}>{t('בטל ומחק אימון', 'Discard workout')}</Button>
        </div>
      </Sheet>
    </div>
  )
}

/** "3 × 8-10 @ 80 kg" built only from what the plan actually contains. */
function targetText(ex: SessionExercise, unit: ReturnType<typeof UU>): string {
  const work = ex.sets.filter((x) => x.type !== 'warmup')
  if (!work.length) return ''
  const reps = [...new Set(work.map((x) => x.reps).filter(Boolean))]
  const ws = [...new Set(work.map((x) => x.weight).filter((w): w is number => w !== undefined))]
  return [`${work.length} × ${reps.length ? reps.join('/') : '—'}`, ws.length ? `@ ${ws.map((w) => unit.show(w)).join('/')} ${unit.label}` : ''].filter(Boolean).join(' ')
}

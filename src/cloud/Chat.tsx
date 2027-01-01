import { useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useT } from '../lib/i18n'
import { useSettings, saveSettings } from '../db/settings'
import { PageHeader, Card, Button, Empty, toast, cx } from '../components/ui'
import { useDesktop } from '../lib/useDesktop'
import { cloud } from './client'
import { fetchMessages, sendMessage, markMessagesRead, type Message } from './sync'

const time = (iso: string) => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' })

/** One coach–trainee conversation. Polls while open; marks the other side's messages read. */
export function Chat({ traineeId, me, otherName, canSend = true, lockedNote, tall, onRead, onSent }: { traineeId: string; me: string; otherName?: string; canSend?: boolean; lockedNote?: string; tall?: boolean; onRead?: () => void; onSent?: () => void }) {
  const { t } = useT()
  const [msgs, setMsgs] = useState<Message[] | null | undefined>(undefined)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const load = async () => {
    const sb = await cloud()
    const m = await fetchMessages(sb, traineeId)
    setMsgs(m)
    if (m?.some((x) => x.sender_id !== me && !x.read_at)) { await markMessagesRead(sb, traineeId); onRead?.() }
  }
  useEffect(() => {
    void load().catch(() => setMsgs(null))
    const iv = setInterval(() => { if (document.visibilityState === 'visible') void load().catch(() => {}) }, 8000)
    return () => clearInterval(iv)
  }, [traineeId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs?.length])
  const send = async () => {
    if (!body.trim() || busy) return
    setBusy(true)
    try { const m = await sendMessage(await cloud(), traineeId, me, body); setMsgs([...(msgs ?? []), m]); setBody(''); onSent?.() } catch (e) { toast((e as Error).message, 'err') }
    setBusy(false)
  }
  if (msgs === undefined) return <div className="text-center text-mute py-6">…</div>
  if (msgs === null) return <Card><div className="text-sm text-mute">{t('ההודעות עוד לא זמינות בשרת, או שאין חיבור לאינטרנט.', 'Messages are not available yet, or you are offline.')}</div></Card>
  return (
    <div className={cx('space-y-3', tall && 'flex flex-col h-[calc(100dvh-13rem)] min-h-80')}>
      <Card className={tall ? 'flex-1 min-h-0 flex flex-col' : undefined}>
        {!msgs.length ? <Empty>{t(`עוד אין הודעות. אפשר לכתוב ל${otherName ?? 'צד השני'} כאן.`, `No messages yet. Write to ${otherName ?? 'them'} here.`)}</Empty>
          : <div className={cx('flex flex-col gap-2 overflow-y-auto', tall ? 'flex-1 min-h-0' : 'max-h-[60dvh]')}>
            {msgs.map((m, i) => {
              const mine = m.sender_id === me, newDay = i === 0 || dayOf(msgs[i - 1].created_at) !== dayOf(m.created_at)
              return (<div key={m.id} className="flex flex-col">
                {newDay && <div className="text-center text-[11px] text-mute my-1">{dayOf(m.created_at)}</div>}
                <div className={cx('max-w-[82%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words', mine ? 'self-start bg-venom/30 text-white rounded-se-md' : 'self-end bg-surface-2 text-silver rounded-ss-md')} dir="auto">
                  {m.body}
                  <div className="text-[10px] text-mute mt-1 num ltr text-end">{time(m.created_at)}{mine && (m.read_at ? ' ✓✓' : ' ✓')}</div>
                </div>
              </div>)
            })}
            <div ref={end} />
          </div>}
      </Card>
      {canSend ? <div className="flex gap-2 items-end">
        <textarea className="field flex-1 min-h-12 max-h-40" dir="auto" rows={2} placeholder={t('כתוב הודעה…', 'Write a message…')} value={body} onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => { if (tall && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }} />
        <Button disabled={busy || !body.trim() || body.length > 4000} onClick={send}>{t('שלח', 'Send')}</Button>
      </div> : <div className="text-xs text-mute text-center">{lockedNote}</div>}
      <p className="text-[11px] text-mute text-center">🔒 {t('רק אתה והצד השני רואים את השיחה. נאכף בשרת.', 'Only the two of you can see this conversation. Enforced on the server.')}</p>
    </div>
  )
}

/** Trainee: conversation with my coach. */
export default function MessagesPage() {
  const { t } = useT()
  const wide = useDesktop()
  const s = useSettings()
  const c = s.cloud
  useEffect(() => { if (s.unreadMsgs) void saveSettings({ unreadMsgs: 0 }) }, [s.unreadMsgs])
  if (c?.role === 'coach') return <Navigate to="/coach" replace />
  return (
    <div>
      <PageHeader title={t('הודעות למאמן', 'Messages')} sub={c?.coachName} />
      <div className="px-4 lg:max-w-4xl">
        {!c?.coachId ? <Empty>{t('הודעות זמינות כשמחוברים למאמן.', 'Messages are available when linked to a coach.')}</Empty>
          : <Chat traineeId={c.userId} me={c.userId} otherName={c.coachName ?? t('המאמן', 'your coach')} canSend={s.access?.ok !== false} lockedNote={t('תקופת הליווי הסתיימה. אפשר לקרוא, אבל לא לשלוח.', 'Your coaching period ended. You can read but not send.')} tall={wide} />}
      </div>
    </div>
  )
}

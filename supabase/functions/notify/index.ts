// VENOM 3.0 — sends a push notification to the other side after a message, a check-in reply or a new check-in.
// Called by the app with the sender's sign-in. The function checks on the server that the sender really wrote it,
// finds who should get it, and sends a short notice with NO personal content (no message text, no names).
// Nothing is sent on Shabbat (Jerusalem sunset times) or inside the receiver's own Shabbat setting.
import webpush from 'npm:web-push@3.6.7'
import { createECDH, hkdfSync } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { shabbatNow, type ShabbatCfg } from './shabbat.ts'

const ORIGINS = ['https://9t7jkrm7v2-del.github.io', 'capacitor://localhost', 'http://localhost:4179', 'http://localhost:5173']
const cors = (o: string | null) => ({
  'Access-Control-Allow-Origin': o && ORIGINS.includes(o) ? o : ORIGINS[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Vary': 'Origin',
})
const FRESH_MS = 10 * 60 * 1000

// The push signing key is derived on the server from the project's own secret key, so it is never written in code,
// never stored, and never passes through anyone's hands. The app fetches only the public half (GET).
const SECRET = Deno.env.get('VAPID_PRIVATE_KEY') ? '' : Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
function vapidKeys() {
  if (Deno.env.get('VAPID_PRIVATE_KEY')) return { publicKey: Deno.env.get('VAPID_PUBLIC_KEY')!, privateKey: Deno.env.get('VAPID_PRIVATE_KEY')! }
  for (let i = 0; ; i++) {
    const priv = Buffer.from(hkdfSync('sha256', SECRET, 'venom3', 'vapid-p256-' + i, 32))
    try { const e = createECDH('prime256v1'); e.setPrivateKey(priv); return { publicKey: e.getPublicKey().toString('base64url'), privateKey: priv.toString('base64url') } } catch { /* out of range: next */ }
  }
}
const VAPID = vapidKeys()
webpush.setVapidDetails('mailto:Liavbabon@gmail.com', VAPID.publicKey, VAPID.privateKey)
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

type Job = { to: string; pref: 'messages' | 'replies' | 'checkins'; key: string; title: string; url: string }

async function plan(uid: string, b: Record<string, string>): Promise<Job | string> {
  const fresh = (t: string) => Date.now() - Date.parse(t) < FRESH_MS
  const coachOf = async (trainee: string) => (await admin.from('profiles').select('coach_id').eq('id', trainee).single()).data?.coach_id as string | undefined
  if (b.kind === 'message') {
    const { data: m } = await admin.from('messages').select('id,trainee_id,sender_id,created_at').eq('id', b.id).single()
    if (!m || m.sender_id !== uid || !fresh(m.created_at)) return 'not yours or too old'
    if (m.sender_id === m.trainee_id) { const c = await coachOf(m.trainee_id); return c ? { to: c, pref: 'messages', key: 'm:' + m.id, title: 'הודעה חדשה ממתאמן', url: './#/coach' } : 'no coach' }
    return { to: m.trainee_id, pref: 'messages', key: 'm:' + m.id, title: 'הודעה חדשה מהמאמן', url: './#/messages' }
  }
  if (b.kind === 'reply') {
    const { data: r } = await admin.from('checkin_replies').select('trainee_id,checkin_id,coach_id,updated_at').eq('trainee_id', b.trainee_id).eq('checkin_id', b.checkin_id).single()
    if (!r || r.coach_id !== uid || !fresh(r.updated_at)) return 'not yours or too old'
    return { to: r.trainee_id, pref: 'replies', key: `r:${r.trainee_id}:${r.checkin_id}:${r.updated_at}`, title: 'קיבלת תגובה מהמאמן לצ׳ק אין', url: './#/more/checkin' }
  }
  if (b.kind === 'checkin') {
    const { data: c } = await admin.from('trainee_records').select('trainee_id,id,data,updated_at').eq('trainee_id', uid).eq('tbl', 'checkins').eq('id', b.id).single()
    if (!c || (c.data as { status?: string })?.status !== 'sent' || !fresh(c.updated_at)) return 'not a sent check-in'
    const coach = await coachOf(uid)
    return coach ? { to: coach, pref: 'checkins', key: 'c:' + uid + ':' + c.id, title: 'צ׳ק אין חדש ממתאמן', url: './#/coach' } : 'no coach'
  }
  return 'unknown kind'
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get('Origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers: h })
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...h, 'Content-Type': 'application/json' } })
  if (req.method === 'GET') return json({ publicKey: VAPID.publicKey })
  try {
    const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: { user } } = await admin.auth.getUser(jwt)
    if (!user) return json({ error: 'sign in' }, 401)
    const job = await plan(user.id, await req.json())
    if (typeof job === 'string') return json({ sent: 0, skipped: job })
    const { error: dup } = await admin.from('push_sent').insert({ key: job.key })
    if (dup) return json({ sent: 0, skipped: 'already sent' })
    const { data: subs } = await admin.from('push_subscriptions').select('endpoint,p256dh,auth,prefs,shabbat').eq('user_id', job.to)
    let sent = 0, held = 0
    for (const s of subs ?? []) {
      if ((s.prefs as Record<string, boolean>)?.[job.pref] === false) continue
      if (shabbatNow(new Date(), s.shabbat as ShabbatCfg | null)) { held++; continue }
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: job.title, body: 'VENOM 3.0', url: job.url, tag: job.pref }), { TTL: 6 * 3600, urgency: 'normal' })
        sent++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('user_id', job.to).eq('endpoint', s.endpoint)
      }
    }
    return json({ sent, held })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})

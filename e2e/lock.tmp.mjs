import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
let ok = false
await p.route('**/yestnxamfnmcyqxnwfsk.supabase.co/**', async (r) => {
  const u = r.request().url()
  if (u.includes('/auth/v1/user')) return r.fulfill({ body: JSON.stringify({ id: 't1', aud: 'authenticated', email: 't@x' }), contentType: 'application/json' })
  if (u.includes('my_access')) return r.fulfill({ body: JSON.stringify({ ok, until: ok ? null : '2026-12-01T00:00:00Z', now: new Date().toISOString() }), contentType: 'application/json' })
  if (u.includes('profiles') && u.includes('t1')) return r.fulfill({ body: JSON.stringify({ id: 't1', display_name: 'מתאמן', role: 'trainee', coach_id: 'c1' }), contentType: 'application/json' })
  if (u.includes('profiles')) return r.fulfill({ body: JSON.stringify({ display_name: 'ליאב' }), contentType: 'application/json' })
  return r.fulfill({ body: '[]', contentType: 'application/json' })
})
const now = Math.floor(Date.now() / 1000)
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: 't1', exp: now + 3600, aal: 'aal1', role: 'authenticated' })}.x`
await p.goto('http://localhost:4179/')
await p.evaluate(({ jwt, now }) => { sessionStorage.setItem('venom.install.skip', '1'); localStorage.setItem('venom3-auth', JSON.stringify({ access_token: jwt, refresh_token: 'r', expires_at: now + 3600, expires_in: 3600, token_type: 'bearer', user: { id: 't1', aud: 'authenticated', email: 't@x' } })) }, { jwt, now })
await p.evaluate(async () => { await new Promise((res) => { const rq = indexedDB.open('venom3'); rq.onsuccess = () => { const db = rq.result; const tx = db.transaction('settings', 'readwrite'); const st = tx.objectStore('settings'); const g = st.get('app'); g.onsuccess = () => { const v = g.result || { id: 'app' }; v.cloud = { userId: 't1', role: 'trainee', email: 't@x', coachId: 'c1' }; v.role = 'trainee'; st.put(v) }; tx.oncomplete = () => res() } }) })
await p.goto('http://localhost:4179/'); await p.waitForTimeout(6000)
await p.screenshot({ path: '/tmp/l1.png' })
const shown = await p.getByText('הגישה לאפליקציה הסתיימה').count()
ok = true
await p.getByText('המאמן חידש? בדוק שוב').click(); await p.waitForTimeout(2000)
const after = await p.getByText('הגישה לאפליקציה הסתיימה').count()
console.log('errs', errs, 'lockShown', shown, 'afterRenew', after)
await b.close()

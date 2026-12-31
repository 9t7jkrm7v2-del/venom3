// Made-up accounts and data for browser checks. Every request to the server is answered here, so nothing leaves the machine.
import { createRequire } from 'node:module'
export const NOW = new Date('2026-12-31T12:00:00Z')
const day = (n) => new Date(NOW.getTime() + n * 864e5).toISOString().slice(0, 10)
const at = (n, h = 9, m = 0) => new Date(Date.UTC(2026, 11, 31 + n, h, m)).toISOString()
export const ME = '00000000-0000-4000-8000-000000000001'
const T = (i) => `00000000-0000-4000-8000-0000000000${10 + i}`
export const TRAINEES = [['דניאל לוי', 82.4, -0.09], ['נועם כהן', 91.2, 0.05], ['איתי מזרחי', 74.6, -0.05], ['יובל פרץ', 88, 0.07], ['עומר ביטון', 79.3, -0.12], ['Adam Green', 95.1, 0], ['רועי אזולאי', 84.7, -0.03]]
  .map(([display_name, kg, slope], i) => ({ id: T(i), display_name, kg, slope }))

const LIFTS = [['Bench Press', 90], ['Incline Dumbbell Press', 36], ['Lat Pulldown', 75], ['Leg Press', 220], ['Lateral Raise', 14]]
const fields = (kg, i) => ({ checkInDate: '', lastWeekLbs: String(kg + 0.6), thisWeekLbs: String(kg), glucose: '88', bp: '118/76', feedback: 'שבוע חזק, עמדתי בכל הארוחות. הרגשתי יותר מלא באימונים.', training: 'כל האימונים בוצעו, עליתי משקל בלחיצת חזה.', food: 'החלפתי אורז בתפוח אדמה פעמיים.', cardio: '4 פעמים 25 דקות', sleep: `${7 - (i % 2)}/10`, energy: '8/10', questions: 'אפשר להוסיף עוד סט לכתפיים?', stress: `${3 + (i % 3)}/10`, hunger: '5/10', digestion: '8/10', extraSummary: '' })
function recordsOf(x, i) {
  const out = [], add = (tbl, id, data) => out.push({ trainee_id: x.id, tbl, id, data: { id, ...data }, deleted: false, updated_at: at(-1) })
  for (let n = -55; n <= 0; n += 2) add('weights', `w${n}`, { date: day(n), kg: Math.round((x.kg + x.slope * n + Math.sin(n) * 0.3) * 10) / 10, ts: 0 })
  for (let n = -27; n <= 0; n += 2 + (i % 2)) {
    const id = `s${n}`
    add('sessions', id, { date: day(n), name: ['חזה וכתפיים', 'גב ויד קדמית', 'רגליים'][-n % 3], startedAt: Date.parse(at(n, 8)), endedAt: Date.parse(at(n, 9, 10)), status: 'done', exercises: [], currentIndex: 0 })
    LIFTS.forEach(([exerciseName, w], e) => { for (let k = 0; k < 3; k++) add('sets', `${id}-${e}-${k}`, { sessionId: id, date: day(n), ts: 0, exerciseKey: exerciseName, exerciseName, setIndex: k, type: 'working', weight: w, reps: 11 - k, completed: true, isPR: n > -4 && e === 0 && k === 0 }) })
  }
  for (let n = -13; n <= 0; n++) {
    add('foodLogs', `f${n}`, { date: day(n), mealName: 'ארוחה 1', offPlan: false, ts: 0, item: { id: 'x', name: 'יום', kcal: 2300 + (n * 37) % 200, protein: 195, carbs: 240, fat: 62 } })
    out.push({ trainee_id: x.id, tbl: 'days', id: day(n), data: { date: day(n), steps: 9000 + (n * 731) % 2500 }, deleted: false, updated_at: at(-1) })
  }
  for (let n = -4 - i; n > -50; n -= 7) add('checkins', `c${i}${n}`, { date: day(n), kind: 'weekly', format: 'he', status: 'sent', photoIds: [], createdAt: 0, updatedAt: 0, fields: fields(Math.round((x.kg + x.slope * n) * 10) / 10, -n) })
  return out
}
const RECORDS = TRAINEES.flatMap(recordsOf)
const replied = RECORDS.filter((r) => r.tbl === 'checkins' && !(r.data.date > day(-9) && ['0', '1', '3', '4'].includes(r.id[1])))
const TALK = [['היי, איך הולך עם התפריט החדש?', 0], ['מעולה, הרבה יותר קל לי לעמוד בו 💪', 1], ['אחלה. שבוע הבא נוסיף קצת פחמימה סביב האימון.', 0], ['סגור! יש לי שאלה על תרגיל הכתף, כואב לי קצת בזווית הזאת', 1]]

export function serverData() {
  return {
    profiles: [{ id: ME, display_name: 'מאמן לדוגמה', role: 'coach', coach_id: null, access_until: null }, ...TRAINEES.map((x, i) => ({ id: x.id, display_name: x.display_name, role: 'trainee', coach_id: ME, access_until: i === 1 ? at(4) : i === 5 ? at(-3) : i === 2 ? at(40) : null }))],
    trainee_records: RECORDS,
    coach_clients: TRAINEES.map((x, i) => ({ trainee_id: x.id, status: i === 5 ? 'ended' : i === 6 ? 'paused' : 'active', note: i ? '' : 'פציעה ישנה בכתף ימין. מעדיף להתאמן בבוקר.', updated_at: at(-3) })),
    checkin_replies: replied.map((r) => ({ trainee_id: r.trainee_id, checkin_id: r.id, body: 'שבוע מצוין. ממשיכים אותו דבר ומוסיפים 10 דקות אירובי.', read_at: at(-2), updated_at: at(-2) })),
    messages: TRAINEES.slice(0, 5).flatMap((x, i) => TALK.slice(0, 4 - (i % 3)).map(([body, them], k) => ({ id: `m${i}${k}`, trainee_id: x.id, sender_id: them ? x.id : ME, body, created_at: at(-i - (k < 2 ? 1 : 0), 10 + k, 12), read_at: them && k >= 2 - (i % 3) ? null : at(-i) }))),
    coach_content: [{ trainee_id: T(0), coach_id: ME, kind: 'programs', id: 'p1', data: { name: 'מסה 5 ימים', days: [], weekMap: {}, createdAt: 0, updatedAt: 0 }, updated_at: at(-9), deleted: false }],
    onboarding: [{ user_id: T(0), intake: { goal: 'לעלות מסה נקייה', height: 178 }, health: {}, terms_version: '1', terms_accepted_at: at(-60), updated_at: at(-60) }],
    invites: [{ code: 'ABC123', label: 'גיא', channel: 'whatsapp', expires_at: at(2), coach_id: ME, used_by: null, created_at: at(0) }],
    coach_library: [],
  }
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
function session(me, role) {
  const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'demo@example.com', factors: role === 'coach' ? [{ id: 'f', factor_type: 'totp', status: 'verified' }] : [], app_metadata: {}, user_metadata: {}, created_at: at(-90) }
  const exp = Math.floor(NOW.getTime() / 1000) + 86400 * 365
  return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: me, aal: 'aal2', amr: [], exp, role: 'authenticated' })}.c2ln`, refresh_token: 'x', token_type: 'bearer', expires_in: 86400 * 365, expires_at: exp, user }
}
/** Answers the Supabase REST calls the app makes. `writes` collects everything the app tried to save. */
export async function mockServer(ctx, { base, me = ME, role = 'coach', data = serverData() }) {
  const writes = []
  const ses = session(me, role)
  await ctx.route((u) => !u.href.startsWith(base) && u.protocol.startsWith('http'), async (route) => {
    const r = route.request(), u = new URL(r.url())
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) })
    if (!u.hostname.endsWith('.supabase.co')) return route.abort()
    if (r.method() === 'OPTIONS') return json({})
    if (u.pathname === '/auth/v1/user') return json(ses.user)
    const tbl = u.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1]
    const one = (r.headers().accept ?? '').includes('pgrst.object')
    if (tbl && r.method() !== 'GET') {
      const body = r.postDataJSON(); writes.push({ tbl, method: r.method(), body })
      if (tbl === 'messages') { const m = { id: `new${writes.length}`, created_at: NOW.toISOString(), read_at: null, ...body }; data.messages.push(m); return json(one ? m : [m], 201) }
      if (tbl === 'checkin_replies') data.checkin_replies.push({ read_at: null, updated_at: NOW.toISOString(), ...body })
      return json([], 201)
    }
    if (tbl) {
      let rows = data[tbl] ?? []
      for (const [k, v] of u.searchParams) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue
        const val = (x) => (x[k] === undefined ? undefined : String(x[k]))
        if (v.startsWith('eq.')) rows = rows.filter((x) => val(x) === v.slice(3))
        else if (v.startsWith('neq.')) rows = rows.filter((x) => val(x) !== v.slice(4))
        else if (v.startsWith('in.(')) { const set = v.slice(4, -1).split(',').map((s) => s.replace(/"/g, '')); rows = rows.filter((x) => set.includes(val(x))) }
        else if (v === 'is.null') rows = rows.filter((x) => x[k] === null || x[k] === undefined)
        else if (v.startsWith('gt.') || v.startsWith('gte.')) rows = rows.filter((x) => val(x) >= v.slice(v.indexOf('.') + 1))
      }
      const ord = u.searchParams.get('order')?.split('.')
      if (ord) rows = [...rows].sort((a, b) => String(a[ord[0]]).localeCompare(String(b[ord[0]])) * (ord[1] === 'desc' ? -1 : 1))
      const off = +(u.searchParams.get('offset') ?? 0); rows = rows.slice(off, off + +(u.searchParams.get('limit') ?? 1000))
      return json(one ? rows[0] ?? null : rows, one && !rows.length ? 406 : 200)
    }
    if (u.pathname === '/rest/v1/rpc/mark_messages_read') { const { p_trainee } = r.postDataJSON(); for (const m of data.messages) if (m.trainee_id === p_trainee && m.sender_id !== me) m.read_at = NOW.toISOString(); return json(null) }
    if (u.pathname === '/rest/v1/rpc/my_access') return json({ ok: true, until: null, now: NOW.toISOString() })
    if (u.pathname.startsWith('/storage/')) return json([])
    return json(null)
  })
  return { ses, writes, data }
}
export function chromiumLauncher() {
  const req = createRequire(import.meta.url)
  let pw; try { pw = req('playwright') } catch { pw = req('playwright-core') }
  return pw.chromium
}
/** the signed-in person's own diary on this device */
export function localRows() {
  const sets = (w, reps) => [0, 1, 2].map((k) => ({ id: `ps${k}`, type: 'working', reps, weight: w }))
  const ex = (id, name, muscle, w) => ({ id, name, muscle, sets: sets(w, '8-10'), restSec: 120, coachNotes: 'שליטה בירידה, עצירה קצרה למטה.' })
  const days = [['חזה וכתפיים', [ex('e1', 'Bench Press', 'chest', 100), ex('e2', 'Incline Dumbbell Press', 'chest', 38), ex('e3', 'Lateral Raise', 'shoulders', 14), ex('e4', 'Cable Fly', 'chest', 20)]], ['גב', [ex('e5', 'Lat Pulldown', 'back', 80), ex('e6', 'Barbell Row', 'back', 90), ex('e7', 'Seated Cable Row', 'back', 70)]], ['רגליים', [ex('e8', 'Leg Press', 'quads', 240), ex('e9', 'Leg Extension', 'quads', 70)]], ['ידיים', [ex('e10', 'Barbell Curl', 'biceps', 40), ex('e11', 'Triceps Pushdown', 'triceps', 35)]]]
    .map(([name, exercises], i) => ({ id: `d${i}`, name, isRest: false, exercises }))
  const item = (id, name, grams, kcal, protein, carbs, fat) => ({ id, name, grams, kcal, protein, carbs, fat })
  const meals = [['ארוחה 1', '07:30', [item('i1', 'שיבולת שועל', 80, 300, 10, 52, 6), item('i2', 'חלבון ביצה', 200, 104, 22, 1, 0)]], ['ארוחה 2', '11:00', [item('i3', 'חזה עוף', 180, 297, 56, 0, 6), item('i4', 'אורז מבושל', 200, 260, 5, 56, 1)]], ['ארוחה 3', '15:00', [item('i5', 'פרגיות', 180, 340, 45, 0, 17), item('i6', 'תפוח אדמה', 300, 231, 6, 51, 0)]], ['ארוחה 4', '20:00', [item('i7', 'סלמון', 160, 330, 34, 0, 21)]]].map(([name, time, items], i) => ({ id: `ml${i}`, name, time, items }))
  const R = Object.fromEntries(['weights', 'sessions', 'sets', 'foodLogs'].map((k) => [k, RECORDS.filter((r) => r.trainee_id === T(1) && r.tbl === k).map((r) => r.data)]))
  return {
    ...R,
    sessions: R.sessions.map((s) => ({ ...s, exercises: LIFTS.map(([name], i) => ({ id: `x${i}`, name, sets: sets(1, '10') })) })),
    sets: R.sets.map((s) => ({ ...s, sessionExerciseId: `x${s.id.split('-').at(-2)}` })),
    days: Array.from({ length: 14 }, (_, i) => ({ date: day(-i), steps: 9200 - i * 130, mealPlanId: i ? undefined : 'mp1', completedMeals: i ? [] : ['ml0'], supplementsTaken: i ? [] : ['su0'] })),
    foodLogs: [...R.foodLogs.filter((f) => f.date !== day(0)), ...meals[0].items.map((it, i) => ({ id: `fl${i}`, date: day(0), mealId: 'ml0', mealName: 'ארוחה 1', item: it, offPlan: false, ts: i }))],
    programs: [{ id: 'p1', name: 'מסה 4 ימים', days, weekMap: { 0: 'd0', 1: 'd1', 3: 'd2', 4: 'd3' }, createdAt: 0, updatedAt: 2 }, { id: 'p2', name: 'חיטוב 4 ימים', days, weekMap: {}, createdAt: 0, updatedAt: 1 }],
    mealPlans: [{ id: 'mp1', name: 'יום אימון', type: 'training', kcal: 1900, protein: 180, carbs: 165, fat: 52, meals, createdAt: 0 }],
    supplements: [['ויטמין D3', 'morning'], ['אומגה 3', 'morning'], ['ויטמין C', 'noon'], ['מגנזיום', 'evening']].map(([name, slot], i) => ({ id: `su${i}`, name, slot, amount: '1 כמוסה', active: true, order: i })),
    measurements: [-40, -5].map((n, i) => ({ id: `me${i}`, date: day(n), circ: { waist: 82 - i, chest: 112 + i, armFlexedL: 41, armFlexedR: 41.5, thighL: 63 }, skinfolds: {}, bfMethod: 'manual', bfManual: 12 - i })),
    cardio: [0, -1, -3].map((n, i) => ({ id: `ca${i}`, date: day(n), type: 'Stairmaster', minutes: 30, kcal: 280, ts: 0 })),
    recovery: Array.from({ length: 10 }, (_, i) => ({ date: day(-i), sleepH: 7 - (i % 3) * 0.5, energy: 7, stress: 4, recovery: 7 })),
    tasks: [['הליכה בבוקר', 0], ['מתיחות', 1]].map(([title, order]) => ({ id: `t${order}`, title, daily: true, active: true, order })),
    competitions: [{ id: 'co1', name: 'תחרות לדוגמה', date: day(130), location: 'תל אביב', phases: [{ id: 'ph', name: 'Mass Phase', start: day(-20), end: day(60) }], createdAt: 0 }],
    events: [{ id: 'ev1', date: day(1), type: 'posing', title: 'אימון פוזינג', time: '18:00' }],
    checkins: [{ id: 'ck1', date: day(-4), kind: 'weekly', format: 'he', status: 'sent', photoIds: [], createdAt: 0, updatedAt: 0, fields: fields(91, 1) }],
  }
}
/** Opens the app signed in (coach / trainee) with made-up local data. */
export async function openApp(browser, { base, role = 'coach', viewport, ...opts }) {
  const ctx = await browser.newContext({ viewport, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block', reducedMotion: 'reduce', ...opts })
  const me = role === 'coach' ? ME : T(0)
  const srv = await mockServer(ctx, { base, me, role })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.setFixedTime(NOW)
  const cloud = role === 'coach' ? { userId: me, email: 'demo@example.com', name: 'מאמן לדוגמה', role } : { userId: me, email: 'demo@example.com', name: 'דניאל לוי', role, coachId: ME, coachName: 'מאמן לדוגמה' }
  await page.addInitScript(([ses, me]) => {
    sessionStorage.setItem('venom.splash', '1'); sessionStorage.setItem('venom.install.skip', '1')
    localStorage.setItem('venom3-auth', JSON.stringify(ses)); localStorage.setItem('venom.db.owner', me); localStorage.setItem('venom.user', me); localStorage.setItem(`venom.cloud.seeded.${me}`, '1')
  }, [srv.ses, me])
  await page.goto(base); await page.waitForTimeout(2500)
  await page.evaluate(async ([rows, settings]) => {
    const idb = await new Promise((ok, no) => { const r = indexedDB.open('venom3'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
    const tx = idb.transaction(Object.keys(rows).concat('settings'), 'readwrite')
    for (const [t, list] of Object.entries(rows)) { if (t === 'programs' || t === 'mealPlans' || t === 'supplements') tx.objectStore(t).clear(); for (const x of list) tx.objectStore(t).put(x) }
    const st = tx.objectStore('settings'), g = st.get('app')
    g.onsuccess = () => st.put({ ...g.result, id: 'app', ...settings })
    await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error) }); idb.close()
  }, [localRows(), { cloud, role, heightCm: 178, birthYear: 2000, activeProgramId: 'p1', intakeDone: 'x', profile: { name: cloud.name, goal: 'מסה נקייה', targetWeightKg: 95 }, goals: { kcal: 2800, protein: 200, carbs: 300, fat: 70, steps: 10000, waterMl: 4000 } }])
  await page.reload(); await page.waitForTimeout(1200)
  return { ctx, page, errors, ...srv }
}

// App Store screenshots (iPhone 6.9", 1320x2868) from the built app, with made-up sample data only.
// Run: npm run build && node scripts/store-screenshots.mjs <output folder>   (needs Playwright and the Heebo font)
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')

const out = process.argv[2] ?? 'store-screenshots'
mkdirSync(out, { recursive: true })
const PORT = 4179, URL = `http://localhost:${PORT}/`
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true })
const stop = () => { try { process.kill(-server.pid) } catch { /* already gone */ } }
process.on('exit', stop)
for (let i = 0; i < 50; i++) { try { await fetch(URL); break } catch { await new Promise((r) => setTimeout(r, 200)) } }

const SHOTS = [
  { id: 'home', route: '/', text: 'האימון, התזונה וההתקדמות\nבמקום אחד' },
  { id: 'fuel', route: '/fuel', text: 'קלוריות ומאקרו\nמול היעד שלך' },
  { id: 'progress', route: '/train/exercise/barbell%20bench%20press', text: 'רואים את ההתקדמות\nבכל תרגיל' },
  { id: 'body', route: '/body', y: 330, text: 'משקל, היקפים וגרפים\nלאורך זמן' },
  { id: 'workout', route: '/train/live', live: true, text: 'רושמים כל סט\nורואים מה היה בפעם הקודמת' },
  { id: 'timer', route: '/more/timers', live: true, text: 'טיימר מנוחה שמתריע\nגם כשהמסך נעול' },
]

const browser = await chromium.launch()
const ctx = await browser.newContext({
  viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
})
await ctx.addInitScript(() => { localStorage.setItem('venom.auth.skip', '1'); sessionStorage.setItem('venom.install.skip', '1') })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.error('page error:', e.message))
await page.clock.install({ time: new Date('2027-01-05T17:24:00+02:00') })
await page.goto(URL)
await page.clock.runFor(4000)
await page.waitForTimeout(2500)
await page.evaluate(seed)


const seen = []
for (const s of SHOTS) {
  if (s.live) await page.evaluate(startLive)
  await page.goto(`${URL}#${s.route}`)
  await page.reload()
  await page.waitForTimeout(500)
  await page.clock.runFor(3000)
  if (s.y) await page.evaluate((y) => window.scrollTo(0, y), s.y)
  await page.waitForTimeout(1200)
  const buf = await page.screenshot({ path: `${out}/raw-${s.id}.png` })
  seen.push({ ...s, img: buf.toString('base64') })
}

// headline above a phone-shaped frame
const frame = await browser.newPage({ viewport: { width: 1320, height: 2868 } })
const ORDER = ['home', 'workout', 'timer', 'fuel', 'progress', 'body']
for (const s of seen) {
  await frame.setContent(`<html dir="rtl"><style>
    body{margin:0;width:1320px;height:2868px;overflow:hidden;background:radial-gradient(1100px 900px at 50% 12%,#4c1d95 0,#1a0b33 55%,#08060d 100%);font-family:Heebo;color:#fff;text-align:center}
    h1{margin:0;height:480px;display:grid;place-items:center;font-size:92px;line-height:1.18;font-weight:800;white-space:pre-line}
    .p{width:1090px;margin:0 auto;border-radius:120px;border:14px solid #2b2338;overflow:hidden;box-shadow:0 0 120px #a855f766;background:#08060d}
    .bar{height:96px;display:flex;justify-content:space-between;align-items:center;padding:14px 90px 0;font-size:44px;font-weight:700;direction:ltr;box-sizing:border-box}
    .isl{width:300px;height:72px;border-radius:40px;background:#000}
    .p img{display:block;width:100%}
  </style><body><h1>${s.text}</h1><div class="p"><div class="bar"><span>17:24</span><span class="isl"></span><span style="width:98px"></span></div><img src="data:image/png;base64,${s.img}"></div></body></html>`)
  await frame.evaluate(() => document.fonts.ready)
  await frame.screenshot({ path: `${out}/${ORDER.indexOf(s.id) + 1}-${s.id}.png` })
}
await browser.close()
stop()

/** Runs in the page: fills the local database with an invented person's diary. */
async function seed() {
  const names = (await indexedDB.databases()).map((d) => d.name).filter((x) => x.startsWith('venom3'))
  const idb = await new Promise((ok, no) => { const r = indexedDB.open(names[0]); r.onsuccess = () => ok(r.result); r.onerror = no })
  const put = (store, rows) => new Promise((ok, no) => { const tx = idb.transaction(store, 'readwrite'); for (const r of rows) tx.objectStore(store).put(r); tx.oncomplete = ok; tx.onerror = () => no(tx.error) })
  const get = (store, k) => new Promise((ok) => { idb.transaction(store).objectStore(store).get(k).onsuccess = (e) => ok(e.target.result) })
  const now = Date.now(), DAY = 864e5
  const key = (ago) => new Date(now - ago * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })
  const id = () => crypto.randomUUID()
  const ex = (name, muscle, reps, weight, n = 4) => ({ id: id(), name, muscle, restSec: 120, sets: Array.from({ length: n }, () => ({ id: id(), type: 'working', reps, weight })) })
  const chest = [ex('Barbell Bench Press', 'chest', '6-8', 80), ex('Incline Dumbbell Press', 'chest', '8-10', 30), ex('Cable Fly', 'chest', '12-15', 15, 3), ex('Rope Pushdown', 'triceps', '10-12', 25, 3)]
  const day = { id: id(), name: 'חזה ויד אחורית', isRest: false, exercises: chest }
  const prog = { id: id(), name: 'תוכנית לדוגמה', days: [day], weekMap: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, day.id])), createdAt: now, updatedAt: now }
  await put('programs', [prog])

  // eight past workouts, slowly improving
  const sessions = [], sets = []
  for (let w = 8; w >= 1; w--) {
    const sid = id(), t0 = now - w * 7 * DAY, exs = structuredClone(chest)
    sessions.push({ id: sid, date: key(w * 7), programId: prog.id, dayId: day.id, name: day.name, startedAt: t0, endedAt: t0 + 65 * 6e4, status: 'done', exercises: exs, currentIndex: 3 })
    exs.forEach((e, ei) => e.sets.forEach((_, i) => sets.push({
      id: id(), sessionId: sid, date: key(w * 7), ts: t0 + (ei * 12 + i * 3) * 6e4, exerciseKey: e.name.toLowerCase(), exerciseName: e.name, sessionExerciseId: e.id, muscle: e.muscle, setIndex: i,
      type: 'working', weight: ei === 0 ? 70 + (8 - w) * 1.25 : e.sets[0].weight - Math.ceil(w / 3) * 2.5, reps: 8 - (i > 2 ? 1 : 0), completed: true })))
  }
  // today's workout, two sets in
  const sid = id(), live = structuredClone(chest)
  const liveSession = { id: sid, date: key(0), programId: prog.id, dayId: day.id, name: day.name, startedAt: now - 9 * 6e4, status: 'active', exercises: live, currentIndex: 0 }
  const liveSets = []
  for (const i of [0, 1]) liveSets.push({ id: id(), sessionId: sid, date: key(0), ts: now - (6 - i * 3) * 6e4, exerciseKey: 'barbell bench press', exerciseName: live[0].name, sessionExerciseId: live[0].id, muscle: 'chest', setIndex: i, type: 'working', weight: 80, reps: 8, completed: true })
  await put('sessions', sessions); await put('sets', sets)
  localStorage.setItem('demo.live', JSON.stringify({ session: liveSession, sets: liveSets }))

  const item = (name, grams, kcal, protein, carbs, fat, kosher = 'parve') => ({ id: id(), name, grams, kcal, protein, carbs, fat, kosher })
  const meals = [
    { id: id(), name: 'ארוחת בוקר', time: '08:00', items: [item('שיבולת שועל', 80, 303, 11, 54, 6), item('בננה', 120, 107, 1, 27, 0), item('חמאת בוטנים', 20, 118, 5, 4, 10)] },
    { id: id(), name: 'ארוחת צהריים', time: '13:00', items: [item('חזה עוף צלוי', 200, 330, 62, 0, 7, 'meat'), item('אורז לבן מבושל', 250, 325, 7, 70, 1), item('שמן זית', 10, 88, 0, 0, 10)] },
    { id: id(), name: 'אחרי אימון', time: '18:30', items: [item('טונה במים', 120, 139, 31, 0, 1), item('פיתה', 100, 275, 9, 55, 1)] },
    { id: id(), name: 'ארוחת ערב', time: '20:30', items: [item('ביצים', 150, 215, 19, 1, 14), item('לחם מלא', 90, 222, 10, 38, 3), item('אבוקדו', 60, 96, 1, 5, 9)] },
  ]
  const menu = { id: id(), name: 'תפריט יום אימון', type: 'training', kcal: 2218, protein: 156, carbs: 254, fat: 62, meals, createdAt: now }
  await put('mealPlans', [menu])
  await put('foodLogs', meals.slice(0, 2).flatMap((m) => m.items.map((it) => ({ id: id(), date: key(0), mealId: m.id, mealName: m.name, time: m.time, item: { ...it, id: id() }, offPlan: false, ts: now - 4 * 36e5 }))))
  await put('days', [{ date: key(0), mealPlanId: menu.id, completedMeals: [meals[0].id, meals[1].id], waterMl: 2250, steps: 7840 }])
  await put('competitions', [{ id: id(), name: 'תחרות האביב', date: key(-128), phases: [], createdAt: now }])
  await put('cardio', [{ id: id(), date: key(0), type: 'הליכה', minutes: 25, kcal: 160, ts: now - 5 * 36e5 }])

  await put('weights', Array.from({ length: 57 }, (_, k) => 56 - k).map((ago) => ({ id: id(), date: key(ago), kg: Math.round((78.2 + ago * 0.055 + Math.sin(ago * 1.7) * 0.25) * 10) / 10, ts: now - ago * DAY })))
  await put('measurements', [56, 28, 1].map((ago) => ({ id: id(), date: key(ago), circ: { waist: 82 + ago / 14, chest: 104 - ago / 28, shoulders: 121 - ago / 28, armFlexedL: 37.5 - ago / 60, armFlexedR: 38 - ago / 60, thighL: 59, thighR: 59.5 }, skinfolds: {}, bfManual: 13 + ago / 28, bfMethod: 'manual' })))
  const s = await get('settings', 'app')
  await put('settings', [{ ...s, id: 'app', lang: 'he', onboarded: true, role: 'trainee', heightCm: 178, birthYear: 1998, activeProgramId: prog.id, bgMode: 'none',
    goals: { kcal: 2400, protein: 170, carbs: 270, fat: 70, waterMl: 3000, steps: 10000, cardioMin: 25 }, profile: { ...s?.profile, name: 'דניאל', goal: 'חיטוב', startWeightKg: 81.3, targetWeightKg: 76 } }])
  idb.close()
}

/** Runs in the page: today's workout is under way and the rest timer is counting. */
async function startLive() {
  const { session, sets } = JSON.parse(localStorage.getItem('demo.live'))
  if (!session) return
  const name = (await indexedDB.databases()).map((d) => d.name).find((x) => x.startsWith('venom3'))
  const idb = await new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = no })
  const tx = idb.transaction(['sessions', 'sets'], 'readwrite')
  tx.objectStore('sessions').put(session)
  for (const x of sets) tx.objectStore('sets').put(x)
  await new Promise((ok) => { tx.oncomplete = ok })
  idb.close()
  localStorage.setItem('venom.timers.v1', JSON.stringify({ rest: { mode: 'countdown', running: true, endAt: Date.now() + 95e3, duration: 120e3, label: 'סט 3 מתוך 4' } }))
}

// Cover page check with throwaway demo data (fictional athlete, imported through the real Backup → Merge flow).
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'fs'
const URL = process.env.URL || 'http://localhost:4173/', out = '/tmp/show4'
const tz = (d = 0) => new Date(Date.now() + d * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' })
const bk = JSON.parse(readFileSync('/tmp/show2/demo-backup.json', 'utf8'))
bk.tables.competitions = [{ id: 'c1', name: 'DEMO Classic Cup', date: tz(117), location: 'Demo City', phases: [], createdAt: Date.now() }]
bk.tables.cardio = [{ id: 'k1', date: tz(), type: 'Treadmill', minutes: 35, kcal: 310, ts: Date.now() }]
bk.tables.days[0].steps = 8240
bk.tables.measurements = [{ id: 'm1', date: tz(-2), circ: {}, skinfolds: {}, bfMethod: 'manual', bfManual: 9.5 }]
writeFileSync(out + '/demo.json', JSON.stringify(bk))
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.goto(URL); await p.evaluate(() => sessionStorage.setItem('venom.splash', '1'))
await p.goto(URL + '#/more/backup'); await p.waitForTimeout(500)
await p.locator('input[type=file]').first().setInputFiles(out + '/demo.json'); await p.waitForTimeout(400)
await p.getByRole('button', { name: /מזג/ }).click(); await p.waitForTimeout(800)
await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('venom3'); r.onsuccess = () => { const tx = r.result.transaction('settings', 'readwrite'); const st = tx.objectStore('settings'); const g = st.get('app'); g.onsuccess = () => { const s = g.result; s.heightCm = 176; s.birthYear = 2003; s.goals = { ...s.goals, steps: 10000 }; s.profile = { ...s.profile, name: 'Demo Athlete', goal: 'Classic Physique' }; st.put(s) }; tx.oncomplete = res } }))
// fresh launch on another page must land on the cover
await p.evaluate(() => sessionStorage.clear()); await p.goto(URL + '#/fuel'); await p.reload(); await p.waitForTimeout(3200)
const landed = await p.evaluate(() => location.hash)
await p.screenshot({ path: out + '/gate-top.png' })
await p.screenshot({ path: out + '/gate-full.png', fullPage: true })
await p.mouse.wheel(0, 600); await p.waitForTimeout(400); await p.screenshot({ path: out + '/gate-bottom.png' })
console.log(JSON.stringify({ landed, errs }))
await b.close()

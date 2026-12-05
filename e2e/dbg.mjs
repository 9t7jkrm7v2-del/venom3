import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await b.newPage()
await p.goto('http://localhost:4173/#/evolve'); await p.waitForTimeout(800)
for (const [d, w] of [['2026-12-01', '86.2'], ['2026-12-03', '86.0']]) {
  await p.locator('input[type=date]').fill(d); await p.locator('input[placeholder="kg"]').fill(w)
  await p.getByRole('button', { name: 'שמור משקל' }).click(); await p.waitForTimeout(300)
}
console.log(await p.evaluate(() => new Promise(r => { const q = indexedDB.open('venom3'); q.onsuccess = () => { const t = q.result.transaction('weights').objectStore('weights').getAll(); t.onsuccess = () => r(JSON.stringify(t.result)) } })))
await b.close()

import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } })
const p = await ctx.newPage()
p.on('pageerror', (e) => console.log('PAGEERROR', e.message))
const u = 'file:///tmp/VENOM-3.0.html'
await p.goto(u); await p.waitForTimeout(3000)
await p.goto(u + '#/evolve'); await p.waitForTimeout(800)
await p.locator('input[placeholder="kg"]').fill('85'); await p.getByRole('button', { name: 'שמור משקל' }).click(); await p.waitForTimeout(400)
await p.goto(u + '#/'); await p.reload(); await p.waitForTimeout(1200)
console.log('persisted:', await p.getByText('85', { exact: true }).count())
await p.screenshot({ path: '/tmp/file.png' })
await b.close()

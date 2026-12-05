import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto('file:///home/user/venom3/dist-single/index.html'); await p.waitForTimeout(2500)
await p.screenshot({ path: '/tmp/show2/mac-home.png' })
await p.goto('file:///home/user/venom3/dist-single/index.html#/train'); await p.waitForTimeout(800)
console.log(JSON.stringify({ errs, dock: await p.locator('nav a').count() })); await b.close()

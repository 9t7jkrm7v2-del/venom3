import { chromium } from 'playwright-core'
const [,, url, out, w = '390', h = '844'] = process.argv
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 })
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('CONSOLE', m.type(), m.text()) })
p.on('pageerror', (e) => console.log('PAGEERROR', e.message))
await p.goto(url)
await p.evaluate(() => sessionStorage.setItem('venom.splash', '1'))
await p.reload(); await p.waitForTimeout(1500)
await p.screenshot({ path: out, fullPage: true })
await b.close()

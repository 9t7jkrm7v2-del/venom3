import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await b.newPage()
p.on('requestfailed', r => console.log('FAIL', r.url()))
p.on('response', r => { if (r.url().includes('assets')) console.log(r.status(), r.url().split('/').pop()) })
await p.goto('http://localhost:4173/#/more/import'); await p.waitForTimeout(3000)
await b.close()

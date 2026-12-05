import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
for (const [w, h, n] of [[390, 844, 'm'], [1440, 900, 'd']]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', (e) => console.log('ERR', e.message))
  await p.goto('file:///tmp/VENOM-3.0.html'); await p.evaluate(() => sessionStorage.setItem('venom.splash', '1'))
  await p.reload(); await p.waitForTimeout(1500); await p.screenshot({ path: `/tmp/bg-${n}-home.png` })
  await p.goto('file:///tmp/VENOM-3.0.html#/train'); await p.waitForTimeout(800); await p.screenshot({ path: `/tmp/bg-${n}-train.png` })
}
await b.close()

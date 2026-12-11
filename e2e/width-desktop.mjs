import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })).newPage()
await p.goto('http://localhost:4173/'); await p.evaluate(() => sessionStorage.setItem('venom.splash', '1'))
await p.goto('http://localhost:4173/#/more/backup'); await p.waitForTimeout(500)
await p.locator('input[type=file]').first().setInputFiles('/tmp/show4/demo.json'); await p.waitForTimeout(400)
await p.getByRole('button', { name: /מזג/ }).click(); await p.waitForTimeout(800)
for (const h of ['/', '/train', '/fuel', '/supplements', '/body', '/schedule', '/profile']) {
  await p.goto('http://localhost:4173/#' + h); await p.waitForTimeout(900)
  const r = await p.evaluate(() => {
    const W = document.documentElement.clientWidth
    const wide = [...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > W + 1 || b.left < -1) && getComputedStyle(e).position !== 'fixed' })
      .filter((e) => !wide_parent(e)).slice(0, 4).map((e) => `${e.tagName}.${(e.className?.baseVal ?? e.className ?? '').toString().slice(0, 60)} [${Math.round(e.getBoundingClientRect().left)},${Math.round(e.getBoundingClientRect().right)}]`)
    function wide_parent() { return false }
    const m = document.querySelector('main').getBoundingClientRect(); const d = document.querySelector('nav')?.getBoundingClientRect(); return { main: [Math.round(m.left), Math.round(m.right)], dock: d && [Math.round(d.left), Math.round(d.right)], sw: document.documentElement.scrollWidth, W, vv: visualViewport.scale, sh: document.documentElement.scrollHeight, wide }
  })
  console.log(h, JSON.stringify(r))
}
await b.close()

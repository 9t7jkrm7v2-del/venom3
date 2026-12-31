// Computer layout: coach work screens, no sideways scrolling at common window sizes, and the phone keeps its own layout.
// Run: npm run build && npx vite preview --port 4173, then: node e2e/desktop.mjs
import assert from 'node:assert/strict'
import { openApp, chromiumLauncher, TRAINEES } from './lib/mock.mjs'
const base = process.argv[2] ?? 'http://localhost:4173/'
const b = await chromiumLauncher().launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {})
const go = async (p, r, ms = 500) => { await p.goto(base + '#' + r); await p.waitForTimeout(ms) }
const [T0, T1] = TRAINEES

async function coachWork() {
  const { page: p, writes, errors, ctx } = await openApp(b, { base, viewport: { width: 1440, height: 900 } })
  await go(p, '/coach', 900)
  assert.equal(await p.locator('tbody tr').count(), TRAINEES.length)
  assert.equal(await p.locator('nav.fixed.bottom-0').isVisible(), false, 'no phone bar on a computer')
  await p.getByRole('button', { name: 'משקל', exact: true }).click() // sort: heaviest first, ended ones last
  assert.match(await p.locator('tbody tr').first().innerText(), new RegExp(T1.display_name))
  await p.getByPlaceholder('חיפוש מתאמן').fill('עומר'); assert.equal(await p.locator('tbody tr').count(), 1)

  await p.getByRole('link', { name: /צ׳ק אינים/ }).click(); await p.waitForTimeout(900)
  assert.ok(await p.getByRole('heading', { name: new RegExp(T0.display_name) }).isVisible())
  const badge = () => p.getByRole('link', { name: /צ׳ק אינים/ }).innerText()
  const before = +(await badge()).match(/\d+/)[0]
  await p.getByPlaceholder(/מה עבד/).fill('עבודה מצוינת'); await p.getByRole('button', { name: 'שלח תגובה' }).click(); await p.waitForTimeout(400)
  const reply = writes.find((w) => w.tbl === 'checkin_replies')
  assert.equal(reply.body.trainee_id, T0.id); assert.equal(reply.body.checkin_id, 'c0-4'); assert.equal(reply.body.body, 'עבודה מצוינת')
  assert.equal(+(await badge()).match(/\d+/)[0], before - 1)
  assert.ok(await p.getByRole('heading', { name: new RegExp(T0.display_name) }).isVisible(), 'the answered check-in stays on screen')
  await p.getByRole('button', { name: /הבא בתור/ }).click(); await p.waitForTimeout(700)
  assert.ok(await p.getByRole('heading', { name: new RegExp(T1.display_name) }).isVisible())
  assert.equal(await p.getByPlaceholder(/מה עבד/).inputValue(), '', 'the next one starts with an empty reply')

  await go(p, '/coach/messages')
  assert.equal(await p.getByPlaceholder('כתוב הודעה…').count(), 0, 'no conversation is opened (and marked read) by itself')
  await p.locator('main button', { hasText: T0.display_name }).first().click(); await p.waitForTimeout(500)
  const box = p.getByPlaceholder('כתוב הודעה…')
  await box.fill('שורה 1'); await box.press('Shift+Enter'); await box.type('שורה 2'); await box.press('Enter'); await p.waitForTimeout(500)
  const msg = writes.filter((w) => w.tbl === 'messages'); assert.equal(msg.length, 1)
  assert.equal(msg[0].body.trainee_id, T0.id); assert.equal(msg[0].body.body, 'שורה 1\nשורה 2')
  assert.equal(await box.inputValue(), '')

  await go(p, `/coach/${T0.id}`, 900)
  await p.getByRole('navigation', { name: 'מתאמנים' }).getByRole('button', { name: T1.display_name }).click(); await p.waitForTimeout(700)
  assert.ok(await p.getByRole('heading', { name: T1.display_name }).isVisible())
  assert.deepEqual(errors, []); await ctx.close()
}
async function widths(width, height) {
  const { page: p, errors, ctx } = await openApp(b, { base, viewport: { width, height } })
  const bad = []
  for (const r of ['/', '/coach', '/coach/checkins', `/coach/messages?t=${T0.id}`, `/coach/${T0.id}`, `/coach/${T0.id}?c=c0-4`, '/train', '/train/program/p1', '/fuel', '/fuel/menu/mp1', '/body', '/supplements', '/schedule', '/profile', '/evolve/analytics', '/more/settings', '/more/checkin']) {
    await go(p, r, 450)
    const over = await p.evaluate(() => { // cards that spill out of the working area
      const m = document.querySelector('main').getBoundingClientRect()
      return [...document.querySelectorAll('main .card, main .gate-card')].filter((e) => { const x = e.getBoundingClientRect(); return x.width && (x.left < m.left - 1 || x.right > m.right + 1) }).length + [...document.querySelectorAll('main .overflow-x-auto:has(table)')].filter((e) => e.scrollWidth > e.clientWidth + 1).length + (document.documentElement.scrollWidth > document.documentElement.clientWidth ? 1 : 0)
    })
    if (over) bad.push(`${width}px ${r}`)
  }
  assert.deepEqual(bad, []); assert.deepEqual(errors, []); await ctx.close()
}
async function phone() {
  const { page: p, ctx } = await openApp(b, { base, viewport: { width: 390, height: 844 } })
  assert.equal(await p.locator('aside').count(), 0); assert.ok(await p.locator('nav.fixed.bottom-0').isVisible())
  await go(p, '/coach', 900); assert.equal(await p.locator('table').count(), 0); assert.ok(await p.getByText('המתאמנים שלי').isVisible())
  await go(p, '/coach/messages'); assert.ok(p.url().endsWith('#/coach'), 'computer screens fall back to the phone page')
  await ctx.close()
}
async function trainee() {
  const { page: p, errors, ctx } = await openApp(b, { base, role: 'trainee', viewport: { width: 1440, height: 900 } })
  assert.equal(await p.getByRole('link', { name: 'לוח המאמן' }).count(), 0)
  await go(p, '/coach/checkins'); assert.ok(p.url().endsWith('#/'), 'a trainee cannot open coach screens')
  assert.deepEqual(errors, []); await ctx.close()
}
const jobs = { coachWork, 'width 1024': () => widths(1024, 768), 'width 1440': () => widths(1440, 900), 'width 2560': () => widths(2560, 1300), phone, trainee }
const res = await Promise.allSettled(Object.values(jobs).map((f) => f()))
Object.keys(jobs).forEach((k, i) => console.log(res[i].status === 'fulfilled' ? '✓' : '✗', k, res[i].reason?.message ?? ''))
await b.close(); process.exit(res.some((r) => r.status === 'rejected') ? 1 : 0)

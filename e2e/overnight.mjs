// Overnight features: menu wizard + meal editing + swaps, plan wizard + exercise picker, auto rest timer. Throwaway browser, no personal data.
import { chromium } from 'playwright-core'
const URL = process.env.URL || 'http://localhost:4173/', out = '/tmp/show3'
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
const p = await ctx.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` })
const dlg = () => p.locator('[role=dialog]').last()
await p.goto(URL); await p.evaluate(() => sessionStorage.setItem('venom.splash', '1'))
await p.goto(URL + '#/fuel'); await p.waitForTimeout(2500)

// 1. Foods count
await p.getByRole('button', { name: 'ספרייה' }).click(); await p.waitForTimeout(600); await shot('01-foods')
const countLine = await p.locator('text=/\\d+ מזונות|מזונות/').first().textContent().catch(() => '')
// 2. Menu wizard
await p.getByRole('button', { name: 'תפריטים' }).click(); await p.waitForTimeout(400)
await p.getByRole('button', { name: /יצירת תפריט/ }).click(); await p.waitForTimeout(300)
await dlg().getByPlaceholder(/יום אימון/).fill('יום אימון')
await dlg().getByRole('button', { name: '4', exact: true }).click(); await shot('02-menu-wizard')
await dlg().getByRole('button', { name: /אישור — בנה/ }).click(); await p.waitForTimeout(800); await shot('03-menu-4-meals')
const meal1 = p.locator('input[aria-label="שם הארוחה"]').first()
await meal1.fill('ארוחת בוקר'); await p.locator('input[aria-label="שעה"]').first().fill('08:00')
await p.getByRole('button', { name: '+ מזון' }).first().click(); await p.waitForTimeout(400)
await dlg().getByPlaceholder(/חיפוש לפי שם/).fill('אורז'); await p.waitForTimeout(400)
await dlg().locator('button:has-text("אורז")').first().click(); await p.waitForTimeout(200)
await dlg().locator('input').first().fill('200'); await dlg().getByRole('button', { name: 'הוסף', exact: true }).click(); await p.waitForTimeout(600)
await shot('04-meal-with-food')
await p.getByRole('button', { name: /תחלופות/ }).first().click(); await p.waitForTimeout(600); await shot('05-swaps')
await dlg().getByPlaceholder(/./).first().fill('תפוח אדמה').catch(() => {}); await p.waitForTimeout(400); await shot('05b-swaps-search')
await dlg().locator('button:has(b)').first().click(); await p.waitForTimeout(600); await shot('06-after-swap')
await p.locator('button[aria-label="אכלתי"]').first().click(); await p.waitForTimeout(600); await shot('07-meal-eaten')

// 3. Plan wizard
await p.goto(URL + '#/train'); await p.waitForTimeout(700)
await p.getByRole('button', { name: /בניית תוכנית/ }).first().click(); await p.waitForTimeout(300)
await dlg().getByPlaceholder(/מסה/).fill('PPL')
await shot('08-plan-wizard')
await dlg().getByRole('button', { name: /אישור — בנה/ }).click(); await p.waitForTimeout(900); await shot('09-plan-editor')
await p.getByRole('button', { name: '+ תרגיל' }).first().click(); await p.waitForTimeout(500)
await p.getByPlaceholder(/חיפוש תרגיל/).fill('bench'); await p.waitForTimeout(300); await shot('10-exercise-picker')
await dlg().locator('button:has-text("Bench")').first().click(); await p.waitForTimeout(300)
await p.getByPlaceholder(/חיפוש תרגיל/).fill('fly'); await p.waitForTimeout(300)
await dlg().locator('button:has-text("Fly")').first().click(); await p.waitForTimeout(300)
await p.keyboard.press('Escape'); await p.waitForTimeout(500); await shot('11-day-with-exercises')

// 4. Auto rest: start a workout of day 1 and type weight + reps only
await p.goto(URL + '#/train'); await p.waitForTimeout(700); await shot('12-train')
const d1 = p.locator('section', { has: p.locator('.display', { hasText: /^יום 1$/ }) }).first()
if (!(await d1.getByRole('button', { name: 'Start Workout' }).count())) { await d1.locator('button').first().click(); await p.waitForTimeout(300) }
await d1.getByRole('button', { name: 'Start Workout' }).click(); await p.waitForTimeout(900)
await shot('12b-live'); await p.locator('input[aria-label=weight]').first().fill('60'); await p.locator('input[aria-label=reps]').first().fill('10')
await shot('13-typed'); await p.waitForTimeout(2200); await shot('14-auto-rest')
const restVisible = await p.locator('text=/סט 2|set 2/').count()
console.log(JSON.stringify({ countLine, restVisible, errs }, null, 1))
await b.close()

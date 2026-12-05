// Redesign check: demo data (throwaway browser only) imported through the real Backup → Merge flow, then every main screen + a live workout.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'fs'
const URL = process.env.URL || 'http://localhost:4173/', out = '/tmp/show2'
const tz = (d = 0) => { const x = new Date(Date.now() + d * 864e5); return x.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }) }
const today = tz(), wd = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })).getDay()
const S = (reps, w, extra = {}) => ({ id: Math.random().toString(36).slice(2), type: 'working', reps, weight: w, ...extra })
const ex = (name, muscle, sets, more = {}) => ({ id: Math.random().toString(36).slice(2), name, muscle, sets, ...more })
const push = { id: 'dA', name: 'Push A', isRest: false, exercises: [
  ex('Incline DB Press', 'chest', [S('8-10', 34), S('8-10', 34), S('8-10', 34)], { restSec: 120, coachNotes: 'Elbows ~45°, full stretch at the bottom' }),
  ex('Machine Chest Press', 'chest', [S('10-12'), S('10-12'), S('10-12')], { restSec: 90 }),
  ex('Lateral Raise', 'shoulders', [S('12-15'), S('12-15'), S('12-15')], { restSec: 60 }),
] }
const pull = { id: 'dB', name: 'Pull A', isRest: false, exercises: [ex('Lat Pulldown', 'back', [S('8-10'), S('8-10'), S('8-10')])] }
const legs = { id: 'dC', name: 'Legs A', isRest: false, exercises: [ex('Hack Squat', 'quads', [S('6-8'), S('6-8'), S('6-8')])] }
const weekMap = { [wd]: 'dA', [(wd + 1) % 7]: 'dB', [(wd + 2) % 7]: 'dC' }
const food = (name, grams, kcal, p, c, f, kosher) => ({ id: Math.random().toString(36).slice(2), name, grams, kcal, protein: p, carbs: c, fat: f, kosher })
const backup = { format: 'VENOM3-BACKUP', version: 1, exportedAt: new Date().toISOString(), tables: {
  programs: [{ id: 'p1', name: 'DEMO plan', days: [push, pull, legs], weekMap, createdAt: Date.now(), updatedAt: Date.now() }],
  mealPlans: [{ id: 'm1', name: 'DEMO training day', type: 'training', kcal: 3000, protein: 220, carbs: 380, fat: 70, createdAt: Date.now(), meals: [
    { id: 'ml1', name: 'ארוחת בוקר', time: '08:00', items: [food('Oats', 100, 380, 13, 60, 7, 'parve'), food('Egg whites', 200, 104, 22, 1, 0, 'parve')] },
    { id: 'ml2', name: 'ארוחת צהריים', time: '13:00', items: [food('Chicken thigh', 200, 380, 46, 0, 22, 'meat'), food('Rice (cooked)', 250, 325, 6, 70, 1, 'parve')] },
    { id: 'ml3', name: 'ארוחת ערב', time: '19:00', items: [food('Pasta (cooked)', 250, 390, 14, 78, 2, 'parve')] },
  ] }],
  days: [{ date: today, mealPlanId: 'm1', waterMl: 1500, steps: 7400 }],
  supplements: [['Multivitamin', 'morning'], ['Vitamin D3', 'morning'], ['Creatine', 'postworkout'], ['Magnesium', 'night']].map(([name, slot], i) => ({ id: 's' + i, name, slot, active: true, order: i })),
  weights: Array.from({ length: 21 }, (_, i) => ({ id: 'w' + i, date: tz(i - 20), kg: +(84 + i * 0.12 + (i % 3) * 0.2).toFixed(1), ts: Date.now() })),
} }
writeFileSync('/tmp/show2/demo-backup.json', JSON.stringify(backup))

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
const p = await ctx.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` })
await p.goto(URL); await p.evaluate(() => sessionStorage.setItem('venom.splash', '1'))
await p.goto(URL + '#/more/backup'); await p.waitForTimeout(500)
await p.locator('input[type=file]').first().setInputFiles('/tmp/show2/demo-backup.json'); await p.waitForTimeout(400)
await p.getByRole('button', { name: /מזג/ }).click(); await p.waitForTimeout(800)

await p.goto(URL + '#/'); await p.waitForTimeout(900); await shot('01-home')
await p.locator('header button[aria-label]').first().click().catch(() => {}); await p.waitForTimeout(300); await shot('02-bell'); await p.keyboard.press('Escape'); await p.goto(URL + '#/'); await p.waitForTimeout(300)
await p.goto(URL + '#/train'); await p.waitForTimeout(700); await shot('03-train')
await p.goto(URL + '#/train/program/p1'); await p.waitForTimeout(500)
await p.getByRole('button', { name: '▼' }).first().click(); await p.waitForTimeout(200)
await p.getByRole('button', { name: '+ תרגיל' }).click(); await p.waitForTimeout(400)
await shot('04a-picker')
await p.getByPlaceholder(/חיפוש תרגיל/).fill('pec'); await p.waitForTimeout(300); await shot('04b-picker-search')
await p.locator('[role=dialog] button:has-text("Pec Deck"), .fixed button:has-text("Pec Deck")').first().click(); await p.waitForTimeout(400)
await p.getByPlaceholder(/חיפוש תרגיל/).fill('')
await p.getByRole('button', { name: /תרגיל חדש שלא במאגר/ }).click(); await p.waitForTimeout(300)
await p.getByPlaceholder('e.g. Incline DB Press').fill('Cable Fly')
for (const i of [0, 1, 2]) await p.locator('input[placeholder="8-10"]').nth(i).fill('12-15')
await shot('04-builder-basic')
await p.getByRole('button', { name: /הגדרות מתקדמות/ }).click(); await p.waitForTimeout(200); await shot('05-builder-advanced')
await p.getByRole('button', { name: 'שמור תרגיל' }).click(); await p.waitForTimeout(500)

await p.goto(URL + '#/train'); await p.waitForTimeout(600)
await p.getByRole('button', { name: 'Start Workout' }).first().click(); await p.waitForTimeout(800); await shot('06-live')
await p.locator('input[aria-label=reps]').first().fill('10'); await p.locator('button[aria-label="complete set"]').first().click(); await p.waitForTimeout(1200)
await shot('07-live-rest')
const restVisible = await p.getByLabel('+15s').isVisible()
await p.getByRole('button', { name: /Next Exercise/ }).click(); await p.waitForTimeout(400); await shot('08-next-exercise')
await p.goto(URL + '#/fuel'); await p.waitForTimeout(700); await shot('09-nutrition')
await p.getByRole('button', { name: 'ספרייה' }).click(); await p.waitForTimeout(500); await shot('09b-foods')
const foodCount = await p.locator('text=/\\d+ מזונות/').first().textContent()
await p.goto(URL + '#/train'); await p.waitForTimeout(500); await p.getByRole('button', { name: 'מאגר תרגילים' }).click(); await p.waitForTimeout(500); await shot('09c-exlib')
const exCount = await p.locator('text=/\\d+ \\/ \\d+ תרגילים/').first().textContent()
const planText = await (await (await fetch('http://localhost:4173/')).text()).length
await p.goto(URL + '#/train/program/p1'); await p.waitForTimeout(500); await p.getByRole('button', { name: '▼' }).first().click(); await p.waitForTimeout(300); await shot('09d-plan-after')
await p.goto(URL + '#/fuel'); await p.waitForTimeout(600)
await p.getByRole('button', { name: 'Mark as Completed' }).first().click(); await p.waitForTimeout(600)
await p.getByRole('button', { name: /ארוחת בוקר/ }).click(); await p.waitForTimeout(300); await shot('10-meal-done')
await p.goto(URL + '#/supplements'); await p.waitForTimeout(500)
await p.getByRole('button', { name: 'סמן הכול' }).first().click(); await p.waitForTimeout(400); await shot('11-supplements')
await p.goto(URL + '#/body'); await p.waitForTimeout(800); await shot('12-body')
await p.goto(URL + '#/profile'); await p.waitForTimeout(800); await shot('13-profile')
await p.goto(URL + '#/'); await p.waitForTimeout(800); await shot('14-home-after')
console.log(JSON.stringify({ restVisible, foodCount, exCount, errs }, null, 1))
await b.close()

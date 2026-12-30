// Public web pages for the App Store listing, made from the same text the app shows (src/features/legal/legal.ts).
// Support page: created only once there is a real contact address, so nothing with a placeholder is ever published.
import { writeFileSync } from 'node:fs'
import { TERMS, PRIVACY, TERMS_VERSION } from '../src/features/legal/legal.ts'

const SUPPORT_EMAIL = ''
const out = process.argv[2] ?? 'dist'
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const contact = SUPPORT_EMAIL ? `<p>מייל: <a href="mailto:${SUPPORT_EMAIL}" dir="ltr">${SUPPORT_EMAIL}</a></p>` : ''
const page = (title, body) => `<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{background:#08080C;color:#E5E1EE;font:17px/1.65 system-ui,sans-serif;margin:0}main{max-width:42rem;margin:auto;padding:2.5rem 1.25rem 4rem}h1{color:#fff;font-size:1.8rem;line-height:1.2}h2{color:#C084FC;font-size:1.15rem;margin:2rem 0 .4rem}p{margin:.4rem 0}a{color:#C084FC}small{color:#A39DB3}</style>
</head><body><main><h1>${title}</h1>${body}</main></body></html>
`
const legal = (list) => `<small>עודכן: ${TERMS_VERSION.split('-').reverse().join('.')}</small>` + list.map((s) => `<h2>${esc(s.h)}</h2>${s.p.map((x) => `<p>${esc(x)}</p>`).join('')}`).join('') + contact
writeFileSync(`${out}/privacy.html`, page('מדיניות פרטיות', legal(PRIVACY)))
writeFileSync(`${out}/terms.html`, page('תנאי שימוש', legal(TERMS)))
if (SUPPORT_EMAIL) writeFileSync(`${out}/support.html`, page('תמיכה', `<p>יש שאלה או תקלה? כתוב לנו.</p>${contact}`))

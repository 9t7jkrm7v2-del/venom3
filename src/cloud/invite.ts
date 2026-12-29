/** Pure helpers for invite links (tested in src/test/invite.test.ts). */
export const APP_URL = 'https://9t7jkrm7v2-del.github.io/venom3/'

export const joinUrl = (token: string, base = APP_URL) => `${base}#/join/${token}`
export const isToken = (s: string | undefined) => !!s && /^[0-9a-f]{32}$/.test(s)

/** Israeli mobile numbers → international digits for wa.me (050-1234567 → 972501234567). Empty/invalid → undefined. */
export function waPhone(raw: string | undefined): string | undefined {
  let d = (raw ?? '').replace(/[^\d+]/g, '')
  if (!d) return undefined
  if (d.startsWith('+')) d = d.slice(1)
  else if (d.startsWith('00')) d = d.slice(2)
  else if (d.startsWith('0')) d = '972' + d.slice(1)
  return /^\d{8,15}$/.test(d) ? d : undefined
}

export function whatsappUrl(text: string, phone?: string) {
  return `https://wa.me/${waPhone(phone) ?? ''}?text=${encodeURIComponent(text)}`
}

export function inviteMessage(o: { name?: string; coach?: string; url: string; expires: Date; lang?: 'he' | 'en' }) {
  const when = o.expires.toLocaleString(o.lang === 'en' ? 'en-GB' : 'he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })
  const hi = o.name?.trim() ? (o.lang === 'en' ? `Hey ${o.name.trim()}!` : `היי ${o.name.trim()}!`) : (o.lang === 'en' ? 'Hey!' : 'היי!')
  return o.lang === 'en'
    ? `${hi} 💪\n${o.coach ? `${o.coach} invited you` : 'You are invited'} to VENOM 3.0, the app we will train with: your plan, workouts, food and check-ins in one place.\n\nYour personal sign-up link:\n${o.url}\n\nThe link is for you only, works once, and is valid until ${when}.`
    : `${hi} 💪\n${o.coach ? `${o.coach} הזמין אותך` : 'הוזמנת'} ל-VENOM 3.0, האפליקציה שבה נעבוד יחד: התוכנית, האימונים, התזונה והצ׳ק אין במקום אחד.\n\nקישור ההרשמה האישי שלך:\n${o.url}\n\nהקישור אישי, חד-פעמי, ובתוקף עד ${when}.`
}

export function mailtoUrl(subject: string, body: string, to = '') {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

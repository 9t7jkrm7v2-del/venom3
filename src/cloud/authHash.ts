/**
 * Links from Supabase emails (password reset, email confirmation) come back as #access_token=…&type=…
 * The hash router and the cover page would wipe that before the sign-in code reads it, so it is kept aside first.
 */
const KEY = 'venom.authHash'
export function captureAuthHash() {
  const h = location.hash
  if (!/(^#|&)access_token=/.test(h.replace(/^#\/?/, '#')) && !h.includes('error_description=')) return
  sessionStorage.setItem(KEY, h.replace(/^#\/?/, ''))
  history.replaceState(null, '', location.pathname + location.search + '#/')
}
export type AuthLink = { type?: string; access_token?: string; refresh_token?: string; error?: string }
export function pendingAuthLink(): AuthLink | null {
  const raw = sessionStorage.getItem(KEY); if (!raw) return null
  const p = new URLSearchParams(raw)
  return { type: p.get('type') ?? undefined, access_token: p.get('access_token') ?? undefined, refresh_token: p.get('refresh_token') ?? undefined, error: p.get('error_description') ?? undefined }
}
export const clearAuthLink = () => sessionStorage.removeItem(KEY)

/** Supabase auth errors in plain Hebrew (never raw English to the user) */
export function authErrorHe(e: unknown): string {
  const m = String((e as { message?: string })?.message ?? e ?? '')
  if (/invalid login credentials/i.test(m)) return 'מייל או סיסמה שגויים.'
  if (/email not confirmed/i.test(m)) return 'המייל עוד לא אושר. פתח את המייל ששלחנו ולחץ על קישור האישור.'
  if (/database error saving new user|VENOM_INVITE_REQUIRED/i.test(m)) return 'קוד ההזמנה לא תקף, כבר נוצל או שפג תוקפו. בקש מהמאמן קוד חדש.'
  if (/already registered|already been registered/i.test(m)) return 'המייל הזה כבר רשום. עבור ל"כניסה".'
  if (/rate limit|too many|security purposes/i.test(m)) return 'יותר מדי ניסיונות. חכה כמה דקות ונסה שוב.'
  if (/password/i.test(m) && /(weak|short|least|characters)/i.test(m)) return 'הסיסמה חלשה מדי. לפחות 10 תווים.'
  if (/same.*password|different from the old/i.test(m)) return 'הסיסמה החדשה חייבת להיות שונה מהקודמת.'
  if (/network|fetch|offline/i.test(m)) return 'אין חיבור לאינטרנט. נסה שוב.'
  if (/expired|invalid.*(token|link)|otp/i.test(m)) return 'הקישור פג תוקף. בקש קישור חדש.'
  return 'משהו השתבש. נסה שוב בעוד רגע.'
}

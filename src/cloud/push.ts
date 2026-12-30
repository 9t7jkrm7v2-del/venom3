import type { SupabaseClient } from '@supabase/supabase-js'
import { getSettings } from '../db/settings'

// public half of the push key pair (safe to ship; the private half lives only as a server secret)
export const VAPID_PUBLIC = 'BM-GFZG1A3bX_qNjlpD1NIuvzgqtpSE1lBEj25MRo7hxiOkRISyFDAT8tt-CUM3urK9b8Ig1O4hq2VG94Zw3rBw'
export type PushPrefs = { messages: boolean; replies: boolean; checkins: boolean }
export const DEFAULT_PREFS: PushPrefs = { messages: true, replies: true, checkins: true }

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
/** iPhone allows web push only for an app added to the home screen */
export const needsHomeScreen = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !(window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone)

function keyBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}
async function registration() {
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) throw new Error('האפליקציה עוד לא הותקנה במלואה. רענן ונסה שוב.')
  return reg
}
/** this phone's current subscription, if notifications are on */
export async function currentSub() {
  if (!pushSupported()) return null
  return (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null
}

/** ask permission, subscribe this phone and save it on the server */
export async function enablePush(sb: SupabaseClient, userId: string, prefs: PushPrefs) {
  if (!pushSupported()) throw new Error('הדפדפן הזה לא תומך בהתראות.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('ההתראות חסומות. אפשר לאשר אותן בהגדרות הטלפון.')
  const reg = await registration()
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) }))
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const { error } = await sb.from('push_subscriptions').upsert({ user_id: userId, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, prefs, shabbat: (await getSettings()).shabbat })
  if (error) throw new Error(error.message.includes('push_subscriptions') ? 'השרת עוד לא עודכן להתראות' : error.message)
}
export async function savePushPrefs(sb: SupabaseClient, userId: string, prefs: PushPrefs) {
  const sub = await currentSub(); if (!sub) return
  await sb.from('push_subscriptions').update({ prefs, shabbat: (await getSettings()).shabbat }).eq('user_id', userId).eq('endpoint', sub.endpoint)
}
/** turn off on this phone (also used on sign-out, so the next account on the phone does not get my notices) */
export async function disablePush(sb: SupabaseClient, userId: string) {
  const sub = await currentSub().catch(() => null); if (!sub) return
  await sb.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', sub.endpoint).then(() => {}, () => {})
  await sub.unsubscribe().catch(() => {})
}
export async function myPushPrefs(sb: SupabaseClient, userId: string): Promise<PushPrefs | null> {
  const sub = await currentSub(); if (!sub) return null
  const { data } = await sb.from('push_subscriptions').select('prefs').eq('user_id', userId).eq('endpoint', sub.endpoint).maybeSingle()
  return data ? { ...DEFAULT_PREFS, ...(data.prefs as Partial<PushPrefs>) } : null
}

/** tell the server to notify the other side. Never blocks or fails the action itself. */
export function notify(sb: SupabaseClient, body: { kind: 'message'; id: string } | { kind: 'reply'; trainee_id: string; checkin_id: string } | { kind: 'checkin'; id: string }) {
  try { void sb.functions.invoke('notify', { body }).catch(() => {}) } catch { /* no server functions (offline / tests) */ }
}

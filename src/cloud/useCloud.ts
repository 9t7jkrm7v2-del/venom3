import { useEffect } from 'react'
import { cloud } from './client'
import { cloudConfigured } from './config'
import { bindUser, boundUser } from '../db/db'
import { installSyncHooks, setTracking, syncNow, enqueueAll } from './sync'

let debounce: ReturnType<typeof setTimeout> | undefined
export async function startCloud(firstSignIn = false) {
  if (!cloudConfigured()) return
  const sb = await cloud()
  const { data: { session } } = await sb.auth.getSession()
  if (!session) return
  // keep each account's data in its own local database
  if (boundUser() !== session.user.id && bindUser(session.user.id)) { location.reload(); return }
  installSyncHooks()
  const seededKey = `venom.cloud.seeded.${session.user.id}`
  if (firstSignIn || !localStorage.getItem(seededKey)) { await enqueueAll(); localStorage.setItem(seededKey, '1') }
  setTracking(true, () => { clearTimeout(debounce); debounce = setTimeout(() => void syncNow(sb).catch(() => {}), 4000) })
  await syncNow(sb).catch((e) => console.warn('sync', e))
}

/** App-level: sync on launch and whenever the app comes back to the foreground. */
export function useCloudSync() {
  useEffect(() => {
    if (!cloudConfigured()) return
    void startCloud()
    const vis = () => { if (document.visibilityState === 'visible') void cloud().then((sb) => syncNow(sb)).catch(() => {}) }
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])
}

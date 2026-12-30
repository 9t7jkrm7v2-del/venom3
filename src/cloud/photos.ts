import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { getSettings, saveSettings } from '../db/settings'
import { compressImage } from '../lib/image'
import type { Photo, PhotoCategory } from '../db/types'
import { trackingOn } from './sync'

// Progress photos go to the trainee's private cloud folder only after the trainee turns it on (Settings.photoCloud).
// Avatar, meal and background pictures never leave the phone.
export const BUCKET = 'progress-photos'
export const CLOUD_CATS: ReadonlySet<PhotoCategory> = new Set(['front', 'side', 'back', 'fdb', 'bdb', 'sidechest', 'absthighs', 'classic', 'stage', 'checkin'])
type Job = { op: 'up' | 'del'; id: string; date: string; category: PhotoCategory }
const QKEY = () => `venom.photo.queue.${db.name}`
const readQ = (): Record<string, Job> => { try { return JSON.parse(localStorage.getItem(QKEY()) ?? '{}') } catch { return {} } }
const writeQ = (q: Record<string, Job>) => localStorage.setItem(QKEY(), JSON.stringify(q))
const queue = (j: Job) => { const q = readQ(); q[j.id] = j; writeQ(q) }
export const photoQueueSize = () => Object.keys(readQ()).length
export const objectName = (uid: string, p: Pick<Photo, 'id' | 'date' | 'category'>) => `${uid}/${p.date}_${p.category}_${p.id}.jpg`
export function parseName(name: string): { date: string; category: PhotoCategory; id: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2})_([a-z]+)_(.+)\.jpg$/.exec(name.split('/').pop() ?? '')
  return m ? { date: m[1], category: m[2] as PhotoCategory, id: m[3] } : null
}

let hooked = false
export function installPhotoHooks() {
  if (hooked) return; hooked = true
  db.photos.hook('creating', (_k, p: Photo) => { if (trackingOn() && CLOUD_CATS.has(p.category)) queue({ op: 'up', id: p.id, date: p.date, category: p.category }) })
  db.photos.hook('deleting', (_k, p: Photo) => { if (trackingOn() && p && CLOUD_CATS.has(p.category)) queue({ op: 'del', id: p.id, date: p.date, category: p.category }) })
}

/** upload / delete what is waiting. Does nothing unless the trainee agreed. Returns how many were handled. */
export async function syncPhotos(sb: SupabaseClient, uid: string): Promise<number> {
  if (!(await getSettings()).photoCloud) return 0
  const store = sb.storage.from(BUCKET)
  let n = 0
  for (const j of Object.values(readQ())) {
    const name = objectName(uid, j)
    if (j.op === 'del') {
      const { error } = await store.remove([name]); if (error) break
    } else {
      const p = await db.photos.get(j.id)
      if (p) {
        const blob = await compressImage(p.blob as File, 1280, 0.8)
        const { error } = await store.upload(name, blob, { contentType: 'image/jpeg', upsert: true })
        if (error) { if (/mime|size|too large/i.test(error.message)) { const q = readQ(); delete q[j.id]; writeQ(q) } break }
      }
    }
    const q = readQ(); delete q[j.id]; writeQ(q); n++
  }
  return n
}

/** trainee agrees: upload all existing progress photos */
export async function enablePhotoCloud(sb: SupabaseClient, uid: string) {
  await saveSettings({ photoCloud: true })
  for (const p of await db.photos.toArray()) if (CLOUD_CATS.has(p.category)) queue({ op: 'up', id: p.id, date: p.date, category: p.category })
  return syncPhotos(sb, uid)
}
/** every photo of mine in the cloud */
async function listMine(sb: SupabaseClient, uid: string): Promise<string[]> {
  const out: string[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.storage.from(BUCKET).list(uid, { limit: 1000, offset })
    if (error) throw new Error(error.message)
    out.push(...(data ?? []).map((f) => `${uid}/${f.name}`))
    if (!data || data.length < 1000) return out
  }
}
/** delete all my photos from the cloud (turning consent off, or deleting the account). Photos on the phone stay. */
export async function deleteMyCloudPhotos(sb: SupabaseClient, uid: string): Promise<number> {
  const names = await listMine(sb, uid)
  for (let i = 0; i < names.length; i += 100) { const { error } = await sb.storage.from(BUCKET).remove(names.slice(i, i + 100)); if (error) throw new Error(error.message) }
  return names.length
}
export async function disablePhotoCloud(sb: SupabaseClient, uid: string) {
  const n = await deleteMyCloudPhotos(sb, uid)
  writeQ({}); await saveSettings({ photoCloud: false })
  return n
}

// ── coach side ──
export type CloudPhoto = { name: string; date: string; category: PhotoCategory; id: string; url?: string }
/** a trainee's photos, newest first, with links that expire in 10 minutes */
export async function traineePhotos(sb: SupabaseClient, traineeId: string): Promise<CloudPhoto[] | null> {
  const { data, error } = await sb.storage.from(BUCKET).list(traineeId, { limit: 1000, sortBy: { column: 'name', order: 'desc' } })
  if (error) return null
  const items = (data ?? []).map((f) => ({ name: `${traineeId}/${f.name}`, ...parseName(f.name)! })).filter((x) => x.date).sort((a, b) => b.date.localeCompare(a.date))
  if (!items.length) return []
  const { data: urls } = await sb.storage.from(BUCKET).createSignedUrls(items.map((x) => x.name), 600)
  return items.map((x, i) => ({ ...x, url: urls?.[i]?.signedUrl ?? undefined }))
}

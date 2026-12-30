import { describe, it, expect, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { db } from '../db/db'
import { saveSettings } from '../db/settings'
import { installSyncHooks, setTracking } from '../cloud/sync'
import { syncPhotos, enablePhotoCloud, disablePhotoCloud, photoQueueSize, parseName, objectName } from '../cloud/photos'

function fakeStorage(existing: string[] = []) {
  const files = new Map<string, Blob>(existing.map((n) => [n, new Blob(['x'])]))
  const calls: string[] = []
  const store = {
    upload: async (name: string, b: Blob) => { calls.push('up ' + name); files.set(name, b); return { error: null } },
    remove: async (names: string[]) => { names.forEach((n) => { calls.push('rm ' + n); files.delete(n) }); return { error: null } },
    list: async (folder: string) => ({ data: [...files.keys()].filter((n) => n.startsWith(folder + '/')).map((n) => ({ name: n.slice(folder.length + 1) })), error: null }),
  }
  return { sb: { storage: { from: () => store } } as unknown as SupabaseClient, files, calls }
}
const ph = (id: string, category: string) => ({ id, date: '2026-12-30', category, blob: new Blob(['img'], { type: 'image/jpeg' }), ts: 1 }) as never
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); localStorage.clear(); installSyncHooks(); setTracking(true) })

describe('progress photos in the cloud', () => {
  it('nothing leaves the phone without consent', async () => {
    await db.photos.add(ph('a', 'front'))
    const f = fakeStorage()
    expect(await syncPhotos(f.sb, 'u1')).toBe(0)
    expect(f.files.size).toBe(0)
  })
  it('after consent: uploads progress photos only (not avatar or meals), into my own folder', async () => {
    await db.photos.bulkAdd([ph('a', 'front'), ph('b', 'avatar'), ph('c', 'meal'), ph('d', 'checkin')])
    const f = fakeStorage()
    expect(await enablePhotoCloud(f.sb, 'u1')).toBe(2)
    expect([...f.files.keys()].sort()).toEqual(['u1/2026-12-30_checkin_d.jpg', 'u1/2026-12-30_front_a.jpg'])
    expect(photoQueueSize()).toBe(0)
  })
  it('deleting a photo on the phone deletes it from the cloud', async () => {
    await saveSettings({ photoCloud: true })
    await db.photos.add(ph('a', 'side'))
    const f = fakeStorage()
    await syncPhotos(f.sb, 'u1')
    expect(f.files.has('u1/2026-12-30_side_a.jpg')).toBe(true)
    await db.photos.delete('a')
    await syncPhotos(f.sb, 'u1')
    expect(f.files.size).toBe(0)
  })
  it('turning consent off deletes everything from the cloud and keeps the phone copy', async () => {
    await db.photos.add(ph('a', 'back'))
    const f = fakeStorage(['u1/2026-12-01_front_old.jpg'])
    await enablePhotoCloud(f.sb, 'u1')
    expect(f.files.size).toBe(2)
    expect(await disablePhotoCloud(f.sb, 'u1')).toBe(2)
    expect(f.files.size).toBe(0)
    expect(await db.photos.count()).toBe(1)
    await db.photos.add(ph('z', 'front'))
    expect(await syncPhotos(f.sb, 'u1')).toBe(0)
  })
  it('file names carry date, pose and id', () => {
    expect(objectName('u1', { id: 'x-1', date: '2026-12-30', category: 'front' })).toBe('u1/2026-12-30_front_x-1.jpg')
    expect(parseName('u1/2026-12-30_front_x-1.jpg')).toEqual({ date: '2026-12-30', category: 'front', id: 'x-1' })
  })
})

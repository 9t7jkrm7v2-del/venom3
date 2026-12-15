import type { SupabaseClient } from '@supabase/supabase-js'
import { CLOUD_URL, CLOUD_KEY, cloudConfigured } from './config'

let client: Promise<SupabaseClient> | undefined
/** Loaded on demand so the offline app does not carry the Supabase code until it is used. */
export function cloud(): Promise<SupabaseClient> {
  if (!cloudConfigured()) return Promise.reject(new Error('cloud not configured'))
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(CLOUD_URL, CLOUD_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'venom3-auth' } }))
  return client
}
/** for tests */
export function setCloudClient(c: SupabaseClient | undefined) { client = c ? Promise.resolve(c) : undefined }

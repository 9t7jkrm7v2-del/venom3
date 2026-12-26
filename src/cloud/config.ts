/**
 * Supabase project for coach / trainee sync.
 * The publishable key is designed to be public (it ships inside every web app that uses Supabase);
 * what protects the data is the Row Level Security in supabase/migrations. NEVER put the secret key here.
 */
export const CLOUD_URL = 'https://yestnxamfnmcyqxnwfsk.supabase.co'
export const CLOUD_KEY = 'sb_publishable_uMoe8og2yBQZMxJtt-fG4g_VylHFKwD'
export const cloudConfigured = () => !!(CLOUD_URL && CLOUD_KEY)

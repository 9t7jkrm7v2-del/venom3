/**
 * Supabase project for coach / trainee sync.
 * The publishable key is designed to be public (it ships inside every web app that uses Supabase);
 * what protects the data is the Row Level Security in supabase/migrations. NEVER put the secret key here.
 */
export const CLOUD_URL = ''
export const CLOUD_KEY = ''
export const cloudConfigured = () => !!(CLOUD_URL && CLOUD_KEY)

import { useSyncExternalStore } from 'react'

/** Computer-wide window. Same width as Tailwind's `lg:`, so classes and code always switch together. */
const QUERY = '(min-width: 1024px)'
const mq = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : undefined)
const subscribe = (f: () => void) => { const m = mq(); m?.addEventListener('change', f); return () => m?.removeEventListener('change', f) }
export function useDesktop(): boolean {
  return useSyncExternalStore(subscribe, () => !!mq()?.matches, () => false)
}

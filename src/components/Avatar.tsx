import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import { cx } from './ui'

/** Profile photo if set; otherwise a styled body-silhouette avatar (purely visual — shows no estimates). */
export function Avatar({ size = 40, className }: { size?: number; className?: string }) {
  const s = useSettings()
  const p = useLiveQuery(() => (s.profile.avatarPhotoId ? db.photos.get(s.profile.avatarPhotoId) : undefined), [s.profile.avatarPhotoId])
  const [url, setUrl] = useState<string>()
  useEffect(() => { if (!p?.blob) { setUrl(undefined); return } const u = URL.createObjectURL(p.blob); setUrl(u); return () => URL.revokeObjectURL(u) }, [p])
  return (
    <span className={cx('inline-grid place-items-center rounded-full overflow-hidden bg-gradient-to-b from-venom/40 to-surface border border-venom/50 shrink-0', className)} style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" className="size-full object-cover" /> : <BodySilhouette className="size-[80%] text-neon/80 mt-[18%]" />}
    </span>
  )
}
export function BodySilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 120" className={className} fill="currentColor" aria-hidden>
      <circle cx="50" cy="16" r="11" />
      <path d="M22 38c8-8 18-10 28-10s20 2 28 10l8 26c1 4-4 6-6 3l-8-18-2 22 4 44c0 4-6 5-7 1l-9-36h-16l-9 36c-1 4-7 3-7-1l4-44-2-22-8 18c-2 3-7 1-6-3z" />
    </svg>
  )
}

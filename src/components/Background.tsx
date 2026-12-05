import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSettings } from '../db/settings'
import defaultBg from '../assets/defaultBg'

/** Personal background photo, under a dark + purple symbiote overlay so text stays readable. */
export function Background() {
  const s = useSettings()
  const photo = useLiveQuery(() => (s.bgMode === 'custom' && s.bgPhotoId ? db.photos.get(s.bgPhotoId) : undefined), [s.bgMode, s.bgPhotoId])
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (s.bgMode === 'custom' && photo?.blob) { const u = URL.createObjectURL(photo.blob); setUrl(u); return () => URL.revokeObjectURL(u) }
    setUrl(s.bgMode === 'default' ? defaultBg : undefined)
  }, [s.bgMode, photo])
  if (!url) return null
  const a = Math.max(0, Math.min(100, s.bgStrength)) / 100
  return (
    <div aria-hidden className="no-print fixed inset-0 z-0 pointer-events-none overflow-hidden">
      <div className="absolute inset-0 bg-cover bg-[center_top] md:bg-contain md:bg-no-repeat md:bg-left md:[mask-image:linear-gradient(to_right,black_25%,transparent_42%)]" style={{ backgroundImage: `url("${url}")`, opacity: a, filter: 'saturate(.85) contrast(1.05)' }} />
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #08080Cd9 0%, #08080C66 30%, #08080C99 60%, #08080Cf2 100%)' }} />
      <div className="absolute inset-0 mix-blend-color" style={{ background: 'radial-gradient(80% 60% at 50% 35%, #8B5CF655, #5B21B633 60%, transparent)' }} />
    </div>
  )
}

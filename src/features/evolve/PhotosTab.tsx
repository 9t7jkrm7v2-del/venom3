import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Photo, PhotoCategory } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { todayKey } from '../../lib/dates'
import { compressImage } from '../../lib/image'
import { Card, Button, Sheet, Chip, Empty, Select, confirmAsk, fmt, cx } from '../../components/ui'
import { BlobImage } from '../../components/BlobImage'

export const PHOTO_CATS: { k: PhotoCategory; label: string }[] = [
  { k: 'front', label: 'Front' }, { k: 'side', label: 'Side' }, { k: 'back', label: 'Back' }, { k: 'fdb', label: 'Front Double Biceps' },
  { k: 'bdb', label: 'Back Double Biceps' }, { k: 'sidechest', label: 'Side Chest' }, { k: 'absthighs', label: 'Abdominals & Thighs' },
  { k: 'classic', label: 'Classic Physique Pose' }, { k: 'stage', label: 'Stage' }, { k: 'checkin', label: 'Check-in' },
]

export function PhotosTab() {
  const { t } = useT()
  const unit = useUnit()
  const [cat, setCat] = useState<PhotoCategory | 'all'>('all')
  const [upCat, setUpCat] = useState<PhotoCategory>('front')
  const [date, setDate] = useState(todayKey())
  const [view, setView] = useState<Photo | null>(null)
  const [cmp, setCmp] = useState<string[]>([])
  const [cmpOpen, setCmpOpen] = useState(false)
  const [mode, setMode] = useState<'side' | 'slider'>('slider')
  const [pos, setPos] = useState(50)
  const photos = useLiveQuery(() => db.photos.orderBy('date').reverse().filter((p) => !['meal', 'background', 'avatar'].includes(p.category)).toArray(), []) ?? []
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), []) ?? []
  const meas = useLiveQuery(() => db.measurements.orderBy('date').toArray(), []) ?? []
  const shown = photos.filter((p) => cat === 'all' || p.category === cat)
  const wOn = (d: string) => weights.filter((w) => w.date === d).at(-1)?.kg ?? undefined
  const mOn = (d: string) => meas.filter((m) => m.date <= d).at(-1)
  const upload = async (files: FileList) => {
    for (const f of Array.from(files)) {
      const blob = await compressImage(f, 2000, 0.88)
      await db.photos.add({ id: uid(), date, category: upCat, blob, weightKg: wOn(date), ts: Date.now() })
    }
  }
  const [a, b] = cmp.map((id) => photos.find((p) => p.id === id)).filter(Boolean) as Photo[]
  const Meta = ({ p }: { p: Photo }) => { const m = mOn(p.date); const w = p.weightKg ?? wOn(p.date); return (
    <div className="text-xs text-mute num"><b className="text-white">{p.date}</b> · {PHOTO_CATS.find((c) => c.k === p.category)?.label}{w !== undefined && ` · ${fmt(unit.show(w), 1)} ${unit.label}`}{m?.circ.waist !== undefined && ` · ${t('מותן', 'waist')} ${m.circ.waist}`}</div>) }
  return (<>
    <Card title={t('העלאת תמונות', 'Upload')}>
      <div className="grid grid-cols-2 gap-2">
        <Select value={upCat} onChange={setUpCat} options={PHOTO_CATS.map((c) => ({ value: c.k, label: c.label }))} />
        <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <label className="block mt-3 text-center bg-gradient-to-b from-neon to-venom rounded-xl py-3 font-semibold cursor-pointer glow">📷 {t('בחר/צלם תמונות', 'Pick / take photos')}
        <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files && upload(e.target.files)} /></label>
      <p className="text-[11px] text-mute mt-2">🔒 {t('התמונות נשמרות רק במכשיר הזה ולא נשלחות לשום מקום.', 'Photos stay on this device only.')}</p>
    </Card>
    <div className="flex gap-2 overflow-x-auto pb-1">
      <Chip active={cat === 'all'} onClick={() => setCat('all')}>{t('הכול', 'All')}</Chip>
      {PHOTO_CATS.map((c) => <Chip key={c.k} active={cat === c.k} onClick={() => setCat(c.k)}>{c.label}</Chip>)}
    </div>
    {cmp.length > 0 && <div className="flex items-center gap-2 text-sm"><span>{cmp.length}/2 {t('נבחרו להשוואה', 'selected')}</span>
      <Button size="sm" disabled={cmp.length !== 2} onClick={() => setCmpOpen(true)}>{t('השווה', 'Compare')}</Button><Button size="sm" variant="ghost" onClick={() => setCmp([])}>{t('נקה', 'Clear')}</Button></div>}
    {!shown.length ? <Empty>{t('אין תמונות.', 'No photos.')}</Empty> : (
      <div className="grid grid-cols-3 gap-2">
        {shown.map((p) => (
          <div key={p.id} className="relative">
            <button onClick={() => setView(p)} className="block w-full"><BlobImage blob={p.blob} className="aspect-[3/4] w-full object-cover rounded-xl" /></button>
            <button onClick={() => setCmp((c) => (c.includes(p.id) ? c.filter((x) => x !== p.id) : [...c, p.id].slice(-2)))}
              className={cx('absolute top-1.5 end-1.5 size-7 rounded-full border-2 text-xs font-bold', cmp.includes(p.id) ? 'bg-neon border-neon' : 'bg-black/50 border-white/60')}>{cmp.includes(p.id) ? cmp.indexOf(p.id) + 1 : ''}</button>
            <div className="text-[10px] text-mute mt-0.5 num">{p.date}</div>
          </div>
        ))}
      </div>
    )}
    <Sheet open={!!view} onClose={() => setView(null)} title={view?.date}>
      {view && <div className="space-y-2">
        <BlobImage blob={view.blob} className="w-full rounded-xl" />
        <Meta p={view} />
        <Button variant="danger" className="w-full" onClick={async () => { if (await confirmAsk(t('למחוק את התמונה?', 'Delete photo?'), t('מחק', 'Delete'))) { await db.photos.delete(view.id); setView(null) } }}>{t('מחק', 'Delete')}</Button>
      </div>}
    </Sheet>
    <Sheet open={cmpOpen && !!a && !!b} onClose={() => setCmpOpen(false)} title={t('השוואה', 'Compare')} wide>
      {a && b && (() => { const [older, newer] = a.date <= b.date ? [a, b] : [b, a]; return (<>
        <div className="flex gap-2 mb-3"><Chip active={mode === 'slider'} onClick={() => setMode('slider')}>{t('מחוון', 'Slider')}</Chip><Chip active={mode === 'side'} onClick={() => setMode('side')}>{t('זו לצד זו', 'Side by side')}</Chip></div>
        {mode === 'side' ? (
          <div className="grid grid-cols-2 gap-2 ltr">{[older, newer].map((p) => <div key={p.id}><BlobImage blob={p.blob} className="w-full rounded-xl" /><Meta p={p} /></div>)}</div>
        ) : (
          <div className="ltr">
            <div className="relative w-full overflow-hidden rounded-xl select-none">
              <BlobImage blob={older.blob} className="w-full block" />
              <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}><BlobImage blob={newer.blob} className="w-full h-full object-cover" /></div>
              <div className="absolute inset-y-0 w-0.5 bg-neon glow" style={{ left: `${pos}%` }} />
            </div>
            <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} className="w-full mt-3 accent-[#A855F7]" />
            <div className="flex justify-between"><Meta p={older} /><Meta p={newer} /></div>
          </div>
        )}
      </>) })()}
    </Sheet>
  </>)
}

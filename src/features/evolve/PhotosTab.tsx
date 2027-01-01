import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Photo, PhotoCategory } from '../../db/types'
import { uid } from '../../lib/id'
import { useT } from '../../lib/i18n'
import { useUnit } from '../../lib/units'
import { todayKey } from '../../lib/dates'
import { compressImage } from '../../lib/image'
import { Card, Button, Sheet, Chip, Empty, Select, confirmAsk, toast, fmt, cx } from '../../components/ui'
import { useSettings, saveSettings } from '../../db/settings'
import { BlobImage } from '../../components/BlobImage'

export const PHOTO_CATS: { k: PhotoCategory; label: string }[] = [
  { k: 'front', label: 'Front' }, { k: 'side', label: 'Side' }, { k: 'back', label: 'Back' }, { k: 'fdb', label: 'Front Double Biceps' },
  { k: 'bdb', label: 'Back Double Biceps' }, { k: 'sidechest', label: 'Side Chest' }, { k: 'absthighs', label: 'Abdominals & Thighs' },
  { k: 'classic', label: 'Classic Physique Pose' }, { k: 'stage', label: 'Stage' }, { k: 'checkin', label: 'Check-in' },
]

/** Four fixed stations, renamable. Each keeps its own photo history (by category key). */
export const STATIONS = ['front', 'side', 'back', 'classic'] as const
type Station = (typeof STATIONS)[number]
const STATION_DEFAULT: Record<Station, [string, string]> = { front: ['חזית', 'Front'], side: ['צד', 'Side'], back: ['גב', 'Back'], classic: ['תנוחה', 'Pose'] }

function StationGrid({ photos, onOpen, onAdd }: { photos: Photo[]; onOpen: (k: Station) => void; onAdd: (k: Station, files: FileList) => void }) {
  const { t } = useT()
  const s = useSettings()
  const [rename, setRename] = useState<Station | null>(null)
  const [name, setName] = useState('')
  const label = (k: Station) => s.photoStations?.[k] || t(...STATION_DEFAULT[k])
  return (<>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 lg:gap-4">
      {STATIONS.map((k) => {
        const mine = photos.filter((p) => p.category === k)
        const last = mine[0]
        return (
          <div key={k} className="card overflow-hidden">
            <button className="block w-full aspect-[3/4] bg-surface-2 relative" onClick={() => onOpen(k)} aria-label={label(k)}>
              {last ? <BlobImage blob={last.blob} className="absolute inset-0 w-full h-full object-cover" /> : <span className="absolute inset-0 grid place-items-center text-mute text-xs px-3 text-center">{t('עוד אין תמונה בעמדה הזו', 'No photo yet')}</span>}
              {last && <span className="absolute bottom-1.5 start-1.5 text-[10px] px-1.5 py-0.5 rounded bg-black/60 num">{last.date}</span>}
            </button>
            <div className="flex items-center gap-1 p-2">
              <button className="flex-1 min-w-0 text-start" onClick={() => { setName(label(k)); setRename(k) }}>
                <div className="font-bold text-sm truncate">{label(k)} <span className="text-[10px] text-mute">✎</span></div>
                <div className="text-[10px] text-mute num">{mine.length} {t('תמונות', 'photos')}</div>
              </button>
              <label className="size-11 shrink-0 grid place-items-center rounded-xl bg-venom/25 text-neon cursor-pointer text-lg" aria-label={t('צלם', 'Take photo')}>📷
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.length && onAdd(k, e.target.files)} /></label>
            </div>
          </div>)
      })}
    </div>
    <Sheet open={!!rename} onClose={() => setRename(null)} title={t('שם העמדה', 'Station name')}>
      {rename && <div className="space-y-3">
        <input className="field" dir="auto" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} />
        <Button className="w-full" onClick={async () => { await saveSettings({ photoStations: { ...s.photoStations, [rename]: name.trim() || undefined } }); toast(t('נשמר', 'Saved')); setRename(null) }}>{t('שמור', 'Save')}</Button>
        <p className="text-[11px] text-mute">{t('שינוי השם לא משנה את ההיסטוריה. כל התמונות של העמדה נשארות.', 'Renaming keeps all photos of this station.')}</p>
      </div>}
    </Sheet>
  </>)
}

export function PhotosTab() {
  const { t } = useT()
  const s = useSettings()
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
  const upload = async (files: FileList, category: PhotoCategory = upCat, on = date) => {
    for (const f of Array.from(files)) {
      const blob = await compressImage(f, 2000, 0.88)
      await db.photos.add({ id: uid(), date: on, category, blob, weightKg: wOn(on), ts: Date.now() })
    }
    toast(t('התמונה נשמרה', 'Photo saved'))
  }
  const [a, b] = cmp.map((id) => photos.find((p) => p.id === id)).filter(Boolean) as Photo[]
  const Meta = ({ p }: { p: Photo }) => { const m = mOn(p.date); const w = p.weightKg ?? wOn(p.date); return (
    <div className="text-xs text-mute num"><b className="text-white">{p.date}</b> · {PHOTO_CATS.find((c) => c.k === p.category)?.label}{w !== undefined && ` · ${fmt(unit.show(w), 1)} ${unit.label}`}{m?.circ.waist !== undefined && ` · ${t('מותן', 'waist')} ${m.circ.waist}`}</div>) }
  return (<>
    <StationGrid photos={photos} onOpen={(k) => setCat(k)} onAdd={(k, files) => { void upload(files, k, todayKey()).then(() => setCat(k)) }} />
    <p className="text-[11px] text-mute -mt-1">🔒 {t('התמונות נשמרות רק במכשיר הזה. לחיצה על עמדה מציגה את כל ההיסטוריה שלה.', 'Photos stay on this device. Tap a station for its history.')}</p>
    <Card title={t('תנוחה אחרת או תאריך אחר', 'Other pose or date')}>
      <div className="grid grid-cols-2 gap-2">
        <Select value={upCat} onChange={setUpCat} options={PHOTO_CATS.map((c) => ({ value: c.k, label: c.label }))} />
        <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <label className="block mt-3 text-center bg-gradient-to-b from-neon to-venom rounded-xl py-3 font-semibold cursor-pointer glow">📷 {t('בחר/צלם תמונות', 'Pick / take photos')}
        <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => e.target.files && upload(e.target.files)} /></label>
    </Card>
    <div className="flex gap-2 overflow-x-auto pb-1">
      <Chip active={cat === 'all'} onClick={() => setCat('all')}>{t('הכול', 'All')}</Chip>
      {PHOTO_CATS.map((c) => <Chip key={c.k} active={cat === c.k} onClick={() => setCat(c.k)}>{(STATIONS as readonly string[]).includes(c.k) ? s.photoStations?.[c.k as Station] || t(...STATION_DEFAULT[c.k as Station]) : c.label}</Chip>)}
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

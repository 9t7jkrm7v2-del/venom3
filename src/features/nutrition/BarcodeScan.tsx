import { useEffect, useRef, useState } from 'react'
import { useT } from '../../lib/i18n'
import { Button, Sheet } from '../../components/ui'

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
const supported = () => typeof window !== 'undefined' && 'BarcodeDetector' in window

/**
 * Camera barcode scan → searches your PERSONAL food DB only (offline, nothing sent anywhere).
 * Uses the browser BarcodeDetector API. Safari on iPhone does not provide it, so the button
 * is hidden there and you can type the barcode into the search box instead.
 */
export function BarcodeScan({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (!open) return
    let stream: MediaStream | undefined, stop = false
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (!video.current) return
        video.current.srcObject = stream; await video.current.play()
        const Det = (window as unknown as { BarcodeDetector: new (o: object) => Detector }).BarcodeDetector
        const det = new Det({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] })
        while (!stop) {
          const r = await det.detect(video.current).catch(() => [])
          if (r[0]?.rawValue) { onCode(r[0].rawValue); setOpen(false); break }
          await new Promise((res) => setTimeout(res, 250))
        }
      } catch { setOpen(false) }
    })()
    return () => { stop = true; stream?.getTracks().forEach((tr) => tr.stop()) }
  }, [open, onCode])
  if (!supported()) return null
  return (<>
    <Button variant="soft" onClick={() => setOpen(true)} aria-label="scan barcode">▥</Button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('סריקת ברקוד', 'Scan barcode')}>
      <video ref={video} className="w-full rounded-xl" playsInline muted />
      <p className="text-xs text-mute mt-2">{t('החיפוש מתבצע רק במאגר המזונות האישי שלך.', 'Searches your personal food DB only.')}</p>
    </Sheet>
  </>)
}

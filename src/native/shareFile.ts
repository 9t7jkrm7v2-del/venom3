import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

function toBase64(b: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(r.error ?? new Error('read failed'))
    r.readAsDataURL(b)
  })
}
/** Downloads do not exist inside an iPhone app: write the file and open the share sheet (Files, iCloud, WhatsApp…). */
export async function shareFile(name: string, blob: Blob) {
  const { uri } = await Filesystem.writeFile({ path: name, data: await toBase64(blob), directory: Directory.Cache })
  try { await Share.share({ title: name, files: [uri] }) } catch { /* closed the sheet */ }
  await Filesystem.deleteFile({ path: name, directory: Directory.Cache }).catch(() => {})
}

import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

const safe = (n: string) => n.replace(/[^\p{L}\p{N} ._-]/gu, '_')
const toBase64 = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b) })

/** Browser: normal download. Android app: WebView cannot download blobs, so write the file and open the share sheet (save to Files, send by e-mail/WhatsApp, ...). */
export async function downloadFile(name: string, content: string | Blob, mime = 'text/csv;charset=utf-8') {
  const file = safe(name)
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime })
  if (Capacitor.isNativePlatform()) {
    const w = await Filesystem.writeFile({ path: file, data: await toBase64(blob), directory: Directory.Cache })
    await Share.share({ title: file, url: w.uri, dialogTitle: file })
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = file
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000)
}

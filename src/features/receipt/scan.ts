import { parseFiscalQr, parseReceiptText, type ReceiptData } from './parse'

/**
 * Photo of a receipt → total / date / shop + a small copy of the photo to keep with the operation.
 * 1) the fiscal QR code (exact, instant) via the browser's BarcodeDetector (Android, macOS);
 * 2) text recognition (Tesseract, Ukrainian + English, runs on the phone, files from our site).
 */
export type ScanStage = 'qr' | 'loading' | 'reading'

export interface ScanResult extends ReceiptData {
  /** where the total came from */
  from: 'qr' | 'text' | 'none'
  /** compressed photo to attach to the operation */
  photo?: Blob
}

const BASE = import.meta.env.BASE_URL

async function loadBitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return await createImageBitmap(file)
  }
}

function toCanvas(img: ImageBitmap, maxSide: number, gray = false): HTMLCanvasElement {
  const k = Math.min(1, maxSide / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  const ctx = c.getContext('2d')!
  if (gray) ctx.filter = 'grayscale(1) contrast(1.4)'
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c
}

const toBlob = (c: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | undefined>((r) => c.toBlob((b) => r(b ?? undefined), 'image/jpeg', quality))

interface Detector {
  detect(src: CanvasImageSource): Promise<{ rawValue: string }[]>
}

async function readQr(img: ImageBitmap): Promise<ReceiptData | null> {
  const BD = (window as unknown as { BarcodeDetector?: new (o: object) => Detector })
    .BarcodeDetector
  if (!BD) return null
  try {
    const det = new BD({ formats: ['qr_code'] })
    // the full photo first, then a smaller copy (helps with very large photos)
    for (const src of [img, toCanvas(img, 1600)]) {
      for (const code of await det.detect(src)) {
        const r = parseFiscalQr(code.rawValue)
        if (r) return r
      }
    }
  } catch {
    /* not supported for this image / format */
  }
  return null
}

async function readText(img: ImageBitmap, onProgress: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker(['ukr', 'eng'], 1, {
    workerPath: `${BASE}tesseract/worker.min.js`,
    corePath: `${BASE}tesseract/`,
    langPath: `${BASE}tesseract`,
    gzip: true,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress(m.progress)
    },
  })
  try {
    const { data } = await worker.recognize(toCanvas(img, 2000, true))
    return data.text
  } finally {
    await worker.terminate()
  }
}

export function qrSupported(): boolean {
  return 'BarcodeDetector' in window
}

export async function scanReceipt(
  file: Blob,
  onStage: (stage: ScanStage, progress?: number) => void,
): Promise<ScanResult> {
  const img = await loadBitmap(file)
  const photo = await toBlob(toCanvas(img, 1280), 0.72)

  onStage('qr')
  const qr = await readQr(img)

  // the text still gives the shop name (and the total when there is no QR)
  let text: ReceiptData = {}
  try {
    onStage('loading')
    text = parseReceiptText(await readText(img, (p) => onStage('reading', p)))
  } catch {
    /* no engine files yet (offline on the first use) — QR alone is fine */
  }
  img.close()

  const amount = qr?.amount ?? text.amount
  return {
    amount,
    date: qr?.date ?? text.date,
    store: text.store,
    photo,
    from: qr?.amount ? 'qr' : text.amount ? 'text' : 'none',
  }
}

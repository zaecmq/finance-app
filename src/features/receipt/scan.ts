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

/** what was recognised, for tests and troubleshooting (only with localStorage "receipt.debug") */
function debug(key: string, value: unknown) {
  try {
    if (localStorage.getItem('receipt.debug'))
      (window as unknown as Record<string, unknown>)[key] = value
  } catch {
    /* storage blocked */
  }
}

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

/**
 * Find the paper on the photo: a receipt is the large, bright, colourless area
 * (a table or a patterned cloth around it confuses text recognition).
 * Returns the box in the photo's pixels, or null when the whole photo is the receipt.
 */
export function findPaper(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): { x: number; y: number; w: number; h: number } | null {
  const paper = new Uint8Array(w * h)
  // "white enough": brighter than most of the photo and without colour
  const lum: number[] = []
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4]!,
      g = data[i * 4 + 1]!,
      b = data[i * 4 + 2]!
    lum.push((r + g + b) / 3)
  }
  const sorted = [...lum].sort((a, b) => a - b)
  const bright = Math.max(150, sorted[Math.floor(sorted.length * 0.6)]! + 8)
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4]!,
      g = data[i * 4 + 1]!,
      b = data[i * 4 + 2]!
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    paper[i] = lum[i]! >= bright && chroma < 28 ? 1 : 0
  }
  // the longest stretch where counts >= need; short gaps (dark print, folds) are bridged
  const run = (counts: number[], need: number, gap: number): [number, number] | null => {
    let best: [number, number] | null = null
    let start = -1
    let last = -1
    const close = () => {
      if (start >= 0 && (!best || last + 1 - start > best[1] - best[0])) best = [start, last + 1]
    }
    for (let i = 0; i < counts.length; i++) {
      if (counts[i]! < need) continue
      if (start < 0 || i - last > gap) {
        close()
        start = i
      }
      last = i
    }
    close()
    return best
  }
  const cols = Array.from({ length: w }, (_, x) => {
    let c = 0
    for (let y = 0; y < h; y++) c += paper[y * w + x]!
    return c
  })
  const xr = run(cols, h * 0.25, w * 0.03)
  if (!xr) return null
  const rows = Array.from({ length: h }, (_, y) => {
    let c = 0
    for (let x = xr[0]; x < xr[1]; x++) c += paper[y * w + x]!
    return c
  })
  const yr = run(rows, (xr[1] - xr[0]) * 0.15, h * 0.08)
  if (!yr) return null
  const box = { x: xr[0], y: yr[0], w: xr[1] - xr[0], h: yr[1] - yr[0] }
  const share = (box.w * box.h) / (w * h)
  // nothing to cut (the photo is the receipt) or the guess is not believable
  if (share > 0.85 || share < 0.04 || box.w < w * 0.08) return null
  // a little margin so the edges of the text are not cut
  const mx = Math.round(box.w * 0.04)
  const my = Math.round(box.h * 0.02)
  return {
    x: Math.max(0, box.x - mx),
    y: Math.max(0, box.y - my),
    w: Math.min(w - Math.max(0, box.x - mx), box.w + 2 * mx),
    h: Math.min(h - Math.max(0, box.y - my), box.h + 2 * my),
  }
}

/** The receipt alone, grey, at a size text recognition likes (~1000 px wide). */
function prepareForText(img: ImageBitmap): HTMLCanvasElement {
  const small = toCanvas(img, 480)
  const k = img.width / small.width
  const px = small.getContext('2d')!.getImageData(0, 0, small.width, small.height)
  const box = findPaper(px.data, small.width, small.height)
  debug('__receiptBox', { box, w: small.width, h: small.height })
  const src = box
    ? { x: box.x * k, y: box.y * k, w: box.w * k, h: box.h * k }
    : { x: 0, y: 0, w: img.width, h: img.height }
  // receipt text is small: make the paper ~1000 px wide (but not taller than 5000 px)
  const scale = Math.min(1000 / src.w, 5000 / src.h, 3)
  const c = document.createElement('canvas')
  c.width = Math.round(src.w * scale)
  c.height = Math.round(src.h * scale)
  const ctx = c.getContext('2d')!
  ctx.filter = 'grayscale(1)'
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, src.x, src.y, src.w, src.h, 0, 0, c.width, c.height)
  enhance(c)
  return c
}

/**
 * Faded thermal paper: stretch the greys to full black-and-white (2%–98%) and sharpen the letters
 * (unsharp mask). In tests this turned "214.00" back into the real "274.00".
 */
function enhance(c: HTMLCanvasElement) {
  const ctx = c.getContext('2d')!
  const blurred = document.createElement('canvas')
  blurred.width = c.width
  blurred.height = c.height
  const bctx = blurred.getContext('2d')!
  bctx.filter = 'blur(2px)'
  bctx.drawImage(c, 0, 0)
  const img = ctx.getImageData(0, 0, c.width, c.height)
  const blur = bctx.getImageData(0, 0, c.width, c.height).data
  const d = img.data
  const hist = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) hist[d[i]!]!++
  const total = d.length / 4
  let lo = 0
  let hi = 255
  for (let acc = 0, v = 0; v < 256; v++)
    if ((acc += hist[v]!) > total * 0.02) {
      lo = v
      break
    }
  for (let acc = 0, v = 255; v >= 0; v--)
    if ((acc += hist[v]!) > total * 0.02) {
      hi = v
      break
    }
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i]!
    const diff = v - blur[i]!
    const sharp = Math.abs(diff) > 3 ? v + 1.2 * diff : v
    const out = Math.max(0, Math.min(255, ((sharp - lo) * 255) / span))
    d[i] = d[i + 1] = d[i + 2] = out
  }
  ctx.putImageData(img, 0, 0)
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
    // one block of text (best on receipts in tests: keeps the "СУМА … 274.00" lines whole)
    await worker.setParameters({
      tessedit_pageseg_mode: '6' as never,
      preserve_interword_spaces: '1',
    })
    const { data } = await worker.recognize(prepareForText(img))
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
    const raw = await readText(img, (p) => onStage('reading', p))
    debug('__receiptText', raw)
    text = parseReceiptText(raw)
  } catch {
    /* no engine files yet (offline on the first use) — QR alone is fine */
  }
  img.close()

  const amount = qr?.amount ?? text.amount
  return {
    amount,
    date: qr?.date ?? text.date,
    store: text.store,
    categoryKey: text.categoryKey,
    photo,
    from: qr?.amount ? 'qr' : text.amount ? 'text' : 'none',
  }
}

/**
 * A photo for the AI: the stored copy (≤1280 px) and the one sent, base64 JPEG ≤1400 px
 * (Gemini reads a receipt well at that size; a smaller file goes up faster on mobile data).
 */
export async function photoForAi(file: Blob): Promise<{ photo?: Blob; base64: string }> {
  const img = await loadBitmap(file)
  const photo = await toBlob(toCanvas(img, 1280), 0.72)
  const sent = toCanvas(img, 1400).toDataURL('image/jpeg', 0.78)
  img.close()
  return { photo, base64: sent.slice(sent.indexOf(',') + 1) }
}

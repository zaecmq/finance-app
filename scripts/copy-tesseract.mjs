// Copies the OCR engine (Tesseract) and its Ukrainian + English data into public/tesseract,
// so receipt recognition works from our own site and offline after the first use.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public', 'tesseract')
mkdirSync(out, { recursive: true })
const nm = (p) => join(root, 'node_modules', p)
const files = [
  [nm('tesseract.js/dist/worker.min.js'), 'worker.min.js'],
  [nm('tesseract.js-core/tesseract-core-lstm.wasm.js'), 'tesseract-core-lstm.wasm.js'],
  [nm('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'), 'tesseract-core-simd-lstm.wasm.js'],
  [nm('@tesseract.js-data/ukr/4.0.0_best_int/ukr.traineddata.gz'), 'ukr.traineddata.gz'],
  [nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), 'eng.traineddata.gz'],
]
for (const [from, name] of files) {
  const to = join(out, name)
  if (!existsSync(to)) copyFileSync(from, to)
}
console.log('tesseract assets ready in public/tesseract')

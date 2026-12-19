/**
 * The code the user pastes into their own Cloudflare Worker (free).
 * Exchanges do not let web pages call their APIs (no CORS), so the worker passes requests on.
 * GET requests only, plus POST for the few balance reads that need it (WhiteBIT, Binance
 * funding): even a key with trading rights could not place orders or withdraw through it.
 * The secret keys never leave the phone — requests are signed in the app, the worker sees
 * only the public API key + signature.
 */
/** the worker answers "ok v2" on / since it serves OKX, Binance and WhiteBIT too */
export const WORKER_VERSION = 2

export const WORKER_CODE = `// Посередник для додатку «Фінанси» → біржі (лише читання): BingX, OKX, Binance, WhiteBIT
const ALLOWED = ['https://zaecmq.github.io', 'http://localhost:5173', 'http://localhost:4173']

// куди пересилати: префікс → адреса біржі
const ROUTES = [
  ['/openApi/', 'https://open-api.bingx.com', ''],
  ['/okx/', 'https://www.okx.com', '/okx'],
  ['/binance-f/', 'https://fapi.binance.com', '/binance-f'],
  ['/binance/', 'https://api.binance.com', '/binance'],
  ['/whitebit/', 'https://whitebit.com', '/whitebit'],
]
// POST дозволено лише для цих запитів (вони тільки читають баланс)
const POST_OK = [
  '/sapi/v1/asset/get-funding-asset',
  '/api/v4/main-account/balance',
  '/api/v4/trade-account/balance',
  '/api/v4/collateral-account/balance',
]
const PASS = [
  'X-BX-APIKEY',
  'OK-ACCESS-KEY', 'OK-ACCESS-SIGN', 'OK-ACCESS-TIMESTAMP', 'OK-ACCESS-PASSPHRASE',
  'X-MBX-APIKEY',
  'X-TXC-APIKEY', 'X-TXC-PAYLOAD', 'X-TXC-SIGNATURE',
  'Content-Type',
]

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || ''
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': PASS.join(', '),
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    const url = new URL(req.url)
    if (url.pathname === '/') return new Response('ok v2', { headers: cors })
    const route = ROUTES.find(([p]) => url.pathname.startsWith(p))
    const path = route ? url.pathname.slice(route[2].length) : ''
    const allowed =
      route && (req.method === 'GET' || (req.method === 'POST' && POST_OK.includes(path)))
    if (!allowed) return new Response('Not allowed', { status: 403, headers: cors })
    const headers = {}
    for (const h of PASS) {
      const v = req.headers.get(h)
      if (v) headers[h] = v
    }
    const init = { method: req.method, headers }
    if (req.method === 'POST') init.body = await req.text()
    let r
    try {
      r = await fetch(route[1] + path + url.search, init)
    } catch (e) {
      if (route[0] !== '/openApi/') throw e
      r = await fetch('https://open-api.bingx.pro' + path + url.search, init)
    }
    return new Response(r.body, {
      status: r.status,
      headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/json' },
    })
  },
}
`

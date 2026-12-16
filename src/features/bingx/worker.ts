/**
 * The code the user pastes into their own Cloudflare Worker (free).
 * BingX does not let web pages call its API (no CORS), so the worker passes requests on.
 * Only GET requests to /openApi/ are allowed: even a key with trading rights could not
 * place orders or withdraw through it. The secret key never leaves the phone —
 * requests are signed in the app, the worker sees only the public API key + signature.
 */
export const WORKER_CODE = `// Посередник для додатку «Фінанси» → BingX (лише читання)
const ALLOWED = ['https://zaecmq.github.io', 'http://localhost:5173', 'http://localhost:4173']

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || ''
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'X-BX-APIKEY',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    const url = new URL(req.url)
    if (url.pathname === '/') return new Response('ok', { headers: cors })
    if (req.method !== 'GET' || !url.pathname.startsWith('/openApi/'))
      return new Response('Not allowed', { status: 403, headers: cors })
    const headers = {}
    const key = req.headers.get('X-BX-APIKEY')
    if (key) headers['X-BX-APIKEY'] = key
    let r
    try {
      r = await fetch('https://open-api.bingx.com' + url.pathname + url.search, { headers })
    } catch (e) {
      r = await fetch('https://open-api.bingx.pro' + url.pathname + url.search, { headers })
    }
    return new Response(r.body, {
      status: r.status,
      headers: { ...cors, 'Content-Type': r.headers.get('Content-Type') || 'application/json' },
    })
  },
}
`

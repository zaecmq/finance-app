/**
 * Google Gemini (https://ai.google.dev) called straight from the phone with the user's own key.
 * Nothing is sent unless the user asks something / presses an AI button.
 * Free tier: Google may use the content to improve its products; paid tier: it does not.
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta'

export class AiError extends Error {
  readonly kind: 'key' | 'quota' | 'network' | 'model' | 'other'
  constructor(message: string, kind: AiError['kind']) {
    super(message)
    this.kind = kind
  }
}

async function call<T>(key: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new AiError('network', 'network')
  }
  if (res.ok) return (await res.json()) as T
  const text = await res.text().catch(() => '')
  if (res.status === 429) throw new AiError(text, 'quota')
  if (res.status === 401 || res.status === 403 || /API key/i.test(text))
    throw new AiError(text, 'key')
  if (res.status === 404) throw new AiError(text, 'model')
  throw new AiError(`HTTP ${res.status} ${text.slice(0, 200)}`, 'other')
}

export interface ModelInfo {
  id: string
  label: string
}

/** models this key can use for text + images */
export async function listModels(key: string): Promise<ModelInfo[]> {
  const out: ModelInfo[] = []
  let page = ''
  for (let i = 0; i < 5; i++) {
    const r = await call<{
      models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[]
      nextPageToken?: string
    }>(key, `/models?pageSize=100${page ? `&pageToken=${page}` : ''}`)
    for (const m of r.models ?? []) {
      if (!m.supportedGenerationMethods?.includes('generateContent')) continue
      if (!/gemini/i.test(m.name)) continue
      if (/(embed|image-generation|imagen|tts|live|native-audio|aqa|vision$)/i.test(m.name))
        continue
      out.push({ id: m.name.replace(/^models\//, ''), label: m.displayName ?? m.name })
    }
    if (!r.nextPageToken) break
    page = r.nextPageToken
  }
  return out
}

const version = (id: string) => {
  const m = id.match(/gemini-(\d+(?:\.\d+)?)/)
  return m ? Number(m[1]) : 0
}

/** a fast, cheap model that is not a preview: the newest "flash" (not "lite") */
export function pickModel(models: ModelInfo[]): string | undefined {
  const score = (id: string) =>
    version(id) * 10 +
    (/flash/i.test(id) ? 5 : 0) -
    (/lite/i.test(id) ? 3 : 0) -
    (/(preview|exp|experimental)/i.test(id) ? 25 : 0) -
    (/-\d{3,}$/.test(id) ? 1 : 0)
  return [...models].sort((a, b) => score(b.id) - score(a.id))[0]?.id
}

export interface Turn {
  role: 'user' | 'model'
  text: string
}

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } }

/** Ask the model; it must answer with one JSON object (we also accept it wrapped in text). */
export async function askJson<T>(p: {
  key: string
  model: string
  system: string
  history: Turn[]
  /** extra parts for the last user message (photo / audio) */
  attach?: Part[]
}): Promise<T> {
  const contents = p.history.map((t, i) => ({
    role: t.role,
    parts: [
      { text: t.text },
      ...(i === p.history.length - 1 && t.role === 'user' ? (p.attach ?? []) : []),
    ],
  }))
  const body = {
    systemInstruction: { parts: [{ text: p.system }] },
    contents,
    generationConfig: { responseMimeType: 'application/json', temperature: 0.6 },
  }
  type Resp = { candidates?: { content?: { parts?: { text?: string }[] } }[] }
  let r: Resp
  try {
    r = await call<Resp>(p.key, `/models/${p.model}:generateContent`, body)
  } catch (e) {
    // an API change in generationConfig → try once without it (the prompt asks for JSON anyway)
    if (
      e instanceof AiError &&
      e.kind === 'other' &&
      /generation_?config|responseMimeType/i.test(e.message)
    ) {
      r = await call<Resp>(p.key, `/models/${p.model}:generateContent`, {
        ...body,
        generationConfig: undefined,
      })
    } else throw e
  }
  const text = r.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') ?? ''
  return parseJsonLoose<T>(text)
}

/** the first {...} in the text */
export function parseJsonLoose<T>(text: string): T {
  const t = text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
  try {
    return JSON.parse(t) as T
  } catch {
    const a = t.indexOf('{')
    const b = t.lastIndexOf('}')
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1)) as T
    throw new AiError('not json', 'other')
  }
}

export async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000)
    s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}

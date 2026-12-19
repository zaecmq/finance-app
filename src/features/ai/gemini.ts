/**
 * Google Gemini (https://ai.google.dev) called straight from the phone with the user's own key.
 * Nothing is sent unless the user asks something / presses an AI button.
 * Free tier: Google may use the content to improve its products; paid tier: it does not.
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta'

export class AiError extends Error {
  /** busy = Google's servers are overloaded (503) — worth trying again / another model */
  readonly kind: 'key' | 'quota' | 'network' | 'model' | 'busy' | 'other'
  constructor(message: string, kind: AiError['kind']) {
    super(message)
    this.kind = kind
  }
}

/** the model answered with plain text instead of JSON — the text is kept */
export class NotJsonError extends AiError {
  readonly text: string
  constructor(text: string) {
    super(`not json: ${text.slice(0, 120)}`, 'other')
    this.text = text
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Google's own short explanation from an error body: {"error":{"code","message","status"}} */
function reason(status: number, text: string): string {
  try {
    const e = (JSON.parse(text) as { error?: { message?: string; status?: string } }).error
    if (e?.message) return `HTTP ${status} ${e.status ?? ''}: ${e.message}`.slice(0, 300)
  } catch {
    /* not JSON */
  }
  return `HTTP ${status} ${text}`.trim().slice(0, 300)
}

async function call<T>(key: string, path: string, body?: unknown): Promise<T> {
  // overloaded / internal errors are usually gone in a few seconds → try up to 3 times
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(BASE + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          'x-goog-api-key': key,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch (e) {
      if (attempt < 1) {
        await sleep(1200)
        continue
      }
      throw new AiError(`network: ${e instanceof Error ? e.message : String(e)}`, 'network')
    }
    if (res.ok) return (await res.json()) as T
    const text = await res.text().catch(() => '')
    const why = reason(res.status, text)
    if (res.status >= 500 && attempt < 2) {
      await sleep(1500 * (attempt + 1))
      continue
    }
    if (res.status === 429) throw new AiError(why, 'quota')
    if (res.status === 401 || res.status === 403 || /API.?key/i.test(text))
      throw new AiError(why, 'key')
    if (res.status === 404) throw new AiError(why, 'model')
    if (res.status >= 500) throw new AiError(why, 'busy')
    throw new AiError(why, 'other')
  }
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

/**
 * How long the model may "think" before answering. Flash models think at a medium level by
 * default, which is the main wait; parsing a phrase or a receipt needs almost none, a chat
 * answer a little. Gemini 3+ takes a level, 2.5 a token budget. Not every model accepts
 * every level, so a refused one steps up (minimal → low → the model's default) and the
 * model remembers what worked for this session.
 */
export type Speed = 'parse' | 'chat'
type Thinking = { thinkingLevel: string } | { thinkingBudget: number } | null
const thinkingOk = new Map<string, Thinking>()

export function thinkingSteps(model: string, speed: Speed): Thinking[] {
  const v = version(model)
  if (v >= 3) {
    if (/pro/i.test(model)) return [{ thinkingLevel: 'low' }, null]
    return speed === 'parse'
      ? [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, null]
      : [{ thinkingLevel: 'low' }, null]
  }
  // 2.5: flash and flash-lite can switch thinking off; pro cannot
  if (v >= 2.5 && !/pro/i.test(model))
    return [{ thinkingBudget: speed === 'parse' ? 0 : 512 }, null]
  return [null]
}

/** Ask the model; it must answer with one JSON object (we also accept it wrapped in text). */
export async function askJson<T>(p: {
  key: string
  model: string
  system: string
  history: Turn[]
  /** extra parts for the last user message (photo / audio) */
  attach?: Part[]
  /** think as little as the task allows (faster); unset = the model's default */
  fast?: Speed
}): Promise<T> {
  const contents = p.history.map((t, i) => ({
    role: t.role,
    parts: [
      { text: t.text },
      ...(i === p.history.length - 1 && t.role === 'user' ? (p.attach ?? []) : []),
    ],
  }))
  const generationConfig = { responseMimeType: 'application/json', temperature: 0.6 }
  const body = (thinking: Thinking) => ({
    systemInstruction: { parts: [{ text: p.system }] },
    contents,
    generationConfig: thinking
      ? { ...generationConfig, thinkingConfig: thinking }
      : generationConfig,
  })
  const memo = `${p.model}|${p.fast ?? ''}`
  const remembered = thinkingOk.get(memo)
  const steps = !p.fast
    ? [null]
    : remembered !== undefined
      ? [remembered]
      : thinkingSteps(p.model, p.fast)
  type Resp = {
    candidates?: {
      content?: { parts?: { text?: string; thought?: boolean }[] }
      finishReason?: string
    }[]
    promptFeedback?: { blockReason?: string }
  }
  const path = `/models/${p.model}:generateContent`
  let r: Resp | undefined
  for (let i = 0; ; i++) {
    const thinking = steps[i]
    try {
      r = await call<Resp>(p.key, path, body(thinking))
      if (p.fast) thinkingOk.set(memo, thinking)
      break
    } catch (e) {
      if (!(e instanceof AiError) || e.kind !== 'other') throw e
      // this model does not take that thinking setting → the next, slower one
      if (i + 1 < steps.length && /think/i.test(e.message)) continue
      // an API change in generationConfig → try once without it (the prompt asks for JSON anyway)
      if (/generation_?config|responseMimeType/i.test(e.message)) {
        r = await call<Resp>(p.key, path, { ...body(null), generationConfig: undefined })
        break
      }
      throw e
    }
  }
  const c = r.candidates?.[0]
  const text =
    c?.content?.parts
      ?.filter((x) => !x.thought)
      .map((x) => x.text ?? '')
      .join('') ?? ''
  if (!text.trim())
    throw new AiError(
      `empty answer (${r.promptFeedback?.blockReason ?? c?.finishReason ?? 'no candidates'})`,
      'other',
    )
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
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1)) as T
      } catch {
        /* fall through */
      }
    }
    throw new NotJsonError(t)
  }
}

export async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000)
    s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}

import { getSetting } from '../../shared/db/settings'
import type { RatesToUAH } from '../../shared/lib/rates'
import { AiError, NotJsonError, askJson, listModels, type Turn } from '../ai/gemini'
import { hasSecret, readSecret } from '../security/secrets'
import { REACTIONS, isReaction, type Reaction } from '../hare/store'
import { financeSummary } from './context'
import { ACTIONS, APP_GUIDE, isAction, type AssistantAction } from './guide'

export interface AssistantReply {
  reply: string
  reaction: Reaction
  action: AssistantAction
}

export class NoKeyError extends Error {}
/** the key is saved but encrypted with the PIN and the app has not been unlocked with it */
export class LockedKeyError extends Error {}

/** the last failure, for "Settings → AI" (helps to tell what went wrong) */
export function rememberError(e: unknown) {
  try {
    const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
    localStorage.setItem('ai.lastError', `${new Date().toLocaleString()} — ${msg}`.slice(0, 400))
  } catch {
    /* storage unavailable */
  }
}

/** history for Gemini: roles must alternate and start with the user */
export function cleanHistory(turns: Turn[]): Turn[] {
  const out: Turn[] = []
  for (const t of turns) {
    if (!t.text.trim()) continue
    const last = out[out.length - 1]
    if (last && last.role === t.role) last.text += '\n' + t.text
    else out.push({ ...t })
  }
  while (out.length && out[0].role !== 'user') out.shift()
  return out
}

const LANG: Record<string, string> = { uk: 'українською', en: 'English', ru: 'русском' }

export function systemPrompt(p: {
  name: string
  /** what animal the character is (зайчик, котик…) */
  animal?: string
  lang: string
  summary: string | null
}): string {
  const list = (o: Record<string, string>) =>
    Object.entries(o)
      .map(([k, v]) => `- ${k}${v ? `: ${v}` : ''}`)
      .join('\n')
  return `Ти — ${p.name}, піксельний персонаж-помічник (${p.animal ?? 'зайчик'}) у додатку особистого бюджету.
Відповідай мовою користувача (за замовчуванням ${LANG[p.lang] ?? 'українською'}), дружньо і коротко: 1–4 речення, без markdown-заголовків.
Ти допомагаєш: 1) як користуватися додатком — опирайся на довідку нижче, називай кнопки й шлях («Ще → Monobank»); 2) з питаннями про гроші користувача — лише з даних нижче, нічого не вигадуй.
Не давай персональних інвестиційних порад; загальні поради щодо бюджету можна.
${p.summary ? `Дані користувача (підсумки):\n${p.summary}` : 'Цифр користувача ти не бачиш. Якщо питання про його гроші — скажи, що можеш відповісти, якщо в налаштуваннях ШІ увімкнути «Помічник бачить мої суми» (action open_ai_settings).'}

ДОВІДКА ПО ДОДАТКУ:
${APP_GUIDE}

Завжди відповідай ОДНИМ JSON-об'єктом без іншого тексту:
{"reply": "текст відповіді", "reaction": "<реакція>", "action": "<дія>"}
reaction — як ти реагуєш (вибери найдоречнішу):
${list(REACTIONS)}
action — кнопка під відповіддю, яка відкриє потрібне місце (або none):
${list(ACTIONS)}`
}

/** One question to the assistant (with the recent conversation). */
export async function askAssistant(
  history: Turn[],
  opts: { name: string; animal?: string; lang: string; rates: RatesToUAH | undefined },
): Promise<AssistantReply> {
  const key = await readSecret('ai.gemini')
  if (!key) {
    if (await hasSecret('ai.gemini')) throw new LockedKeyError('key locked by PIN')
    throw new NoKeyError('no key')
  }
  const model = await getSetting('ai.model')
  if (!model) throw new AiError('no model', 'model')
  let summary: string | null = null
  if (await getSetting('ai.shareNumbers')) {
    try {
      summary = await financeSummary(opts.rates)
    } catch (e) {
      // a problem in my numbers must not break the answer
      rememberError(e)
      summary = 'Не вдалося зібрати підсумки сум — відповідай без цифр.'
    }
  }
  const req = (m: string) =>
    askJson<Partial<AssistantReply>>({
      key,
      model: m,
      system: systemPrompt({ name: opts.name, animal: opts.animal, lang: opts.lang, summary }),
      fast: 'chat',
      history: cleanHistory(history.slice(-12)),
    })
  let raw: Partial<AssistantReply>
  try {
    raw = await req(model)
  } catch (e) {
    if (e instanceof NotJsonError) raw = { reply: e.text }
    else if (e instanceof AiError && (e.kind === 'busy' || e.kind === 'model')) {
      // the chosen model is overloaded or gone → once more with another fast model
      const other = await fallbackModel(key, model)
      if (!other) throw e
      try {
        raw = await req(other)
      } catch (e2) {
        if (e2 instanceof NotJsonError) raw = { reply: e2.text }
        else throw e2
      }
    } else throw e
  }
  return {
    reply: typeof raw.reply === 'string' && raw.reply.trim() ? raw.reply.trim() : '…',
    reaction: isReaction(raw.reaction) ? raw.reaction : 'happy',
    action: isAction(raw.action) ? raw.action : 'none',
  }
}

export async function fallbackModel(key: string, current: string): Promise<string | undefined> {
  try {
    const ids = (await listModels(key)).map((m) => m.id).filter((id) => id !== current)
    const stable = ids.filter((id) => !/(preview|exp)/i.test(id))
    return (
      stable.find((id) => /flash-lite$/i.test(id)) ??
      stable.find((id) => /flash/i.test(id)) ??
      ids.find((id) => /flash/i.test(id))
    )
  } catch {
    return undefined
  }
}

import { getSetting } from '../../shared/db/settings'
import type { RatesToUAH } from '../../shared/lib/rates'
import { AiError, askJson, type Turn } from '../ai/gemini'
import { readSecret } from '../security/secrets'
import { REACTIONS, isReaction, type Reaction } from '../hare/store'
import { financeSummary } from './context'
import { ACTIONS, APP_GUIDE, isAction, type AssistantAction } from './guide'

export interface AssistantReply {
  reply: string
  reaction: Reaction
  action: AssistantAction
}

export class NoKeyError extends Error {}

const LANG: Record<string, string> = { uk: 'українською', en: 'English', ru: 'русском' }

export function systemPrompt(p: { name: string; lang: string; summary: string | null }): string {
  const list = (o: Record<string, string>) =>
    Object.entries(o)
      .map(([k, v]) => `- ${k}${v ? `: ${v}` : ''}`)
      .join('\n')
  return `Ти — ${p.name}, мультяшний заєць-помічник у додатку особистого бюджету.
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
  opts: { name: string; lang: string; rates: RatesToUAH | undefined },
): Promise<AssistantReply> {
  const key = await readSecret('ai.gemini')
  if (!key) throw new NoKeyError('no key')
  const model = await getSetting('ai.model')
  if (!model) throw new AiError('no model', 'model')
  const summary = (await getSetting('ai.shareNumbers')) ? await financeSummary(opts.rates) : null
  const raw = await askJson<Partial<AssistantReply>>({
    key,
    model,
    system: systemPrompt({ name: opts.name, lang: opts.lang, summary }),
    history: history.slice(-12),
  })
  return {
    reply: typeof raw.reply === 'string' && raw.reply.trim() ? raw.reply.trim() : '…',
    reaction: isReaction(raw.reaction) ? raw.reaction : 'happy',
    action: isAction(raw.action) ? raw.action : 'none',
  }
}

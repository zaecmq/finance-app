import { getSetting, setSetting } from '../../shared/db/settings'
import { AiError, listModels, pickLite } from './gemini'

/**
 * Which model answers: in the 'fast' mode (default) the light Flash-Lite — answers come
 * several times sooner and parsing phrases or receipts does not need more; in 'smart' the
 * model picked in Settings → AI.
 */
export async function modelFor(key: string): Promise<string> {
  const main = await getSetting('ai.model')
  if ((await getSetting('ai.speed')) === 'fast') {
    let lite = await getSetting('ai.fastModel')
    if (!lite) {
      try {
        lite = pickLite(await listModels(key)) ?? null
        if (lite) await setSetting('ai.fastModel', lite)
      } catch {
        /* offline / no list: the main model */
      }
    }
    if (lite) return lite
  }
  if (!main) throw new AiError('no model', 'model')
  return main
}

import { create } from 'zustand'

/**
 * The hare's reactions. The AI picks one of these for every answer, and the app
 * triggers some on events (income → celebrate, hidden sums → shy…).
 * The descriptions go into the AI prompt, so keep them short and clear.
 */
export const REACTIONS = {
  idle: 'спокійно стоїть (за замовчуванням)',
  wave: 'махає лапою — привітання, прощання',
  happy: 'радіє, підстрибує — гарна новина, похвала',
  celebrate: 'святкує з конфеті — досягнення, дохід, ціль виконана',
  thinking: 'думає — складне питання, рахує',
  explain: 'показує лапою — пояснює, як щось зробити в додатку',
  worried: 'хвилюється — перевитрати, ризик, борги',
  sad: 'сумує — погана новина, втрати',
  surprised: 'здивований — несподівана велика сума чи факт',
  shy: 'закриває очі лапами — приватне, сховані суми',
  sleepy: 'сонний — пізно, нудна тема',
  love: 'серце — подяка, щось приємне',
} as const

export type Reaction = keyof typeof REACTIONS
export const REACTION_IDS = Object.keys(REACTIONS) as Reaction[]
export const isReaction = (v: unknown): v is Reaction => typeof v === 'string' && v in REACTIONS

let timer: ReturnType<typeof setTimeout> | undefined

export const useHare = create<{
  reaction: Reaction
  /** changes on every react() so the same reaction can play again */
  tick: number
  /** show a reaction; after `ms` go back to idle (0 = stay) */
  react: (r: Reaction, ms?: number) => void
}>((set) => ({
  reaction: 'idle',
  tick: 0,
  react: (reaction, ms = 3200) => {
    clearTimeout(timer)
    set((s) => ({ reaction, tick: s.tick + 1 }))
    if (ms > 0) timer = setTimeout(() => set({ reaction: 'idle' }), ms)
  },
}))

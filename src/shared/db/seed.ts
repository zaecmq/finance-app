import type { Category, CategoryKind } from './types'
import type { FinanceDB } from './db'

interface SeedCategory {
  key: string
  kind: CategoryKind
  icon: string
  color: string
}

/** Built-in categories created on first launch. Names come from translations (categories.<key>). */
export const DEFAULT_CATEGORIES: SeedCategory[] = [
  { key: 'groceries', kind: 'expense', icon: 'shopping-cart', color: '#22C55E' },
  { key: 'cafe', kind: 'expense', icon: 'coffee', color: '#F59E0B' },
  { key: 'transport', kind: 'expense', icon: 'bus', color: '#3B82F6' },
  { key: 'rent', kind: 'expense', icon: 'house', color: '#8B5CF6' },
  { key: 'utilities', kind: 'expense', icon: 'zap', color: '#EAB308' },
  { key: 'mobile', kind: 'expense', icon: 'smartphone', color: '#06B6D4' },
  { key: 'subscriptions', kind: 'expense', icon: 'repeat', color: '#6366F1' },
  { key: 'health', kind: 'expense', icon: 'heart-pulse', color: '#EF4444' },
  { key: 'clothes', kind: 'expense', icon: 'shirt', color: '#EC4899' },
  { key: 'entertainment', kind: 'expense', icon: 'gamepad', color: '#D946EF' },
  { key: 'gifts', kind: 'expense', icon: 'gift', color: '#F97316' },
  { key: 'education', kind: 'expense', icon: 'graduation-cap', color: '#14B8A6' },
  { key: 'tech', kind: 'expense', icon: 'laptop', color: '#A78BFA' },
  { key: 'car', kind: 'expense', icon: 'car', color: '#0EA5E9' },
  { key: 'beauty', kind: 'expense', icon: 'sparkles', color: '#F472B6' },
  { key: 'sport', kind: 'expense', icon: 'dumbbell', color: '#10B981' },
  { key: 'home', kind: 'expense', icon: 'sofa', color: '#D97706' },
  { key: 'household', kind: 'expense', icon: 'spray-can', color: '#0891B2' },
  { key: 'pets', kind: 'expense', icon: 'paw', color: '#B45309' },
  { key: 'kids', kind: 'expense', icon: 'baby', color: '#FB7185' },
  { key: 'travel', kind: 'expense', icon: 'tree-palm', color: '#06B6D4' },
  { key: 'charity', kind: 'expense', icon: 'heart-handshake', color: '#F43F5E' },
  { key: 'bad_habits', kind: 'expense', icon: 'cigarette', color: '#78716C' },
  { key: 'insurance', kind: 'expense', icon: 'shield', color: '#3B82F6' },
  { key: 'taxes', kind: 'expense', icon: 'receipt', color: '#64748B' },
  { key: 'fees', kind: 'expense', icon: 'percent', color: '#94A3B8' },
  { key: 'loans', kind: 'expense', icon: 'landmark', color: '#64748B' },
  { key: 'other', kind: 'expense', icon: 'circle-ellipsis', color: '#94A3B8' },
  { key: 'salary', kind: 'income', icon: 'briefcase', color: '#22C55E' },
  { key: 'side_job', kind: 'income', icon: 'hammer', color: '#14B8A6' },
  { key: 'trading', kind: 'income', icon: 'trending-up', color: '#8B5CF6' },
  { key: 'interest', kind: 'income', icon: 'percent', color: '#06B6D4' },
  { key: 'cashback', kind: 'income', icon: 'badge-percent', color: '#F59E0B' },
  { key: 'gift_income', kind: 'income', icon: 'gift', color: '#EC4899' },
  { key: 'scholarship', kind: 'income', icon: 'school', color: '#14B8A6' },
  { key: 'refund', kind: 'income', icon: 'undo', color: '#06B6D4' },
  { key: 'sale', kind: 'income', icon: 'tag', color: '#F59E0B' },
  { key: 'other_income', kind: 'income', icon: 'circle-ellipsis', color: '#94A3B8' },
]

const SEED_FLAG = 'seed.categories.v1'

/** Creates the default categories once per database (also after "clear all"). */
export async function ensureSeed(db: FinanceDB, names: (key: string) => string): Promise<void> {
  await db.transaction('rw', db.categories, db.settings, async () => {
    if (await db.settings.get(SEED_FLAG)) return
    const rows = DEFAULT_CATEGORIES.map(
      (c, i) =>
        ({
          name: names(c.key),
          builtinKey: c.key,
          kind: c.kind,
          icon: c.icon,
          color: c.color,
          order: i,
        }) as Category,
    )
    await db.categories.bulkAdd(rows)
    await db.settings.put({ key: SEED_FLAG, value: true, updatedAt: Date.now() })
  })
  await addNewBuiltins(db, names)
}

const SEED_V2 = 'seed.categories.v3'

/** Built-in categories added in later versions ("Кредити" in v0.4) for people who already have data. */
async function addNewBuiltins(db: FinanceDB, names: (key: string) => string) {
  await db.transaction('rw', db.categories, db.settings, async () => {
    if (await db.settings.get(SEED_V2)) return
    const all = await db.categories.toArray()
    const have = new Set(all.map((c) => c.builtinKey).filter(Boolean))
    const maxOrder = all.reduce((m, c) => Math.max(m, c.order), 0)
    const missing = DEFAULT_CATEGORIES.filter((c) => !have.has(c.key))
    // «Інше» goes after the new ones
    const other = all.find((c) => c.builtinKey === 'other')
    if (missing.length && other)
      await db.categories.update(other.id, { order: maxOrder + 1 + missing.length })
    if (missing.length)
      await db.categories.bulkAdd(
        missing.map(
          (c, i) =>
            ({
              name: names(c.key),
              builtinKey: c.key,
              kind: c.kind,
              icon: c.icon,
              color: c.color,
              order: maxOrder + 1 + i,
            }) as Category,
        ),
      )
    await db.settings.put({ key: SEED_V2, value: true, updatedAt: Date.now() })
  })
}

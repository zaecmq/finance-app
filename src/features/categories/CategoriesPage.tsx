import { Hash, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCategories, useCategoryName, useTags } from '../../shared/data/hooks'
import type { Category, CategoryKind, Tag } from '../../shared/db/types'
import { IconBadge, ListRow, PrimaryButton } from '../../shared/ui/Field'
import { GlassCard } from '../../shared/ui/GlassCard'
import { EmptyState, Page } from '../../shared/ui/Page'
import { Segmented } from '../../shared/ui/Segmented'
import { CategoryForm } from './CategoryForm'
import { TagForm } from './TagForm'

type Tab = CategoryKind | 'tags'

export function CategoriesPage() {
  const { t } = useTranslation()
  const categories = useCategories()
  const tags = useTags()
  const catName = useCategoryName()
  const [tab, setTab] = useState<Tab>('expense')
  const [editing, setEditing] = useState<Category | null>(null)
  const [newParent, setNewParent] = useState<string | undefined>()
  const [catOpen, setCatOpen] = useState(false)
  const [tagEditing, setTagEditing] = useState<Tag | null>(null)
  const [tagOpen, setTagOpen] = useState(false)

  const top = categories.filter((c) => c.kind === tab && !c.parentId)
  const children = (id: string) => categories.filter((c) => c.parentId === id)

  const openCat = (c: Category | null, parentId?: string) => {
    setEditing(c)
    setNewParent(parentId)
    setCatOpen(true)
  }

  return (
    <Page title={t('categories.title')} back="/more">
      <div className="mx-auto flex max-w-2xl flex-col gap-5">
        <Segmented<Tab>
          ariaLabel={t('categories.title')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'expense', label: t('categories.expenses') },
            { value: 'income', label: t('categories.incomes') },
            { value: 'tags', label: t('tags.title') },
          ]}
        />

        {tab !== 'tags' ? (
          <>
            <GlassCard padded={false} className="p-2">
              {top.map((c) => (
                <div key={c.id}>
                  <div className="flex items-center">
                    <div className="min-w-0 flex-1">
                      <ListRow
                        icon={<IconBadge icon={c.icon} color={c.color} />}
                        title={catName(c)}
                        onClick={() => openCat(c)}
                        chevron={false}
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={t('categories.addSub')}
                      onClick={() => openCat(null, c.id)}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                  {children(c.id).map((s) => (
                    <div key={s.id} className="pl-10">
                      <ListRow
                        icon={<IconBadge icon={s.icon} color={s.color} size={34} />}
                        title={catName(s)}
                        onClick={() => openCat(s)}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </GlassCard>
            <PrimaryButton onClick={() => openCat(null)}>
              <Plus size={20} />
              {t('categories.new')}
            </PrimaryButton>
          </>
        ) : (
          <>
            {tags.length === 0 ? (
              <EmptyState icon={Hash} text={t('tags.empty')} />
            ) : (
              <GlassCard className="flex flex-wrap gap-2">
                {tags.map((tg) => (
                  <button
                    key={tg.id}
                    type="button"
                    onClick={() => {
                      setTagEditing(tg)
                      setTagOpen(true)
                    }}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-2/70 px-3.5 text-sm font-medium ring-1 ring-line hover:bg-surface-2"
                  >
                    <span className="size-2.5 rounded-full" style={{ background: tg.color }} />#
                    {tg.name}
                  </button>
                ))}
              </GlassCard>
            )}
            <PrimaryButton
              onClick={() => {
                setTagEditing(null)
                setTagOpen(true)
              }}
            >
              <Plus size={20} />
              {t('tags.new')}
            </PrimaryButton>
          </>
        )}
      </div>

      <CategoryForm
        open={catOpen}
        onClose={() => setCatOpen(false)}
        category={editing}
        kind={tab === 'tags' ? 'expense' : tab}
        parentId={newParent}
      />
      <TagForm open={tagOpen} onClose={() => setTagOpen(false)} tag={tagEditing} />
    </Page>
  )
}

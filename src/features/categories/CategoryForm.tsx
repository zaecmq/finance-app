import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCategories, useCategoryName } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import type { Category, CategoryKind } from '../../shared/db/types'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { Chip, Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { ColorPicker, IconPicker } from '../../shared/ui/Pickers'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'

interface Props {
  open: boolean
  onClose: () => void
  /** category to edit, or null to create */
  category: Category | null
  /** defaults for a new one */
  kind: CategoryKind
  parentId?: string
  /** called with the id of a newly created category (e.g. to select it right away) */
  onCreated?: (id: string) => void
}

export function CategoryForm({ open, onClose, category, kind, parentId, onCreated }: Props) {
  const { t } = useTranslation()
  const all = useCategories()
  const catName = useCategoryName()
  const [name, setName] = useState('')
  const [parent, setParent] = useState<string | undefined>()
  const [icon, setIcon] = useState('circle-ellipsis')
  const [color, setColor] = useState('#8B5CF6')
  const [confirmDelete, setConfirmDelete] = useState(false)

  const k = category?.kind ?? kind
  const hasChildren = !!category && all.some((c) => c.parentId === category.id)
  const parents = all.filter((c) => c.kind === k && !c.parentId && c.id !== category?.id)
  const siblings = all.filter((c) => c.kind === k && c.parentId === category?.parentId)

  useEffect(() => {
    if (!open) return
    setName(category ? catName(category) : '')
    setParent(category ? category.parentId : parentId)
    setIcon(category?.icon ?? 'circle-ellipsis')
    setColor(category?.color ?? '#8B5CF6')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when opening
  }, [open, category?.id])

  const save = async () => {
    const trimmed = name.trim()
    if (!trimmed) return
    if (category) {
      const renamed = trimmed !== catName(category)
      await db.categories.update(category.id, {
        name: trimmed,
        // once renamed, a built-in category shows the user's name in every language
        builtinKey: renamed ? undefined : category.builtinKey,
        parentId: parent,
        icon,
        color,
      })
    } else {
      const id = await db.categories.add({
        name: trimmed,
        kind: k,
        parentId: parent,
        icon,
        color,
        order: all.length ? Math.max(...all.map((c) => c.order)) + 1 : 0,
      } as Category)
      toast(t('common.saved'))
      onClose()
      onCreated?.(id)
      return
    }
    toast(t('common.saved'))
    onClose()
  }

  const move = async (dir: -1 | 1) => {
    if (!category) return
    const i = siblings.findIndex((c) => c.id === category.id)
    const other = siblings[i + dir]
    if (!other) return
    await db.transaction('rw', db.categories, async () => {
      await db.categories.update(category.id, { order: other.order })
      await db.categories.update(other.id, { order: category.order })
    })
  }

  const remove = async () => {
    if (!category) return
    const now = Date.now()
    await db.transaction('rw', db.categories, async () => {
      await db.categories.update(category.id, { deletedAt: now })
      // subcategories move up a level instead of disappearing
      await db.categories.where('parentId').equals(category.id).modify({ parentId: undefined })
    })
    setConfirmDelete(false)
    toast(t('categories.deletedToast'))
    onClose()
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={category ? t('categories.edit') : t('categories.new')}
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <TextField
            label={t('categories.name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={30}
            autoFocus={!category}
          />
          {!hasChildren && (
            <div>
              <Label>{t('categories.parent')}</Label>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                <Chip active={!parent} onClick={() => setParent(undefined)}>
                  {t('categories.topLevel')}
                </Chip>
                {parents.map((p) => (
                  <Chip
                    key={p.id}
                    active={parent === p.id}
                    onClick={() => setParent(p.id)}
                    color={p.color}
                  >
                    {catName(p)}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <div>
            <Label>{t('common.icon')}</Label>
            <IconPicker value={icon} color={color} onChange={setIcon} label={t('common.icon')} />
          </div>
          <div>
            <Label>{t('common.color')}</Label>
            <ColorPicker value={color} onChange={setColor} label={t('common.color')} />
          </div>
          <PrimaryButton type="submit" disabled={!name.trim()}>
            {t('common.save')}
          </PrimaryButton>
          {category && (
            <div className="grid grid-cols-3 gap-2">
              <PrimaryButton tone="ghost" onClick={() => void move(-1)}>
                <ChevronUp size={18} />
                <span className="sr-only">{t('common.moveUp')}</span>
              </PrimaryButton>
              <PrimaryButton tone="ghost" onClick={() => void move(1)}>
                <ChevronDown size={18} />
                <span className="sr-only">{t('common.moveDown')}</span>
              </PrimaryButton>
              <PrimaryButton tone="danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={18} />
                <span className="sr-only">{t('common.delete')}</span>
              </PrimaryButton>
            </div>
          )}
        </form>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        title={t('categories.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => void remove()}
        onClose={() => setConfirmDelete(false)}
      >
        {t('categories.deleteText')}
      </ConfirmSheet>
    </>
  )
}

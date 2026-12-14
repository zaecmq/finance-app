import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { db } from '../../shared/db/db'
import type { Tag } from '../../shared/db/types'
import { Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { ColorPicker } from '../../shared/ui/Pickers'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'

export async function createTag(name: string, color = '#A78BFA'): Promise<string> {
  return db.tags.add({ name: name.trim(), color } as Tag)
}

export function TagForm({
  open,
  onClose,
  tag,
}: {
  open: boolean
  onClose: () => void
  tag: Tag | null
}) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [color, setColor] = useState('#A78BFA')

  useEffect(() => {
    if (!open) return
    setName(tag?.name ?? '')
    setColor(tag?.color ?? '#A78BFA')
  }, [open, tag])

  const save = async () => {
    if (!name.trim()) return
    if (tag) await db.tags.update(tag.id, { name: name.trim(), color })
    else await createTag(name, color)
    toast(t('common.saved'))
    onClose()
  }

  const remove = async () => {
    if (!tag) return
    const now = Date.now()
    await db.transaction('rw', db.tags, db.transactions, async () => {
      await db.tags.update(tag.id, { deletedAt: now })
      await db.transactions
        .where('tagIds')
        .equals(tag.id)
        .modify((tx) => {
          tx.tagIds = tx.tagIds.filter((id) => id !== tag.id)
        })
    })
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={tag ? t('tags.edit') : t('tags.new')}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <TextField
          label={t('tags.name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          autoFocus={!tag}
          placeholder={t('tags.placeholder')}
        />
        <div>
          <Label>{t('common.color')}</Label>
          <ColorPicker value={color} onChange={setColor} label={t('common.color')} />
        </div>
        <PrimaryButton type="submit" disabled={!name.trim()}>
          {t('common.save')}
        </PrimaryButton>
        {tag && (
          <PrimaryButton tone="danger" onClick={() => void remove()}>
            <Trash2 size={18} />
            {t('common.delete')}
          </PrimaryButton>
        )}
      </form>
    </Sheet>
  )
}

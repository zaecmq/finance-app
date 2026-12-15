import { format, formatDistanceToNow } from 'date-fns'
import { Download, Eraser, FileSpreadsheet, FlaskConical, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCategoryName } from '../../shared/data/hooks'
import { db } from '../../shared/db/db'
import { ensureSeed } from '../../shared/db/seed'
import { setSetting, useSetting } from '../../shared/db/settings'
import { dfLocale } from '../../shared/lib/dates'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { ListRow } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { toast } from '../../shared/ui/Toast'
import i18n from '../../shared/i18n'
import {
  BackupError,
  backupFileName,
  backupSummary,
  clearAll,
  downloadFile,
  exportData,
  importData,
  transactionsToCsv,
  validateBackup,
  type Backup,
} from './backup'
import { fillDemoData } from './demo'

const rowIcon = (Icon: typeof Download, danger = false) => (
  <span
    className={`grid size-10 shrink-0 place-items-center rounded-xl ${danger ? 'bg-expense/15 text-expense' : 'bg-accent/15 text-lavender'}`}
  >
    <Icon size={19} aria-hidden />
  </span>
)

async function downloadBackup(prefix?: string) {
  const b = await exportData(db)
  downloadFile(backupFileName(prefix), JSON.stringify(b), 'application/json')
}

export function DataSection({ bare }: { bare?: boolean } = {}) {
  const { t } = useTranslation()
  const lang = i18n.language
  const catName = useCategoryName()
  const lastExport = useSetting('backup.lastExportAt')
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Backup | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [confirmDemo, setConfirmDemo] = useState(false)

  const onExport = async () => {
    await downloadBackup()
    await setSetting('backup.lastExportAt', Date.now())
    toast(t('data.exported'))
  }

  const onCsv = async () => {
    const [txs, accounts, categories, tags] = await Promise.all([
      db.transactions.toArray(),
      db.accounts.toArray(),
      db.categories.toArray(),
      db.tags.toArray(),
    ])
    const csv = transactionsToCsv(txs, accounts, categories, tags, {
      header: t('data.csvHeader', { returnObjects: true }) as string[],
      type: {
        expense: t('actions.expense'),
        income: t('actions.income'),
        transfer: t('actions.transfer'),
      },
      categoryName: catName,
    })
    downloadFile(`finance-${format(Date.now(), 'yyyy-MM-dd')}.csv`, csv, 'text/csv;charset=utf-8')
    toast(t('data.exported'))
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text())
      setPending(validateBackup(parsed, db.verno))
    } catch (e) {
      const code = e instanceof BackupError ? e.message : 'broken'
      toast(t(`data.importErrors.${code as 'broken'}`), 'error')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const doImport = async () => {
    if (!pending) return
    // safety copy of what is on the device right now
    await downloadBackup('finance-before-import')
    await importData(db, pending)
    await ensureSeed(db, (k) => i18n.t(`categories.${k}` as 'categories.other'))
    setPending(null)
    toast(t('data.imported'))
  }

  const summary = pending ? backupSummary(pending) : null

  return (
    <section>
      {!bare && <SectionTitle>{t('data.title')}</SectionTitle>}
      <GlassCard padded={false} className="p-2">
        <ListRow
          icon={rowIcon(Download)}
          title={t('data.export')}
          subtitle={
            lastExport
              ? t('data.lastExport', {
                  ago: formatDistanceToNow(lastExport, { addSuffix: true, locale: dfLocale(lang) }),
                })
              : t('data.neverExported')
          }
          onClick={() => void onExport()}
        />
        <ListRow
          icon={rowIcon(Upload)}
          title={t('data.import')}
          subtitle={t('data.importHint')}
          onClick={() => fileRef.current?.click()}
        />
        <ListRow
          icon={rowIcon(FileSpreadsheet)}
          title={t('data.csv')}
          subtitle={t('data.csvHint')}
          onClick={() => void onCsv()}
        />
        <ListRow
          icon={rowIcon(FlaskConical)}
          title={t('data.demo')}
          subtitle={t('data.demoHint')}
          onClick={() => setConfirmDemo(true)}
        />
        <ListRow
          icon={rowIcon(Eraser, true)}
          title={t('data.clear')}
          subtitle={t('data.clearHint')}
          onClick={() => setConfirmClear(true)}
        />
      </GlassCard>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />

      <ConfirmSheet
        open={!!pending}
        title={t('data.importTitle')}
        confirmLabel={t('data.importConfirm')}
        onConfirm={() => void doImport()}
        onClose={() => setPending(null)}
      >
        {summary && (
          <>
            <p>
              {t('data.importSummary', {
                date: format(summary.exportedAt, 'd MMMM yyyy, HH:mm', { locale: dfLocale(lang) }),
                accounts: summary.accounts,
                transactions: summary.transactions,
              })}
            </p>
            <p className="mt-2">{t('data.importWarning')}</p>
          </>
        )}
      </ConfirmSheet>

      <ConfirmSheet
        open={confirmDemo}
        title={t('data.demo')}
        confirmLabel={t('data.demoConfirm')}
        onConfirm={async () => {
          await fillDemoData(db)
          setConfirmDemo(false)
          toast(t('data.demoAdded'))
        }}
        onClose={() => setConfirmDemo(false)}
      >
        {t('data.demoText')}
      </ConfirmSheet>

      <ConfirmSheet
        open={confirmClear}
        title={t('data.clearTitle')}
        confirmLabel={t('data.clearConfirm')}
        danger
        onConfirm={async () => {
          await clearAll(db)
          await ensureSeed(db, (k) => i18n.t(`categories.${k}` as 'categories.other'))
          setConfirmClear(false)
          toast(t('data.cleared'))
        }}
        onClose={() => setConfirmClear(false)}
      >
        {t('data.clearText')}
      </ConfirmSheet>
    </section>
  )
}

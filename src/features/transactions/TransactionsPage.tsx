import { ReceiptText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState, Page } from '../../shared/ui/Page'

export function TransactionsPage() {
  const { t } = useTranslation()
  return (
    <Page title={t('transactions.title')}>
      <EmptyState icon={ReceiptText} text={t('transactions.empty')} phase={1} />
    </Page>
  )
}

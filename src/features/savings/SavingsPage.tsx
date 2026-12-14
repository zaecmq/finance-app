import { PiggyBank } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState, Page } from '../../shared/ui/Page'

export function SavingsPage() {
  const { t } = useTranslation()
  return (
    <Page title={t('savings.title')}>
      <EmptyState icon={PiggyBank} text={t('savings.empty')} phase={3} />
    </Page>
  )
}

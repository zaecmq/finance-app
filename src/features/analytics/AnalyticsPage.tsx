import { ChartPie } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState, Page } from '../../shared/ui/Page'

export function AnalyticsPage() {
  const { t } = useTranslation()
  return (
    <Page title={t('analytics.title')}>
      <EmptyState icon={ChartPie} text={t('analytics.empty')} phase={4} />
    </Page>
  )
}

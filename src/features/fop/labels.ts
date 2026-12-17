import { format } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { dfLocale } from '../../shared/lib/dates'
import type { Obligation } from './calc'

/** "2026-12" → "грудень 2026", "2026-Q4" → "IV кв. 2026" */
export function usePeriodLabel() {
  const { t, i18n } = useTranslation()
  return (o: Pick<Obligation, 'year' | 'month' | 'quarter'>) =>
    o.quarter
      ? t('fop.quarter', { q: ['I', 'II', 'III', 'IV'][o.quarter - 1], year: o.year })
      : format(new Date(o.year, o.month ?? 0, 1), 'LLLL yyyy', { locale: dfLocale(i18n.language) })
}

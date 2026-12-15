import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AccountsPage } from '../features/accounts/AccountsPage'
import { CategoriesPage } from '../features/categories/CategoriesPage'
import { AnalyticsPage } from '../features/analytics/AnalyticsPage'
import { HomePage } from '../features/home/HomePage'
import { MorePage } from '../features/more/MorePage'
import { PaymentsPage } from '../features/payments/PaymentsPage'
import { SavingsPage } from '../features/savings/SavingsPage'
import { TransactionsPage } from '../features/transactions/TransactionsPage'
import { useApplyPrefs } from '../shared/prefs/useApplyPrefs'
import { AppShell } from './AppShell'
import { LockGate } from '../features/security/LockGate'

// HashRouter (#/path) works on any static hosting, incl. GitHub Pages, and offline.
export function App() {
  useApplyPrefs()
  return (
    <LockGate>
      <HashRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="transactions" element={<TransactionsPage />} />
            <Route path="savings" element={<SavingsPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="more" element={<MorePage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </LockGate>
  )
}

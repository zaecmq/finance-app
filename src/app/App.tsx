import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AccountsPage } from '../features/accounts/AccountsPage'
import { CategoriesPage } from '../features/categories/CategoriesPage'
import { HomePage } from '../features/home/HomePage'
import { MorePage } from '../features/more/MorePage'
import { PaymentsPage } from '../features/payments/PaymentsPage'
import { WishlistPage } from '../features/wishlist/WishlistPage'
import { HareGallery } from '../features/hare/HareGallery'
import { MonobankPage } from '../features/monobank/MonobankPage'
import { BingxPage } from '../features/bingx/BingxPage'
import { TonPage } from '../features/ton/TonPage'
import { WalletsPage } from '../features/wallets/WalletsPage'
import { ExchangePage } from '../features/exchanges/ExchangePage'
import { BanksPage, ExchangesPage } from '../features/more/HubPages'
import { MarketsPage } from '../features/markets/MarketsPage'
import { CashbackPage } from '../features/cashback/CashbackPage'
import { FopPage } from '../features/fop/FopPage'
import { MoneyPage, SettingsPage } from '../features/settings/SettingsPage'
import { SavingsPage } from '../features/savings/SavingsPage'
import { TransactionsPage } from '../features/transactions/TransactionsPage'
import { useApplyPrefs } from '../shared/prefs/useApplyPrefs'
import { useBuddyVariables } from '../features/hare/buddy'
import { MotionConfig } from 'motion/react'
import { lazy, Suspense } from 'react'
import { AppShell } from './AppShell'

// charts are heavy: load them only when Analytics is opened
const AnalyticsPage = lazy(() =>
  import('../features/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
)
import { LockGate } from '../features/security/LockGate'

// HashRouter (#/path) works on any static hosting, incl. GitHub Pages, and offline.
export function App() {
  useApplyPrefs()
  useBuddyVariables()
  return (
    <MotionConfig reducedMotion="user">
      <LockGate>
        <HashRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<HomePage />} />
              <Route path="transactions" element={<TransactionsPage />} />
              <Route path="savings" element={<SavingsPage />} />
              <Route
                path="analytics"
                element={
                  <Suspense fallback={null}>
                    <AnalyticsPage />
                  </Suspense>
                }
              />
              <Route path="more" element={<MorePage />} />
              <Route path="accounts" element={<AccountsPage />} />
              <Route path="categories" element={<CategoriesPage />} />
              <Route path="payments" element={<PaymentsPage />} />
              <Route path="wishlist" element={<WishlistPage />} />
              <Route path="money" element={<MoneyPage />} />
              <Route path="monobank" element={<MonobankPage />} />
              <Route path="hare" element={<HareGallery />} />
              <Route path="bingx" element={<BingxPage />} />
              <Route path="ton" element={<TonPage />} />
              <Route path="wallets" element={<WalletsPage />} />
              <Route path="exchange/:id" element={<ExchangePage />} />
              <Route path="exchanges" element={<ExchangesPage />} />
              <Route path="banks" element={<BanksPage />} />
              <Route path="markets" element={<MarketsPage />} />
              <Route path="cashback" element={<CashbackPage />} />
              <Route path="fop" element={<FopPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="settings/:section" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </HashRouter>
      </LockGate>
    </MotionConfig>
  )
}

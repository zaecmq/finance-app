import { motion } from 'motion/react'
import { Plus } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { haptic } from '../shared/lib/haptic'
import { AccountForm } from '../features/accounts/AccountForm'
import { HoldingDetails } from '../features/savings/HoldingDetails'
import { HoldingForm } from '../features/savings/HoldingForm'
import { TopUpSheet } from '../features/savings/TopUpSheet'
import { useNetWorthSnapshot } from '../features/savings/useNetWorthSnapshot'
import { TransactionSheet } from '../features/transactions/TransactionSheet'
import { DebtDetails, DebtForm } from '../features/payments/DebtSheets'
import { LoanDetails, LoanForm } from '../features/payments/LoanSheets'
import { RecurringForm } from '../features/payments/RecurringForm'
import { useAutoRecurring } from '../features/payments/useAutoRecurring'
import { useReminders } from '../features/reminders/useReminders'
import { QuickSheet } from '../features/quick/QuickSheet'
import { DebugOverlay } from '../shared/ui/DebugOverlay'
import { ToastHost } from '../shared/ui/Toast'
import { NAV_ITEMS, useTxSheet } from './nav'

function Logo() {
  return <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" className="size-9 rounded-xl" />
}

/** Sidebar on desktop, glass tab bar + floating "+" on phones. */
export function AppShell() {
  const { t } = useTranslation()
  const showAdd = useTxSheet((s) => s.show)
  const { pathname } = useLocation()
  useNetWorthSnapshot()
  useAutoRecurring()
  useReminders()
  // the floating "+" (new expense / income) lives only on Home; other screens have their own buttons
  const showFab = pathname === '/'

  return (
    <div className="relative min-h-dvh">
      <div className="glow-backdrop" aria-hidden />

      {/* Desktop sidebar */}
      <aside className="glass fixed inset-y-4 left-4 z-20 hidden w-64 flex-col rounded-[28px] p-4 lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2 pt-1">
          <Logo />
          <span className="text-lg font-bold tracking-tight">{t('app.name')}</span>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ to, labelKey, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-3 rounded-2xl px-3 text-[15px] font-medium transition-colors ${
                  isActive
                    ? 'bg-accent/20 text-text'
                    : 'text-muted hover:bg-surface-2/60 hover:text-text'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={20} className={isActive ? 'text-lavender' : ''} aria-hidden />
                  {t(labelKey)}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => showAdd()}
          className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent font-semibold text-accent-contrast shadow-[0_10px_30px_-10px_var(--accent)] transition-transform hover:-translate-y-0.5"
        >
          <Plus size={20} aria-hidden />
          {t('actions.add')}
        </button>
      </aside>

      <main className="relative z-10 pb-36 lg:pb-10 lg:pl-72">
        <Outlet />
      </main>

      {/* Mobile floating + */}
      {showFab && (
        <motion.button
          type="button"
          aria-label={t('actions.add')}
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            haptic()
            showAdd()
          }}
          className="fixed right-5 z-30 grid size-14 place-items-center rounded-full bg-accent text-accent-contrast shadow-[0_12px_30px_-8px_var(--accent)] lg:hidden"
          style={{ bottom: 'calc(env(safe-area-inset-bottom) + 96px)' }}
        >
          <Plus size={28} aria-hidden />
        </motion.button>
      )}

      {/* Mobile tab bar */}
      <nav
        className="fixed inset-x-3 z-30 lg:hidden"
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}
      >
        <div className="glass-bar flex justify-between rounded-[28px] px-1.5 py-1.5">
          {NAV_ITEMS.map(({ to, labelKey, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => haptic(5)}
              className={({ isActive }) =>
                `relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10.5px] font-medium tracking-tight ${
                  isActive ? 'text-text' : 'text-muted'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="tab-pill"
                      className="absolute inset-x-1 inset-y-0.5 rounded-2xl bg-accent/20"
                      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                    />
                  )}
                  <Icon
                    size={22}
                    className={`relative ${isActive ? 'text-lavender' : ''}`}
                    aria-hidden
                  />
                  <span className="relative">{t(labelKey)}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <TransactionSheet />
      <AccountForm />
      <HoldingDetails />
      <HoldingForm />
      <TopUpSheet />
      <QuickSheet />
      <RecurringForm />
      <DebtDetails />
      <DebtForm />
      <LoanDetails />
      <LoanForm />
      <ToastHost />
      <DebugOverlay />
    </div>
  )
}

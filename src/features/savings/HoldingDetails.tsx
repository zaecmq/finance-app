import { format } from 'date-fns'
import { Archive, ArchiveRestore, CandlestickChart, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { db } from '../../shared/db/db'
import { dfLocale } from '../../shared/lib/dates'
import { intlLocale } from '../../shared/lib/money'
import { usePrefs } from '../../shared/prefs/store'
import { ConfirmSheet } from '../../shared/ui/Confirm'
import { IconBadge, PrimaryButton } from '../../shared/ui/Field'
import { Sheet } from '../../shared/ui/Sheet'
import { formatFloat, Ticker } from '../../shared/ui/Ticker'
import { toast } from '../../shared/ui/Toast'
import { CoinBadge, KIND_META, relativeDay, unitOf } from './HoldingCard'
import { ExchangeDetails } from '../bingx/ExchangeDetails'
import { tvSymbolFor } from '../markets/symbols'
import { useHoldingStates, useNow } from './hooks'
import { bondLots } from './calc'
import { cryptoLots, withBondLots, withCryptoLots } from './stack'
import { useHoldingSheets } from './store'
import { isStock, type Holding } from './types'
import { Money } from '../../shared/ui/Money'

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface-2/60 p-3 ring-1 ring-line">
      <p className="text-xs text-muted">{label}</p>
      <div className="mt-0.5 font-semibold">{children}</div>
    </div>
  )
}

export function HoldingDetails() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const hide = usePrefs((s) => s.hideAmounts)
  const { detailsId, closeDetails, edit, editStock, topUp } = useHoldingSheets()
  const now = useNow(5000)
  const { items } = useHoldingStates(now)
  const item = items.find((x) => x.holding.id === detailsId)
  const [confirm, setConfirm] = useState(false)
  const navigate = useNavigate()

  if (item?.holding.kind === 'exchange')
    return <ExchangeDetails item={item} onClose={closeDetails} />
  if (!item)
    return (
      <Sheet open={false} onClose={closeDetails} title="">
        {null}
      </Sheet>
    )
  const { holding: h, state: s } = item
  const cur = h.currency
  const chart = h.kind === 'crypto' ? tvSymbolFor(h) : null
  const m = (v: number, signed = false) => <Money>{formatFloat(v, cur, lang, 2, signed)}</Money>
  const date = (ms: number) => format(ms, 'd MMM yyyy', { locale: dfLocale(lang) })

  const upcoming = s.events.filter((e) => e.date > now).slice(0, 24)
  const pastCount = s.events.filter((e) => e.date <= now && e.kind !== 'capitalization').length

  const remove = async () => {
    await db.holdings.update(h.id, { deletedAt: Date.now() })
    setConfirm(false)
    closeDetails()
    toast(t('savings.deleted'))
  }

  return (
    <>
      <Sheet open={!!detailsId} onClose={closeDetails} title={h.name}>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            {h.kind === 'crypto' ? (
              <CoinBadge symbol={h.symbol} size={48} stock={isStock(h)} />
            ) : (
              <IconBadge icon={KIND_META[h.kind].icon} color={KIND_META[h.kind].color} size={48} />
            )}
            <div className="min-w-0 flex-1">
              <Ticker
                base={s.value}
                perSecond={s.perSecond}
                at={now}
                currency={cur}
                lang={lang}
                hidden={hide}
                className="block text-3xl font-bold tracking-tight"
              />
              <p className="truncate text-sm text-muted">
                {isStock(h) ? t('savings.kinds.stock') : t(`savings.kinds.${h.kind}`)}
                {h.platform ? ` · ${h.platform}` : ''}
                {h.kind === 'bond' && h.isin ? ` · ${h.isin}` : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {h.kind === 'crypto' ? (
              <>
                <Stat label={t('savings.d.price')}>
                  {s.price !== undefined ? formatFloat(s.price * 100, 'USD', lang, 2) : '—'}
                  {s.change24h !== undefined && (
                    <span
                      className={`block text-xs font-normal ${s.change24h >= 0 ? 'text-income' : 'text-expense'}`}
                    >
                      {s.change24h >= 0 ? '+' : ''}
                      {s.change24h.toFixed(2)}% {t('savings.d.day')}
                    </span>
                  )}
                </Stat>
                <Stat label={t('savings.d.quantity')}>
                  {h.quantity} {unitOf(h.symbol)}
                </Stat>
                <Stat label={t('savings.d.invested')}>
                  {m(s.invested)}
                  <span className="block text-xs font-normal text-muted">
                    {t('savings.d.avg', { value: formatFloat(h.avgPrice * 100, 'USD', lang, 2) })}
                    {h.lots && h.lots.length > 1
                      ? ` · ${t('savings.d.lots', { count: h.lots.length })}`
                      : ''}
                  </span>
                </Stat>
                <Stat label={t('savings.d.pnl')}>
                  <span className={(s.pnl ?? 0) >= 0 ? 'text-income' : 'text-expense'}>
                    {s.pnl !== undefined ? (
                      <>
                        {m(s.pnl, true)} · {((s.pnlPct ?? 0) * 100).toFixed(1)}%
                      </>
                    ) : (
                      '—'
                    )}
                  </span>
                </Stat>
              </>
            ) : (
              <>
                <Stat label={t('savings.d.accruedNow')}>
                  <Ticker
                    base={s.accrued}
                    perSecond={s.perSecond}
                    at={now}
                    currency={cur}
                    lang={lang}
                    digits={5}
                    signed
                    hidden={hide}
                    className="text-income"
                  />
                </Stat>
                <Stat label={t('savings.d.next')}>
                  {s.next ? (
                    <>
                      {m(s.next.amount)}
                      <span className="block text-xs font-normal text-muted">
                        {date(s.next.date)} · {relativeDay(s.next.date, lang)}
                      </span>
                    </>
                  ) : (
                    '—'
                  )}
                </Stat>
                <Stat label={t('savings.d.invested')}>{m(s.invested)}</Stat>
                <Stat label={t('savings.d.earned')}>
                  <span className="text-income">{m(s.earned, true)}</span>
                </Stat>
                {s.endTotal !== undefined && (
                  <Stat label={t('savings.d.endTotal')}>
                    {m(s.endTotal)}
                    {s.endDate && (
                      <span className="block text-xs font-normal text-muted">
                        {date(s.endDate)}
                      </span>
                    )}
                  </Stat>
                )}
                {h.kind === 'bond' ? (
                  <Stat label={t('savings.d.ytm')}>
                    {s.ytm !== undefined ? `${(s.ytm * 100).toFixed(2)}%` : '—'}
                  </Stat>
                ) : (
                  <Stat label={t('savings.d.rate')}>
                    {h.kind === 'deposit' ? h.rate : h.kind === 'earn' ? h.apr : 0}%
                    <span className="block text-xs font-normal text-muted">
                      {t('savings.d.tax', { tax: Math.round(h.taxRate * 1000) / 10 })}
                    </span>
                  </Stat>
                )}
              </>
            )}
          </div>

          {upcoming.length > 0 && (
            <div>
              <p className="mb-1 px-1 text-[13px] font-semibold text-muted">
                {t('savings.d.schedule')}
                {pastCount > 0 && ` · ${t('savings.d.past', { count: pastCount })}`}
              </p>
              <div className="flex max-h-72 flex-col overflow-y-auto rounded-2xl bg-surface-2/40 ring-1 ring-line">
                {upcoming.map((e, i) => (
                  <div
                    key={`${e.date}-${i}`}
                    className="flex items-center justify-between gap-3 border-b border-line px-3 py-2.5 last:border-0"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm">{date(e.date)}</span>
                      <span className="block text-xs text-muted">
                        {t(`savings.event.${e.kind}`)}
                      </span>
                    </span>
                    <span
                      className={`tabular text-sm font-semibold ${e.kind === 'principal' || e.kind === 'redemption' ? '' : 'text-income'}`}
                    >
                      {m(e.amount, e.kind !== 'principal' && e.kind !== 'redemption')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {h.note && <p className="text-sm text-muted">{h.note}</p>}

          {/* purchases / top-ups with delete */}
          {(() => {
            type Row = { key: string; left: string; right: string; onDelete?: () => void }
            let title = ''
            let rows: Row[] = []
            if (h.kind === 'crypto') {
              const lots = cryptoLots(h)
              title = t('savings.d.purchases')
              rows = lots.map((l, i) => ({
                key: String(i),
                left: `${Number(l.qty).toLocaleString(intlLocale(lang), { maximumFractionDigits: 8 })} ${unitOf(h.symbol)}`,
                right: formatFloat(l.cost * 100, 'USD', lang, 2),
                onDelete:
                  lots.length > 1
                    ? () =>
                        void db.holdings.put(
                          withCryptoLots(
                            h,
                            lots.filter((_, j) => j !== i),
                          ),
                        )
                    : undefined,
              }))
            } else if (h.kind === 'bond') {
              const lots = bondLots(h)
              title = t('savings.d.purchases')
              rows = lots.map((l, i) => ({
                key: String(i),
                left: `${date(l.date)} · ${t('savings.d.pcs', { count: l.qty })}`,
                right: t('savings.d.perPiece', {
                  value: formatFloat(l.price, h.currency, lang, 2),
                }),
                onDelete:
                  lots.length > 1
                    ? () =>
                        void db.holdings.put(
                          withBondLots(
                            h,
                            lots.filter((_, j) => j !== i),
                          ),
                        )
                    : undefined,
              }))
            } else if (h.topUps?.length) {
              title = t('savings.d.topUps')
              rows = [...h.topUps]
                .map((tu, i) => ({ tu, i }))
                .sort((a, b) => a.tu.date - b.tu.date)
                .map(({ tu, i }) => ({
                  key: String(i),
                  left: date(tu.date),
                  right: formatFloat(tu.amount, h.currency, lang, 2, true),
                  onDelete: () =>
                    void db.holdings.put({
                      ...h,
                      topUps: h.topUps!.filter((_, j) => j !== i),
                    } as Holding),
                }))
            }
            if (!rows.length || (rows.length === 1 && h.kind !== 'deposit' && h.kind !== 'earn'))
              return null
            return (
              <div>
                <p className="mb-1 px-1 text-[13px] font-semibold text-muted">{title}</p>
                <div className="flex flex-col rounded-2xl bg-surface-2/40 ring-1 ring-line">
                  {rows.map((r) => (
                    <div
                      key={r.key}
                      className="flex items-center gap-2 border-b border-line px-3 py-1.5 last:border-0"
                    >
                      <span className="tabular min-w-0 flex-1 truncate text-sm">{r.left}</span>
                      <span className="tabular shrink-0 text-sm font-semibold">
                        <Money>{r.right}</Money>
                      </span>
                      {r.onDelete && (
                        <button
                          type="button"
                          aria-label={t('common.delete')}
                          onClick={r.onDelete}
                          className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-expense"
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )
          })()}

          {chart && (
            <PrimaryButton
              tone="ghost"
              onClick={() => {
                closeDetails()
                setTimeout(() => navigate(`/markets?s=${encodeURIComponent(chart)}`), 300)
              }}
            >
              <CandlestickChart size={18} />
              {t('markets.chart')}
            </PrimaryButton>
          )}

          {!s.matured && (
            <PrimaryButton onClick={() => topUp(h.id)}>
              <Plus size={18} />
              {h.kind === 'deposit' || h.kind === 'earn'
                ? t('savings.top.topUp')
                : t('savings.top.buy')}
            </PrimaryButton>
          )}

          <div className="grid grid-cols-3 gap-2">
            <PrimaryButton tone="ghost" onClick={() => (isStock(h) ? editStock(h.id) : edit(h.id))}>
              <Pencil size={16} />
              <span className="text-sm">{t('savings.d.edit')}</span>
            </PrimaryButton>
            <PrimaryButton
              tone="ghost"
              onClick={async () => {
                await db.holdings.update(h.id, { archived: !h.archived })
                closeDetails()
              }}
            >
              {h.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
              <span className="text-sm">
                {h.archived ? t('accounts.unarchive') : t('accounts.archive')}
              </span>
            </PrimaryButton>
            <PrimaryButton tone="danger" onClick={() => setConfirm(true)}>
              <Trash2 size={16} />
              <span className="text-sm">{t('common.delete')}</span>
            </PrimaryButton>
          </div>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirm}
        title={t('savings.deleteTitle')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => void remove()}
        onClose={() => setConfirm(false)}
      >
        {t('savings.deleteText')}
      </ConfirmSheet>
    </>
  )
}

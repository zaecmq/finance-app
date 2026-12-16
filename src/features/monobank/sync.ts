import { create } from 'zustand'
import { db } from '../../shared/db/db'
import {
  getSetting,
  setSetting,
  type MonoClientCache,
  type MonoLink,
  type MonoLogEntry,
} from '../../shared/db/settings'
import type { RatesToUAH } from '../../shared/lib/rates'
import i18n from '../../shared/i18n'
import { notificationsSupported, showNotification } from '../reminders/useReminders'
import { readSecret } from '../security/secrets'
import {
  MAX_WINDOW_MS,
  MonoError,
  REQUEST_GAP_MS,
  currencyOf,
  fetchClientInfo,
  fetchStatement,
  type MonoClientInfo,
  type MonoStatementItem,
} from './api'
import { alignedInitial, planImport } from './plan'

/**
 * Runs Monobank requests one by one, never faster than 1 per minute (bank limit),
 * shows progress, and writes the result. Lives outside React so switching pages
 * does not stop an import.
 */
export interface SyncState {
  running: boolean
  /** what is being fetched now: app account id + window start */
  current?: { accountId: string; from: number; to: number }
  /** next request not before this moment (ms) */
  nextAt: number
  done: number
  total: number
  added: number
  matched: number
  transfers: number
  error?: { kind: MonoError['kind']; message: string }
  finishedAt?: number
}

export const useMonoSync = create<SyncState>(() => ({
  running: false,
  nextAt: 0,
  done: 0,
  total: 0,
  added: 0,
  matched: 0,
  transfers: 0,
}))

const LAST_KEY = 'mono.lastRequestAt'
const lastRequestAt = () => Number(localStorage.getItem(LAST_KEY) ?? 0)
const markRequest = () => localStorage.setItem(LAST_KEY, String(Date.now()))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function log(entry: MonoLogEntry) {
  const list = await getSetting('mono.log')
  await setSetting('mono.log', [entry, ...list].slice(0, 40))
}

const accountName = async (accountId: string) => (await db.accounts.get(accountId))?.name ?? '?'

/** The app was put in the background while importing → tell when it is done. */
async function notifyIfHidden(important: boolean) {
  if (document.visibilityState !== 'hidden' || !important) return
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  const s = useMonoSync.getState()
  const t = i18n.t.bind(i18n)
  await showNotification(
    s.error ? t('mono.errTitle') : t('mono.finished'),
    s.error
      ? t('mono.notifyError')
      : t('mono.summary', { added: s.added, matched: s.matched, transfers: s.transfers }),
    'mono-sync',
    '#/transactions',
  ).catch(() => {})
}

let ratesRef: RatesToUAH | undefined
export const setSyncRates = (r: RatesToUAH | undefined) => {
  ratesRef = r
}

/** wait for the bank's 1-request-per-minute limit, then call */
async function throttled<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    // (tests can shorten the bank's pause; never set in normal use)
    const gap = Number(localStorage.getItem('mono.testGapMs')) || REQUEST_GAP_MS
    const wait = lastRequestAt() + gap - Date.now()
    if (wait > 0) {
      useMonoSync.setState({ nextAt: Date.now() + wait })
      await sleep(wait)
    }
    useMonoSync.setState({ nextAt: 0 })
    markRequest()
    try {
      return await fn()
    } catch (e) {
      if (e instanceof MonoError && e.kind === 'limit' && attempt < 3) continue
      throw e
    }
  }
}

export function toClientCache(info: MonoClientInfo): MonoClientCache {
  return {
    name: info.name,
    fetchedAt: Date.now(),
    items: [
      ...info.accounts.map((a) => ({
        id: a.id,
        kind: 'card' as const,
        title: a.maskedPan?.[0] ?? a.type,
        currency: currencyOf(a.currencyCode),
        balance: a.balance - a.creditLimit,
        creditLimit: a.creditLimit,
        cardType: a.type,
        pan: a.maskedPan?.[0],
      })),
      ...(info.jars ?? []).map((j) => ({
        id: j.id,
        kind: 'jar' as const,
        title: j.title,
        currency: currencyOf(j.currencyCode),
        balance: j.balance,
        creditLimit: 0,
      })),
    ],
  }
}

/** Check a token and load the list of cards and jars (one request). */
export async function loadClient(token: string): Promise<MonoClientCache> {
  const info = await throttled(() => fetchClientInfo(token))
  const cache = toClientCache(info)
  await setSetting('mono.client', cache)
  return cache
}

/** Make the account balance equal to the bank's (moves the opening balance). */
async function align(accountId: string, bankBalance: number) {
  const txs = await db.transactions
    .filter((t) => !t.deletedAt && (t.accountId === accountId || t.toAccountId === accountId))
    .toArray()
  await db.accounts.update(accountId, {
    initialBalance: alignedInitial(accountId, bankBalance, txs),
  })
}

async function apply(monoId: string, items: MonoStatementItem[]) {
  const links = await getSetting('mono.links')
  const accountFor = Object.fromEntries(Object.entries(links).map(([k, v]) => [k, v.accountId]))
  const minTime = Math.min(...items.map((i) => i.time)) * 1000
  const [accounts, categories, rules, existing] = await Promise.all([
    db.accounts.toArray(),
    db.categories.toArray(),
    getSetting('mono.rules'),
    // what could be a duplicate or the other half of a transfer: a couple of days around
    db.transactions
      .where('date')
      .aboveOrEqual(minTime - 2 * 86_400_000)
      .filter((t) => !t.deletedAt)
      .toArray(),
  ])
  // ids imported long ago are checked too
  const older = await db.transactions.where('externalId').startsWith('mono:').toArray()
  const plan = planImport([{ monoId, items }], {
    accountFor,
    accounts,
    categories,
    rules,
    existing: [...existing, ...older.filter((t) => t.date < minTime - 2 * 86_400_000)],
    rates: ratesRef,
  })
  await db.transaction('rw', db.transactions, async () => {
    for (const u of plan.update) await db.transactions.update(u.id, u.patch)
    if (plan.add.length) await db.transactions.bulkAdd(plan.add.map((d) => ({ ...d }) as never))
  })
  return plan
}

interface Job {
  monoId: string
  from: number
  to: number
  /** end of the 31-day window this job belongs to (pagination keeps it) */
  windowEnd: number
}

function windows(monoId: string, from: number, to: number): Job[] {
  const jobs: Job[] = []
  for (let a = from; a < to; a += MAX_WINDOW_MS) {
    const b = Math.min(to, a + MAX_WINDOW_MS)
    jobs.push({ monoId, from: a, to: b, windowEnd: b })
  }
  return jobs
}

/** Fetch everything new for the linked cards and jars. */
/**
 * full — right after linking: every window from the start date;
 * deep — the "Update now" button: every card, last 24 hours (catches anything missed);
 * otherwise (app opened) — one balance request, statements only where something changed.
 */
export async function runSync(
  opts: { force?: boolean; full?: boolean; deep?: boolean } = {},
): Promise<void> {
  const state = useMonoSync.getState()
  if (state.running) return
  const token = await readSecret('mono.token')
  // an account moved to the archive is not updated until it is restored
  const live = new Set(
    (await db.accounts.toArray()).filter((a) => !a.archived && !a.deletedAt).map((a) => a.id),
  )
  const links = Object.fromEntries(
    Object.entries(await getSetting('mono.links')).filter(([, l]) => live.has(l.accountId)),
  )
  if (!token || Object.keys(links).length === 0) return
  if (!opts.force && state.finishedAt && Date.now() - state.finishedAt < 5 * 60_000) return
  if (!opts.force && Date.now() < autoHeldUntil) return

  useMonoSync.setState({
    running: true,
    current: undefined,
    done: 0,
    total: opts.full ? Object.keys(links).length : 1,
    added: 0,
    matched: 0,
    transfers: 0,
    error: undefined,
  })

  try {
    let now = Date.now()
    const jobs: Job[] = []
    /** own balance the bank reported now: the statement must end with it */
    const expected: Record<string, number> = {}
    /** cards whose balance really changed since the last time */
    const moved = new Set<string>()
    // re-read the last hour too: holds may get their final amount
    const fetchAll = (monoId: string, link: MonoLink) => {
      let from = Math.max(0, link.syncedTo - 3_600_000)
      if (opts.deep) from = Math.min(from, now - 86_400_000)
      jobs.push(...windows(monoId, from, now))
    }

    if (opts.full) {
      for (const [monoId, link] of Object.entries(links)) fetchAll(monoId, link)
    } else {
      // one request for all balances; a statement only where the balance moved
      // (the bank allows 1 request per minute, so this saves minutes on every opening)
      const client = await loadClient(token)
      now = client.fetchedAt
      useMonoSync.setState({ done: 1 })
      const next = { ...links }
      const changed: string[] = []
      for (const [monoId, link] of Object.entries(links)) {
        const item = client.items.find((i) => i.id === monoId)
        if (!item) continue
        // operations up to the known bank balance are not all here yet: the last statement was
        // interrupted (app closed during the 1-minute wait) or the first import is unfinished
        const pending = link.syncedTo < (link.bankBalanceAt ?? 0)
        if (item.balance !== link.bankBalance || pending || opts.deep) {
          // the balance shows right away; syncedTo moves only after the statement arrives,
          // so if the app is closed now, the next opening fetches it again
          next[monoId] = {
            ...link,
            creditLimit: item.creditLimit,
            bankBalance: item.balance,
            bankBalanceAt: client.fetchedAt,
          }
          expected[monoId] = item.balance
          if (item.balance !== link.bankBalance) moved.add(monoId)
          changed.push(await accountName(link.accountId))
          fetchAll(monoId, link)
        } else {
          next[monoId] = { ...link, syncedTo: client.fetchedAt, bankBalanceAt: client.fetchedAt }
        }
      }
      await setSetting('mono.links', { ...(await getSetting('mono.links')), ...next })
      await log({ at: client.fetchedAt, kind: 'check', changed })
      for (const l of Object.values(next))
        if (l.bankBalance !== undefined) await align(l.accountId, l.bankBalance)
      useMonoSync.setState({ total: 1 + jobs.length })
    }

    while (jobs.length) {
      const job = jobs[0]
      const link = (await getSetting('mono.links'))[job.monoId]
      if (!link) {
        jobs.shift()
        continue
      }
      useMonoSync.setState({ current: { accountId: link.accountId, from: job.from, to: job.to } })
      const items = await throttled(() => fetchStatement(token, job.monoId, job.from, job.to))
      jobs.shift()
      // 500 = the bank's page size: the rest of this window is older, ask again
      if (items.length >= 500) {
        const oldest = Math.min(...items.map((i) => i.time)) * 1000
        jobs.unshift({ ...job, to: oldest - 1 })
        useMonoSync.setState((s) => ({ total: s.total + 1 }))
      }
      const plan = items.length ? await apply(job.monoId, items) : null
      if (plan)
        useMonoSync.setState((s) => ({
          added: s.added + plan.add.length,
          matched: s.matched + plan.matchedManual,
          transfers: s.transfers + plan.transfers,
        }))
      {
        const top = items.reduce<MonoStatementItem | null>(
          (a, b) => (!a || b.time > a.time ? b : a),
          null,
        )
        const acc = await db.accounts.get(link.accountId)
        await log({
          at: Date.now(),
          kind: 'statement',
          account: acc?.name ?? '?',
          items: items.length,
          added: plan?.add.length ?? 0,
          matched: plan?.matchedManual ?? 0,
          newest: top
            ? {
                at: top.time * 1000,
                text: top.description,
                amount: top.amount,
                currency: acc?.currency ?? 'UAH',
              }
            : undefined,
        })
      }
      // remember progress and the bank balance after the newest operation
      const links2 = await getSetting('mono.links')
      const l = links2[job.monoId]
      if (l) {
        const newest = items.reduce<MonoStatementItem | null>(
          (a, b) => (!a || b.time > a.time ? b : a),
          null,
        )
        const next: MonoLink = { ...l }
        // the bank sometimes shows the new balance before the operation is in the statement:
        // then keep the window open, the next opening asks again
        const lastWindow = items.length < 500 && !jobs.some((j) => j.monoId === job.monoId)
        const exp = expected[job.monoId]
        const lag =
          lastWindow &&
          exp !== undefined &&
          (newest ? newest.balance - l.creditLimit !== exp : moved.has(job.monoId)) &&
          now - l.syncedTo < 2 * 86_400_000
        if (lag) await log({ at: Date.now(), kind: 'lag', account: await accountName(l.accountId) })
        else if (items.length < 500) next.syncedTo = Math.max(l.syncedTo, job.windowEnd)
        if (newest && newest.time * 1000 >= (l.bankBalanceAt ?? 0)) {
          next.bankBalance = newest.balance - l.creditLimit
          next.bankBalanceAt = newest.time * 1000
        }
        await setSetting('mono.links', { ...links2, [job.monoId]: next })
        if (next.bankBalance !== undefined) await align(l.accountId, next.bankBalance)
      }
      useMonoSync.setState((s) => ({ done: s.done + 1 }))
    }
    useMonoSync.setState({ running: false, current: undefined, finishedAt: Date.now() })
    await notifyIfHidden(useMonoSync.getState().added > 0 || !!opts.full || !!opts.deep)
  } catch (e) {
    const err =
      e instanceof MonoError
        ? { kind: e.kind, message: e.message }
        : { kind: 'other' as const, message: String(e) }
    await log({ at: Date.now(), kind: 'error', message: `${err.kind}: ${err.message}` }).catch(
      () => {},
    )
    useMonoSync.setState({ running: false, current: undefined, error: err, finishedAt: Date.now() })
    await notifyIfHidden(true)
  }
}

/** Ask for notifications from a button tap (browsers allow the prompt only then). */
export async function askNotifyPermission() {
  if (notificationsSupported() && Notification.permission === 'default')
    await Notification.requestPermission().catch(() => 'denied')
}

let autoHeldUntil = 0

/** Link cards / jars to app accounts (the caller starts the full import right after). */
export async function saveLinks(links: Record<string, MonoLink>) {
  // the automatic check would otherwise start first and cost an extra minute
  autoHeldUntil = Date.now() + 15_000
  const ever = new Set(await getSetting('mono.everLinked'))
  for (const l of Object.values(links)) ever.add(l.accountId)
  await setSetting('mono.everLinked', [...ever])
  await setSetting('mono.links', links)
  for (const l of Object.values(links))
    if (l.bankBalance !== undefined) await align(l.accountId, l.bankBalance)
}

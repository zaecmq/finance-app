import { useLiveQuery } from 'dexie-react-hooks'
import { Fingerprint, Lock } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { db } from '../../shared/db/db'
import { ensureSeed } from '../../shared/db/seed'
import type { PinHash } from '../../shared/db/settings'
import { useSetting } from '../../shared/db/settings'
import i18n from '../../shared/i18n'
import { PrimaryButton } from '../../shared/ui/Field'
import { clearAll } from '../backup/backup'
import { PinPad } from './PinPad'
import { verifyPin } from './pin'
import { setSessionPin } from './secrets'
import { BioError, disableBio, unlockWithBio } from './biometric'

export const useLock = create<{ locked: boolean; lock: () => void; unlock: () => void }>((set) => ({
  locked: false,
  lock: () => set({ locked: true }),
  unlock: () => set({ locked: false }),
}))

/**
 * Hides the app behind the PIN screen: on start, after N minutes in the background
 * and after N minutes without touches. The app stays mounted underneath (nothing is lost).
 */
export function LockGate({ children }: { children: ReactNode }) {
  // undefined while loading: don't show anything until we know whether there is a PIN
  const row = useLiveQuery(async () => (await db.settings.get('security.pin')) ?? null)
  const pin = (row?.value as PinHash | null | undefined) ?? null
  const loading = row === undefined
  const minutes = useSetting('security.autoLockMin')
  const { locked, lock, unlock } = useLock()
  const started = useRef(false)
  const lastActive = useRef(0)
  const hiddenAt = useRef<number | null>(null)

  // lock on start when a PIN is set
  useEffect(() => {
    if (loading || started.current) return
    started.current = true
    if (pin) lock()
  }, [loading, pin, lock])

  // PIN removed → nothing to lock
  useEffect(() => {
    if (!loading && !pin && locked) unlock()
  }, [loading, pin, locked, unlock])

  useEffect(() => {
    if (!pin) return
    const limit = Math.max(0, minutes) * 60_000
    lastActive.current = Date.now()
    const touch = () => (lastActive.current = Date.now())
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now()
      else if (hiddenAt.current !== null) {
        if (Date.now() - hiddenAt.current >= limit) lock()
        hiddenAt.current = null
        touch()
      }
    }
    // no touches for the same time (at least a minute while the screen is on)
    const timer = setInterval(() => {
      if (Date.now() - lastActive.current >= Math.max(limit, 60_000)) lock()
    }, 10_000)
    window.addEventListener('pointerdown', touch, { passive: true })
    window.addEventListener('keydown', touch)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [pin, minutes, lock])

  const hidden = loading || locked
  return (
    <>
      <div aria-hidden={hidden} className={hidden ? 'invisible' : undefined}>
        {children}
      </div>
      {!loading && locked && pin && <LockScreen pin={pin} onUnlock={unlock} />}
    </>
  )
}

function LockScreen({ pin, onUnlock }: { pin: PinHash; onUnlock: () => void }) {
  const { t } = useTranslation()
  const [value, setValue] = useState('')
  const [errors, setErrors] = useState(0)
  const [busy, setBusy] = useState(false)
  const [waitUntil, setWaitUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [forgot, setForgot] = useState(false)
  const [sure, setSure] = useState(false)
  const bio = useSetting('security.bio')
  const [bioMsg, setBioMsg] = useState('')
  const tried = useRef(false)

  const tryBio = async () => {
    setBioMsg('')
    try {
      const v = await unlockWithBio()
      if (!v) return
      if (!(await verifyPin(v, pin))) {
        // the PIN was changed without re-doing the fingerprint setup
        await disableBio()
        setBioMsg(t('bio.stale'))
        return
      }
      setSessionPin(v)
      onUnlock()
    } catch (e) {
      if (e instanceof BioError && e.kind === 'cancelled') return
      setBioMsg(t('bio.failed'))
    }
  }

  // ask for the fingerprint right away (where the browser allows it without a tap)
  useEffect(() => {
    if (!bio || tried.current || document.visibilityState !== 'visible') return
    tried.current = true
    void tryBio()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per lock screen
  }, [bio])

  // countdown after too many wrong tries
  useEffect(() => {
    if (waitUntil <= now) return
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [waitUntil, now])
  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000))

  const submit = async (v: string) => {
    setBusy(true)
    const ok = await verifyPin(v, pin)
    setBusy(false)
    if (ok) {
      setValue('')
      setSessionPin(v)
      onUnlock()
      return
    }
    const n = errors + 1
    setErrors(n)
    setValue('')
    if (n >= 5) {
      const until = Date.now() + 30_000 * (n - 4)
      setWaitUntil(until)
      setNow(Date.now())
    }
  }

  const resetAll = async () => {
    await clearAll(db)
    await ensureSeed(db, (k) => i18n.t(`categories.${k}` as 'categories.other'))
    location.reload()
  }

  return (
    <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-8 overflow-y-auto bg-bg px-6 py-10">
      <div className="glow-backdrop" aria-hidden />
      {forgot ? (
        <div className="relative flex max-w-sm flex-col gap-4 text-center">
          <p className="text-xl font-bold">{t('security.forgotTitle')}</p>
          <p className="text-sm text-muted">{t('security.forgotText')}</p>
          {sure ? (
            <PrimaryButton tone="danger" onClick={() => void resetAll()}>
              {t('security.resetConfirm')}
            </PrimaryButton>
          ) : (
            <PrimaryButton tone="danger" onClick={() => setSure(true)}>
              {t('security.reset')}
            </PrimaryButton>
          )}
          <PrimaryButton tone="ghost" onClick={() => (setForgot(false), setSure(false))}>
            {t('common.back')}
          </PrimaryButton>
        </div>
      ) : (
        <>
          <div className="relative flex flex-col items-center gap-3 text-center">
            <span className="grid size-16 place-items-center rounded-3xl bg-accent/20 text-lavender ring-1 ring-accent/40">
              <Lock size={28} />
            </span>
            <p className="text-xl font-bold">{t('security.enterPin')}</p>
            <p className={`h-5 text-sm ${errors ? 'text-expense' : 'text-muted'}`}>
              {wait > 0 ? t('security.wait', { seconds: wait }) : errors ? t('security.wrong') : ''}
            </p>
          </div>
          <div className="relative w-full">
            <PinPad
              value={value}
              onChange={setValue}
              onSubmit={(v) => void submit(v)}
              exact={pin.length}
              error={errors}
              disabled={busy || wait > 0}
            />
          </div>
          {bio && (
            <div className="relative flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={() => void tryBio()}
                className="flex min-h-12 items-center gap-2 rounded-full bg-accent/15 px-5 font-medium text-lavender ring-1 ring-accent/30"
              >
                <Fingerprint size={22} aria-hidden />
                {t('bio.unlock')}
              </button>
              {bioMsg && <p className="text-xs text-expense">{bioMsg}</p>}
            </div>
          )}
          <button
            type="button"
            onClick={() => setForgot(true)}
            className="relative min-h-11 text-sm font-medium text-muted hover:text-text"
          >
            {t('security.forgot')}
          </button>
        </>
      )}
    </div>
  )
}

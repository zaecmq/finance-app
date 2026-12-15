import { KeyRound, Lock, LockOpen } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { setSetting, useSetting } from '../../shared/db/settings'
import { Chip, Label, PrimaryButton } from '../../shared/ui/Field'
import { GlassCard, SectionTitle } from '../../shared/ui/GlassCard'
import { Sheet } from '../../shared/ui/Sheet'
import { toast } from '../../shared/ui/Toast'
import { useLock } from './LockGate'
import { PinPad } from './PinPad'
import { hashPin, verifyPin } from './pin'
import { rekeySecrets, setSessionPin } from './secrets'

type Flow = 'enable' | 'change' | 'disable'
type Step = 'current' | 'new' | 'confirm'

const AUTO = [0, 1, 5, 15, 30]

/** More → Security: turn the PIN on/off, change it, auto-lock time. */
export function SecuritySection({ bare }: { bare?: boolean } = {}) {
  const { t } = useTranslation()
  const pin = useSetting('security.pin')
  const minutes = useSetting('security.autoLockMin')
  const lockNow = useLock((s) => s.lock)
  const [flow, setFlow] = useState<Flow | null>(null)

  return (
    <section>
      {!bare && <SectionTitle>{t('security.title')}</SectionTitle>}
      <GlassCard className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span
            className={`grid size-11 place-items-center rounded-2xl ${pin ? 'bg-income/15 text-income' : 'bg-surface-2 text-muted'}`}
          >
            {pin ? <Lock size={20} /> : <LockOpen size={20} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t('security.pin')}</p>
            <p className="text-sm text-muted">{pin ? t('security.on') : t('security.off')}</p>
          </div>
        </div>

        {pin ? (
          <>
            <div>
              <Label>{t('security.autoLock')}</Label>
              <div className="flex flex-wrap gap-2">
                {AUTO.map((m) => (
                  <Chip
                    key={m}
                    active={minutes === m}
                    onClick={() => void setSetting('security.autoLockMin', m)}
                  >
                    {m === 0 ? t('security.immediately') : t('security.minutes', { count: m })}
                  </Chip>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <PrimaryButton tone="ghost" onClick={() => setFlow('change')}>
                <KeyRound size={18} />
                {t('security.change')}
              </PrimaryButton>
              <PrimaryButton tone="ghost" onClick={lockNow}>
                <Lock size={18} />
                {t('security.lockNow')}
              </PrimaryButton>
            </div>
            <PrimaryButton tone="danger" onClick={() => setFlow('disable')}>
              <LockOpen size={18} />
              {t('security.disable')}
            </PrimaryButton>
          </>
        ) : (
          <PrimaryButton onClick={() => setFlow('enable')}>
            <Lock size={18} />
            {t('security.enable')}
          </PrimaryButton>
        )}
        <p className="text-xs text-muted">{t('security.limits')}</p>
      </GlassCard>
      <PinFlow flow={flow} onClose={() => setFlow(null)} />
    </section>
  )
}

function PinFlow({ flow, onClose }: { flow: Flow | null; onClose: () => void }) {
  const { t } = useTranslation()
  const pin = useSetting('security.pin')
  const [step, setStep] = useState<Step>('new')
  const [value, setValue] = useState('')
  const [first, setFirst] = useState('')
  const [errors, setErrors] = useState(0)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [openFor, setOpenFor] = useState<Flow | null>(null)

  // (re)start when opened
  if (flow !== openFor) {
    setOpenFor(flow)
    setStep(flow === 'enable' ? 'new' : 'current')
    setValue('')
    setFirst('')
    setMsg('')
  }

  const fail = (text: string) => {
    setErrors((n) => n + 1)
    setMsg(text)
    setValue('')
  }

  const submit = async (v: string) => {
    if (step === 'current') {
      if (!pin) return
      setBusy(true)
      const ok = await verifyPin(v, pin)
      setBusy(false)
      if (!ok) return fail(t('security.wrong'))
      setSessionPin(v)
      if (flow === 'disable') {
        await rekeySecrets(null)
        await setSetting('security.pin', null)
        toast(t('security.disabled'))
        onClose()
        return
      }
      setStep('new')
      setValue('')
      setMsg('')
      return
    }
    if (step === 'new') {
      setFirst(v)
      setStep('confirm')
      setValue('')
      setMsg('')
      return
    }
    if (v !== first) {
      setStep('new')
      setFirst('')
      return fail(t('security.mismatch'))
    }
    setBusy(true)
    await rekeySecrets(v)
    await setSetting('security.pin', await hashPin(v))
    setBusy(false)
    toast(t('security.saved'))
    onClose()
  }

  const title =
    step === 'current'
      ? t('security.enterCurrent')
      : step === 'new'
        ? t('security.enterNew')
        : t('security.repeat')

  return (
    <Sheet open={!!flow} onClose={onClose} title={t('security.pin')}>
      <div className="flex flex-col items-center gap-5 pb-2">
        <div className="text-center">
          <p className="text-lg font-semibold">{title}</p>
          <p className={`h-5 text-sm ${msg ? 'text-expense' : 'text-muted'}`}>
            {msg || (step === 'new' ? t('security.newHint') : '')}
          </p>
        </div>
        <PinPad
          value={value}
          onChange={setValue}
          onSubmit={(v) => void submit(v)}
          exact={step === 'current' ? pin?.length : step === 'confirm' ? first.length : undefined}
          error={errors}
          disabled={busy}
        />
      </div>
    </Sheet>
  )
}

import { format } from 'date-fns'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { setSetting, useSetting, type FopSettings } from '../../shared/db/settings'
import { formatMoney, parseAmount, toMajor } from '../../shared/lib/money'
import { Label, PrimaryButton, TextField } from '../../shared/ui/Field'
import { Segmented } from '../../shared/ui/Segmented'
import { Sheet } from '../../shared/ui/Sheet'
import { Switch } from '../../shared/ui/Switch'
import { toast } from '../../shared/ui/Toast'
import { epMax, KNOWN_YEARS, yearParams } from './calc'

const str = (minor: number | undefined) =>
  minor === undefined ? '' : String(toMajor(minor, 'UAH')).replace('.', ',')

/** Group, rate, ЄСВ, from when to count, and the year's minimum wage — or turn ФОП off. */
export function FopSettingsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const saved = useSetting('fop')
  const [year] = useState(() => new Date().getFullYear())
  const [group, setGroup] = useState<FopSettings['group']>(3)
  const [monthly, setMonthly] = useState('')
  const [vat, setVat] = useState(false)
  const [esvExempt, setEsvExempt] = useState(false)
  const [since, setSince] = useState('')
  const [mzp, setMzp] = useState('')
  const [pm, setPm] = useState('')

  useEffect(() => {
    if (!open) return
    const d = new Date()
    setGroup(saved.group)
    setMonthly(str(saved.monthlyTax ?? undefined))
    setVat(saved.vat)
    setEsvExempt(saved.esvExempt)
    setSince(
      format(
        saved.since || new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1),
        'yyyy-MM',
      ),
    )
    const o = saved.overrides[String(year)] ?? {}
    setMzp(str(o.mzp))
    setPm(str(o.pm))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fill only when it opens
  }, [open])

  const base = yearParams(year, { overrides: {} })
  const params = yearParams(year, {
    overrides: {
      [year]: {
        mzp: parseAmount(mzp || '', 'UAH') ?? undefined,
        pm: parseAmount(pm || '', 'UAH') ?? undefined,
      },
    },
  })
  const monthlyTax = monthly.trim() ? parseAmount(monthly, 'UAH') : null
  const valid = monthlyTax === null || monthlyTax > 0

  const save = async () => {
    if (!valid) return
    const [y, mo] = since.split('-').map(Number)
    const overrides = { ...saved.overrides }
    const o = {
      mzp: parseAmount(mzp || '', 'UAH') ?? undefined,
      pm: parseAmount(pm || '', 'UAH') ?? undefined,
    }
    if (o.mzp || o.pm) overrides[String(year)] = o
    else delete overrides[String(year)]
    await setSetting('fop', {
      ...saved,
      enabled: true,
      group,
      monthlyTax: group === 3 ? null : monthlyTax,
      vat: group === 3 && vat,
      esvExempt,
      since: y && mo ? new Date(y, mo - 1, 1).getTime() : saved.since,
      overrides,
    })
    toast(saved.enabled ? t('common.saved') : t('fop.enabled'))
    onClose()
  }

  const disable = async () => {
    await setSetting('fop', { ...saved, enabled: false })
    toast(t('fop.disabled'))
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('fop.settings')}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div>
          <Label>{t('fop.group')}</Label>
          <Segmented
            ariaLabel={t('fop.group')}
            value={String(group) as '1' | '2' | '3'}
            onChange={(v) => setGroup(Number(v) as FopSettings['group'])}
            options={(['1', '2', '3'] as const).map((n) => ({
              value: n,
              label: t('fop.groupN', { n }),
            }))}
          />
          <p className="mt-1.5 px-1 text-xs text-muted">{t(`fop.groupHint${group}`)}</p>
        </div>

        {group !== 3 ? (
          <div>
            <TextField
              label={t('fop.monthlyTax')}
              inputMode="decimal"
              value={monthly}
              onChange={(e) => setMonthly(e.target.value)}
              placeholder={str(epMax(group, params))}
            />
            <p className="mt-1.5 px-1 text-xs text-muted">
              {t('fop.monthlyTaxHint', { max: formatMoney(epMax(group, params), 'UAH', { lang }) })}
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
            <p className="min-w-0 flex-1 font-medium">{t('fop.vat')}</p>
            <Switch checked={vat} onChange={setVat} label={t('fop.vat')} />
          </div>
        )}

        <div className="flex items-center gap-3 rounded-2xl bg-surface-2/50 p-3 ring-1 ring-line">
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t('fop.esvExempt')}</p>
            <p className="text-sm text-muted">{t('fop.esvExemptHint')}</p>
          </div>
          <Switch checked={esvExempt} onChange={setEsvExempt} label={t('fop.esvExempt')} />
        </div>

        <div>
          <TextField
            label={t('fop.since')}
            type="month"
            value={since}
            onChange={(e) => setSince(e.target.value)}
          />
          <p className="mt-1.5 px-1 text-xs text-muted">{t('fop.sinceHint')}</p>
        </div>

        <details className="rounded-2xl bg-surface-2/40 p-3 ring-1 ring-line">
          <summary className="cursor-pointer text-sm font-medium">
            {t('fop.params', { year })}
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            <TextField
              label={t('fop.mzp')}
              inputMode="decimal"
              value={mzp}
              onChange={(e) => setMzp(e.target.value)}
              placeholder={str(base.mzp)}
            />
            <TextField
              label={t('fop.pm')}
              inputMode="decimal"
              value={pm}
              onChange={(e) => setPm(e.target.value)}
              placeholder={str(base.pm)}
            />
            <p className="px-1 text-xs text-muted">
              {year in KNOWN_YEARS ? t('fop.paramsHint') : t('fop.paramsUnknown', { year })}
            </p>
          </div>
        </details>

        <PrimaryButton type="submit" disabled={!valid}>
          {saved.enabled ? t('common.save') : t('fop.enable')}
        </PrimaryButton>
        {saved.enabled && (
          <PrimaryButton tone="danger" onClick={() => void disable()}>
            {t('fop.disable')}
          </PrimaryButton>
        )}
      </form>
    </Sheet>
  )
}

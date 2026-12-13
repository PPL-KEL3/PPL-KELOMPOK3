'use client'

import { useRef, useState, type FormEvent } from 'react'
import type { PromotionMutationPayload } from '@/lib/api'
import { formatRupiah } from '@/lib/package-utils'
import { promotionDiscountError, promotionPeriodErrors, promotionPrice, todayInWib } from '@/lib/promotion-utils'
import type { PromotionDiscountType, PromotionItem } from '@/types/promotion'
import type { ServiceItem } from '@/types/service'
import { PromotionDialog } from './PromotionDialog'

type Draft = Omit<Required<PromotionMutationPayload>, 'description' | 'discountValue'> & {
  description: string
  discountValue: string
}

export type PromotionFormErrors = Partial<Record<keyof Draft | 'general', string>>

interface PromotionFormModalProps {
  item?: PromotionItem
  services: ServiceItem[]
  serviceId: string
  busy: boolean
  onClose: () => void
  onSubmit: (input: PromotionMutationPayload) => Promise<PromotionFormErrors | undefined>
}

function initialDraft(serviceId: string, item?: PromotionItem): Draft {
  return {
    serviceId,
    name: item?.name ?? '',
    description: item?.description ?? '',
    discountType: item?.discountType ?? 'percentage',
    discountValue: item ? String(item.discountValue) : '',
    startDate: item?.startDate ?? '',
    endDate: item?.endDate ?? '',
    isActive: item?.isActive ?? true,
  }
}

export function PromotionFormModal({
  item,
  services,
  serviceId,
  busy,
  onClose,
  onSubmit,
}: PromotionFormModalProps) {
  const [baseline] = useState(() => initialDraft(serviceId, item))
  const [draft, setDraft] = useState(baseline)
  const [errors, setErrors] = useState<PromotionFormErrors>({})
  const [showDescription, setShowDescription] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const service = services.find(({ id }) => id === draft.serviceId)
  const today = todayInWib()
  const discount = {
    discountType: draft.discountType,
    discountValue: /^\d+$/.test(draft.discountValue.trim())
      ? Number(draft.discountValue)
      : NaN,
  }
  const discountError = service && promotionDiscountError(service.price, discount)
  const estimatedPrice = service && !discountError ? promotionPrice(service.price, discount) : null
  const title = item ? 'Edit promosi' : 'Buat promosi'

  function change(next: Partial<Draft>, ...fields: (keyof Draft)[]) {
    setDraft((previous) => ({ ...previous, ...next }))
    setErrors((previous) => {
      const remaining = { ...previous, general: undefined }
      for (const field of fields) delete remaining[field]
      return remaining
    })
  }

  function dismiss() {
    if (Object.keys(baseline).some((key) => draft[key as keyof Draft] !== baseline[key as keyof Draft])) {
      setConfirmDiscard(true)
    } else {
      onClose()
    }
  }

  function displayErrors(next: PromotionFormErrors) {
    setErrors(next)
    if (next.description) setShowDescription(true)
    requestAnimationFrame(() => {
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return

    const name = draft.name.trim()
    const description = draft.description.trim()
    const nameLength = [...name].length
    const next: PromotionFormErrors = promotionPeriodErrors(draft.startDate, draft.endDate, todayInWib(), item?.startDate)
    if (!service) next.serviceId = 'Pilih jasa yang akan diberi promosi.'
    if (!name) next.name = 'Masukkan nama promosi.'
    else if (nameLength < 3 || nameLength > 100) next.name = 'Nama promosi harus 3–100 karakter.'
    if ([...description].length > 500) next.description = 'Deskripsi maksimal 500 karakter.'
    if (!draft.discountValue.trim()) next.discountValue = 'Masukkan nilai diskon.'
    else if (discountError) next.discountValue = discountError

    if (Object.keys(next).length) {
      displayErrors(next)
      return
    }

    const result = await onSubmit({ ...draft, ...discount, name, description: description || null })
    if (result) displayErrors(result)
    else onClose()
  }

  function fieldProps(field: keyof Draft, hintId?: string) {
    return {
      id: `prm-form-${field}`,
      'data-testid': `prm-form-${field}`,
      'aria-invalid': errors[field] ? true : undefined,
      'aria-describedby': errors[field] ? `prm-error-${field}` : hintId,
    }
  }

  function errorText(field: keyof Draft) {
    return errors[field] && (
      <p className="prm-field-error" id={`prm-error-${field}`} data-testid={`prm-error-${field}`}>
        {errors[field]}
      </p>
    )
  }

  return (
    <>
    <PromotionDialog
        title={title}
        subtitle={item
          ? 'Ubah diskon atau periode promo untuk jasa ini.'
          : 'Atur diskon dan periode untuk jasa yang dipilih.'}
        testId="prm-form-dialog"
        wide
        busy={busy}
        onDismiss={dismiss}
      >
        <form ref={formRef} className="prm-form-layout" onSubmit={submit} noValidate>
          <div className="prm-form-content" aria-busy={busy}>
            <fieldset className="prm-form" disabled={busy}>
              <legend className="prm-sr-only">Pengaturan promosi</legend>
              <section className="prm-form__detail" aria-labelledby="prm-detail-heading">
                <h3 id="prm-detail-heading">Detail promo</h3>
                {item ? (
                  <div className="prm-field">
                    <span className="prm-label">Jasa terkait</span>
                    <p className="prm-readonly" data-testid="prm-form-service-readonly">{service?.name}</p>
                  </div>
                ) : (
                  <div className="prm-field">
                    <label htmlFor="prm-form-serviceId">Pilih jasa <span aria-hidden="true">*</span></label>
                    <select className="prm-input" {...fieldProps('serviceId')} required value={draft.serviceId}
                      onChange={(event) => change({ serviceId: event.target.value }, 'serviceId', 'discountValue', 'endDate')}>
                      {services.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                    </select>
                    {errorText('serviceId')}
                  </div>
                )}
                <div className="prm-field">
                  <label htmlFor="prm-form-name">Nama promosi <span aria-hidden="true">*</span></label>
                  <input className="prm-input" {...fieldProps('name')} required value={draft.name}
                    placeholder="Contoh: Promo Akhir Pekan"
                    onChange={(event) => change({ name: event.target.value }, 'name')} />
                  {errorText('name')}
                </div>
                <div className="prm-field">
                  <button type="button" className="prm-button prm-description-toggle"
                    aria-expanded={showDescription} aria-controls="prm-description"
                    data-testid="prm-form-description-toggle"
                    onClick={() => setShowDescription(!showDescription)}>
                    <strong>{showDescription ? 'Sembunyikan deskripsi' : draft.description ? 'Deskripsi (opsional) · Edit' : '+ Tambahkan deskripsi (opsional)'}</strong>
                    {!showDescription && draft.description && <small>{draft.description}</small>}
                  </button>
                  <div id="prm-description" className={`prm-field${showDescription ? '' : ' prm-description--collapsed'}`}>
                    <label htmlFor="prm-form-description">Deskripsi (opsional)</label>
                    <textarea className="prm-input" {...fieldProps('description')} value={draft.description} rows={2}
                      onChange={(event) => change({ description: event.target.value }, 'description')} />
                    {errorText('description')}
                  </div>
                </div>
              </section>

              <div className="prm-form__discount-panel">
                <section className="prm-form__discount" aria-labelledby="prm-discount-heading">
                  <h3 id="prm-discount-heading"><span>Diskon</span><span className="prm-mobile-only"> dan jadwal</span></h3>
                  <fieldset className="prm-discount-types" aria-describedby={errors.discountType ? 'prm-error-discountType' : undefined}>
                    <legend className="prm-sr-only">Jenis diskon</legend>
                    {(['percentage', 'fixed'] satisfies PromotionDiscountType[]).map((type) => (
                      <label key={type}>
                        <input type="radio" name="discountType" value={type} checked={draft.discountType === type}
                          data-testid={`prm-form-discount-${type}`} aria-invalid={errors.discountType ? true : undefined}
                          onChange={() => change({ discountType: type, discountValue: '' }, 'discountType', 'discountValue')} />
                        <span>{type === 'percentage' ? 'Persen (%)' : 'Nominal (Rp)'}</span>
                      </label>
                    ))}
                  </fieldset>
                  {errorText('discountType')}
                  <div className="prm-field">
                    <label htmlFor="prm-form-discountValue">Nilai diskon <span aria-hidden="true">*</span></label>
                    <div className={`prm-discount-value prm-discount-value--${draft.discountType}`}>
                      <span aria-hidden="true">{draft.discountType === 'fixed' ? 'Rp' : '%'}</span>
                      <input className="prm-input" {...fieldProps('discountValue', 'prm-discount-hint')} required
                        inputMode="numeric" value={draft.discountValue}
                        onChange={(event) => change({ discountValue: event.target.value }, 'discountValue')} />
                    </div>
                    {errorText('discountValue')}
                    <small id="prm-discount-hint">
                      {draft.discountType === 'percentage' ? 'Persentase bulat 1–90%.' : 'Nominal bulat dalam rupiah, tanpa tanda pemisah.'}
                    </small>
                  </div>
                </section>

                <section className="prm-form__estimate">
                  <span>Estimasi harga promo</span>
                  <output data-testid="prm-form-estimate">
                    {estimatedPrice === null ? 'Masukkan diskon yang valid' : formatRupiah(estimatedPrice)}
                  </output>
                  {service && <small>Harga dasar: {formatRupiah(service.price)}</small>}
                </section>
              </div>

              <section className="prm-form__period" aria-labelledby="prm-period-heading">
                <h3 id="prm-period-heading">Periode berlaku · WIB</h3>
                <div className="prm-form__dates">
                  <div className="prm-field">
                    <label htmlFor="prm-form-startDate">
                      <span className="prm-desktop-only">Tanggal mulai</span>
                      <span className="prm-mobile-only">Mulai (WIB)</span> <span aria-hidden="true">*</span>
                    </label>
                    <input type="date" className="prm-input" {...fieldProps('startDate')} required
                      min={item && item.startDate < today ? item.startDate : today}
                      value={draft.startDate} onChange={(event) => change({ startDate: event.target.value }, 'startDate', 'endDate')} />
                    {errorText('startDate')}
                  </div>
                  <div className="prm-field">
                    <label htmlFor="prm-form-endDate">
                      <span className="prm-desktop-only">Tanggal berakhir</span>
                      <span className="prm-mobile-only">Berakhir (WIB)</span> <span aria-hidden="true">*</span>
                    </label>
                    <input type="date" className="prm-input" {...fieldProps('endDate', 'prm-date-hint')} required
                      min={draft.startDate > today ? draft.startDate : today} value={draft.endDate}
                      onChange={(event) => change({ endDate: event.target.value }, 'endDate')} />
                    {errorText('endDate')}
                  </div>
                </div>
                <small id="prm-date-hint">Tanggal akhir termasuk dalam masa berlaku.</small>
              </section>

              <div className="prm-form__active">
                <label className="prm-checkbox">
                  <input type="checkbox" role="switch" {...fieldProps('isActive')} checked={draft.isActive}
                    onChange={(event) => change({ isActive: event.target.checked }, 'isActive', 'endDate')} />
                  <span><strong>Aktifkan promosi</strong><small>Tampil saat periode berlaku dan syarat publik terpenuhi.</small></span>
                  <span className="prm-switch" aria-hidden="true" />
                </label>
                {errorText('isActive')}
              </div>
            </fieldset>
          </div>
          <footer className="prm-form-footer">
            <div role="status" className="prm-save-progress">{busy && 'Sedang menyimpan. Tunggu hingga selesai.'}</div>
            {errors.general && (
              <div className="prm-error" role="alert" data-testid="prm-form-error">
                <strong>{item ? 'Perubahan belum tersimpan' : 'Promosi belum tersimpan'}</strong>
                <span>{errors.general}</span>
                <span>Data masih ada di form. Pilih Coba lagi untuk menyimpan.</span>
              </div>
            )}
            <div className="prm-dialog__actions">
              <button type="button" className="prm-button" data-testid="prm-form-cancel" disabled={busy} onClick={dismiss}>Batal</button>
              <button type="submit" className="prm-button prm-button--primary" data-testid="prm-form-submit" disabled={busy}>
                {busy ? 'Menyimpan…' : errors.general ? 'Coba lagi' : item ? 'Simpan perubahan' : 'Buat promosi'}
              </button>
            </div>
          </footer>
        </form>
      </PromotionDialog>
      {confirmDiscard && (
        <PromotionDialog title="Buang perubahan?" testId="prm-discard-dialog" onDismiss={() => setConfirmDiscard(false)}>
          <p>Perubahan pada promosi ini belum disimpan dan akan hilang jika kamu menutup form.</p>
          <footer className="prm-dialog__actions">
            <button type="button" className="prm-button" data-testid="prm-discard-keep" onClick={() => setConfirmDiscard(false)}>Lanjut mengedit</button>
            <button type="button" className="prm-button prm-button--danger" data-testid="prm-discard-confirm" onClick={onClose}>Buang perubahan</button>
          </footer>
        </PromotionDialog>
      )}
    </>
  )
}

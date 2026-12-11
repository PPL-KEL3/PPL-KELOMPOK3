'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  AlertIcon,
  CloseIcon,
  PackagePlusIcon,
} from '@/components/ui/AuthIcons'
import { EditIcon } from '@/components/provider/services/ServiceIcons'
import type { AddOnMutationResult } from '@/hooks/useAddOns'
import {
  ADDON_DESCRIPTION_MAX,
  ADDON_NAME_MAX,
  type AddOnFormErrors,
  type AddOnFormInput,
  type AddOnItem,
} from '@/types/addon'

export type AddOnModalMode = 'create' | 'edit'

interface AddOnFormModalProps {
  open: boolean
  mode: AddOnModalMode
  serviceName: string
  initialAddOn?: AddOnItem | null
  submitting?: boolean
  onClose: () => void
  onSubmit: (
    input: AddOnFormInput
  ) => Promise<AddOnMutationResult> | AddOnMutationResult
}

const EMPTY_FORM: AddOnFormInput = {
  name: '',
  description: '',
  price: '',
  isActive: true,
}

function toForm(item: AddOnItem | null | undefined): AddOnFormInput {
  if (!item) return EMPTY_FORM
  return {
    name: item.name,
    description: item.description ?? '',
    price: String(item.price),
    isActive: item.isActive,
  }
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

export function AddOnFormModal({
  open,
  mode,
  serviceName,
  initialAddOn = null,
  submitting = false,
  onClose,
  onSubmit,
}: AddOnFormModalProps) {
  const titleId = useId()
  const descId = useId()
  const nameErrorId = useId()
  const priceErrorId = useId()
  const descriptionErrorId = useId()

  const nameInputRef = useRef<HTMLInputElement>(null)
  const priceInputRef = useRef<HTMLInputElement>(null)
  const descriptionInputRef = useRef<HTMLTextAreaElement>(null)

  const [form, setForm] = useState<AddOnFormInput>(EMPTY_FORM)
  const [errors, setErrors] = useState<AddOnFormErrors>({})
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const isEdit = mode === 'edit'
  const baseline = isEdit ? toForm(initialAddOn) : EMPTY_FORM
  const dirty =
    form.name !== baseline.name ||
    form.description !== baseline.description ||
    form.price !== baseline.price ||
    form.isActive !== baseline.isActive

  useEffect(() => {
    if (!open) return
    setForm(mode === 'edit' ? toForm(initialAddOn) : EMPTY_FORM)
    setErrors({})
    setConfirmDiscard(false)

    const timer = window.setTimeout(() => nameInputRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [open, mode, initialAddOn])

  function requestClose() {
    if (submitting) return
    if (dirty) {
      setConfirmDiscard(true)
      return
    }
    onClose()
  }

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || submitting) return
      event.preventDefault()
      if (confirmDiscard) {
        setConfirmDiscard(false)
      } else if (dirty) {
        setConfirmDiscard(true)
      } else {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, submitting, confirmDiscard, dirty, onClose])

  if (!open) return null

  function patch(
    next: Partial<AddOnFormInput>,
    field?: keyof AddOnFormErrors
  ) {
    setForm((current) => ({ ...current, ...next }))
    if (field && (errors[field] || errors.general)) {
      setErrors((current) => ({
        ...current,
        [field]: undefined,
        general: undefined,
      }))
    }
  }

  function focusFirstError(nextErrors: AddOnFormErrors) {
    if (nextErrors.name) {
      nameInputRef.current?.focus()
    } else if (nextErrors.price) {
      priceInputRef.current?.focus()
    } else if (nextErrors.description) {
      descriptionInputRef.current?.focus()
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const result = await onSubmit(form)
    if (!result.ok) {
      setErrors(result.errors)
      window.setTimeout(() => focusFirstError(result.errors), 0)
      return
    }
    onClose()
  }

  const submitLabel = submitting
    ? 'Menyimpan...'
    : isEdit
      ? 'Simpan Perubahan'
      : 'Simpan Add-on'

  const nameOverLimit = form.name.trim().length > ADDON_NAME_MAX
  const descOverLimit = form.description.trim().length > ADDON_DESCRIPTION_MAX
  const discardTargetName = (initialAddOn?.name ?? form.name).trim()

  return (
    <div
      className="ao-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <div
        className="ao-modal"
        data-testid="ao-form-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="ao-modal__header">
          <div className="ao-modal__title-group">
            <span className="ao-modal__icon" aria-hidden="true">
              {isEdit ? <EditIcon size={20} /> : <PackagePlusIcon size={20} />}
            </span>
            <div>
              <span className="dash-card__eyebrow">
                {isEdit ? 'Ubah Layanan Tambahan' : 'Layanan Tambahan Baru'}
              </span>
              <h2 id={titleId} className="ao-modal__title">
                {isEdit ? 'Edit Layanan Tambahan' : 'Tambah Layanan Tambahan'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="ao-modal__close"
            onClick={requestClose}
            disabled={submitting}
            aria-label="Tutup dialog form layanan tambahan"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <p id={descId} className="ao-modal__subtitle">
          {isEdit
            ? `Ubah informasi layanan tambahan "${initialAddOn?.name ?? ''}". Transaksi yang sudah dibuat tetap memakai harga lama.`
            : `Layanan tambahan akan ditambahkan ke jasa: ${serviceName}.`}
        </p>

        <form className="ao-form" onSubmit={handleSubmit} noValidate>
          {errors.general && (
            <div className="ao-alert" role="alert" data-testid="ao-form-alert">
              <AlertIcon size={16} />
              <span>{errors.general}</span>
            </div>
          )}

          <div className={`ao-field${errors.name ? ' ao-field--error' : ''}`}>
            <div className="ao-field__head">
              <label htmlFor="addon-name-input">
                Nama Layanan Tambahan <span className="ao-required">*</span>
              </label>
              <div className="ao-field__meta">
                {form.name.length > 80 && (
                  <span
                    className={`ao-count${nameOverLimit ? ' ao-count--error' : ''}`}
                  >
                    {form.name.trim().length}/{ADDON_NAME_MAX}
                  </span>
                )}
                <span className="ao-badge">Wajib</span>
              </div>
            </div>
            <input
              ref={nameInputRef}
              id="addon-name-input"
              type="text"
              className="ao-input"
              value={form.name}
              disabled={submitting}
              placeholder="Contoh: Lapisan Anti Jamur, Pembersihan Talang"
              onChange={(event) => patch({ name: event.target.value }, 'name')}
              aria-required="true"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? nameErrorId : undefined}
            />
            {errors.name && (
              <p
                id={nameErrorId}
                className="ao-field__error"
                data-testid="ao-field-error"
              >
                <AlertIcon size={14} />
                <span>{errors.name}</span>
              </p>
            )}
          </div>

          <div className="ao-form-row">
            <div className="ao-field">
              <div className="ao-field__head">
                <label htmlFor="addon-service-input">Jasa</label>
                <span className="ao-badge">Otomatis</span>
              </div>
              <input
                id="addon-service-input"
                type="text"
                className="ao-input"
                value={serviceName}
                disabled
                readOnly
              />
            </div>

            <div
              className={`ao-field${errors.price ? ' ao-field--error' : ''}`}
            >
              <div className="ao-field__head">
                <label htmlFor="addon-price-input">
                  Harga Tambahan (Rp) <span className="ao-required">*</span>
                </label>
                <span className="ao-badge">Wajib</span>
              </div>
              <div className="ao-money">
                <span className="ao-money__prefix" aria-hidden="true">
                  +Rp
                </span>
                <input
                  ref={priceInputRef}
                  id="addon-price-input"
                  type="text"
                  inputMode="numeric"
                  className="ao-input ao-input--money"
                  value={groupThousands(form.price)}
                  disabled={submitting}
                  maxLength={15}
                  placeholder="45.000"
                  onChange={(event) =>
                    patch(
                      { price: event.target.value.replace(/\D/g, '') },
                      'price'
                    )
                  }
                  aria-required="true"
                  aria-invalid={errors.price ? true : undefined}
                  aria-describedby={errors.price ? priceErrorId : undefined}
                />
              </div>
              {errors.price ? (
                <p
                  id={priceErrorId}
                  className="ao-field__error"
                  data-testid="ao-field-error"
                >
                  <AlertIcon size={14} />
                  <span>{errors.price}</span>
                </p>
              ) : (
                <span className="ao-field__hint">
                  Rp 1.000 &ndash; Rp 100.000.000
                </span>
              )}
            </div>
          </div>

          <div
            className={`ao-field${errors.description ? ' ao-field--error' : ''}`}
          >
            <div className="ao-field__head">
              <label htmlFor="addon-description-input">
                Deskripsi (opsional)
              </label>
              <span
                className={`ao-count${descOverLimit ? ' ao-count--error' : ''}`}
              >
                {form.description.trim().length}/{ADDON_DESCRIPTION_MAX}
              </span>
            </div>
            <textarea
              ref={descriptionInputRef}
              id="addon-description-input"
              className="ao-textarea"
              rows={4}
              value={form.description}
              disabled={submitting}
              placeholder="Jelaskan cakupan layanan tambahan ini secara singkat."
              onChange={(event) =>
                patch({ description: event.target.value }, 'description')
              }
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={
                errors.description ? descriptionErrorId : undefined
              }
            />
            {errors.description && (
              <p
                id={descriptionErrorId}
                className="ao-field__error"
                data-testid="ao-field-error"
              >
                <AlertIcon size={14} />
                <span>{errors.description}</span>
              </p>
            )}
          </div>

          <label className="ao-checkbox" htmlFor="addon-active-checkbox">
            <input
              id="addon-active-checkbox"
              type="checkbox"
              data-testid="ao-form-active"
              checked={form.isActive}
              disabled={submitting}
              onChange={(event) => patch({ isActive: event.target.checked })}
            />
            <div>
              <strong>Aktifkan add-on</strong>
              <span>
                Jika tidak dicentang, layanan tambahan disimpan sebagai Nonaktif
                dan tidak tampil ke pelanggan.
              </span>
            </div>
          </label>

          <div className="ao-modal__actions">
            <button
              type="button"
              className="ao-btn ao-btn--secondary"
              data-testid="ao-form-cancel"
              onClick={requestClose}
              disabled={submitting}
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="ao-form-submit"
              className="ao-btn ao-btn--primary"
              disabled={submitting}
            >
              {submitting && (
                <span className="auth-spinner" aria-hidden="true" />
              )}
              <span>{submitLabel}</span>
            </button>
          </div>
        </form>
      </div>

      {confirmDiscard && (
        <div className="ao-backdrop ao-backdrop--nested">
          <div
            className="ao-modal ao-modal--discard"
            data-testid="ao-discard-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={`${titleId}-discard`}
          >
            <h2 id={`${titleId}-discard`} className="ao-discard__title">
              <AlertIcon size={18} />
              <span>Buang perubahan?</span>
            </h2>
            <p>
              {discardTargetName
                ? `Perubahan pada layanan tambahan "${discardTargetName}" belum disimpan. Kalau ditutup sekarang, perubahan akan hilang.`
                : 'Perubahan pada layanan tambahan baru belum disimpan. Kalau ditutup sekarang, perubahan akan hilang.'}
            </p>
            <div className="ao-modal__actions ao-modal__actions--plain">
              <button
                type="button"
                className="ao-btn ao-btn--secondary ao-btn--sm"
                data-testid="ao-discard-keep"
                onClick={() => setConfirmDiscard(false)}
              >
                Lanjut mengedit
              </button>
              <button
                type="button"
                className="ao-btn ao-btn--danger ao-btn--sm"
                data-testid="ao-discard-confirm"
                onClick={() => {
                  setConfirmDiscard(false)
                  onClose()
                }}
              >
                Buang perubahan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

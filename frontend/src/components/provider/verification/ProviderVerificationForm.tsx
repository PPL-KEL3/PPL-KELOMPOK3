'use client'

import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import Link from 'next/link'
import { AlertIcon, InfoIcon, UploadIcon } from '@/components/ui/AuthIcons'
import { useToast } from '@/components/ui/ToastProvider'
import { ApiError, providerVerificationApi } from '@/lib/api'
import { isValidWhatsAppNumber } from '@/lib/whatsapp'
import type { VerificationFormErrors } from '@/types/provider-verification'

export interface VerificationFormInitialValues {
  businessName: string
  legalName: string
  idNumber: string
  whatsappNumber: string
  address: string
  notes: string
}

export interface ExistingVerificationDocument {
  path: string
  name: string
}

interface ProviderVerificationFormProps {
  initial: VerificationFormInitialValues
  existingIdentityDocument: ExistingVerificationDocument | null
  existingBusinessDocument: ExistingVerificationDocument | null
  hasProfile: boolean
  profileHref?: string
  onSuccess: () => void
}

const MAX_FILE_SIZE = 8 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf']

function fileSizeLabel(size: number): string {
  return `${(size / (1024 * 1024)).toFixed(2)} MB`
}

export function ProviderVerificationForm({
  initial,
  existingIdentityDocument,
  existingBusinessDocument,
  hasProfile,
  profileHref = '/provider/profile',
  onSuccess,
}: ProviderVerificationFormProps) {
  const toast = useToast()
  const [values, setValues] = useState(initial)
  const [identityFile, setIdentityFile] = useState<File | null>(null)
  const [businessFile, setBusinessFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<VerificationFormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [uploadStage, setUploadStage] = useState<string | null>(null)

  const identityLabel = useMemo(() => {
    if (identityFile) return `${identityFile.name} (${fileSizeLabel(identityFile.size)})`
    return existingIdentityDocument?.name ?? 'Belum ada dokumen'
  }, [existingIdentityDocument, identityFile])

  const businessLabel = useMemo(() => {
    if (businessFile) return `${businessFile.name} (${fileSizeLabel(businessFile.size)})`
    return existingBusinessDocument?.name ?? 'Belum ada dokumen'
  }, [businessFile, existingBusinessDocument])

  function update<K extends keyof VerificationFormInitialValues>(
    key: K,
    value: string
  ) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined, general: undefined }))
  }

  function selectFile(
    event: ChangeEvent<HTMLInputElement>,
    target: 'identity' | 'business'
  ) {
    const file = event.target.files?.[0] ?? null
    setErrors((current) => ({
      ...current,
      identityDocumentPath: undefined,
      businessDocumentPath: undefined,
      general: undefined,
    }))

    if (!file) {
      if (target === 'identity') setIdentityFile(null)
      else setBusinessFile(null)
      return
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      setErrors((current) => ({
        ...current,
        [target === 'identity'
          ? 'identityDocumentPath'
          : 'businessDocumentPath']: 'Format dokumen harus JPG, PNG, atau PDF.',
      }))
      event.target.value = ''
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setErrors((current) => ({
        ...current,
        [target === 'identity'
          ? 'identityDocumentPath'
          : 'businessDocumentPath']: 'Ukuran dokumen maksimal 8 MB.',
      }))
      event.target.value = ''
      return
    }

    if (target === 'identity') setIdentityFile(file)
    else setBusinessFile(file)
  }

  function validate(): boolean {
    const next: VerificationFormErrors = {}
    if (values.businessName.trim().length < 2) {
      next.businessName = 'Nama usaha minimal 2 karakter.'
    } else if (values.businessName.trim().length > 80) {
      next.businessName = 'Nama usaha maksimal 80 karakter.'
    }
    if (values.legalName.trim().length < 3) {
      next.legalName = 'Nama sesuai identitas minimal 3 karakter.'
    } else if (values.legalName.trim().length > 100) {
      next.legalName = 'Nama sesuai identitas maksimal 100 karakter.'
    }
    if (!/^[0-9]{16}$/.test(values.idNumber.replace(/\s+/g, ''))) {
      next.idNumber = 'NIK harus terdiri dari 16 digit angka.'
    }
    if (!isValidWhatsAppNumber(values.whatsappNumber)) {
      next.whatsappNumber =
        'Masukkan nomor WhatsApp Indonesia yang valid, contoh 081234567890.'
    }
    if (values.address.trim().length < 5) {
      next.address = 'Alamat lengkap minimal 5 karakter.'
    } else if (values.address.trim().length > 255) {
      next.address = 'Alamat lengkap maksimal 255 karakter.'
    }
    if (!identityFile && !existingIdentityDocument) {
      next.identityDocumentPath = 'Dokumen identitas wajib diunggah.'
    }
    if (values.notes.trim().length > 500) {
      next.notes = 'Catatan tambahan maksimal 500 karakter.'
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function uploadDocument(file: File, label: string) {
    setUploadStage(`Mengunggah ${label}...`)
    const upload = await providerVerificationApi.requestUploadUrl({
      fileName: file.name,
      contentType: file.type,
      size: file.size,
    })
    await providerVerificationApi.uploadFile(upload.uploadUrl, file)
    return { path: upload.storagePath, name: file.name }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || !hasProfile) return
    if (!validate()) return

    setSubmitting(true)
    setErrors({})
    try {
      const identity = identityFile
        ? await uploadDocument(identityFile, 'dokumen identitas')
        : existingIdentityDocument

      const business = businessFile
        ? await uploadDocument(businessFile, 'dokumen usaha')
        : existingBusinessDocument

      setUploadStage('Menyimpan pengajuan verifikasi...')
      const result = await providerVerificationApi.submit({
        businessName: values.businessName.trim(),
        legalName: values.legalName.trim(),
        idNumber: values.idNumber.replace(/\s+/g, ''),
        whatsappNumber: values.whatsappNumber.trim(),
        address: values.address.trim(),
        identityDocumentPath: identity?.path ?? '',
        identityDocumentName: identity?.name ?? '',
        businessDocumentPath: business?.path ?? null,
        businessDocumentName: business?.name ?? null,
        notes: values.notes.trim() || null,
      })

      toast.success(result.message)
      onSuccess()
    } catch (error) {
      if (error instanceof ApiError) {
        const fields = error.fields ?? {}
        setErrors({
          businessName: fields.businessName,
          legalName: fields.legalName,
          idNumber: fields.idNumber,
          whatsappNumber: fields.whatsappNumber,
          address: fields.address,
          identityDocumentPath: fields.identityDocumentPath,
          businessDocumentPath: fields.businessDocumentPath,
          identityDocumentName: fields.identityDocumentName,
          businessDocumentName: fields.businessDocumentName,
          notes: fields.notes,
          general: Object.keys(fields).length ? undefined : error.message,
        })
      } else {
        setErrors({
          general:
            'Pengajuan verifikasi gagal dikirim. Periksa koneksi lalu coba lagi.',
        })
      }
    } finally {
      setSubmitting(false)
      setUploadStage(null)
    }
  }

  return (
    <form className="pv-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      {!hasProfile && (
        <div className="pv-alert pv-alert--warning" role="status">
          <InfoIcon size={17} />
          <div>
            <strong>Lengkapi profil penyedia terlebih dahulu</strong>
            <p>
              Admin perlu melihat informasi usaha yang valid. Simpan profil
              penyedia, lalu kembali ke halaman ini untuk mengirim verifikasi.
            </p>
            <Link href={profileHref} className="pv-inline-link">
              Lengkapi Profil Penyedia
            </Link>
          </div>
        </div>
      )}

      {errors.general && (
        <div className="pv-alert pv-alert--error" role="alert">
          <AlertIcon size={17} />
          <span>{errors.general}</span>
        </div>
      )}

      <section className="pv-form__section" aria-labelledby="pv-data-title">
        <div className="pv-form__heading">
          <span className="pv-step">1</span>
          <div>
            <h2 id="pv-data-title">Data Penyedia</h2>
            <p>Data ini akan diperiksa admin dan disimpan pada riwayat pengajuan.</p>
          </div>
        </div>

        <div className="pv-grid">
          <Field
            label="Nama usaha"
            value={values.businessName}
            error={errors.businessName}
            onChange={(value) => update('businessName', value)}
            placeholder="Contoh: LOKA Servis AC"
            disabled={submitting}
          />
          <Field
            label="Nama sesuai identitas"
            value={values.legalName}
            error={errors.legalName}
            onChange={(value) => update('legalName', value)}
            placeholder="Sesuai KTP"
            disabled={submitting}
          />
          <Field
            label="NIK"
            value={values.idNumber}
            error={errors.idNumber}
            onChange={(value) => update('idNumber', value.replace(/[^0-9]/g, ''))}
            placeholder="16 digit NIK"
            inputMode="numeric"
            maxLength={16}
            disabled={submitting}
          />
          <Field
            label="Nomor WhatsApp"
            value={values.whatsappNumber}
            error={errors.whatsappNumber}
            onChange={(value) => update('whatsappNumber', value)}
            placeholder="081234567890"
            inputMode="tel"
            disabled={submitting}
          />
          <Field
            className="pv-field--wide"
            label="Alamat lengkap"
            value={values.address}
            error={errors.address}
            onChange={(value) => update('address', value)}
            placeholder="Jalan, nomor, kelurahan, kota"
            disabled={submitting}
          />
        </div>
      </section>

      <section className="pv-form__section" aria-labelledby="pv-document-title">
        <div className="pv-form__heading">
          <span className="pv-step">2</span>
          <div>
            <h2 id="pv-document-title">Dokumen Verifikasi</h2>
            <p>Format JPG, PNG, atau PDF. Ukuran maksimal 8 MB per dokumen.</p>
          </div>
        </div>

        <div className="pv-documents">
          <DocumentField
            id="pv-identity-document"
            label="Dokumen identitas (KTP)"
            required
            currentLabel={identityLabel}
            error={errors.identityDocumentPath}
            disabled={submitting}
            onChange={(event) => selectFile(event, 'identity')}
          />
          <DocumentField
            id="pv-business-document"
            label="Dokumen usaha (opsional)"
            currentLabel={businessLabel}
            error={errors.businessDocumentPath}
            disabled={submitting}
            onChange={(event) => selectFile(event, 'business')}
          />
        </div>

        <div className="pv-field pv-field--wide">
          <label htmlFor="pv-notes">Catatan tambahan (opsional)</label>
          <textarea
            id="pv-notes"
            value={values.notes}
            maxLength={500}
            rows={3}
            placeholder="Tambahkan informasi yang membantu admin memeriksa pengajuan."
            disabled={submitting}
            onChange={(event) => update('notes', event.target.value)}
          />
          <div className="pv-field__footer">
            {errors.notes ? <span className="pv-field__error">{errors.notes}</span> : <span />}
            <small>{values.notes.length}/500 karakter</small>
          </div>
        </div>
      </section>

      <div className="pv-form__footer">
        <p>
          Dengan mengirim pengajuan, kamu menyatakan data dan dokumen yang
          dilampirkan benar serta dapat dipertanggungjawabkan.
        </p>
        <button
          type="submit"
          className="pv-btn pv-btn--primary"
          disabled={submitting || !hasProfile}
        >
          {submitting ? uploadStage ?? 'Memproses...' : 'Kirim Pengajuan Verifikasi'}
        </button>
      </div>
    </form>
  )
}

interface FieldProps {
  label: string
  value: string
  error?: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  inputMode?: 'text' | 'numeric' | 'tel'
  maxLength?: number
}

function Field({
  label,
  value,
  error,
  onChange,
  placeholder,
  disabled,
  className = '',
  inputMode,
  maxLength,
}: FieldProps) {
  return (
    <div className={`pv-field ${className}`}>
      <label htmlFor={`pv-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
        {label}
      </label>
      <input
        id={`pv-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
        type="text"
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        maxLength={maxLength}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && <span className="pv-field__error">{error}</span>}
    </div>
  )
}

interface DocumentFieldProps {
  id: string
  label: string
  currentLabel: string
  required?: boolean
  error?: string
  disabled?: boolean
  onChange: (event: ChangeEvent<HTMLInputElement>) => void
}

function DocumentField({
  id,
  label,
  currentLabel,
  required = false,
  error,
  disabled,
  onChange,
}: DocumentFieldProps) {
  return (
    <div className={`pv-document${error ? ' pv-document--error' : ''}`}>
      <div className="pv-document__copy">
        <span>
          {label}
          {required && <b aria-hidden="true"> *</b>}
        </span>
        <small>{currentLabel}</small>
      </div>
      <label htmlFor={id} className="pv-document__button">
        <UploadIcon size={15} />
        <span>Pilih File</span>
      </label>
      <input
        id={id}
        type="file"
        className="pv-file-input"
        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
        disabled={disabled}
        onChange={onChange}
      />
      {error && <span className="pv-field__error pv-document__error">{error}</span>}
    </div>
  )
}

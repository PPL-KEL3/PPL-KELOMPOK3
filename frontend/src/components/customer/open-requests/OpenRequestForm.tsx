'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '@/lib/api'
import { formatRupiah } from '@/data/mock-services'
import { validateOpenRequest, type OpenRequestInput, type OpenRequestItem } from '@/types/open-request'

export function OpenRequestForm({ initial, integrationNotice, blockedReason, onSubmit, onClose }: {
  initial?: OpenRequestItem
  integrationNotice?: string
  blockedReason?: string
  onSubmit: (input: OpenRequestInput) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState(() => ({
    requirements: initial?.requirements ?? '',
    location: initial?.location ?? '',
    budget: initial ? String(initial.budget) : '',
  }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { headingRef.current?.focus() }, [])

  function change(name: keyof typeof draft, value: string) {
    setDraft((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '' }))
    setError(null)
  }
  const field = (name: string) => ({
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': [`request-hint-${name}`, errors[name] ? `request-error-${name}` : ''].filter(Boolean).join(' '),
  })
  const feedback = (name: string) => errors[name]
    ? <p id={`request-error-${name}`} className="booking-error" role="alert">{errors[name]}</p> : null

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || blockedReason) return
    const invalid = validateOpenRequest(draft)
    setErrors(invalid)
    setError(null)
    if (Object.keys(invalid).length) {
      formRef.current?.querySelector<HTMLElement>(`[name="${Object.keys(invalid)[0]}"]`)?.focus()
      return
    }
    lock.current = true
    setBusy(true)
    try {
      await onSubmit({ requirements: draft.requirements.trim(), location: draft.location.trim(), budget: Number(draft.budget) })
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Permintaan gagal disimpan. Isian Anda tetap tersedia.')
      if (reason instanceof ApiError) setErrors(reason.fields ?? {})
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return <section className="booking-card request-form-card" aria-labelledby="request-form-title">
    <h2 id="request-form-title" tabIndex={-1} ref={headingRef}>{initial ? 'Ubah Permintaan' : 'Buat Permintaan Terbuka'}</h2>
    <p>Semua field bertanda * wajib diisi. Permintaan bukan booking terkonfirmasi.</p>
    {integrationNotice && <p className="request-notice">{integrationNotice} Isian hanya berada di halaman ini dan hilang jika halaman ditutup.</p>}
    {blockedReason && <p className="booking-error" role="alert">{blockedReason}</p>}
    <form ref={formRef} className="request-form" noValidate onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy || Boolean(blockedReason)}>
        <legend className="request-sr-only">Informasi kebutuhan jasa</legend>
        <label htmlFor="request-requirements">Kebutuhan jasa *</label>
        <p id="request-hint-requirements" className="booking-helper">Jelaskan pekerjaan dan hasil yang dibutuhkan (maksimal 3000 karakter). Jangan sertakan password atau data sensitif.</p>
        <textarea id="request-requirements" name="requirements" rows={5} required {...field('requirements')}
          placeholder="Contoh: Membutuhkan perbaikan keran dapur yang bocor."
          value={draft.requirements} onChange={(e) => change('requirements', e.target.value)} />
        {feedback('requirements')}
        <label htmlFor="request-location">Lokasi / Area pengerjaan *</label>
        <p id="request-hint-location" className="booking-helper">Isi area dan kota, misalnya Coblong, Bandung (maksimal 255 karakter). Tidak perlu menulis alamat pribadi lengkap.</p>
        <input id="request-location" name="location" type="text" required {...field('location')}
          placeholder="Contoh: Coblong, Bandung" value={draft.location} onChange={(e) => change('location', e.target.value)} />
        {feedback('location')}
        <label htmlFor="request-budget">Anggaran (Rp) *</label>
        <p id="request-hint-budget" className="booking-helper">Masukkan nominal Rupiah bulat tanpa pemisah ribuan, misalnya 250000. Ini bukan pembayaran.</p>
        <input id="request-budget" name="budget" type="number" inputMode="numeric" min={0} step={1} required {...field('budget')}
          placeholder="250000" value={draft.budget} onChange={(e) => change('budget', e.target.value)} />
        {feedback('budget')}
        {draft.budget && !validateOpenRequest(draft).budget && <p className="booking-helper">Anggaran: {formatRupiah(Number(draft.budget))}</p>}
      </fieldset>
      {error && <div className="booking-error" role="alert">
        <p>{error}</p>
        {/* Unknown field names are still visible until the TPR-86 adapter maps them. */}
        {Object.entries(errors).filter(([name]) => !['requirements', 'location', 'budget'].includes(name))
          .map(([name, message]) => <p key={name}>{message}</p>)}
      </div>}
      <div className="request-actions">
        <button type="submit" className="booking-submit" disabled={busy || Boolean(blockedReason)}>{busy ? 'Menyimpan...' : 'Simpan Permintaan'}</button>
        <button type="button" className="booking-secondary" disabled={busy} onClick={onClose}>Batal</button>
      </div>
    </form>
  </section>
}

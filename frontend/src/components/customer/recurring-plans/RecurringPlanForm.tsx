'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, availabilityApi, packageApi } from '@/lib/api'
import { todayInputValue } from '@/lib/booking-utils'
import { formatRupiah } from '@/data/mock-services'
import type { ServiceItem } from '@/types/service'
import type { PackageItem } from '@/types/package'
import { PLAN_FREQUENCIES, type CreatePlanInput, type RecurringPlan } from '@/types/recurring-plan'

export const PLAN_CHANGE_NOTICE = 'Perubahan rencana ini berlaku untuk jadwal layanan mendatang. Booking yang sudah dikonfirmasi tidak otomatis berubah.'

export function RecurringPlanForm({ services, initial, onSubmit, onClose }: {
  services: ServiceItem[]
  initial?: RecurringPlan
  onSubmit: (input: CreatePlanInput) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState<CreatePlanInput>(() => initial ? {
    serviceId: initial.serviceId, packageId: initial.packageId, frequency: initial.frequency,
    startDate: initial.startDate, endDate: initial.endDate, workTime: initial.workTime,
  } : { serviceId: '', packageId: null, frequency: 'weekly', startDate: '', endDate: null, workTime: '' })
  const [packages, setPackages] = useState<PackageItem[]>([])
  const [packageState, setPackageState] = useState<'loading' | 'ready' | 'error'>('ready')
  const [retry, setRetry] = useState(0)
  const [availability, setAvailability] = useState('Pilih jasa dan tanggal untuk melihat ketersediaan awal.')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const service = services.find((item) => item.id === draft.serviceId)
  const field = (name: string) => ({
    'aria-invalid': Boolean(fieldErrors[name]),
    'aria-describedby': fieldErrors[name] ? `plan-error-${name}` : undefined,
  })
  const feedback = (name: string) => fieldErrors[name]
    ? <p id={`plan-error-${name}`} className="booking-error">{fieldErrors[name]}</p>
    : null

  useEffect(() => {
    if (initial || !draft.serviceId) return
    let cancelled = false
    setPackageState('loading')
    setPackages([])
    packageApi.listByService(draft.serviceId).then(({ packages: items }) => {
      if (!cancelled) { setPackages(items.filter((item) => item.isActive && item.serviceId === draft.serviceId)); setPackageState('ready') }
    }).catch(() => { if (!cancelled) setPackageState('error') })
    return () => { cancelled = true }
  }, [draft.serviceId, initial, retry])

  const providerId = initial?.providerId ?? service?.providerId
  useEffect(() => {
    if (!providerId || !draft.startDate) {
      setAvailability('Pilih jasa dan tanggal untuk melihat ketersediaan awal.')
      return
    }
    let cancelled = false
    setAvailability('Memuat ketersediaan penyedia...')
    availabilityApi.getPublic(providerId, draft.startDate, draft.startDate).then(({ availability: result }) => {
      if (cancelled) return
      const day = result.days[0]
      const slots = day?.slots.filter((slot) => slot.status === 'available') ?? []
      setAvailability(slots.length ? `Slot tersedia pada tanggal mulai: ${slots.map((slot) => slot.time).join(', ')}.` : 'Tidak ada slot tersedia pada tanggal mulai ini.')
    }).catch(() => { if (!cancelled) setAvailability('Ketersediaan gagal dimuat. Waktu di bawah hanya usulan, belum terkonfirmasi.') })
    return () => { cancelled = true }
  }, [providerId, draft.startDate, retry])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current) return
    if (!draft.serviceId || !draft.startDate || !draft.workTime) { setError('Lengkapi jasa, tanggal mulai, dan waktu layanan.'); return }
    if (!initial && (!service?.isActive || packageState !== 'ready')) { setError('Tunggu data jasa dan paket tersedia.'); return }
    if (draft.endDate && draft.endDate < draft.startDate) { setError('Tanggal akhir tidak boleh sebelum tanggal mulai.'); return }
    lock.current = true
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try { await onSubmit(draft); onClose() }
    catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Rencana gagal diproses. Silakan coba lagi.')
      if (reason instanceof ApiError) setFieldErrors(reason.fields ?? {})
    }
    finally { lock.current = false; setBusy(false) }
  }

  return (
    <section className="booking-card" aria-labelledby="plan-form-title">
      <h2 id="plan-form-title">{initial ? 'Edit Rencana Berulang' : 'Tambah Rencana Berulang'}</h2>
      <p className="booking-detail-note">Pengaturan rencana akan disimpan. Penyimpanan ini belum membuat booking otomatis.</p>
      {initial && <p className="booking-helper">{PLAN_CHANGE_NOTICE}</p>}
      <form onSubmit={submit} className="plan-form" onChange={() => { setError(null); setFieldErrors({}) }}>
        <fieldset disabled={busy}>
          {initial ? <><p><strong>{initial.serviceName}</strong> · {initial.providerName}<br />Paket: {initial.packageName ?? 'Tanpa paket'}</p>{feedback('serviceId')}{feedback('packageId')}</> : <>
            <label htmlFor="plan-service">Jasa</label>
            <select id="plan-service" {...field('serviceId')} className="booking-date-input" required value={draft.serviceId} onChange={(event) => {
              setDraft({ ...draft, serviceId: event.target.value, packageId: null })
              setPackages([])
              setPackageState(event.target.value ? 'loading' : 'ready')
            }}>
              <option value="">Pilih jasa</option>
              {services.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name} — {item.businessName || item.providerName || 'Penyedia jasa'}</option>)}
            </select>
            {feedback('serviceId')}
            {services.length === 0 && <p className="booking-helper">Belum ada jasa tersedia. Coba muat ulang daftar.</p>}
            {draft.serviceId && packageState === 'loading' && <p role="status">Memuat paket...</p>}
            {draft.serviceId && packageState === 'error' && <p className="booking-error" role="alert">Paket gagal dimuat. <button type="button" onClick={() => setRetry((value) => value + 1)}>Coba lagi</button></p>}
            {packageState === 'ready' && packages.length > 0 && <>
              <label htmlFor="plan-package">Paket layanan (opsional)</label>
              <select id="plan-package" {...field('packageId')} className="booking-date-input" value={draft.packageId ?? ''} onChange={(event) => setDraft({ ...draft, packageId: event.target.value || null })}>
                <option value="">Tanpa paket — {formatRupiah(service?.price ?? 0)}</option>
                {packages.map((item) => <option key={item.id} value={item.id}>{item.name} — {formatRupiah(item.price)}</option>)}
              </select>
            </>}
            {feedback('packageId')}
          </>}
          <label htmlFor="plan-frequency">Frekuensi layanan</label>
          <select id="plan-frequency" {...field('frequency')} className="booking-date-input" value={draft.frequency} onChange={(event) => setDraft({ ...draft, frequency: event.target.value as CreatePlanInput['frequency'] })}>
            {Object.entries(PLAN_FREQUENCIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {feedback('frequency')}
          <label htmlFor="plan-start">Tanggal mulai{initial ? ' jadwal mendatang' : ''}</label>
          <input id="plan-start" {...field('startDate')} className="booking-date-input" type="date" required min={initial ? undefined : todayInputValue()} value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} />
          {feedback('startDate')}
          <label htmlFor="plan-time">Usulan waktu layanan</label>
          <input id="plan-time" {...field('workTime')} className="booking-date-input" type="time" required value={draft.workTime} onChange={(event) => setDraft({ ...draft, workTime: event.target.value })} />
          {feedback('workTime')}
          <p className="booking-helper" role="status">{availability}</p>
          <p className="booking-helper">Untuk tanggal/jam awal yang baru, pilih jam mulai dari slot tersedia. Pemeriksaan ini bukan reservasi atau jaminan seluruh pengulangan. Batas tanggal lampau mengikuti hari UTC pada server.</p>
          <label htmlFor="plan-end">Tanggal akhir (opsional)</label>
          <input id="plan-end" {...field('endDate')} className="booking-date-input" type="date" min={draft.startDate || undefined} value={draft.endDate ?? ''} onChange={(event) => setDraft({ ...draft, endDate: event.target.value || null })} />
          {feedback('endDate')}
        </fieldset>
        {error && <p className="booking-error" role="alert">{error}</p>}
        <div className="plan-actions">
          <button type="submit" className="booking-submit plan-primary" disabled={busy || (!initial && (!services.length || packageState !== 'ready'))}>{busy ? 'Memproses...' : 'Simpan Rencana'}</button>
          <button type="button" className="booking-secondary" disabled={busy} onClick={onClose}>Batal</button>
        </div>
      </form>
    </section>
  )
}

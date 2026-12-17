'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertIcon, ArrowLeftIcon, CheckCircleIcon, ClockIcon, InfoIcon, PackageIcon } from '@/components/ui/AuthIcons'
import { ApiError, availabilityApi, bookingApi, packageApi, providerProfileApi, recurringPlanApi, serviceApi } from '@/lib/api'
import { formatBookingDate, todayInputValue } from '@/lib/booking-utils'
import type { DailyAvailability } from '@/types/availability'
import type { PackageItem } from '@/types/package'
import type { ProviderProfile } from '@/types/provider'
import type { ServiceItem } from '@/types/service'
import type { BookingDraft } from '@/types/booking'
import type { BookingRequirementsValue } from '@/types/booking-requirements'
import { BookingRequirementsForm } from './BookingRequirementsForm'
import { formatRupiah } from '@/data/mock-services'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; service: ServiceItem; provider: ProviderProfile; packages: PackageItem[] }
  | { status: 'error'; message: string }

type AvailabilityState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; day: DailyAvailability }
  | { status: 'error'; message: string }

function initials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
}

export function BookingFormClient({ serviceId, recurringPlanId }: { serviceId: string; recurringPlanId?: string }) {
  const router = useRouter()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [draft, setDraft] = useState<BookingDraft>({ serviceId, recurringPlanId, providerId: '', packageId: '', workDate: '', workTime: '' })
  const [planDates, setPlanDates] = useState<{ start: string; end: string | null } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [availability, setAvailability] = useState<AvailabilityState>({ status: 'idle' })
  const [availabilityNonce, setAvailabilityNonce] = useState(0)
  const [requirements, setRequirements] = useState<BookingRequirementsValue>({ notes: '', files: [] })

  useEffect(() => {
    let cancelled = false
    async function load() {
      setState({ status: 'loading' })
      try {
        const serviceResult = await serviceApi.getById(serviceId)
        const plan = recurringPlanId ? await recurringPlanApi.get(recurringPlanId) : null
        if (plan && (plan.status !== 'active' || plan.serviceId !== serviceId)) {
          throw new Error('Rencana tidak aktif atau tidak sesuai jasa.')
        }
        const [providerResult, packagesResult] = await Promise.all([
          providerProfileApi.getPublic(serviceResult.service.providerId),
          packageApi.listByService(serviceId).catch(() => ({ packages: [] })),
        ])
        if (!cancelled) {
          setPlanDates(plan ? { start: plan.startDate, end: plan.endDate } : null)
          setDraft({ serviceId, recurringPlanId, providerId: providerResult.provider.id,
            packageId: plan?.packageId ?? '', workDate: plan?.startDate ?? '', workTime: '' })
          setState({ status: 'ready', service: serviceResult.service, provider: providerResult.provider, packages: packagesResult.packages })
        }
      } catch (error) {
        if (cancelled) return
        setState({ status: 'error', message: error instanceof Error ? error.message : 'Jasa tidak dapat dimuat. Silakan coba lagi.' })
      }
    }
    if (serviceId) void load()
    else setState({ status: 'error', message: 'ID jasa tidak tersedia.' })
    return () => { cancelled = true }
  }, [serviceId, recurringPlanId])

  useEffect(() => {
    const providerId = state.status === 'ready' ? state.provider.id : ''
    if (!providerId || !draft.workDate) {
      setAvailability({ status: 'idle' })
      return
    }

    let cancelled = false
    setAvailability({ status: 'loading' })

    availabilityApi
      .getPublic(providerId, draft.workDate, draft.workDate)
      .then((result) => {
        if (cancelled) return
        const day = result.availability.days[0]
        if (!day) {
          setAvailability({
            status: 'error',
            message: 'Jadwal penyedia tidak tersedia untuk tanggal ini.',
          })
          return
        }
        setAvailability({ status: 'ready', day })
      })
      .catch((error) => {
        if (cancelled) return
        setAvailability({
          status: 'error',
          message:
            error instanceof ApiError
              ? error.message
              : 'Slot jadwal gagal dimuat. Silakan coba lagi.',
        })
      })

    return () => {
      cancelled = true
    }
  }, [availabilityNonce, draft.workDate, state])

  function changeDate(value: string) {
    setDraft((current) => ({ ...current, workDate: value, workTime: '' }))
    setSubmitError(null)
  }

  async function submit() {
    if (state.status !== 'ready' || submitting) return
    if (!draft.workDate || !draft.workTime) {
      setSubmitError('Pilih tanggal dan waktu pengerjaan terlebih dahulu.')
      return
    }
    if (planDates && (draft.workDate < planDates.start || (planDates.end && draft.workDate > planDates.end))) {
      setSubmitError('Tanggal booking harus berada dalam rentang tanggal rencana.')
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    try {
      const result = await bookingApi.create(draft)
      if (requirements.notes.trim() || requirements.files.length > 0) {
        const attachments: Array<{ fileName: string; storagePath: string; contentType: string; fileSize: number }> = []
        for (const file of requirements.files) {
          const upload = await bookingApi.requestRequirementsUploadUrl(result.booking.id, file)
          await bookingApi.uploadRequirementFile(upload.uploadUrl, file)
          attachments.push({ fileName: file.name, storagePath: upload.storagePath, contentType: file.type, fileSize: file.size })
        }
        await bookingApi.createRequirements(result.booking.id, { notes: requirements.notes, attachments })
      }
      router.push(`/customer/booking/${result.booking.id}`)
    } catch (error) {
      if (error instanceof ApiError && error.code === 'BOOKING_SLOT_UNAVAILABLE') {
        setDraft((current) => ({ ...current, workTime: '' }))
        setAvailabilityNonce((current) => current + 1)
        setSubmitError(`${error.message} Slot terbaru sudah dimuat ulang.`)
      } else {
        setSubmitError(error instanceof ApiError ? error.message : 'Booking atau detail kebutuhan gagal disimpan. Silakan coba lagi.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (state.status === 'loading') return <BookingState title="Memuat informasi jasa..." text="Mohon tunggu sebentar." loading />
  if (state.status === 'error') return <BookingState title="Booking tidak dapat dibuat" text={state.message} />

  const { service, provider, packages } = state
  const selectedPackage = packages.find((item) => item.id === draft.packageId) ?? null
  const selectedPrice = selectedPackage?.price ?? service.price
  const availabilityDay = availability.status === 'ready' ? availability.day : null
  const slots = availabilityDay?.slots ?? []
  const dateError = availabilityDay && draft.workDate && !availabilityDay.isOpen
    ? availabilityDay.isDayOff
      ? 'Penyedia mengambil waktu libur pada tanggal tersebut. Pilih tanggal lain.'
      : 'Penyedia tidak beroperasi pada tanggal tersebut. Pilih tanggal lain.'
    : null
  const availabilityError = availability.status === 'error' ? availability.message : null
  const selectedSlot = slots.find((slot) => slot.time === draft.workTime)
  const canSubmit = Boolean(
    draft.workDate &&
      draft.workTime &&
      availability.status === 'ready' &&
      selectedSlot?.status === 'available' &&
      !dateError &&
      !submitting
  )

  return (
    <main className="booking-page">
      <div className="booking-page__inner">
        <Link href={`/providers/${provider.id}`} className="booking-back"><ArrowLeftIcon size={16} /> Kembali ke profil penyedia</Link>
        <header className="booking-page__hero"><span className="booking-eyebrow">Pemesanan Jasa</span><h1>Buat Pemesanan Jasa</h1><p>Lengkapi informasi pemesanan dan pilih jadwal yang sesuai dengan ketersediaan penyedia jasa.</p></header>
        {recurringPlanId && <p className="booking-detail-note" data-recurring-plan-id={recurringPlanId}>Dari rencana berulang #{recurringPlanId}. Pilih slot tersedia dan konfirmasi booking ini. Tidak ada booking otomatis.</p>}

        <div className="booking-layout">
          <div className="booking-main-column">
            <section className="booking-card" aria-labelledby="booking-service-title">
              <div className="booking-card__heading"><span className="booking-icon"><PackageIcon size={19} /></span><div><span className="booking-eyebrow">Jasa yang dipilih</span><h2 id="booking-service-title">Ringkasan Jasa</h2></div></div>
              <div className="booking-service-summary"><span className="booking-service-summary__avatar">{initials(provider.businessName) || 'LK'}</span><div><strong>{service.name}</strong><span>{service.categoryName} · {provider.businessName}</span><small>{service.description}</small></div><b>{formatRupiah(selectedPrice)}</b></div>
            </section>

            <section className="booking-card" aria-labelledby="booking-schedule-title">
              <div className="booking-card__heading"><span className="booking-icon"><ClockIcon size={19} /></span><div><span className="booking-eyebrow">Jadwal pengerjaan</span><h2 id="booking-schedule-title">Pilih Tanggal Pengerjaan</h2></div></div>
              <label className="booking-label" htmlFor="booking-date">Tanggal pengerjaan</label>
              <input id="booking-date" className="booking-date-input" type="date" min={planDates && planDates.start > todayInputValue() ? planDates.start : todayInputValue()} max={planDates?.end ?? undefined} value={draft.workDate} onChange={(event) => changeDate(event.target.value)} />
              {dateError && <p className="booking-error" role="alert"><AlertIcon size={15} />{dateError}</p>}
              <p className="booking-helper">Slot yang tampil adalah ketersediaan terbaru dari penyedia. Slot yang sudah terisi atau ditutup tidak dapat dipilih.</p>
              <h3 className="booking-subheading">Pilih Waktu Pengerjaan</h3>
              {availability.status === 'loading' && <div className="booking-empty" role="status"><span className="auth-spinner" aria-hidden="true" /><span>Memuat slot tersedia...</span></div>}
              {availabilityError && (
                <div className="booking-error booking-error--stacked" role="alert">
                  <AlertIcon size={15} />
                  <span>{availabilityError}</span>
                  <button type="button" className="booking-slot-retry" onClick={() => setAvailabilityNonce((current) => current + 1)}>Coba lagi</button>
                </div>
              )}
              {draft.workDate && availability.status === 'ready' && slots.length === 0 && !dateError && <div className="booking-empty"><InfoIcon size={17} /><span>Tidak ada slot waktu pada tanggal ini.</span></div>}
              {slots.length > 0 && (
                <div className="booking-slots" role="radiogroup" aria-label="Slot waktu pengerjaan">
                  {slots.map((slot) => {
                    const selected = draft.workTime === slot.time
                    const unavailable = slot.status !== 'available'
                    return (
                      <button
                        type="button"
                        key={slot.time}
                        className={`booking-slot booking-slot--${slot.status}${selected ? ' is-selected' : ''}`}
                        aria-pressed={selected}
                        disabled={unavailable}
                        title={slot.status === 'booked' ? 'Slot sudah dipesan customer lain' : slot.status === 'closed' ? 'Slot ditutup oleh penyedia' : undefined}
                        onClick={() => { setDraft((current) => ({ ...current, workTime: slot.time })); setSubmitError(null) }}
                      >
                        <span>{slot.time}</span>
                        {slot.status === 'booked' && <small>Terisi</small>}
                        {slot.status === 'closed' && <small>Ditutup</small>}
                        {slot.isCustom && slot.status === 'available' && <small>Slot tambahan</small>}
                      </button>
                    )
                  })}
                </div>
              )}
            </section>

            {recurringPlanId ? <p className="booking-helper">Paket mengikuti rencana: {selectedPackage?.name ?? 'Tanpa paket'}</p> : packages.length > 0 && <section className="booking-card" aria-labelledby="booking-package-title"><div className="booking-card__heading"><span className="booking-icon"><PackageIcon size={19} /></span><div><span className="booking-eyebrow">Pilihan tambahan</span><h2 id="booking-package-title">Pilih Paket</h2></div></div><div className="booking-packages">{packages.map((item) => <button type="button" key={item.id} className={`booking-package${draft.packageId === item.id ? ' is-selected' : ''}`} onClick={() => setDraft((current) => ({ ...current, packageId: item.id }))}><span><strong>{item.name}</strong><small>{item.description || 'Paket layanan dari penyedia jasa.'}</small></span><b>{formatRupiah(item.price)}</b></button>)}</div></section>}
            <BookingRequirementsForm value={requirements} onChange={setRequirements} />
          </div>

          <aside className="booking-summary" aria-labelledby="booking-summary-title"><div className="booking-summary__top"><span className="booking-eyebrow">Periksa kembali</span><h2 id="booking-summary-title">Ringkasan Pemesanan</h2></div><dl><div><dt>Jasa</dt><dd>{service.name}</dd></div><div><dt>Penyedia</dt><dd>{provider.businessName}</dd></div><div><dt>Tanggal</dt><dd>{formatBookingDate(draft.workDate)}</dd></div><div><dt>Waktu</dt><dd>{draft.workTime || 'Belum dipilih'}</dd></div><div><dt>Harga</dt><dd>{formatRupiah(selectedPrice)}</dd></div></dl>{submitError && <p className="booking-error" role="alert"><AlertIcon size={15} />{submitError}</p>}<button type="button" className="booking-submit" disabled={!canSubmit} onClick={() => void submit()}>{submitting ? 'Memproses...' : 'Konfirmasi Booking'}</button><p className="booking-summary__note"><InfoIcon size={14} />Konfirmasi belum dikirim ke penyedia sampai proses penyimpanan berhasil.</p></aside>
        </div>
      </div>
    </main>
  )
}

function BookingState({ title, text, loading = false }: { title: string; text: string; loading?: boolean }) {
  return <main className="booking-page"><div className="booking-state" role={loading ? 'status' : 'alert'}>{loading && <span className="auth-spinner auth-spinner--large" aria-hidden="true" />}<h1>{title}</h1><p>{text}</p><Link href="/customer/dashboard" className="booking-secondary">Kembali ke dashboard</Link></div></main>
}

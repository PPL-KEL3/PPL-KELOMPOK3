'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { useAuth } from '@/components/auth/AuthProvider'
import { useToast } from '@/components/ui/ToastProvider'
import {
  AlertIcon,
  ArrowRightIcon,
  BriefcaseIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  InfoIcon,
  RefreshIcon,
  ShieldIcon,
  SparkIcon,
} from '@/components/ui/AuthIcons'
import {
  ApiError,
  availabilityApi,
  bookingApi,
  providerProfileApi,
  serviceApi,
} from '@/lib/api'
import { formatBookingDate, todayInputValue } from '@/lib/booking-utils'
import type { BookingDetailData } from '@/types/booking'
import type { ProviderAvailabilityRange } from '@/types/availability'
import type { ProviderProfile } from '@/types/provider'
import type { ServiceItem } from '@/types/service'

interface DashboardData {
  bookings: BookingDetailData[]
  profile: ProviderProfile | null
  services: ServiceItem[]
  availability: ProviderAvailabilityRange | null
  availabilityError: string | null
}

const STATUS_LABELS: Record<string, string> = {
  pending_provider_confirmation: 'Menunggu konfirmasi',
  accepted: 'Diterima',
  cancelled: 'Dibatalkan',
}

function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

function addDaysInput(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00`)
  date.setDate(date.getDate() + days)
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

function shortDate(value: string): { day: string; month: string; weekday: string } {
  const date = new Date(`${value}T00:00:00`)
  return {
    day: date.toLocaleDateString('id-ID', { day: 'numeric' }),
    month: date.toLocaleDateString('id-ID', { month: 'short' }),
    weekday: date.toLocaleDateString('id-ID', { weekday: 'short' }),
  }
}

function sortBookings(first: BookingDetailData, second: BookingDetailData) {
  const firstKey = `${first.workDate}T${first.workTime}`
  const secondKey = `${second.workDate}T${second.workTime}`
  return firstKey.localeCompare(secondKey)
}

function statusClass(status: string): string {
  return `pd-status pd-status--${status}`
}

export function ProviderDashboardClient() {
  const { user } = useAuth()
  const toast = useToast()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionId, setActionId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const today = todayInputValue()
    const to = addDaysInput(today, 13)

    const [bookingsResult, profileResult, servicesResult, availabilityResult] =
      await Promise.allSettled([
        bookingApi.listIncoming(),
        providerProfileApi.getMine(),
        serviceApi.listMine(),
        availabilityApi.getMine(today, to),
      ])

    if (bookingsResult.status === 'rejected') {
      setError(
        bookingsResult.reason instanceof ApiError
          ? bookingsResult.reason.message
          : 'Ringkasan pesanan gagal dimuat. Silakan coba lagi.'
      )
      setLoading(false)
      return
    }

    setData({
      bookings: bookingsResult.value.bookings,
      profile:
        profileResult.status === 'fulfilled' ? profileResult.value.profile : null,
      services:
        servicesResult.status === 'fulfilled' ? servicesResult.value.services : [],
      availability:
        availabilityResult.status === 'fulfilled'
          ? availabilityResult.value.availability
          : null,
      availabilityError:
        availabilityResult.status === 'rejected'
          ? availabilityResult.reason instanceof ApiError
            ? availabilityResult.reason.message
            : 'Ringkasan ketersediaan belum dapat dimuat.'
          : null,
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const summary = useMemo(() => {
    const bookings = data?.bookings ?? []
    const today = todayInputValue()
    const currentMonth = today.slice(0, 7)
    const pending = bookings
      .filter((booking) => booking.status === 'pending_provider_confirmation')
      .sort(
        (first, second) =>
          new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime()
      )
    const accepted = bookings.filter((booking) => booking.status === 'accepted')
    const upcoming = accepted
      .filter((booking) => booking.workDate >= today)
      .sort(sortBookings)
    const todayJobs = upcoming.filter((booking) => booking.workDate === today)
    const acceptedThisMonth = accepted.filter(
      (booking) => booking.workDate.slice(0, 7) === currentMonth
    )
    const cancelledThisMonth = bookings.filter(
      (booking) =>
        booking.status === 'cancelled' &&
        booking.workDate.slice(0, 7) === currentMonth
    )
    const valuesAccepted = accepted.reduce(
      (total, booking) => total + booking.price,
      0
    )
    const valueThisMonth = acceptedThisMonth.reduce(
      (total, booking) => total + booking.price,
      0
    )
    const averageValue = accepted.length > 0 ? valuesAccepted / accepted.length : 0
    const uniqueCustomers = new Set(accepted.map((booking) => booking.customerId)).size
    const acceptanceRate =
      accepted.length + cancelledThisMonth.length > 0
        ? (accepted.length / (accepted.length + cancelledThisMonth.length)) * 100
        : null

    const weekDays = Array.from({ length: 7 }, (_, index) => {
      const date = addDaysInput(today, index)
      const dayBookings = accepted.filter((booking) => booking.workDate === date)
      return {
        date,
        count: dayBookings.length,
        value: dayBookings.reduce((total, booking) => total + booking.price, 0),
      }
    })
    const maxWeekCount = Math.max(1, ...weekDays.map((day) => day.count))

    return {
      pending,
      accepted,
      upcoming,
      todayJobs,
      acceptedThisMonth,
      cancelledThisMonth,
      valuesAccepted,
      valueThisMonth,
      averageValue,
      uniqueCustomers,
      acceptanceRate,
      weekDays,
      maxWeekCount,
      recent: [...bookings]
        .sort(
          (first, second) =>
            new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime()
        )
        .slice(0, 6),
      today,
      currentMonth,
    }
  }, [data])

  async function handleAction(
    booking: BookingDetailData,
    action: 'accept' | 'reject'
  ) {
    if (actionId) return
    if (action === 'reject' && !window.confirm('Tolak pesanan dari customer ini?')) {
      return
    }

    setActionId(booking.id)
    try {
      const result =
        action === 'accept'
          ? await bookingApi.accept(booking.id)
          : await bookingApi.reject(booking.id)
      setData((current) =>
        current
          ? {
              ...current,
              bookings: current.bookings.map((item) =>
                item.id === booking.id ? result.booking : item
              ),
            }
          : current
      )
      toast.success(
        action === 'accept'
          ? 'Pesanan diterima dan masuk ke agenda kerja kamu.'
          : 'Pesanan ditolak. Slot jadwal dibuka kembali untuk pelanggan lain.'
      )
    } catch (reason) {
      toast.error(
        reason instanceof ApiError
          ? reason.message
          : 'Status pesanan gagal diperbarui. Silakan coba lagi.'
      )
    } finally {
      setActionId(null)
    }
  }

  const firstName = user?.fullName.split(' ').filter(Boolean)[0] ?? 'Penyedia'
  const isVerified = user?.providerVerificationStatus === 'verified'
  const availabilityDays = data?.availability?.days ?? []
  const availableSlots = availabilityDays.reduce(
    (total, day) => total + (day.isOpen && !day.isDayOff ? day.availableCount : 0),
    0
  )
  const openDays = availabilityDays.filter((day) => day.isOpen && !day.isDayOff).length
  const activeServices = (data?.services ?? []).filter((service) => service.isActive)

  const title = loading
    ? 'Menyiapkan ringkasan kerja kamu.'
    : `Halo, ${firstName}. Ini ringkasan kerja kamu.`

  return (
    <DashboardShell
      eyebrow="Dashboard Penyedia Jasa"
      title={title}
      description="Pantau pesanan yang perlu ditindaklanjuti, agenda terdekat, nilai pesanan, dan kesiapan operasional layananmu."
    >
      <div className="pd-workspace">
        {loading && (
          <section className="pd-state" role="status" aria-live="polite">
            <span className="auth-spinner auth-spinner--large" aria-hidden="true" />
            <div>
              <h2>Memuat dashboard penyedia...</h2>
              <p>Menyiapkan pesanan, jadwal, dan ringkasan performa kamu.</p>
            </div>
          </section>
        )}

        {!loading && error && (
          <section className="pd-state pd-state--error" role="alert">
            <AlertIcon size={28} />
            <div>
              <h2>Dashboard belum dapat dimuat</h2>
              <p>{error}</p>
              <button type="button" className="pd-btn pd-btn--secondary" onClick={() => void load()}>
                <RefreshIcon size={16} />
                <span>Coba Lagi</span>
              </button>
            </div>
          </section>
        )}

        {!loading && !error && data && (
          <>
            <div className="pd-toolbar">
              <div className="pd-toolbar__date">
                <CalendarIcon size={16} />
                <span>
                  {new Date().toLocaleDateString('id-ID', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <button type="button" className="pd-btn pd-btn--ghost" onClick={() => void load()}>
                <RefreshIcon size={15} />
                <span>Perbarui Data</span>
              </button>
            </div>

            <div className="pd-alerts">
              {!isVerified && (
                <Link href="/provider/verification" className="pd-alert pd-alert--warning">
                  <AlertIcon size={17} />
                  <span>
                    Akun kamu belum terverifikasi. Kamu tetap dapat mengelola
                    layanan, paket, portofolio, dan jadwal, tetapi semuanya belum
                    tampil kepada pelanggan sampai admin menyetujui verifikasi.
                  </span>
                  <ArrowRightIcon size={14} />
                </Link>
              )}
              {isVerified && data.profile && !data.profile.isPublic && (
                <Link href="/provider/profile" className="pd-alert pd-alert--warning">
                  <AlertIcon size={17} />
                  <span>
                    Profil penyedia belum dipublikasikan. Pelanggan belum dapat
                    menemukan layananmu.
                  </span>
                  <ArrowRightIcon size={14} />
                </Link>
              )}
              {activeServices.length === 0 && (
                <Link href="/provider/dashboard/services" className="pd-alert pd-alert--warning">
                  <BriefcaseIcon size={17} />
                  <span>
                    Belum ada layanan aktif. Tambahkan layanan agar pelanggan bisa
                    memesan.
                  </span>
                  <ArrowRightIcon size={14} />
                </Link>
              )}
              {data.availabilityError && (
                <div className="pd-alert pd-alert--info">
                  <InfoIcon size={17} />
                  <span>
                    Ringkasan ketersediaan belum dapat dimuat. Pastikan migrasi
                    fitur jadwal sudah dijalankan di Supabase.
                  </span>
                </div>
              )}
            </div>

            <section className="pd-kpis" aria-label="Ringkasan utama">
              <KpiCard
                icon={<ClockIcon size={19} />}
                eyebrow="Perlu tindakan"
                value={String(summary.pending.length)}
                label="pesanan menunggu konfirmasi"
                href="/provider/dashboard/bookings"
                tone="warning"
              />
              <KpiCard
                icon={<CalendarIcon size={19} />}
                eyebrow="Agenda hari ini"
                value={String(summary.todayJobs.length)}
                label={`pesanan · ${summary.upcoming.length} jadwal mendatang`}
                href="/provider/dashboard/schedule"
                tone="info"
              />
              <KpiCard
                icon={<SparkIcon size={19} />}
                eyebrow="Nilai pesanan bulan ini"
                value={formatRupiah(summary.valueThisMonth)}
                label={`dari ${summary.acceptedThisMonth.length} pesanan diterima`}
                href="/provider/dashboard/bookings"
                tone="success"
              />
              <KpiCard
                icon={<CheckCircleIcon size={19} />}
                eyebrow="Pesanan diterima"
                value={String(summary.accepted.length)}
                label="total sepanjang waktu"
                href="/provider/dashboard/bookings"
                tone="neutral"
              />
            </section>

            <div className="pd-primary-grid">
              <section className="pd-card pd-agenda" aria-labelledby="pd-agenda-title">
                <div className="pd-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Agenda kerja</span>
                    <h2 id="pd-agenda-title">Jadwal terdekat</h2>
                    <p>Pesanan yang sudah kamu terima dan akan dikerjakan.</p>
                  </div>
                  <Link href="/provider/dashboard/bookings" className="pd-link">
                    Semua pesanan
                    <ArrowRightIcon size={13} />
                  </Link>
                </div>

                {summary.upcoming.length === 0 ? (
                  <div className="pd-empty">
                    <CalendarIcon size={26} />
                    <h3>Belum ada jadwal mendatang</h3>
                    <p>Pesanan yang kamu terima akan muncul di sini.</p>
                    <Link href="/provider/dashboard/services" className="pd-btn pd-btn--secondary">
                      Kelola Layanan
                    </Link>
                  </div>
                ) : (
                  <div className="pd-agenda__list">
                    {summary.upcoming.slice(0, 5).map((booking) => {
                      const date = shortDate(booking.workDate)
                      const isToday = booking.workDate === summary.today
                      return (
                        <article className={`pd-agenda__item${isToday ? ' pd-agenda__item--today' : ''}`} key={booking.id}>
                          <span className="pd-date-badge">
                            <small>{date.weekday}</small>
                            <strong>{date.day}</strong>
                            <small>{date.month}</small>
                          </span>
                          <div className="pd-agenda__copy">
                            <div>
                              <strong>{booking.serviceName}</strong>
                              {isToday && <span className="pd-today">Hari ini</span>}
                            </div>
                            <span>{booking.customerName ?? 'Customer LOKA'} · {booking.workTime}</span>
                            <small>{booking.packageName ?? 'Harga dasar jasa'} · {formatRupiah(booking.price)}</small>
                          </div>
                          <span className={statusClass(booking.status)}>
                            {STATUS_LABELS[booking.status] ?? booking.status}
                          </span>
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>

              <section className="pd-card pd-actions" aria-labelledby="pd-actions-title">
                <div className="pd-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Butuh keputusan</span>
                    <h2 id="pd-actions-title">Perlu konfirmasi</h2>
                    <p>Terima atau tolak pesanan agar customer mendapat kepastian.</p>
                  </div>
                  <span className="pd-count">{summary.pending.length}</span>
                </div>

                {summary.pending.length === 0 ? (
                  <div className="pd-empty pd-empty--compact">
                    <CheckCircleIcon size={26} />
                    <h3>Tidak ada pesanan tertunda</h3>
                    <p>Semua pesanan sudah kamu tindak lanjuti.</p>
                  </div>
                ) : (
                  <div className="pd-actions__list">
                    {summary.pending.slice(0, 5).map((booking) => (
                      <article className="pd-action-item" key={booking.id}>
                        <div className="pd-action-item__top">
                          <strong>{booking.serviceName}</strong>
                          <span>{formatRupiah(booking.price)}</span>
                        </div>
                        <p>
                          {booking.customerName ?? 'Customer LOKA'} ·{' '}
                          {formatBookingDate(booking.workDate)} · {booking.workTime}
                        </p>
                        <div className="pd-action-item__buttons">
                          <button
                            type="button"
                            className="pd-mini-btn pd-mini-btn--accept"
                            disabled={actionId !== null}
                            onClick={() => void handleAction(booking, 'accept')}
                          >
                            {actionId === booking.id ? 'Memproses...' : 'Terima'}
                          </button>
                          <button
                            type="button"
                            className="pd-mini-btn pd-mini-btn--reject"
                            disabled={actionId !== null}
                            onClick={() => void handleAction(booking, 'reject')}
                          >
                            Tolak
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="pd-secondary-grid">
              <section className="pd-card pd-week" aria-labelledby="pd-week-title">
                <div className="pd-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Beban kerja</span>
                    <h2 id="pd-week-title">7 hari ke depan</h2>
                    <p>Jumlah pesanan diterima per hari.</p>
                  </div>
                  <span className="pd-count">{formatRupiah(summary.weekDays.reduce((total, day) => total + day.value, 0))}</span>
                </div>

                <div className="pd-week__chart" role="img" aria-label="Grafik pesanan tujuh hari ke depan">
                  {summary.weekDays.map((day) => {
                    const date = shortDate(day.date)
                    const height = day.count === 0 ? 4 : Math.max(16, Math.round((day.count / summary.maxWeekCount) * 100))
                    return (
                      <div className="pd-week__column" key={day.date}>
                        <div className="pd-week__bar-wrap">
                          <span className="pd-week__value">{day.count}</span>
                          <span className="pd-week__bar" style={{ height: `${height}%` }} />
                        </div>
                        <strong>{date.weekday}</strong>
                        <small>{date.day}</small>
                      </div>
                    )
                  })}
                </div>
              </section>

              <section className="pd-card pd-performance" aria-labelledby="pd-performance-title">
                <div className="pd-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Performa</span>
                    <h2 id="pd-performance-title">Ringkasan usaha</h2>
                  </div>
                </div>
                <dl className="pd-metric-list">
                  <div>
                    <dt>Total nilai pesanan diterima</dt>
                    <dd>{formatRupiah(summary.valuesAccepted)}</dd>
                  </div>
                  <div>
                    <dt>Rata-rata nilai pesanan</dt>
                    <dd>{formatRupiah(summary.averageValue)}</dd>
                  </div>
                  <div>
                    <dt>Customer unik</dt>
                    <dd>{summary.uniqueCustomers}</dd>
                  </div>
                  <div>
                    <dt>Tingkat penerimaan</dt>
                    <dd>{summary.acceptanceRate === null ? '—' : `${Math.round(summary.acceptanceRate)}%`}</dd>
                  </div>
                  <div>
                    <dt>Dibatalkan bulan ini</dt>
                    <dd>{summary.cancelledThisMonth.length}</dd>
                  </div>
                </dl>
              </section>

              <section className="pd-card pd-operational" aria-labelledby="pd-operational-title">
                <div className="pd-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Operasional</span>
                    <h2 id="pd-operational-title">Kesiapan layanan</h2>
                  </div>
                </div>

                <div className="pd-ops-list">
                  <Link href="/provider/profile" className="pd-ops-item">
                    <span className="pd-ops-item__icon"><ShieldIcon size={16} /></span>
                    <span><strong>Profil penyedia</strong><small>{data.profile?.isPublic ? 'Publik dan dapat ditemukan' : 'Belum dipublikasikan'}</small></span>
                    <ArrowRightIcon size={14} />
                  </Link>
                  <Link href="/provider/dashboard/services" className="pd-ops-item">
                    <span className="pd-ops-item__icon"><BriefcaseIcon size={16} /></span>
                    <span><strong>Layanan aktif</strong><small>{activeServices.length} dari {data.services.length} layanan</small></span>
                    <ArrowRightIcon size={14} />
                  </Link>
                  <Link href="/provider/dashboard/schedule" className="pd-ops-item">
                    <span className="pd-ops-item__icon"><CalendarIcon size={16} /></span>
                    <span><strong>Jadwal 14 hari</strong><small>{data.availabilityError ? 'Belum dapat dimuat' : `${openDays} hari buka · ${availableSlots} slot tersedia`}</small></span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </div>
              </section>
            </div>

            <section className="pd-card pd-recent" aria-labelledby="pd-recent-title">
              <div className="pd-card__header">
                <div>
                  <span className="dash-card__eyebrow">Aktivitas</span>
                  <h2 id="pd-recent-title">Pesanan terbaru</h2>
                  <p>Enam pesanan terakhir yang masuk ke layananmu.</p>
                </div>
                <Link href="/provider/dashboard/bookings" className="pd-link">
                  Lihat semua
                  <ArrowRightIcon size={13} />
                </Link>
              </div>

              {summary.recent.length === 0 ? (
                <div className="pd-empty">
                  <ClockIcon size={26} />
                  <h3>Belum ada pesanan masuk</h3>
                  <p>
                    Setelah layananmu tampil dan dipesan customer, aktivitas akan
                    muncul di sini.
                  </p>
                </div>
              ) : (
                <div className="pd-recent__list">
                  {summary.recent.map((booking) => (
                    <div className="pd-recent__row" key={booking.id}>
                      <div className="pd-recent__main">
                        <strong>{booking.serviceName}</strong>
                        <span>{booking.customerName ?? 'Customer LOKA'} · {formatBookingDate(booking.workDate)} · {booking.workTime}</span>
                      </div>
                      <span className="pd-recent__price">{formatRupiah(booking.price)}</span>
                      <span className={statusClass(booking.status)}>
                        {STATUS_LABELS[booking.status] ?? booking.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardShell>
  )
}

interface KpiCardProps {
  icon: ReactNode
  eyebrow: string
  value: string
  label: string
  href: string
  tone: 'warning' | 'info' | 'success' | 'neutral'
}

function KpiCard({ icon, eyebrow, value, label, href, tone }: KpiCardProps) {
  return (
    <Link href={href} className={`pd-kpi pd-kpi--${tone}`}>
      <span className="pd-kpi__icon">{icon}</span>
      <span className="pd-kpi__copy">
        <small>{eyebrow}</small>
        <strong>{value}</strong>
        <span>{label}</span>
      </span>
      <ArrowRightIcon size={14} />
    </Link>
  )
}

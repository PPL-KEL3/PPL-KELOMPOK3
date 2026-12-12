import Link from 'next/link'
import { useEffect, useState } from 'react'
import { bookingApi } from '@/lib/api'
import type { BookingDetailData } from '@/types/booking'
import { formatBookingDate } from '@/lib/booking-utils'
import { PLAN_FREQUENCIES, PLAN_STATUSES, type RecurringPlan } from '@/types/recurring-plan'

export function RecurringPlanDetails({ plan }: { plan: RecurringPlan }) {
  const [bookings, setBookings] = useState<BookingDetailData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    bookingApi.listMine().then(({ bookings: items }) => {
      if (!cancelled) setBookings(items.filter((item) => item.recurringPlanId === plan.id))
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : 'Booking terkait gagal dimuat.')
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [plan.id])
  const rows = [
    ['Jasa', plan.serviceName], ['Penyedia', plan.providerName],
    ['Paket', plan.packageName ?? 'Tanpa paket'], ['Frekuensi', PLAN_FREQUENCIES[plan.frequency]],
    ['Tanggal mulai', formatBookingDate(plan.startDate)], ['Waktu layanan', plan.workTime],
    ['Tanggal akhir', plan.endDate ? formatBookingDate(plan.endDate) : 'Tidak ditentukan'],
    ['Status rencana', PLAN_STATUSES[plan.status]],
  ]
  return <>
    <dl className="booking-detail-list">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <h3>Jadwal mendatang</h3>
    {plan.upcoming?.length ? <ul>{plan.upcoming.map((item) => <li key={`${item.date}-${item.time}`}>{formatBookingDate(item.date)} · {item.time}</li>)}</ul> : <p className="booking-helper">Jadwal mendatang belum tersedia. Rencana ini belum menghasilkan booking otomatis.</p>}
    <p className="booking-helper">Status rencana terpisah dari status booking. Rencana aktif tidak berarti booking sudah dikonfirmasi.</p>
    <h3>Booking dari rencana ini</h3>
    {loading ? <p role="status">Memuat booking terkait...</p> : error ? <p role="alert">{error}</p> : bookings.length ? <ul className="plan-linked-bookings">{bookings.map((booking) => <li key={booking.id}>
      <Link href={`/customer/booking/${booking.id}`}>Booking #{booking.id.slice(0, 8)}</Link>
      {' · '}{formatBookingDate(booking.workDate)} · {booking.workTime}
      {' · '}{booking.status === 'accepted' ? 'Diterima Penyedia' : booking.status === 'cancelled' ? 'Dibatalkan' : 'Menunggu Konfirmasi Penyedia'}
    </li>)}</ul> : <p className="booking-helper">Belum ada booking dari rencana ini.</p>}
  </>
}

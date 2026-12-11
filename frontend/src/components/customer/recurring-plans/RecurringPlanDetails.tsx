import { formatBookingDate } from '@/lib/booking-utils'
import { PLAN_FREQUENCIES, PLAN_STATUSES, type RecurringPlan } from '@/types/recurring-plan'

export function RecurringPlanDetails({ plan }: { plan: RecurringPlan }) {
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
  </>
}

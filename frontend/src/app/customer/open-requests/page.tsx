import type { Metadata } from 'next'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { OpenRequestsClient } from '@/components/customer/open-requests/OpenRequestsClient'
import '../booking/booking.css'
import '../recurring-plans/recurring-plans.css'
import './open-requests.css'

export const metadata: Metadata = { title: 'Permintaan Terbuka - LOKA' }

export default function CustomerOpenRequestsPage() {
  return <DashboardShell eyebrow="Pelanggan" title="Permintaan Jasa Terbuka"
    description="Jelaskan kebutuhan, lokasi, dan anggaran jasa Anda agar penyedia yang relevan dapat mengajukan penawaran.">
    <OpenRequestsClient />
  </DashboardShell>
}

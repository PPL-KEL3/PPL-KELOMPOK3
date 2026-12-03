import type { Metadata } from 'next'
import { ProviderDashboardClient } from '@/components/provider/dashboard/ProviderDashboardClient'
import './dashboard.css'

export const metadata: Metadata = {
  title: 'Dashboard Penyedia Jasa - LOKA',
  description:
    'Pantau pesanan, agenda kerja, nilai pesanan, dan kesiapan operasional layanan penyedia jasa LOKA.',
}

export default function ProviderDashboardPage() {
  return <ProviderDashboardClient />
}

import type { Metadata } from 'next'
import { ProviderBookingsClient } from '@/components/provider/bookings/ProviderBookingsClient'
import './bookings.css'

export const metadata: Metadata = {
  title: 'Pesanan Masuk — LOKA',
  description: 'Lihat dan kelola pesanan customer untuk layanan penyedia jasa LOKA.',
}

export default function ProviderBookingsPage() {
  return <ProviderBookingsClient />
}

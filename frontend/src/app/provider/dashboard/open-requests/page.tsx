import type { Metadata } from 'next'
import { ProviderOffersClient } from '@/components/provider/offers/ProviderOffersClient'

export const metadata: Metadata = {
  title: 'Permintaan Jasa Terbuka — LOKA',
  description: 'Lihat permintaan jasa terbuka dari pelanggan dan ajukan penawaran harga terbaik.',
}

export default function ProviderOpenRequestsPage() {
  return <ProviderOffersClient />
}

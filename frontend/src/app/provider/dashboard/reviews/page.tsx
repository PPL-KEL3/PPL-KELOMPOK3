import type { Metadata } from 'next'
import { ProviderReviewsClient } from '@/components/provider/reviews/ProviderReviewsClient'

export const metadata: Metadata = {
  title: 'Ulasan Pelanggan — LOKA',
  description:
    'Lihat ulasan pelanggan dan kelola tanggapan resmi penyedia jasa di LOKA.',
}

export default function ProviderReviewsPage() {
  return <ProviderReviewsClient />
}

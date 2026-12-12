import type { Metadata } from 'next'
import { PublicPromotionsClient } from '@/components/provider/promotions/PublicPromotionsClient'
import './preview.css'

export const metadata: Metadata = {
  title: 'Pratinjau Promosi Jasa - LOKA',
  description: 'Lihat diskon dan estimasi harga promo untuk jasa lokal di LOKA.',
}

export default async function PreviewServicePromotionsPage({ params }: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <PublicPromotionsClient key={id} serviceId={id} />
}

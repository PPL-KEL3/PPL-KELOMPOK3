import { Suspense } from 'react'
import type { Metadata } from 'next'
import { PromotionManagementClient } from '@/components/provider/promotions/PromotionManagementClient'
import './promotions.css'

export const metadata: Metadata = {
  title: 'Promosi - Penyedia LOKA',
  description: 'Kelola diskon dan masa berlaku promosi untuk jasa yang kamu tawarkan di LOKA.',
}

export default function ProviderPromotionsPage() {
  return (
    <Suspense fallback={null}>
      <PromotionManagementClient />
    </Suspense>
  )
}

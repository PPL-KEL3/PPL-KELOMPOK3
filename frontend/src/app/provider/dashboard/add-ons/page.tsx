import { Suspense } from 'react'
import type { Metadata } from 'next'
import { AddOnManagementClient } from '@/components/provider/addons/AddOnManagementClient'
import './addons.css'

export const metadata: Metadata = {
  title: 'Layanan Tambahan (Add-on) - Penyedia LOKA',
  description:
    'Kelola layanan tambahan beserta biaya ekstra (+Rp) untuk tiap jasa yang kamu tawarkan di LOKA.',
}

export default function ProviderAddOnsPage() {
  return (
    <Suspense fallback={null}>
      <AddOnManagementClient />
    </Suspense>
  )
}

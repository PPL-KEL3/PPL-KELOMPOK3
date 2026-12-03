import type { Metadata } from 'next'
import { ProviderVerificationQueueClient } from '@/components/admin/providers/ProviderVerificationQueueClient'
import './verification.css'

export const metadata: Metadata = {
  title: 'Antrean Verifikasi Penyedia — Admin LOKA',
  description:
    'Periksa data usaha, identitas, dan dokumen pengajuan verifikasi penyedia jasa LOKA.',
}

export default function AdminProviderVerificationPage() {
  return <ProviderVerificationQueueClient />
}

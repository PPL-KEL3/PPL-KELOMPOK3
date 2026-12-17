import type { Metadata } from 'next'
import { PublicAddOnsClient } from '@/components/provider/addons/PublicAddOnsClient'
import './preview.css'

export const metadata: Metadata = {
  title: 'Layanan Tambahan Jasa - LOKA',
  description:
    'Lihat pilihan layanan tambahan (+Rp) yang tersedia pada jasa lokal di LOKA.',
}

// Halaman pratinjau sementara untuk AC2 TPR-7. Dihapus saat halaman detail jasa permanen tersedia.
export default async function PreviewServiceAddOnsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <PublicAddOnsClient serviceId={id} />
}

import type { Metadata } from 'next'
import { ProviderScheduleClient } from '@/components/provider/schedule/ProviderScheduleClient'
import '../../profile/profile.css'
import './schedule.css'

export const metadata: Metadata = {
  title: 'Jadwal & Ketersediaan — LOKA',
  description:
    'Kelola jadwal kerja mingguan, slot harian, dan waktu libur penyedia jasa LOKA.',
}

export default function ProviderSchedulePage() {
  return <ProviderScheduleClient />
}

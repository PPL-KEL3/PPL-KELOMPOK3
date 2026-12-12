import type { Metadata } from 'next'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { RecurringPlansClient } from '@/components/customer/recurring-plans/RecurringPlansClient'
import '../booking/booking.css'
import './recurring-plans.css'

export const metadata: Metadata = { title: 'Rencana Berulang - LOKA' }

export default function CustomerRecurringPlansPage() {
  return <DashboardShell eyebrow="Pelanggan" title="Rencana Jasa Berulang"
    description="Atur jadwal layanan rutin sesuai kebutuhan Anda dalam satu tempat.">
    <RecurringPlansClient />
  </DashboardShell>
}

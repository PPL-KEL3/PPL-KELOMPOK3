import type { Metadata } from 'next'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { SavedSearchesClient } from '@/components/customer/saved-searches/SavedSearchesClient'
import './saved-searches.css'

export const metadata: Metadata = {
  title: 'Pencarian Tersimpan - LOKA',
}

export default function CustomerSavedSearchesPage() {
  return (
    <DashboardShell
      eyebrow="Pelanggan"
      title="Pencarian jasa tersimpan."
      description="Gunakan kembali, ubah, atau hapus kriteria pencarian jasa yang sering kamu pakai."
    >
      <SavedSearchesClient />
    </DashboardShell>
  )
}

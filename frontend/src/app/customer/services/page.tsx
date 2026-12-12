import { Suspense } from 'react'
import type { Metadata } from 'next'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { PublishedServicesCatalog } from '@/components/customer/PublishedServicesCatalog'
import '../saved-searches/saved-searches.css'
import './services-search.css'

export const metadata: Metadata = {
  title: 'Cari Jasa - LOKA',
}

export default function CustomerServicesPage() {
  return (
    <DashboardShell
      eyebrow="Direktori Layanan"
      title="Cari jasa yang kamu butuhkan."
      description="Temukan layanan dari penyedia jasa lokal terverifikasi di sekitarmu."
    >
      <Suspense
        fallback={
          <article className="dash-card">
            <span className="dash-card__eyebrow">Direktori Jasa LOKA</span>
            <h2>Memuat pencarian layanan...</h2>
          </article>
        }
      >
        <PublishedServicesCatalog />
      </Suspense>
    </DashboardShell>
  )
}

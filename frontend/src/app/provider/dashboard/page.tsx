import type { Metadata } from 'next'
import Link from 'next/link'
import { DashboardShell } from '@/components/dashboard/DashboardShell'

export const metadata: Metadata = {
  title: 'Dashboard Penyedia Jasa - LOKA',
}

export default function ProviderDashboardPage() {
  return (
    <DashboardShell
      eyebrow="Dashboard Penyedia Jasa"
      title="Keahlianmu sudah siap dikenal lebih luas."
      description="Akun penyedia jasa kamu sudah terverifikasi. Kelola daftar layanan, kategori, deskripsi, dan harga dasar agar pelanggan dapat menemukan jasa kamu."
    >
      <h2 className="prov-section-label">Status &amp; keamanan akun</h2>
      <section className="dash-grid">
        <article className="dash-card">
          <span className="dash-card__eyebrow">Status verifikasi</span>
          <h2>Terverifikasi</h2>
          <p>
            Kamu dapat mempublikasikan layanan secara normal. Status ini dibaca
            langsung dari profil akun di server.
          </p>
        </article>

        <article className="dash-card">
          <span className="dash-card__eyebrow">Keamanan akses</span>
          <h2>Hanya untuk penyedia jasa</h2>
          <p>
            Dashboard ini tidak dapat dibuka oleh customer atau admin. Setiap
            permintaan ke endpoint terlindungi juga diverifikasi ulang oleh
            backend.
          </p>
        </article>

        <article className="dash-card">
          <span className="dash-card__eyebrow">Pesanan masuk</span>
          <h2>Lihat customer yang memesan</h2>
          <p>
            Pantau customer, jasa, jadwal pengerjaan, harga, dan status booking
            yang masuk ke layananmu.
          </p>
          <Link
            href="/provider/dashboard/bookings"
            className="dash-logout"
            style={{ display: 'inline-flex', marginTop: '16px', textDecoration: 'none' }}
          >
            Lihat Pesanan Masuk
          </Link>
        </article>

        <article className="dash-card">
          <span className="dash-card__eyebrow">Jadwal &amp; ketersediaan</span>
          <h2>Atur waktu kerja dan libur</h2>
          <p>
            Tentukan jam operasional, tutup slot yang belum dipesan, dan tandai
            waktu libur agar pelanggan hanya memesan pada waktu yang tepat.
          </p>
          <Link
            href="/provider/dashboard/schedule"
            className="dash-logout"
            style={{ display: 'inline-flex', marginTop: '16px', textDecoration: 'none' }}
          >
            Kelola Jadwal
          </Link>
        </article>

        <article className="dash-card">
          <span className="dash-card__eyebrow">Verifikasi akun</span>
          <h2>Status dan riwayat verifikasi</h2>
          <p>
            Lihat status pengajuan, dokumen yang tersimpan, dan riwayat
            keputusan admin untuk akun penyedia jasa kamu.
          </p>
          <Link
            href="/provider/verification"
            className="dash-logout"
            style={{ display: 'inline-flex', marginTop: '16px', textDecoration: 'none' }}
          >
            Buka Verifikasi
          </Link>
        </article>
      </section>
    </DashboardShell>
  )
}

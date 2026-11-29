'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { LokaLogo } from '@/components/ui/LokaLogo'
import {
  InfoIcon,
  PackagePlusIcon,
  RefreshIcon,
  XCircleIcon,
} from '@/components/ui/AuthIcons'
import { ApiError } from '@/lib/api'
// TODO(TPR-50): hapus mock sementara ini dan sambungkan ke addOnApi saat endpoint CRUD siap.
import { mockAddOnStore } from '@/lib/addon-mock'
import type { AddOnItem } from '@/types/addon'
import { AddOnList } from './AddOnList'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; addOns: AddOnItem[] }
  | { status: 'not-found' }
  | { status: 'error'; message: string }

export function PublicAddOnsClient({ serviceId }: { serviceId: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      // TODO(TPR-50): ganti mockAddOnStore.listByService dengan addOnApi.listByService saat endpoint CRUD siap.
      const result = await mockAddOnStore.listByService(serviceId)
      setState({ status: 'ready', addOns: result.addOns })
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'SERVICE_NOT_FOUND' || err.code === 'INVALID_SERVICE_ID')
      ) {
        setState({ status: 'not-found' })
        return
      }
      setState({
        status: 'error',
        message:
          err instanceof ApiError && err.status !== 0
            ? err.message
            : 'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.',
      })
    }
  }, [serviceId])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="aopub-page">
      <header className="aopub-nav">
        <LokaLogo />
        <nav className="aopub-nav__links" aria-label="Navigasi halaman publik">
          <Link href="/">Beranda</Link>
          <Link href="/login" className="aopub-nav__login">
            Masuk
          </Link>
          <Link href="/register" className="aopub-nav__register">
            Daftar
          </Link>
        </nav>
      </header>

      <div className="aopub-demo" role="note">
        <InfoIcon size={15} />
        <span>Halaman pratinjau layanan tambahan</span>
      </div>

      <main className="aopub-body">
        <section className="aopub-hero" aria-labelledby="aopub-hero-title">
          <span className="aopub-hero__tag">Layanan Tambahan Jasa</span>
          <h1 id="aopub-hero-title">Pilihan layanan ekstra</h1>
          <p>
            Lihat rincian biaya layanan tambahan (+Rp) yang tersedia tanpa perlu
            login. Diurutkan dari biaya termurah.
          </p>
        </section>

        {state.status === 'loading' && (
          <div
            className="aopub-skeleton-card"
            aria-busy="true"
            aria-label="Memuat layanan tambahan"
          >
            <span className="aopub-state__tag">Memuat layanan tambahan</span>
            <div className="aopub-skeleton__bar" />
            <div className="aopub-skeleton__bar" />
          </div>
        )}

        {state.status === 'not-found' && (
          <StatePanel
            tag="Jasa tidak ditemukan"
            tone="error"
            icon={<XCircleIcon size={26} />}
            title="Jasa tidak ditemukan."
            text="Jasa mungkin sudah dinonaktifkan atau dihapus oleh penyedia."
            action={
              <Link href="/" className="aopub-btn aopub-btn--primary">
                Kembali ke Beranda
              </Link>
            }
          />
        )}

        {state.status === 'error' && (
          <StatePanel
            tag="Gagal memuat"
            tone="error"
            icon={<XCircleIcon size={26} />}
            title="Gagal memuat layanan tambahan."
            text={state.message}
            action={
              <button
                type="button"
                className="aopub-btn"
                onClick={() => void load()}
              >
                <RefreshIcon size={16} />
                <span>Coba Lagi</span>
              </button>
            }
          />
        )}

        {state.status === 'ready' && state.addOns.length === 0 && (
          <StatePanel
            tag="Belum ada layanan tambahan"
            icon={<PackagePlusIcon size={26} />}
            title="Belum ada layanan tambahan aktif."
            text="Penyedia belum mengaktifkan layanan tambahan untuk jasa ini. Layanan tambahan nonaktif tidak ditampilkan."
          />
        )}

        {state.status === 'ready' && state.addOns.length > 0 && (
          <>
            <div className="aopub-section-head">
              <div>
                <span className="aopub-eyebrow">Layanan Tambahan Tersedia</span>
                <h2>Tambahkan layanan ekstra sesuai kebutuhanmu</h2>
              </div>
              <span className="aopub-sort">Diurutkan dari harga termurah</span>
            </div>

            <AddOnList addOns={state.addOns} />
          </>
        )}
      </main>
    </div>
  )
}

interface StatePanelProps {
  tag: string
  icon: ReactNode
  title: string
  text: string
  action?: ReactNode
  tone?: 'default' | 'error'
}

function StatePanel({
  tag,
  icon,
  title,
  text,
  action,
  tone = 'default',
}: StatePanelProps) {
  return (
    <div
      className="aopub-state"
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid="aopub-state"
    >
      <span
        className={`aopub-state__tag${tone === 'error' ? ' aopub-state__tag--error' : ''}`}
      >
        {tag}
      </span>
      <span
        className={`aopub-state__icon${tone === 'error' ? ' aopub-state__icon--error' : ''}`}
        aria-hidden="true"
      >
        {icon}
      </span>
      <h2 data-testid="aopub-state-title">{title}</h2>
      <p>{text}</p>
      {action}
    </div>
  )
}

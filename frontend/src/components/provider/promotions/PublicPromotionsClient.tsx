'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { LokaLogo } from '@/components/ui/LokaLogo'
import { ApiError, promotionApi, serviceApi } from '@/lib/api'
import type { PublicPromotionItem } from '@/types/promotion'
import type { ServiceItem } from '@/types/service'
import { PromotionBanner } from './PromotionBanner'

type PreviewState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'not-found' }
  | { status: 'ready'; items: PublicPromotionItem[] }

export function PublicPromotionsClient({ serviceId }: { serviceId: string }) {
  const [state, setState] = useState<PreviewState>({ status: 'loading' })
  const [service, setService] = useState<ServiceItem>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    promotionApi.listByService(serviceId).then(
      ({ promotions }) => {
        if (current) setState({ status: 'ready', items: promotions })
      },
      (error: unknown) => {
        if (!current) return
        if (error instanceof ApiError && (error.code === 'SERVICE_NOT_FOUND' || error.code === 'INVALID_SERVICE_ID')) {
          setState({ status: 'not-found' })
        } else {
          setState({
            status: 'error',
            message: error instanceof ApiError && error.code !== 'REQUEST_FAILED'
              ? error.message
              : 'Pratinjau belum bisa dimuat. Silakan coba lagi.',
          })
        }
      }
    )
    serviceApi.getById(serviceId).then(
      (result) => { if (current) setService(result.service) },
      () => {}
    )
    return () => { current = false }
  }, [attempt, serviceId])

  const details = [service?.businessName || service?.providerName, service?.serviceArea].filter(Boolean).join(' · ')

  return (
    <div className="prm-preview" data-testid="prm-public-preview">
      <header className="prm-preview-nav">
        <div className="prm-preview-nav__inner">
          <LokaLogo />
          <nav aria-label="Navigasi halaman publik">
            <Link className="prm-preview-nav__home" href="/" data-testid="prm-public-home">Beranda</Link>
            <Link href="/login" data-testid="prm-public-login">Masuk</Link>
            <Link className="prm-preview-nav__register" href="/register" data-testid="prm-public-register">Daftar</Link>
          </nav>
        </div>
      </header>
      <div className="prm-preview-strip"><p>Halaman pratinjau promosi</p></div>
      <main className="prm-preview-main">
        {state.status === 'loading' && (
          <div className="prm-preview-state" role="status" data-testid="prm-public-loading">
            <h1>Memuat promosi…</h1>
            <div className="prm-preview-placeholder" aria-hidden="true"><span /><span /><span /></div>
          </div>
        )}
        {state.status === 'not-found' && (
          <div className="prm-preview-state" role="status" data-testid="prm-public-not-found">
            <h1>Jasa tidak ditemukan</h1>
            <p>Jasa ini tidak tersedia untuk dilihat pelanggan.</p>
            <Link className="prm-preview-button" href="/customer/services" data-testid="prm-public-back">Kembali ke pencarian</Link>
          </div>
        )}
        {state.status === 'error' && (
          <div className="prm-preview-state" data-testid="prm-public-error">
            <div role="alert">
              <h1>Pratinjau gagal dimuat</h1>
              <p>{state.message}</p>
            </div>
            <button className="prm-preview-button" type="button" data-testid="prm-public-retry" onClick={() => {
              setState({ status: 'loading' })
              setAttempt((value) => value + 1)
            }}>Coba lagi</button>
          </div>
        )}
        {state.status === 'ready' && (state.items.length > 0 ? (
          <>
            <div className="prm-preview-heading">
              <h1>{service ? `Promosi untuk ${service.name}` : 'Promosi jasa'}</h1>
              {details && <p>{details}</p>}
            </div>
            {state.items.map((item) => <PromotionBanner key={item.id} promotion={item} />)}
            <Link className="prm-preview-back" href="/customer/services" data-testid="prm-public-back">Kembali ke pencarian</Link>
          </>
        ) : (
          <div className="prm-preview-state" role="status" data-testid="prm-public-empty">
            <div>
              {service && <p>{service.name}{details && ` · ${details}`}</p>}
              <h1>Belum ada promosi aktif</h1>
              <p>Belum ada promo yang berlaku untuk jasa ini.</p>
            </div>
            <Link className="prm-preview-button" href="/customer/services" data-testid="prm-public-back">Kembali ke pencarian</Link>
          </div>
        ))}
      </main>
    </div>
  )
}

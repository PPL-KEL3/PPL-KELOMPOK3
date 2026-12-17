'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { LokaLogo } from '@/components/ui/LokaLogo'
import { ArrowLeftIcon, ClockIcon, HeartIcon } from '@/components/ui/AuthIcons'
import { formatOperatingHours } from '@/lib/operating-hours'
import { buildWhatsAppUrl, formatWhatsAppDisplay } from '@/lib/whatsapp'
import { formatRupiah } from '@/data/mock-services'
import { usePublicProvider } from '@/hooks/usePublicProvider'
import { useFavorites } from '@/hooks/useFavorites'
import { useReviews } from '@/hooks/useReviews'
import { ReviewsList } from '@/components/customer/reviews/ReviewsList'
import { MapPinIcon, StoreIcon, WhatsAppIcon } from '@/components/provider/profile/ProfileIcons'

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

interface PublicProviderProfileClientProps {
  providerId: string
}

export function PublicProviderProfileClient({
  providerId,
}: PublicProviderProfileClientProps) {
  const router = useRouter()
  const { provider, services, loading, notFound, error, reload } =
    usePublicProvider(providerId)
  const { isFavorite, getFavoriteByTarget, addFavorite, removeFavorite } =
    useFavorites('provider')
  const { reviews, stats } = useReviews(providerId)

  const favorited = isFavorite('provider', providerId)

  async function handleToggleFavorite() {
    const existing = getFavoriteByTarget('provider', providerId)
    if (existing) {
      await removeFavorite(existing.id)
    } else {
      await addFavorite({ itemType: 'provider', providerId })
    }
  }

  if (loading) {
    return (
      <div className="pub-page">
        <header className="pub-header">
        <div className="pub-header__inner">
          <LokaLogo />
        </div>
      </header>
        <main className="pub-main">
          <div className="pub-state" role="status" aria-live="polite">
            <span className="auth-spinner auth-spinner--large" aria-hidden="true" />
            <h1>Memuat profil penyedia...</h1>
            <p>Mohon tunggu sebentar.</p>
          </div>
        </main>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="pub-page">
        <header className="pub-header">
        <div className="pub-header__inner">
          <LokaLogo />
        </div>
      </header>
        <main className="pub-main">
          <div className="pub-state pub-state--empty">
            <span className="pub-state__icon" aria-hidden="true">
              <StoreIcon size={28} />
            </span>
            <h1>Profil belum tersedia</h1>
            <p>
              Profil penyedia ini belum dipublikasikan atau sudah disembunyikan.
              Silakan kembali ke direktori layanan LOKA.
            </p>
            <Link href="/" className="pub-btn pub-btn--primary">
              Kembali ke Beranda
            </Link>
          </div>
        </main>
      </div>
    )
  }

  if (error || !provider) {
    return (
      <div className="pub-page">
        <header className="pub-header">
        <div className="pub-header__inner">
          <LokaLogo />
        </div>
      </header>
        <main className="pub-main">
          <div className="pub-state pub-state--error" role="alert">
            <h1>Gagal memuat profil</h1>
            <p>{error ?? 'Terjadi kesalahan yang tidak diketahui.'}</p>
            <button
              type="button"
              className="pub-btn pub-btn--primary"
              onClick={() => void reload()}
            >
              Coba Lagi
            </button>
          </div>
        </main>
      </div>
    )
  }

  const hours = formatOperatingHours(provider.operatingHours)
  const serviceAreas = provider.serviceAreas ?? []
  const displayName = provider.businessName

  return (
    <div className="pub-page">
      <header className="pub-header">
        <div className="pub-header__inner">
          <LokaLogo />
        </div>
      </header>

      <main className="pub-main">
        <div style={{ marginBottom: '14px' }}>
          <button
            type="button"
            onClick={() => {
              if (window.history.length > 1) {
                router.back()
              } else {
                router.push('/')
              }
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: 0,
              border: 'none',
              background: 'transparent',
              color: 'var(--auth-primary, #245b45)',
              fontSize: '0.9rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <ArrowLeftIcon size={16} />
            <span>Kembali</span>
          </button>
        </div>

        <section className="pub-hero" aria-labelledby="provider-profile-heading">
          <span className="pub-hero__ring" aria-hidden="true" />

          <div className="pub-hero__identity">
            <span className="pub-hero__avatar" aria-hidden="true">
              {initials(displayName) || 'LK'}
            </span>
            <div>
              <span className="pub-hero__eyebrow">Profil Penyedia Jasa Lokal</span>
              <h1 id="provider-profile-heading">{displayName}</h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span className="pub-hero__category">
                  <StoreIcon size={15} />
                  {provider.primaryCategory.name}
                </span>
                {stats && stats.totalReviews > 0 && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      backgroundColor: '#fef3c7',
                      color: '#92400e',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      border: '1px solid #fde68a',
                    }}
                  >
                    ★ {stats.averageRating.toFixed(1)} ({stats.totalReviews} ulasan)
                  </span>
                )}
              </div>
            </div>
          </div>

          {provider.bio?.trim() && <p className="pub-hero__bio">{provider.bio}</p>}

          <div className="pub-hero__meta">
            <div>
              <MapPinIcon size={17} />
              <span>
                <strong>Area layanan</strong>
                {provider.serviceArea}
              </span>
            </div>
            <div>
              <MapPinIcon size={17} />
              <span>
                <strong>Alamat usaha</strong>
                {provider.address}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'stretch', marginTop: '20px' }}>
            <a
              className="pub-whatsapp-cta"
              href={buildWhatsAppUrl(
                provider.whatsappNumber,
                `Halo ${displayName}, saya melihat profil usaha Anda di LOKA.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              style={{ flex: 1, minWidth: '220px', marginTop: 0 }}
            >
              <WhatsAppIcon size={20} />
              <span>Hubungi via WhatsApp</span>
              <small>{formatWhatsAppDisplay(provider.whatsappNumber)}</small>
            </a>

            <button
              type="button"
              onClick={() => void handleToggleFavorite()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '12px 18px',
                borderRadius: '8px',
                border: favorited ? '1px solid #ef4444' : '1px solid #cbd5e1',
                backgroundColor: favorited ? '#fef2f2' : '#ffffff',
                color: favorited ? '#ef4444' : '#475569',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '0.9rem',
              }}
              title={favorited ? 'Hapus penyedia dari favorit' : 'Simpan penyedia ke favorit'}
            >
              <HeartIcon size={20} filled={favorited} />
              <span>{favorited ? 'Tersimpan di Favorit' : 'Tambah ke Favorit'}</span>
            </button>
          </div>
        </section>

        <section className="pub-hours-card" aria-labelledby="provider-hours-heading">
          <div className="pub-section-head">
            <div>
              <span className="pub-eyebrow">Waktu Operasional</span>
              <h2 id="provider-hours-heading">Jam Buka Usaha</h2>
            </div>
            <span className="pub-hours-icon" aria-hidden="true">
              <ClockIcon size={20} />
            </span>
          </div>

          <ul className="pub-hours-list">
            {hours.map((item) => (
              <li
                key={item.day}
                className={item.text === 'Tutup' ? 'is-closed' : undefined}
              >
                <span>{item.label}</span>
                <strong>{item.text}</strong>
              </li>
            ))}
          </ul>
        </section>

        {serviceAreas.length > 0 && (
          <section className="pub-areas-card" aria-labelledby="provider-areas-heading">
            <div className="pub-section-head">
              <div>
                <span className="pub-eyebrow">Jangkauan Layanan</span>
                <h2 id="provider-areas-heading">Wilayah &amp; Radius Layanan</h2>
                <p>
                  Area tempat {displayName} bersedia melayani pelanggan.
                </p>
              </div>
              <span className="pub-count-badge">
                {serviceAreas.length} Wilayah
              </span>
            </div>

            <div className="pub-areas-grid">
              {serviceAreas.map((area) => (
                <div className="pub-area-item" key={area.id}>
                  <span className="pub-area-item__icon" aria-hidden="true">
                    <MapPinIcon size={17} />
                  </span>
                  <div>
                    <strong>{area.areaName}</strong>
                    <span>Radius {area.radiusKm} km</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="pub-services" aria-labelledby="provider-services-heading">
          <div className="pub-section-head">
            <div>
              <span className="pub-eyebrow">Layanan Tersedia</span>
              <h2 id="provider-services-heading">Layanan yang Ditawarkan</h2>
              <p>
                Daftar layanan aktif dari {displayName}. Hubungi penyedia melalui
                WhatsApp untuk informasi lebih lanjut.
              </p>
            </div>
            <span className="pub-count-badge">{services.length} Layanan</span>
          </div>

          {services.length === 0 ? (
            <div className="pub-state pub-state--inline">
              <span className="pub-state__icon" aria-hidden="true">
                <StoreIcon size={24} />
              </span>
              <h3>Belum ada layanan aktif</h3>
              <p>
                Penyedia ini belum menambahkan layanan yang dipublikasikan saat ini.
              </p>
            </div>
          ) : (
            <div className="pub-service-grid">
              {services.map((service) => (
                <article className="pub-service-card" key={service.id}>
                  <span className="pub-service-card__category">
                    {service.categoryName}
                  </span>
                  <h3>{service.name}</h3>
                  <p>{service.description}</p>
                  <div className="pub-service-card__footer">
                    <strong>{formatRupiah(service.price)}</strong>
                    <a
                      className="pub-service-card__link"
                      href={buildWhatsAppUrl(
                        provider.whatsappNumber,
                        `Halo ${displayName}, saya ingin bertanya tentang layanan "${service.name}" di LOKA.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <WhatsAppIcon size={16} />
                      <span>Tanya Layanan</span>
                    </a>
                    <Link
                      className="pub-service-card__link pub-service-card__link--booking"
                      href={`/customer/booking/new?serviceId=${encodeURIComponent(service.id)}`}
                    >
                      <span>Booking Sekarang</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="pub-hours-card" aria-labelledby="provider-reviews-heading" style={{ marginTop: '24px' }}>
          <div className="pub-section-head">
            <div>
              <span className="pub-eyebrow">Ulasan & Kepuasan Pelanggan</span>
              <h2 id="provider-reviews-heading">Penilaian dan Ulasan</h2>
            </div>
          </div>
          <div style={{ marginTop: '16px' }}>
            <ReviewsList reviews={reviews} stats={stats} />
          </div>
        </section>
      </main>

      <footer className="pub-footer">
        <p>© {new Date().getFullYear()} LOKA. Tumbuh bersama potensi lokal.</p>
      </footer>
    </div>
  )
}

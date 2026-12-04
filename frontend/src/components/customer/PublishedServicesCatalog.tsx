'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { formatRupiah } from '@/data/mock-services'
import { useServices } from '@/hooks/useServices'
import { useFavorites } from '@/hooks/useFavorites'
import { HeartIcon } from '@/components/ui/AuthIcons'
import type { ServiceItem, ServiceSearchFilters } from '@/types/service'

const RADIUS_OPTIONS = [
  { value: '', label: 'Semua Radius' },
  { value: '5', label: 'Maksimal 5 km' },
  { value: '10', label: 'Maksimal 10 km' },
  { value: '25', label: 'Maksimal 25 km' },
  { value: '50', label: 'Maksimal 50 km' },
]

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

function MapPinIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  )
}

function matchesLocationAndRadius(
  service: ServiceItem,
  locationQuery: string,
  radiusFilter: string
): boolean {
  const normalizedLocation = locationQuery.trim().toLowerCase()
  const maxRadius = radiusFilter ? Number(radiusFilter) : null

  const areas = service.serviceAreas ?? []
  const primaryArea = (service.serviceArea ?? '').toLowerCase()

  if (normalizedLocation) {
    const matchesPrimary = primaryArea.includes(normalizedLocation)
    const matchesAreaItem = areas.some((area) =>
      area.areaName.toLowerCase().includes(normalizedLocation)
    )
    if (!matchesPrimary && !matchesAreaItem) {
      return false
    }
  }

  if (maxRadius !== null && Number.isFinite(maxRadius)) {
    if (areas.length === 0) return false
    const matchingAreas = normalizedLocation
      ? areas.filter((area) =>
          area.areaName.toLowerCase().includes(normalizedLocation)
        )
      : areas

    const candidateAreas = matchingAreas.length > 0 ? matchingAreas : areas
    return candidateAreas.some((area) => area.radiusKm <= maxRadius)
  }

  return true
}

function formatServiceLocationLabel(service: ServiceItem): string {
  const areaLabel = service.serviceArea?.trim()
  const firstArea = service.serviceAreas?.[0]
  if (areaLabel && firstArea) {
    return `${areaLabel} (Jangkauan ${firstArea.radiusKm} km)`
  }
  if (areaLabel) {
    return areaLabel
  }
  if (firstArea) {
    return `${firstArea.areaName} (${firstArea.radiusKm} km)`
  }
  return 'Area layanan belum diatur'
}

export function PublishedServicesCatalog() {
  const { publicServices, categories, loading } = useServices()
  const { isFavorite, getFavoriteByTarget, addFavorite, removeFavorite } =
    useFavorites('service')

  const [filters, setFilters] = useState<ServiceSearchFilters>({
    q: '',
    categoryId: '',
    location: '',
    radiusKm: '',
  })

  const filteredServices = useMemo(() => {
    const keyword = filters.q.trim().toLowerCase()

    return publicServices.filter((service) => {
      if (keyword) {
        const haystack = [
          service.name,
          service.description,
          service.categoryName,
          service.providerName ?? '',
          service.businessName ?? '',
          service.serviceArea ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(keyword)) {
          return false
        }
      }

      if (filters.categoryId && service.categoryId !== filters.categoryId) {
        return false
      }

      return matchesLocationAndRadius(
        service,
        filters.location,
        filters.radiusKm
      )
    })
  }, [publicServices, filters])

  const hasActiveFilters = Boolean(
    filters.q.trim() ||
      filters.categoryId ||
      filters.location.trim() ||
      filters.radiusKm
  )

  async function handleToggleFavorite(serviceId: string) {
    const existing = getFavoriteByTarget('service', serviceId)
    if (existing) {
      await removeFavorite(existing.id)
    } else {
      await addFavorite({ itemType: 'service', serviceId })
    }
  }

  if (loading) {
    return (
      <article className="dash-card">
        <span className="dash-card__eyebrow">Direktori Jasa LOKA</span>
        <h2>Memuat layanan jasa aktif...</h2>
      </article>
    )
  }

  return (
    <section
      className="dash-card"
      style={{ marginTop: '18px' }}
      aria-labelledby="customer-published-services-heading"
      id="catalog"
    >
      <span className="dash-card__eyebrow">
        Direktori Layanan Terpublikasi ({publicServices.length} Jasa Aktif)
      </span>
      <h2 id="customer-published-services-heading">
        Cari & Filter Layanan Jasa Lokal
      </h2>
      <p>
        Temukan jasa berdasarkan kata kunci kebutuhan, kategori layanan, serta
        lokasi dan radius jangkauan penyedia jasa.
      </p>

      <div className="svc-search-toolbar" role="search" aria-label="Filter pencarian layanan jasa">
        <div className="svc-search-field">
          <label htmlFor="service-search-keyword">Kata Kunci Jasa</label>
          <div className="svc-search-input-wrap">
            <SearchIcon />
            <input
              id="service-search-keyword"
              type="search"
              className="svc-search-input"
              placeholder="Cari jasa, deskripsi, atau penyedia..."
              value={filters.q}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, q: event.target.value }))
              }
            />
          </div>
        </div>

        <div className="svc-search-field">
          <label htmlFor="service-search-category">Kategori Layanan</label>
          <select
            id="service-search-category"
            className="svc-search-select"
            value={filters.categoryId}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, categoryId: event.target.value }))
            }
          >
            <option value="">Semua Kategori</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>

        <div className="svc-search-field">
          <label htmlFor="service-search-location">Lokasi / Area</label>
          <div className="svc-search-input-wrap">
            <MapPinIcon />
            <input
              id="service-search-location"
              type="text"
              className="svc-search-input"
              placeholder="Contoh: Coblong, Bandung"
              value={filters.location}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, location: event.target.value }))
              }
            />
          </div>
        </div>

        <div className="svc-search-field">
          <label htmlFor="service-search-radius">Radius Jangkauan</label>
          <select
            id="service-search-radius"
            className="svc-search-select"
            value={filters.radiusKm}
            onChange={(event) =>
              setFilters((prev) => ({ ...prev, radiusKm: event.target.value }))
            }
          >
            {RADIUS_OPTIONS.map((option) => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="svc-search-summary">
        <span className="svc-search-summary__count">
          Menampilkan {filteredServices.length} dari {publicServices.length} layanan tersedia
        </span>
        <span className="svc-search-summary__hint">
          {hasActiveFilters
            ? 'Kriteria pencarian aktif diterapkan'
            : 'Menampilkan seluruh layanan aktif'}
        </span>
      </div>

      {filteredServices.length === 0 ? (
        <div className="svc-search-empty" role="status">
          <h3>Tidak ada layanan jasa yang cocok</h3>
          <p>
            Tidak ditemukan layanan yang sesuai dengan kata kunci atau filter
            kategori dan lokasi saat ini. Coba ubah kata kunci atau perluas
            area pencarian kamu.
          </p>
        </div>
      ) : (
        <div className="dash-grid" style={{ marginTop: '16px' }}>
          {filteredServices.map((service) => {
            const favorited = isFavorite('service', service.id)
            return (
              <article
                key={service.id}
                className="dash-card"
                style={{ position: 'relative' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                  }}
                >
                  <span className="dash-card__eyebrow">
                    {service.categoryName}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleToggleFavorite(service.id)}
                    title={
                      favorited ? 'Hapus dari favorit' : 'Tambah ke favorit'
                    }
                    aria-label={
                      favorited ? 'Hapus dari favorit' : 'Tambah ke favorit'
                    }
                    style={{
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: favorited ? '#ef4444' : '#94a3b8',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <HeartIcon size={20} filled={favorited} />
                  </button>
                </div>
                <h2>{service.name}</h2>
                <p>{service.description}</p>
                <p className="catalog-provider">
                  Oleh{' '}
                  {service.businessName?.trim() ||
                    service.providerName?.trim() ||
                    'Penyedia Jasa LOKA'}
                </p>
                <div className="svc-location-meta">
                  <MapPinIcon />
                  <span>{formatServiceLocationLabel(service)}</span>
                </div>
                <div className="catalog-service-footer">
                  <strong>Mulai {formatRupiah(service.price)}</strong>
                  <Link
                    href={`/providers/${service.providerId}`}
                    className="catalog-profile-link"
                  >
                    Lihat Profil
                  </Link>
                  <Link
                    href={`/customer/booking/new?serviceId=${encodeURIComponent(service.id)}`}
                    className="catalog-profile-link"
                  >
                    Booking Sekarang
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

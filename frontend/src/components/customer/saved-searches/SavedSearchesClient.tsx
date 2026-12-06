'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSavedSearches } from '@/hooks/useSavedSearches'
import {
  buildSavedSearchQueryUrl,
  type SavedSearchItem,
} from '@/types/saved-search'
import { DeleteSavedSearchDialog } from './DeleteSavedSearchDialog'

function formatCriteriaBadges(
  item: SavedSearchItem,
  categoryMap: Map<string, string>
): string[] {
  const badges: string[] = []
  if (item.keyword.trim()) badges.push(`Kata kunci: "${item.keyword.trim()}"`)
  if (item.categoryId) {
    const catName =
      item.categoryName ?? categoryMap.get(item.categoryId) ?? 'Kategori Dipilih'
    badges.push(`Kategori: ${catName}`)
  }
  if (item.location.trim()) badges.push(`Lokasi: ${item.location.trim()}`)
  if (item.radiusKm !== null && item.radiusKm > 0) {
    badges.push(`Radius: Maks. ${item.radiusKm} km`)
  }
  return badges
}

export function SavedSearchesClient() {
  const {
    savedSearches,
    categories,
    dataSource,
    loading,
    mutating,
    lastActionNotice,
    deleteSavedSearch,
  } = useSavedSearches()

  const [deleteTarget, setDeleteTarget] = useState<SavedSearchItem | null>(null)

  const categoryMap = new Map(categories.map((cat) => [cat.id, cat.name]))

  async function handleConfirmDelete(item: SavedSearchItem) {
    const result = await deleteSavedSearch(item.id)
    if (result.ok) {
      setDeleteTarget(null)
    }
  }

  if (loading) {
    return (
      <article className="dash-card">
        <span className="dash-card__eyebrow">Pencarian Tersimpan</span>
        <h2>Memuat daftar pencarian tersimpan...</h2>
      </article>
    )
  }

  return (
    <section aria-label="Daftar pencarian tersimpan">
      <div className="sav-toolbar">
        <span className="sav-status-pill">
          {dataSource === 'api'
            ? 'Terhubung ke API Pencarian Tersimpan'
            : `Mode cadangan lokal aktif (${savedSearches.length} tersimpan)`}
        </span>

        <Link href="/customer/services" className="sav-primary-btn">
          Cari & Simpan Jasa Baru
        </Link>
      </div>

      {lastActionNotice && (
        <div className="sav-notice" role="status">
          {lastActionNotice}
        </div>
      )}

      {savedSearches.length === 0 ? (
        <div className="sav-empty" role="status">
          <span className="dash-card__eyebrow">Belum Ada Data</span>
          <h3>Belum ada pencarian yang disimpan</h3>
          <p>
            Simpan kombinasi kata kunci, kategori, dan lokasi yang sering kamu
            gunakan agar pencarian berikutnya lebih cepat.
          </p>
          <Link href="/customer/services" className="sav-primary-btn">
            Jelajahi Halaman Cari Jasa
          </Link>
        </div>
      ) : (
        <div className="sav-list">
          {savedSearches.map((item) => {
            const badges = formatCriteriaBadges(item, categoryMap)
            return (
              <article key={item.id} className="sav-card">
                <div>
                  <span className="dash-card__eyebrow">Kriteria Tersimpan</span>
                  <h2 className="sav-card__title">{item.name}</h2>

                  <div className="sav-card__criteria">
                    {badges.map((badge) => (
                      <span key={badge} className="sav-badge">
                        {badge}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="sav-card__actions">
                  <Link
                    href={buildSavedSearchQueryUrl(item)}
                    className="sav-primary-btn"
                    style={{ minHeight: '36px', fontSize: '12px', padding: '0 14px' }}
                  >
                    Gunakan Pencarian
                  </Link>
                  <button
                    type="button"
                    className="sav-danger-btn"
                    onClick={() => setDeleteTarget(item)}
                  >
                    Hapus
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <DeleteSavedSearchDialog
        target={deleteTarget}
        deleting={mutating}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={(item) => void handleConfirmDelete(item)}
      />
    </section>
  )
}

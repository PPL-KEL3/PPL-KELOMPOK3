'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSavedSearches } from '@/hooks/useSavedSearches'
import {
  buildSavedSearchQueryUrl,
  type SavedSearchFormInput,
  type SavedSearchItem,
} from '@/types/saved-search'
import { DeleteSavedSearchDialog } from './DeleteSavedSearchDialog'
import { SavedSearchFormModal } from './SavedSearchFormModal'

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
    createSavedSearch,
    updateSavedSearch,
    deleteSavedSearch,
  } = useSavedSearches()

  const [formOpen, setFormOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [editingItem, setEditingItem] = useState<SavedSearchItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SavedSearchItem | null>(null)

  const categoryMap = new Map(categories.map((cat) => [cat.id, cat.name]))

  function handleOpenCreate() {
    setFormMode('create')
    setEditingItem(null)
    setFormOpen(true)
  }

  function handleOpenEdit(item: SavedSearchItem) {
    setFormMode('edit')
    setEditingItem(item)
    setFormOpen(true)
  }

  async function handleSubmitForm(input: SavedSearchFormInput) {
    if (formMode === 'edit' && editingItem) {
      return updateSavedSearch(editingItem.id, input)
    }
    return createSavedSearch(input)
  }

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

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <Link href="/customer/services" className="sav-secondary-btn">
            Jelajahi Cari Jasa
          </Link>
          <button
            type="button"
            className="sav-primary-btn"
            onClick={handleOpenCreate}
          >
            + Tambah Pencarian
          </button>
        </div>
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
          <button
            type="button"
            className="sav-primary-btn"
            onClick={handleOpenCreate}
          >
            + Tambah Pencarian Baru
          </button>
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
                    style={{
                      minHeight: '36px',
                      fontSize: '12px',
                      padding: '0 14px',
                    }}
                  >
                    Gunakan Pencarian
                  </Link>
                  <button
                    type="button"
                    className="sav-secondary-btn"
                    onClick={() => handleOpenEdit(item)}
                  >
                    Edit
                  </button>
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

      <SavedSearchFormModal
        open={formOpen}
        mode={formMode}
        initialItem={editingItem}
        categories={categories}
        submitting={mutating}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmitForm}
      />

      <DeleteSavedSearchDialog
        target={deleteTarget}
        deleting={mutating}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={(item) => void handleConfirmDelete(item)}
      />
    </section>
  )
}

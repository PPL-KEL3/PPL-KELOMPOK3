'use client'

import type { SavedSearchItem } from '@/types/saved-search'

interface DeleteSavedSearchDialogProps {
  target: SavedSearchItem | null
  deleting: boolean
  onCancel: () => void
  onConfirm: (item: SavedSearchItem) => void
}

export function DeleteSavedSearchDialog({
  target,
  deleting,
  onCancel,
  onConfirm,
}: DeleteSavedSearchDialogProps) {
  if (!target) return null

  return (
    <div
      className="sav-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-saved-search-title"
    >
      <div className="sav-modal">
        <span className="dash-card__eyebrow">Konfirmasi Hapus</span>
        <h3 id="delete-saved-search-title" style={{ marginTop: '6px' }}>
          Hapus pencarian tersimpan?
        </h3>
        <p>
          Pencarian <strong>&ldquo;{target.name}&rdquo;</strong> akan dihapus
          dari daftar pencarian tersimpan milikmu.
        </p>

        <div className="sav-modal__actions">
          <button
            type="button"
            className="sav-secondary-btn"
            onClick={onCancel}
            disabled={deleting}
          >
            Batal
          </button>
          <button
            type="button"
            className="sav-danger-btn"
            onClick={() => onConfirm(target)}
            disabled={deleting}
          >
            {deleting ? 'Menghapus...' : 'Ya, Hapus'}
          </button>
        </div>
      </div>
    </div>
  )
}

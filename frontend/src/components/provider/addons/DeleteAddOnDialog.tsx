'use client'

import { useEffect, useId } from 'react'
import { AlertIcon, CloseIcon } from '@/components/ui/AuthIcons'
import { TrashIcon } from '@/components/provider/services/ServiceIcons'
import { formatAddOnPrice } from '@/lib/addon-utils'
import type { AddOnItem } from '@/types/addon'

interface DeleteAddOnDialogProps {
  open: boolean
  item: AddOnItem | null
  serviceName: string
  submitting?: boolean
  errorMessage?: string | null
  onCancel: () => void
  onConfirm: (item: AddOnItem) => void
}

export function DeleteAddOnDialog({
  open,
  item,
  serviceName,
  submitting = false,
  errorMessage = null,
  onCancel,
  onConfirm,
}: DeleteAddOnDialogProps) {
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault()
        onCancel()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onCancel, submitting])

  if (!open || !item) return null

  return (
    <div
      className="ao-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onCancel()
      }}
    >
      <div
        className="ao-modal ao-modal--confirm"
        data-testid="ao-delete-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="ao-modal__header">
          <div className="ao-modal__title-group">
            <span
              className="ao-modal__icon ao-modal__icon--danger"
              aria-hidden="true"
            >
              <TrashIcon size={20} />
            </span>
            <div>
              <span className="dash-card__eyebrow ao-eyebrow--danger">
                Konfirmasi Penghapusan
              </span>
              <h2 id={titleId} className="ao-modal__title">
                Hapus Layanan Tambahan?
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="ao-modal__close"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Tutup dialog hapus layanan tambahan"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div id={descId} className="ao-delete-body">
          <div className="ao-delete-target" data-testid="ao-delete-target">
            <strong>{item.name}</strong>
            <span>
              {serviceName} &bull; {formatAddOnPrice(item.price)}
            </span>
          </div>

          <p className="ao-delete-note">
            Layanan tambahan ini hilang dari daftar dan tidak tampil ke
            pelanggan. Transaksi yang sudah dibuat tetap tercatat, dan kamu bisa
            memakai nama ini lagi nanti.
          </p>

          {errorMessage && (
            <div
              className="ao-alert"
              role="alert"
              data-testid="ao-delete-error"
            >
              <AlertIcon size={16} />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <div className="ao-modal__actions">
          <button
            type="button"
            className="ao-btn ao-btn--secondary"
            data-testid="ao-delete-cancel"
            onClick={onCancel}
            disabled={submitting}
          >
            Batal
          </button>
          <button
            type="button"
            className="ao-btn ao-btn--danger"
            data-testid="ao-delete-confirm"
            onClick={() => onConfirm(item)}
            disabled={submitting}
          >
            <TrashIcon size={16} />
            <span>{submitting ? 'Menghapus...' : 'Hapus Add-on'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

'use client'

import { useEffect, useId } from 'react'
import { CloseIcon } from '@/components/ui/AuthIcons'
import { TrashIcon } from '@/components/provider/services/ServiceIcons'
import { formatRupiah } from '@/data/mock-services'
import type { OpenRequestOfferItem } from '@/types/open-request-offer'

interface WithdrawOfferDialogProps {
  open: boolean
  offer: OpenRequestOfferItem | null
  submitting?: boolean
  onCancel: () => void
  onConfirm: (offer: OpenRequestOfferItem) => void
}

export function WithdrawOfferDialog({
  open,
  offer,
  submitting = false,
  onCancel,
  onConfirm,
}: WithdrawOfferDialogProps) {
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault()
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, submitting, onCancel])

  if (!open || !offer) return null

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onCancel()
      }}
    >
      <div className="modal-card" style={{ maxWidth: '440px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ color: '#ef4444', display: 'flex', alignItems: 'center' }}>
              <TrashIcon size={18} />
            </span>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.15rem' }}>
              Tarik Penawaran
            </h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Tutup konfirmasi tarik penawaran"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p id={descId} style={{ fontSize: '0.925rem', color: '#475569', lineHeight: 1.5 }}>
            Apakah Anda yakin ingin menarik penawaran senilai{' '}
            <strong>{formatRupiah(offer.price)}</strong>?
          </p>
          <div
            style={{
              padding: '12px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '6px',
              marginTop: '10px',
              fontSize: '0.85rem',
              color: '#64748b',
            }}
          >
            "{offer.message}"
          </div>
        </div>

        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
          <button type="button" className="btn btn--secondary" onClick={onCancel} disabled={submitting}>
            Batal
          </button>
          <button
            type="button"
            className="btn btn--danger"
            data-testid="confirm-withdraw-offer-btn"
            style={{ backgroundColor: '#ef4444', color: '#fff', border: 'none' }}
            onClick={() => onConfirm(offer)}
            disabled={submitting}
          >
            {submitting ? 'Menarik…' : 'Ya, Tarik Penawaran'}
          </button>
        </div>
      </div>
    </div>
  )
}

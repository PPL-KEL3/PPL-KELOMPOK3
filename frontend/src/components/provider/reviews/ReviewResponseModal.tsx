'use client'

import { useEffect, useId, useState, type FormEvent } from 'react'
import { CloseIcon } from '@/components/ui/AuthIcons'
import { RatingStars } from '@/components/customer/reviews/RatingStars'
import type { ReviewItem } from '@/types/review'

interface ReviewResponseModalProps {
  open: boolean
  review: ReviewItem | null
  mode: 'create' | 'edit'
  submitting?: boolean
  onClose: () => void
  onSubmit: (reviewId: string, comment: string, mode: 'create' | 'edit') => Promise<boolean>
}

export function ReviewResponseModal({
  open,
  review,
  mode,
  submitting = false,
  onClose,
  onSubmit,
}: ReviewResponseModalProps) {
  const titleId = useId()
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (review && open) {
      setComment(mode === 'edit' && review.response ? review.response.comment : '')
      setError(null)
    }
  }, [review, mode, open])

  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, submitting, onClose])

  if (!open || !review) return null

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!review) return
    setError(null)

    const trimmed = comment.trim()
    if (trimmed.length < 5) {
      setError('Tanggapan ulasan minimal 5 karakter.')
      return
    }
    if (trimmed.length > 1000) {
      setError('Tanggapan ulasan maksimal 1000 karakter.')
      return
    }

    const ok = await onSubmit(review.id, trimmed, mode)
    if (ok) {
      onClose()
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose()
      }}
    >
      <div className="modal-card" style={{ maxWidth: '500px' }}>
        <div className="modal-header">
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.2rem' }}>
              {mode === 'edit' ? 'Ubah Tanggapan Ulasan' : 'Beri Tanggapan Ulasan'}
            </h2>
            <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '2px' }}>
              {review.serviceName} • {review.customerName}
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup form tanggapan ulasan"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Ringkasan ulasan pelanggan */}
            <div
              style={{
                padding: '12px 14px',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{ fontWeight: 600, fontSize: '0.875rem', color: '#0f172a' }}>
                  Ulasan {review.customerName}
                </span>
                <RatingStars value={review.rating} readOnly size={15} />
              </div>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569', lineHeight: 1.45 }}>
                "{review.comment}"
              </p>
            </div>

            {error && (
              <div
                role="alert"
                style={{
                  padding: '10px 14px',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #f87171',
                  borderRadius: '6px',
                  color: '#b91c1c',
                  fontSize: '0.85rem',
                }}
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="provider-review-response-comment"
                style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '0.875rem' }}
              >
                Tanggapan Anda
              </label>
              <textarea
                id="provider-review-response-comment"
                data-testid="review-response-textarea"
                rows={4}
                className="input"
                placeholder="Tulis tanggapan profesional Anda terhadap ulasan pelanggan ini..."
                value={comment}
                maxLength={1000}
                onChange={(e) => setComment(e.target.value)}
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.9rem',
                  resize: 'vertical',
                }}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.75rem',
                  color: '#94a3b8',
                  marginTop: '4px',
                }}
              >
                <span>Minimal 5 karakter</span>
                <span>{comment.length}/1000 karakter</span>
              </div>
            </div>
          </div>

          <div
            className="modal-footer"
            style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}
          >
            <button
              type="button"
              className="btn btn--secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              data-testid="submit-review-response-btn"
              disabled={submitting}
              style={{ backgroundColor: 'var(--auth-primary, #245b45)', color: '#fff', border: 'none' }}
            >
              {submitting
                ? 'Menyimpan…'
                : mode === 'edit'
                  ? 'Simpan Tanggapan'
                  : 'Kirim Tanggapan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

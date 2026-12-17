'use client'

import { useEffect, useId, useState, type FormEvent } from 'react'
import { CloseIcon } from '@/components/ui/AuthIcons'
import { formatRupiah } from '@/data/mock-services'
import type { OpenRequestOfferItem, ProviderOpenRequestItem } from '@/types/open-request-offer'

interface OfferFormModalProps {
  open: boolean
  request: ProviderOpenRequestItem | null
  existingOffer?: OpenRequestOfferItem | null
  submitting?: boolean
  onClose: () => void
  onSubmit: (payload: { price: number; message: string }) => Promise<boolean>
}

export function OfferFormModal({
  open,
  request,
  existingOffer = null,
  submitting = false,
  onClose,
  onSubmit,
}: OfferFormModalProps) {
  const titleId = useId()
  const [priceText, setPriceText] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)

  const isEdit = Boolean(existingOffer)

  useEffect(() => {
    if (open && request) {
      setPriceText(existingOffer ? String(existingOffer.price) : String(request.budget || ''))
      setMessage(existingOffer ? existingOffer.message : '')
      setError(null)
    }
  }, [open, request, existingOffer])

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

  if (!open || !request) return null

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    const priceNum = Number(priceText.replace(/[^\d]/g, ''))
    if (!Number.isInteger(priceNum) || priceNum < 1000 || priceNum > 1000000000) {
      setError('Harga penawaran minimal Rp 1.000 dan maksimal Rp 1.000.000.000.')
      return
    }

    const trimmed = message.trim()
    if (trimmed.length < 10) {
      setError('Deskripsi penawaran minimal 10 karakter.')
      return
    }
    if (trimmed.length > 1500) {
      setError('Deskripsi penawaran maksimal 1500 karakter.')
      return
    }

    const ok = await onSubmit({ price: priceNum, message: trimmed })
    if (ok) onClose()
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
      <div className="modal-card" style={{ maxWidth: '520px' }}>
        <div className="modal-header">
          <div>
            <h2 id={titleId} style={{ margin: 0, fontSize: '1.2rem' }}>
              {isEdit ? 'Ubah Penawaran' : 'Ajukan Penawaran'}
            </h2>
            <div style={{ fontSize: '0.85rem', color: '#64748b', marginTop: '2px' }}>
              Lokasi: {request.location} • Anggaran: {formatRupiah(request.budget)}
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            disabled={submitting}
            aria-label="Tutup form penawaran"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div
              style={{
                padding: '12px 14px',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                fontSize: '0.85rem',
                color: '#334155',
              }}
            >
              <strong style={{ display: 'block', marginBottom: '4px', color: '#0f172a' }}>
                Kebutuhan Pelanggan:
              </strong>
              {request.requirements}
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
                htmlFor="offer-price-input"
                style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '0.875rem' }}
              >
                Harga Penawaran (Rp)
              </label>
              <input
                id="offer-price-input"
                data-testid="offer-price-input"
                type="number"
                min={1000}
                max={1000000000}
                className="input"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value)}
                disabled={submitting}
                placeholder="Contoh: 150000"
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.9rem',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="offer-message-input"
                style={{ display: 'block', marginBottom: '6px', fontWeight: 600, fontSize: '0.875rem' }}
              >
                Rincian Penawaran & Estimasi Pengerjaan
              </label>
              <textarea
                id="offer-message-input"
                data-testid="offer-message-input"
                rows={4}
                className="input"
                value={message}
                maxLength={1500}
                onChange={(e) => setMessage(e.target.value)}
                disabled={submitting}
                placeholder="Jelaskan layanan, rincian biaya, dan estimasi waktu pengerjaan Anda..."
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.9rem',
                  resize: 'vertical',
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#94a3b8', marginTop: '4px' }}>
                <span>Minimal 10 karakter</span>
                <span>{message.length}/1500 karakter</span>
              </div>
            </div>
          </div>

          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
            <button type="button" className="btn btn--secondary" onClick={onClose} disabled={submitting}>
              Batal
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              data-testid="submit-offer-btn"
              disabled={submitting}
              style={{ backgroundColor: 'var(--auth-primary, #245b45)', color: '#fff', border: 'none' }}
            >
              {submitting ? 'Menyimpan…' : isEdit ? 'Simpan Perubahan' : 'Kirim Penawaran'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

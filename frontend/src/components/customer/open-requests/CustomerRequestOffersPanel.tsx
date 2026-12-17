'use client'

import { useState } from 'react'
import { openRequestOfferApi } from '@/lib/api'
import { formatRupiah } from '@/data/mock-services'
import { useToast } from '@/components/ui/ToastProvider'
import type { OpenRequestOfferItem } from '@/types/open-request-offer'

export function CustomerRequestOffersPanel({
  requestId,
  requestStatus,
}: {
  requestId: string
  requestStatus: string
}) {
  const toast = useToast()
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [offers, setOffers] = useState<OpenRequestOfferItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [selectingId, setSelectingId] = useState<string | null>(null)

  async function loadOffers() {
    setLoading(true)
    setError(null)
    try {
      const res = await openRequestOfferApi.listOffersForRequest(requestId)
      setOffers(res.offers)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat penawaran masuk.')
    } finally {
      setLoading(false)
    }
  }

  async function handleToggle() {
    const next = !expanded
    setExpanded(next)
    if (next) {
      await loadOffers()
    }
  }

  async function handleAccept(offerId: string) {
    setSelectingId(offerId)
    try {
      const res = await openRequestOfferApi.acceptOffer(offerId)
      toast.success(res.message)
      await loadOffers()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memilih penawaran.')
    } finally {
      setSelectingId(null)
    }
  }

  return (
    <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
      <button
        type="button"
        className="booking-secondary"
        data-testid={`view-offers-btn-${requestId}`}
        onClick={() => void handleToggle()}
        style={{
          color: 'var(--auth-primary, #245b45)',
          borderColor: 'var(--auth-primary, #245b45)',
          fontWeight: 600,
        }}
      >
        {expanded ? 'Sembunyikan Penawaran' : 'Lihat Penawaran Masuk'}
      </button>

      {expanded && (
        <div
          data-testid={`incoming-offers-panel-${requestId}`}
          style={{
            marginTop: '12px',
            padding: '12px 14px',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          {loading ? (
            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Memuat penawaran masuk...</div>
          ) : error ? (
            <div style={{ fontSize: '0.85rem', color: '#b91c1c' }}>{error}</div>
          ) : offers.length === 0 ? (
            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
              Belum ada penawaran masuk dari penyedia jasa.
            </div>
          ) : (
            offers.map((offer) => (
              <div
                key={offer.id}
                data-testid={`incoming-offer-${offer.id}`}
                style={{
                  padding: '12px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>{offer.providerName}</strong>
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--auth-primary, #245b45)' }}>
                    {formatRupiah(offer.price)}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#334155', lineHeight: 1.45 }}>
                  {offer.message}
                </p>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                  <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
                    Status: {offer.status === 'accepted' ? 'Dipilih' : offer.status === 'rejected' ? 'Ditolak' : 'Menunggu'}
                  </span>
                  {requestStatus === 'open' && offer.status === 'pending' && (
                    <button
                      type="button"
                      className="booking-submit"
                      data-testid={`accept-offer-btn-${offer.id}`}
                      disabled={selectingId === offer.id}
                      onClick={() => void handleAccept(offer.id)}
                      style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                    >
                      {selectingId === offer.id ? 'Memilih…' : 'Pilih Penawaran'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

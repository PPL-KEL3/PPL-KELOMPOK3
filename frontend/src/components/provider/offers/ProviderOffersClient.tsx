'use client'

import { useCallback, useEffect, useState } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { ApiError, openRequestOfferApi } from '@/lib/api'
import { useToast } from '@/components/ui/ToastProvider'
import { formatRupiah } from '@/data/mock-services'
import { OfferFormModal } from './OfferFormModal'
import { WithdrawOfferDialog } from './WithdrawOfferDialog'
import type { OpenRequestOfferItem, ProviderOpenRequestItem } from '@/types/open-request-offer'

const OFFER_STATUS_LABELS: Record<OpenRequestOfferItem['status'], string> = {
  pending: 'Menunggu Pilihan Pelanggan',
  accepted: 'Dipilih Pelanggan',
  rejected: 'Tidak Dipilih',
  withdrawn: 'Ditarik',
}

export function ProviderOffersClient() {
  const toast = useToast()
  const [requests, setRequests] = useState<ProviderOpenRequestItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalState, setModalState] = useState<{
    open: boolean
    request: ProviderOpenRequestItem | null
    existingOffer: OpenRequestOfferItem | null
  }>({ open: false, request: null, existingOffer: null })
  const [withdrawingOffer, setWithdrawingOffer] = useState<OpenRequestOfferItem | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await openRequestOfferApi.listOpenRequests()
      setRequests(res.requests)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat permintaan terbuka.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  async function handleSubmitOffer(payload: { price: number; message: string }): Promise<boolean> {
    if (!modalState.request) return false
    setSubmitting(true)
    try {
      const res = modalState.existingOffer
        ? await openRequestOfferApi.updateOffer(modalState.existingOffer.id, payload)
        : await openRequestOfferApi.createOffer(modalState.request.id, payload)
      toast.success(res.message)
      await loadData()
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan penawaran.')
      return false
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirmWithdraw(offer: OpenRequestOfferItem) {
    setSubmitting(true)
    try {
      const res = await openRequestOfferApi.withdrawOffer(offer.id)
      toast.success(res.message)
      setWithdrawingOffer(null)
      await loadData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menarik penawaran.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DashboardShell
      eyebrow="Penawaran Layanan"
      title="Permintaan Jasa Terbuka"
      description="Lihat kebutuhan jasa yang dipublikasikan pelanggan dan ajukan penawaran harga terbaik Anda."
    >
      <div style={{ marginTop: '20px', paddingBottom: '40px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', backgroundColor: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0', color: '#64748b' }}>
            Memuat daftar permintaan terbuka...
          </div>
        ) : error ? (
          <div style={{ padding: '24px', backgroundColor: '#fef2f2', border: '1px solid #f87171', borderRadius: '10px', color: '#b91c1c' }}>
            <p style={{ margin: '0 0 8px 0', fontWeight: 600 }}>Gagal Memuat Permintaan Terbuka</p>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>{error}</p>
            <button type="button" onClick={() => void loadData()} style={{ marginTop: '12px', padding: '6px 14px', backgroundColor: '#b91c1c', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}>
              Coba Lagi
            </button>
          </div>
        ) : requests.length === 0 ? (
          <div style={{ padding: '50px 20px', textAlign: 'center', backgroundColor: '#fff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
            <h2 style={{ fontSize: '1.15rem', color: '#0f172a', margin: '0 0 6px 0' }}>Belum Ada Permintaan Terbuka</h2>
            <p style={{ color: '#64748b', fontSize: '0.9rem', margin: 0 }}>
              Permintaan jasa terbuka dari pelanggan akan muncul di halaman ini.
            </p>
          </div>
        ) : (
          requests.map((req) => {
            const offer = req.myOffer
            const hasActiveOffer = offer && offer.status !== 'withdrawn'
            return (
              <article
                key={req.id}
                data-testid={`open-request-card-${req.id}`}
                style={{
                  padding: '20px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>
                      Lokasi: {req.location}
                    </div>
                    <h3 style={{ margin: '4px 0 0 0', fontSize: '1.05rem', color: '#0f172a' }}>
                      Anggaran Pelanggan: {formatRupiah(req.budget)}
                    </h3>
                  </div>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, padding: '4px 10px', borderRadius: '999px', backgroundColor: '#ecfdf5', color: '#065f46' }}>
                    Terbuka
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: '0.92rem', color: '#334155', lineHeight: 1.5 }}>
                  {req.requirements}
                </p>

                {hasActiveOffer ? (
                  <div
                    data-testid={`my-offer-box-${offer.id}`}
                    style={{
                      padding: '14px',
                      backgroundColor: '#f8fafc',
                      borderLeft: '3px solid var(--auth-primary, #245b45)',
                      borderRadius: '0 8px 8px 0',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--auth-primary, #245b45)' }}>
                        Penawaran Anda: {formatRupiah(offer.price)}
                      </span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 600, padding: '2px 8px', borderRadius: '4px', backgroundColor: '#e2e8f0', color: '#334155' }}>
                        {OFFER_STATUS_LABELS[offer.status]}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.875rem', color: '#334155' }}>{offer.message}</p>
                    {offer.canEdit && (
                      <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                        <button
                          type="button"
                          data-testid={`edit-offer-btn-${offer.id}`}
                          onClick={() => setModalState({ open: true, request: req, existingOffer: offer })}
                          style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', backgroundColor: '#fff', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Ubah Penawaran
                        </button>
                        <button
                          type="button"
                          data-testid={`withdraw-offer-btn-${offer.id}`}
                          onClick={() => setWithdrawingOffer(offer)}
                          style={{ padding: '6px 12px', borderRadius: '6px', border: '1px solid #dc2626', backgroundColor: '#dc2626', color: '#ffffff', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Tarik Penawaran
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      data-testid={`create-offer-btn-${req.id}`}
                      onClick={() => setModalState({ open: true, request: req, existingOffer: null })}
                      style={{
                        padding: '8px 16px',
                        borderRadius: '8px',
                        backgroundColor: 'var(--auth-primary, #245b45)',
                        color: '#ffffff',
                        border: 'none',
                        fontSize: '0.85rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      Ajukan Penawaran
                    </button>
                  </div>
                )}
              </article>
            )
          })
        )}
      </div>

      <OfferFormModal
        open={modalState.open}
        request={modalState.request}
        existingOffer={modalState.existingOffer}
        submitting={submitting}
        onClose={() => setModalState({ open: false, request: null, existingOffer: null })}
        onSubmit={handleSubmitOffer}
      />

      <WithdrawOfferDialog
        open={Boolean(withdrawingOffer)}
        offer={withdrawingOffer}
        submitting={submitting}
        onCancel={() => setWithdrawingOffer(null)}
        onConfirm={(off) => void handleConfirmWithdraw(off)}
      />
    </DashboardShell>
  )
}

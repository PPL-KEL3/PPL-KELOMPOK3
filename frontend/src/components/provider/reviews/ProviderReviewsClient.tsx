'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { ApiError, reviewsApi } from '@/lib/api'
import { useToast } from '@/components/ui/ToastProvider'
import { RatingStars } from '@/components/customer/reviews/RatingStars'
import { ReviewCard } from '@/components/customer/reviews/ReviewCard'
import { ReviewResponseModal } from './ReviewResponseModal'
import { DeleteReviewResponseDialog } from './DeleteReviewResponseDialog'
import type { ProviderReviewStats, ReviewItem } from '@/types/review'

type FilterTab = 'all' | 'unanswered' | 'answered'

export function ProviderReviewsClient() {
  const toast = useToast()

  const [reviews, setReviews] = useState<ReviewItem[]>([])
  const [stats, setStats] = useState<ProviderReviewStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<FilterTab>('all')

  const [responseModal, setResponseModal] = useState<{
    open: boolean
    review: ReviewItem | null
    mode: 'create' | 'edit'
  }>({ open: false, review: null, mode: 'create' })
  const [deletingReview, setDeletingReview] = useState<ReviewItem | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const loadProviderReviews = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await reviewsApi.getMyProviderReviews()
      setReviews(res.reviews)
      setStats(res.stats)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat ulasan layanan Anda.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadProviderReviews()
  }, [loadProviderReviews])

  const counts = useMemo(() => {
    const answered = reviews.filter((r) => Boolean(r.response)).length
    return {
      all: reviews.length,
      answered,
      unanswered: reviews.length - answered,
    }
  }, [reviews])

  const visibleReviews = useMemo(() => {
    if (filter === 'unanswered') return reviews.filter((r) => !r.response)
    if (filter === 'answered') return reviews.filter((r) => Boolean(r.response))
    return reviews
  }, [reviews, filter])

  async function handleSubmitResponse(
    reviewId: string,
    comment: string,
    mode: 'create' | 'edit'
  ): Promise<boolean> {
    setSubmitting(true)
    try {
      const res =
        mode === 'edit'
          ? await reviewsApi.updateResponse(reviewId, { comment })
          : await reviewsApi.createResponse(reviewId, { comment })
      toast.success(res.message)
      await loadProviderReviews()
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan tanggapan.')
      return false
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirmDelete(review: ReviewItem) {
    setSubmitting(true)
    try {
      const res = await reviewsApi.deleteResponse(review.id)
      toast.success(res.message)
      setDeletingReview(null)
      await loadProviderReviews()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus tanggapan.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <DashboardShell
      eyebrow="Reputasi & Ulasan"
      title="Ulasan Pelanggan"
      description="Lihat masukan pelanggan atas layanan Anda dan berikan tanggapan resmi secara profesional."
    >
      <div style={{ paddingBottom: '40px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* Summary Stats */}
        {stats && (
          <div
            style={{
              padding: '20px',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '24px',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
              <div style={{ textAlign: 'center', minWidth: '90px' }}>
                <div style={{ fontSize: '2.25rem', fontWeight: 800, color: '#0f172a', lineHeight: 1 }}>
                  {stats.totalReviews > 0 ? stats.averageRating.toFixed(1) : '0.0'}
                </div>
                <div style={{ marginTop: '6px' }}>
                  <RatingStars value={Math.round(stats.averageRating)} readOnly size={16} />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                  {stats.totalReviews} Total Ulasan
                </span>
                <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                  {counts.answered} sudah ditanggapi • {counts.unanswered} belum ditanggapi
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {(
                [
                  { id: 'all', label: `Semua (${counts.all})` },
                  { id: 'unanswered', label: `Belum Ditanggapi (${counts.unanswered})` },
                  { id: 'answered', label: `Sudah Ditanggapi (${counts.answered})` },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: active ? '1px solid var(--auth-primary, #245b45)' : '1px solid #cbd5e1',
                      backgroundColor: active ? 'var(--auth-primary, #245b45)' : '#ffffff',
                      color: active ? '#ffffff' : '#334155',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Content */}
        {loading ? (
          <div
            style={{
              padding: '40px',
              textAlign: 'center',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
              color: '#64748b',
            }}
          >
            Memuat ulasan pelanggan...
          </div>
        ) : error ? (
          <div
            style={{
              padding: '24px',
              backgroundColor: '#fef2f2',
              border: '1px solid #f87171',
              borderRadius: '10px',
              color: '#b91c1c',
            }}
          >
            <p style={{ margin: '0 0 8px 0', fontWeight: 600 }}>Gagal Memuat Ulasan</p>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>{error}</p>
            <button
              type="button"
              onClick={() => void loadProviderReviews()}
              style={{
                marginTop: '12px',
                padding: '6px 14px',
                backgroundColor: '#b91c1c',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Coba Lagi
            </button>
          </div>
        ) : visibleReviews.length === 0 ? (
          <div
            style={{
              padding: '50px 20px',
              textAlign: 'center',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              border: '1px solid #e2e8f0',
            }}
          >
            <div style={{ fontSize: '2.5rem', marginBottom: '10px' }}>💬</div>
            <h2 style={{ fontSize: '1.15rem', color: '#0f172a', margin: '0 0 6px 0' }}>
              {reviews.length === 0
                ? 'Belum Ada Ulasan Masuk'
                : 'Tidak Ada Ulasan pada Filter Ini'}
            </h2>
            <p style={{ color: '#64748b', fontSize: '0.9rem', margin: 0 }}>
              {reviews.length === 0
                ? 'Ulasan dari pelanggan yang memesan layanan Anda akan muncul di halaman ini.'
                : 'Pilih filter lain untuk melihat seluruh daftar ulasan.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {visibleReviews.map((r) => (
              <ReviewCard
                key={r.id}
                review={r}
                canRespond={true}
                onRespond={(item) =>
                  setResponseModal({ open: true, review: item, mode: 'create' })
                }
                onEditResponse={(item) =>
                  setResponseModal({ open: true, review: item, mode: 'edit' })
                }
                onDeleteResponse={(item) => setDeletingReview(item)}
              />
            ))}
          </div>
        )}
      </div>

      <ReviewResponseModal
        open={responseModal.open}
        review={responseModal.review}
        mode={responseModal.mode}
        submitting={submitting}
        onClose={() => setResponseModal({ open: false, review: null, mode: 'create' })}
        onSubmit={handleSubmitResponse}
      />

      <DeleteReviewResponseDialog
        open={Boolean(deletingReview)}
        review={deletingReview}
        submitting={submitting}
        onCancel={() => setDeletingReview(null)}
        onConfirm={(rev) => void handleConfirmDelete(rev)}
      />
    </DashboardShell>
  )
}

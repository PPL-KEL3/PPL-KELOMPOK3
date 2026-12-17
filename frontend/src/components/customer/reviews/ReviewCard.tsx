'use client'

import { RatingStars } from './RatingStars'
import { EditIcon, TrashIcon } from '@/components/provider/services/ServiceIcons'
import type { ReviewItem } from '@/types/review'

interface ReviewCardProps {
  review: ReviewItem
  isOwner?: boolean
  onEdit?: (review: ReviewItem) => void
  onDelete?: (review: ReviewItem) => void
  canRespond?: boolean
  onRespond?: (review: ReviewItem) => void
  onEditResponse?: (review: ReviewItem) => void
  onDeleteResponse?: (review: ReviewItem) => void
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return iso
  }
}

export function ReviewCard({
  review,
  isOwner = false,
  onEdit,
  onDelete,
  canRespond = false,
  onRespond,
  onEditResponse,
  onDeleteResponse,
}: ReviewCardProps) {
  return (
    <article
      style={{
        padding: '16px',
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.95rem' }}>
              {review.customerName}
            </span>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>•</span>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {formatDate(review.createdAt)}
            </span>
            {review.isEdited && (
              <span
                style={{
                  fontSize: '0.7rem',
                  padding: '2px 6px',
                  borderRadius: '4px',
                  backgroundColor: '#f1f5f9',
                  color: '#64748b',
                }}
                title={`Ulasan telah disunting ${review.editCount} kali`}
              >
                (Diedit)
              </span>
            )}
          </div>
          <div style={{ marginTop: '4px' }}>
            <RatingStars value={review.rating} readOnly size={16} />
          </div>
        </div>

        {isOwner && (
          <div style={{ display: 'flex', gap: '4px' }}>
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(review)}
                title="Ubah ulasan"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '4px',
                  cursor: 'pointer',
                  color: '#64748b',
                }}
              >
                <EditIcon size={16} />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(review)}
                title="Tarik ulasan"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '4px',
                  cursor: 'pointer',
                  color: '#ef4444',
                }}
              >
                <TrashIcon size={16} />
              </button>
            )}
          </div>
        )}
      </div>

      {review.serviceName && (
        <div style={{ fontSize: '12px', color: 'var(--auth-primary, #245b45)', fontWeight: 700 }}>
          Layanan: {review.serviceName}
        </div>
      )}

      <p style={{ margin: 0, fontSize: '0.9rem', color: '#334155', lineHeight: 1.5 }}>
        "{review.comment}"
      </p>

      {review.response && (
        <div
          data-testid={`review-response-${review.id}`}
          style={{
            marginTop: '4px',
            padding: '12px 14px',
            backgroundColor: '#f8fafc',
            borderLeft: '3px solid var(--auth-primary, #245b45)',
            borderRadius: '0 8px 8px 0',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--auth-primary, #245b45)' }}>
                Tanggapan Penyedia Jasa
              </span>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>•</span>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                {formatDate(review.response.createdAt)}
              </span>
              {review.response.isEdited && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    backgroundColor: '#e2e8f0',
                    color: '#475569',
                  }}
                >
                  (Diedit)
                </span>
              )}
            </div>

            {canRespond && (
              <div style={{ display: 'flex', gap: '6px' }}>
                {onEditResponse && (
                  <button
                    type="button"
                    onClick={() => onEditResponse(review)}
                    title="Ubah tanggapan"
                    data-testid={`edit-response-btn-${review.id}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: '#334155',
                      cursor: 'pointer',
                    }}
                  >
                    <EditIcon size={13} />
                    <span>Ubah</span>
                  </button>
                )}
                {onDeleteResponse && (
                  <button
                    type="button"
                    onClick={() => onDeleteResponse(review)}
                    title="Hapus tanggapan"
                    data-testid={`delete-response-btn-${review.id}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: '#ffffff',
                      border: '1px solid #fecaca',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      color: '#dc2626',
                      cursor: 'pointer',
                    }}
                  >
                    <TrashIcon size={13} />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <p style={{ margin: 0, fontSize: '0.875rem', color: '#334155', lineHeight: 1.5 }}>
            {review.response.comment}
          </p>
        </div>
      )}

      {canRespond && !review.response && onRespond && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
          <button
            type="button"
            onClick={() => onRespond(review)}
            data-testid={`respond-review-btn-${review.id}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 14px',
              borderRadius: '8px',
              backgroundColor: 'var(--auth-primary, #245b45)',
              color: '#ffffff',
              border: 'none',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Beri Tanggapan
          </button>
        </div>
      )}
    </article>
  )
}

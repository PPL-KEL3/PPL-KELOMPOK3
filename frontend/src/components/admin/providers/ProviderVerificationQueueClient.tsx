'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { useToast } from '@/components/ui/ToastProvider'
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  InfoIcon,
  RefreshIcon,
  ShieldIcon,
  XCircleIcon,
} from '@/components/ui/AuthIcons'
import { ApiError, providerVerificationApi } from '@/lib/api'
import type {
  ProviderVerificationRequest,
  VerificationListResult,
  VerificationListStatus,
} from '@/types/provider-verification'

const TABS: Array<{ value: VerificationListStatus; label: string }> = [
  { value: 'pending', label: 'Menunggu' },
  { value: 'approved', label: 'Disetujui' },
  { value: 'rejected', label: 'Ditolak' },
  { value: 'withdrawn', label: 'Ditarik' },
  { value: 'all', label: 'Semua' },
]

const STATUS_LABELS: Record<ProviderVerificationRequest['status'], string> = {
  pending: 'Menunggu',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  withdrawn: 'Ditarik',
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Terjadi kesalahan. Silakan coba lagi.'
}

export function ProviderVerificationQueueClient() {
  const toast = useToast()
  const [status, setStatus] = useState<VerificationListStatus>('pending')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<VerificationListResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<ProviderVerificationRequest | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [actionBusy, setActionBusy] = useState<'approve' | 'reject' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    providerVerificationApi
      .adminList({ status, search, page, pageSize: 10 })
      .then((data) => {
        if (!cancelled) setResult(data)
      })
      .catch((caught) => {
        if (!cancelled) {
          setResult(null)
          setError(errorMessage(caught))
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [page, reloadKey, search, status])

  useEffect(() => {
    if (!result) return
    setSelectedId((current) => {
      if (current && result.requests.some((item) => item.id === current)) {
        return current
      }
      return result.requests[0]?.id ?? null
    })
  }, [result])

  useEffect(() => {
    let cancelled = false
    if (!selectedId) {
      setDetail(null)
      setDetailError(null)
      return
    }

    setDetailLoading(true)
    setDetailError(null)
    setActionError(null)
    setReason('')

    providerVerificationApi
      .adminGet(selectedId)
      .then((data) => {
        if (!cancelled) setDetail(data.verification)
      })
      .catch((caught) => {
        if (!cancelled) {
          setDetail(null)
          setDetailError(errorMessage(caught))
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [selectedId, reloadKey])

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1)
  }, [])

  async function approve() {
    if (!detail || actionBusy) return
    if (
      !window.confirm(
        `Setujui verifikasi ${detail.businessName}? Profil dan layanan penyedia akan dapat tampil ke publik.`
      )
    ) {
      return
    }

    setActionBusy('approve')
    setActionError(null)
    try {
      const response = await providerVerificationApi.adminApprove(detail.id)
      toast.success(response.message)
      reload()
    } catch (caught) {
      const message = errorMessage(caught)
      setActionError(message)
      toast.error(message)
    } finally {
      setActionBusy(null)
    }
  }

  async function reject() {
    if (!detail || actionBusy) return
    if (reason.trim().length < 10) {
      setActionError('Alasan penolakan minimal 10 karakter.')
      return
    }

    setActionBusy('reject')
    setActionError(null)
    try {
      const response = await providerVerificationApi.adminReject(
        detail.id,
        reason.trim()
      )
      toast.success(response.message)
      reload()
    } catch (caught) {
      const message = errorMessage(caught)
      setActionError(message)
      toast.error(message)
    } finally {
      setActionBusy(null)
    }
  }

  const counts = result?.counts
  const selectedPending = detail?.status === 'pending'

  return (
    <DashboardShell
      eyebrow="Provider Management"
      title="Antrean Verifikasi Penyedia"
      description="Periksa data usaha, identitas, dan dokumen penyedia. Hanya pengajuan yang disetujui yang dapat tampil kepada pelanggan."
    >
      <div className="av-workspace">
        <div className="av-breadcrumb">
          <Link href="/admin/dashboard" className="av-back-link">
            <ArrowLeftIcon size={16} />
            <span>Kembali ke Dashboard Admin</span>
          </Link>
          <span aria-current="page">Dashboard / Penyedia / Verifikasi</span>
        </div>

        <section className="av-stats" aria-label="Ringkasan verifikasi penyedia">
          <StatCard label="Menunggu" value={counts?.pending} tone="warning" />
          <StatCard label="Disetujui" value={counts?.approved} tone="success" />
          <StatCard label="Ditolak" value={counts?.rejected} tone="danger" />
          <StatCard label="Ditarik" value={counts?.withdrawn} tone="muted" />
          <StatCard label="Total pengajuan" value={counts?.all} tone="default" />
        </section>

        <section className="av-card av-filters" aria-label="Filter antrean">
          <div className="av-tabs" role="tablist" aria-label="Status pengajuan">
            {TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={status === tab.value}
                className={`av-tab${status === tab.value ? ' av-tab--active' : ''}`}
                onClick={() => {
                  setStatus(tab.value)
                  setPage(1)
                }}
              >
                {tab.label}
                {counts && (
                  <span>{tab.value === 'all' ? counts.all : counts[tab.value]}</span>
                )}
              </button>
            ))}
          </div>

          <div className="av-search">
            <label htmlFor="av-search-input">Cari pengajuan</label>
            <input
              id="av-search-input"
              type="search"
              value={searchInput}
              placeholder="Nama usaha, nama penyedia, atau email"
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <button type="button" className="av-btn av-btn--secondary" onClick={reload} disabled={loading}>
              <RefreshIcon size={15} />
              <span>Muat Ulang</span>
            </button>
          </div>
        </section>

        {error && (
          <section className="av-state av-state--error" role="alert">
            <AlertIcon size={24} />
            <div>
              <h2>Antrean gagal dimuat</h2>
              <p>{error}</p>
              <button type="button" className="av-btn av-btn--secondary" onClick={reload}>
                Coba Lagi
              </button>
            </div>
          </section>
        )}

        {!error && (
          <div className="av-layout">
            <section className="av-card av-queue" aria-labelledby="av-queue-title">
              <div className="av-card__header">
                <div>
                  <span className="dash-card__eyebrow">Daftar pengajuan</span>
                  <h2 id="av-queue-title">
                    {TABS.find((tab) => tab.value === status)?.label ?? 'Pengajuan'}
                  </h2>
                </div>
                <span className="av-count">{result?.pagination.total ?? 0} data</span>
              </div>

              {loading ? (
                <div className="av-state" role="status">
                  <span className="auth-spinner auth-spinner--large" />
                  <p>Memuat antrean verifikasi...</p>
                </div>
              ) : (result?.requests.length ?? 0) === 0 ? (
                <div className="av-state av-state--empty">
                  <ShieldIcon size={30} />
                  <h3>Tidak ada pengajuan</h3>
                  <p>
                    {status === 'pending'
                      ? 'Semua pengajuan sudah ditinjau. Pengajuan baru akan muncul di sini.'
                      : 'Belum ada data untuk filter ini.'}
                  </p>
                </div>
              ) : (
                <div className="av-list">
                  {result!.requests.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className={`av-list__item${selectedId === item.id ? ' av-list__item--active' : ''}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span className="av-list__avatar" aria-hidden="true">
                        {item.providerFullName
                          .split(' ')
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((part) => part[0]?.toUpperCase())
                          .join('') || 'PV'}
                      </span>
                      <span className="av-list__copy">
                        <strong>{item.businessName}</strong>
                        <small>{item.providerFullName} · {item.providerEmail}</small>
                        <span>Diajukan {formatDate(item.createdAt)}</span>
                      </span>
                      <span className={`av-badge av-badge--${item.status}`}>
                        {STATUS_LABELS[item.status]}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {result && result.pagination.totalPages > 1 && (
                <div className="av-pagination">
                  <button
                    type="button"
                    className="av-page-btn"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    <ArrowLeftIcon size={14} /> Sebelumnya
                  </button>
                  <span>
                    Halaman {result.pagination.page} dari {result.pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    className="av-page-btn"
                    disabled={page >= result.pagination.totalPages || loading}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Berikutnya <ArrowRightIcon size={14} />
                  </button>
                </div>
              )}
            </section>

            <section className="av-card av-detail" aria-labelledby="av-detail-title">
              <div className="av-card__header">
                <div>
                  <span className="dash-card__eyebrow">Detail pengajuan</span>
                  <h2 id="av-detail-title">
                    {detail ? detail.businessName : 'Pilih pengajuan'}
                  </h2>
                </div>
                {detail && (
                  <span className={`av-badge av-badge--${detail.status}`}>
                    {STATUS_LABELS[detail.status]}
                  </span>
                )}
              </div>

              {detailLoading ? (
                <div className="av-state" role="status">
                  <span className="auth-spinner auth-spinner--large" />
                  <p>Memuat detail pengajuan...</p>
                </div>
              ) : detailError ? (
                <div className="av-state av-state--error" role="alert">
                  <AlertIcon size={24} />
                  <p>{detailError}</p>
                </div>
              ) : !detail ? (
                <div className="av-state av-state--empty">
                  <InfoIcon size={28} />
                  <h3>Belum ada pengajuan dipilih</h3>
                  <p>Pilih salah satu pengajuan pada daftar untuk melihat detailnya.</p>
                </div>
              ) : (
                <>
                  <dl className="av-data-list">
                    <div><dt>Nama penyedia</dt><dd>{detail.providerFullName}</dd></div>
                    <div><dt>Email</dt><dd>{detail.providerEmail}</dd></div>
                    <div><dt>Nama usaha</dt><dd>{detail.businessName}</dd></div>
                    <div><dt>Nama sesuai identitas</dt><dd>{detail.legalName}</dd></div>
                    <div><dt>NIK</dt><dd>{detail.idNumber}</dd></div>
                    <div>
                      <dt>WhatsApp</dt>
                      <dd>
                        <a href={`https://wa.me/${detail.whatsappNumber}`} target="_blank" rel="noopener noreferrer">
                          {detail.whatsappNumber}
                        </a>
                      </dd>
                    </div>
                    <div className="av-data-list__wide"><dt>Alamat</dt><dd>{detail.address}</dd></div>
                    <div><dt>Diajukan</dt><dd>{formatDateTime(detail.createdAt)}</dd></div>
                    <div><dt>Diperbarui</dt><dd>{formatDateTime(detail.updatedAt)}</dd></div>
                  </dl>

                  <div className="av-document-block">
                    <h3>Dokumen verifikasi</h3>
                    <div className="av-document-links">
                      <DocumentButton href={detail.identityDocumentUrl} label="Dokumen identitas" name={detail.identityDocumentName} />
                      {detail.businessDocumentPath && (
                        <DocumentButton href={detail.businessDocumentUrl} label="Dokumen usaha" name={detail.businessDocumentName ?? 'Dokumen usaha'} />
                      )}
                    </div>
                  </div>

                  {detail.notes && (
                    <div className="av-note">
                      <InfoIcon size={16} />
                      <div>
                        <strong>Catatan penyedia</strong>
                        <p>{detail.notes}</p>
                      </div>
                    </div>
                  )}

                  {detail.status === 'rejected' && detail.rejectionReason && (
                    <div className="av-decision av-decision--rejected">
                      <XCircleIcon size={18} />
                      <div>
                        <strong>Ditolak {formatDateTime(detail.reviewedAt)}</strong>
                        <p>{detail.rejectionReason}</p>
                      </div>
                    </div>
                  )}

                  {detail.status === 'approved' && (
                    <div className="av-decision av-decision--approved">
                      <CheckCircleIcon size={18} />
                      <div>
                        <strong>Disetujui {formatDateTime(detail.reviewedAt)}</strong>
                        <p>Penyedia sudah dapat tampil kepada pelanggan.</p>
                      </div>
                    </div>
                  )}

                  {detail.status === 'withdrawn' && (
                    <div className="av-decision av-decision--withdrawn">
                      <ClockIcon size={18} />
                      <div>
                        <strong>Ditarik {formatDateTime(detail.withdrawnAt)}</strong>
                        <p>Pengajuan ditarik oleh penyedia. Riwayat tetap tersimpan.</p>
                      </div>
                    </div>
                  )}

                  {selectedPending && (
                    <div className="av-review">
                      <div className="av-review__header">
                        <span className="dash-card__eyebrow">Keputusan admin</span>
                        <h3>Tinjau Pengajuan</h3>
                        <p>
                          Pastikan data sesuai dokumen. Penolakan wajib disertai
                          alasan yang jelas agar penyedia dapat memperbaiki data.
                        </p>
                      </div>

                      {actionError && (
                        <div className="av-inline-error" role="alert">
                          <AlertIcon size={15} />
                          <span>{actionError}</span>
                        </div>
                      )}

                      <label className="av-reason">
                        <span>Alasan penolakan</span>
                        <textarea
                          value={reason}
                          maxLength={500}
                          rows={3}
                          placeholder="Wajib diisi minimal 10 karakter jika pengajuan ditolak."
                          disabled={actionBusy !== null}
                          onChange={(event) => {
                            setReason(event.target.value)
                            setActionError(null)
                          }}
                        />
                        <small>{reason.length}/500 karakter</small>
                      </label>

                      <div className="av-review__actions">
                        <button
                          type="button"
                          className="av-btn av-btn--danger"
                          onClick={() => void reject()}
                          disabled={actionBusy !== null || reason.trim().length < 10}
                        >
                          <XCircleIcon size={15} />
                          <span>{actionBusy === 'reject' ? 'Menolak...' : 'Tolak Pengajuan'}</span>
                        </button>
                        <button
                          type="button"
                          className="av-btn av-btn--primary"
                          onClick={() => void approve()}
                          disabled={actionBusy !== null}
                        >
                          <CheckCircleIcon size={15} />
                          <span>{actionBusy === 'approve' ? 'Menyetujui...' : 'Setujui Verifikasi'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </DashboardShell>
  )
}

function StatCard({
  label,
  value,
  tone,
}: {
  label: string
  value: number | undefined
  tone: 'default' | 'warning' | 'success' | 'danger' | 'muted'
}) {
  return (
    <article className={`av-stat av-stat--${tone}`}>
      <span>{label}</span>
      <strong>{value ?? '—'}</strong>
      <small>pengajuan</small>
    </article>
  )
}

function DocumentButton({
  href,
  label,
  name,
}: {
  href?: string | null
  label: string
  name: string
}) {
  if (!href) {
    return (
      <span className="av-document av-document--disabled">
        <ShieldIcon size={16} />
        <span><strong>{label}</strong><small>Dokumen tidak tersedia</small></span>
      </span>
    )
  }

  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="av-document">
      <ShieldIcon size={16} />
      <span><strong>{label}</strong><small>{name}</small></span>
      <ArrowRightIcon size={14} />
    </a>
  )
}

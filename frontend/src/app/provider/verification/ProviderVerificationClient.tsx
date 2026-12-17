'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { AuthLoadingScreen } from '@/components/auth/AuthLoadingScreen'
import { useAuth } from '@/components/auth/AuthProvider'
import { useToast } from '@/components/ui/ToastProvider'
import {
  AlertIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  InfoIcon,
  ShieldIcon,
  XCircleIcon,
} from '@/components/ui/AuthIcons'
import { ApiError, providerProfileApi, providerVerificationApi } from '@/lib/api'
import type { MyVerificationResult, ProviderVerificationRequest } from '@/types/provider-verification'
import type { ProviderProfile } from '@/types/provider'
import { ProviderVerificationForm } from '@/components/provider/verification/ProviderVerificationForm'

const STATUS_LABELS: Record<ProviderVerificationRequest['status'], string> = {
  pending: 'Menunggu peninjauan',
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
    month: 'long',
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

function StatusBadge({ status }: { status: ProviderVerificationRequest['status'] }) {
  return (
    <span className={`pv-badge pv-badge--${status}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

function DocumentLink({
  href,
  label,
}: {
  href?: string | null
  label: string
}) {
  if (!href) {
    return <span className="pv-doc-link pv-doc-link--disabled">{label} tidak tersedia</span>
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="pv-doc-link">
      {label}
      <ArrowRightIcon size={13} />
    </a>
  )
}

export default function ProviderVerificationClient() {
  const { user, refresh } = useAuth()
  const toast = useToast()
  const [data, setData] = useState<MyVerificationResult | null>(null)
  const [profile, setProfile] = useState<ProviderProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [withdrawing, setWithdrawing] = useState(false)

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    setError(null)

    const [verificationResult, profileResult] = await Promise.allSettled([
      providerVerificationApi.getMine(),
      providerProfileApi.getMine(),
    ])

    if (verificationResult.status === 'fulfilled') {
      setData(verificationResult.value)
    } else {
      setData(null)
      setError(
        verificationResult.reason instanceof ApiError
          ? verificationResult.reason.message
          : 'Data verifikasi gagal dimuat. Silakan coba lagi.'
      )
    }

    if (profileResult.status === 'fulfilled') {
      setProfile(profileResult.value.profile)
    } else {
      setProfile(null)
    }

    if (showLoading) setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (!user) return <AuthLoadingScreen />

  const currentStatus =
    data?.profileStatus ?? user.providerVerificationStatus ?? null
  const latest = data?.verification ?? null
  const history = data?.history ?? []
  const pending = currentStatus === 'pending'
  const rejected = currentStatus === 'rejected'
  const verified = currentStatus === 'verified'
  const rejectionReason =
    latest?.rejectionReason ??
    data?.profileRejectionReason ??
    user.providerRejectionReason ??
    null

  const canReuseDocuments =
    latest !== null &&
    (latest.status === 'rejected' || latest.status === 'withdrawn')

  const initial = {
    businessName: latest?.businessName ?? profile?.businessName ?? '',
    legalName: latest?.legalName ?? profile?.businessName ?? '',
    idNumber: latest?.idNumber ?? '',
    whatsappNumber: latest?.whatsappNumber ?? profile?.whatsappNumber ?? '',
    address: latest?.address ?? profile?.address ?? '',
    notes: latest?.notes ?? '',
  }

  async function handleWithdraw() {
    if (withdrawing) return
    if (
      !window.confirm(
        'Tarik pengajuan verifikasi? Pengajuan ini akan ditandai tidak aktif, tetapi riwayatnya tetap tersimpan.'
      )
    ) {
      return
    }

    setWithdrawing(true)
    try {
      const result = await providerVerificationApi.withdraw()
      toast.success(result.message)
      await refresh()
      await load(false)
    } catch (reason) {
      toast.error(
        reason instanceof ApiError
          ? reason.message
          : 'Pengajuan verifikasi gagal ditarik. Silakan coba lagi.'
      )
    } finally {
      setWithdrawing(false)
    }
  }

  async function handleSubmitted() {
    await refresh()
    await load(false)
  }

  return (
    <DashboardShell
      eyebrow="Verifikasi Penyedia Jasa"
      title="Lengkapi data agar profil dan layananmu dapat tayang."
      description="Admin LOKA memeriksa identitas, data usaha, dan dokumen pendukung sebelum penyedia ditampilkan kepada pelanggan. Status di halaman ini selalu dibaca dari server."
    >
      <div className="pv-workspace">
        {loading ? (
          <section className="pv-state" role="status" aria-live="polite">
            <span className="auth-spinner auth-spinner--large" aria-hidden="true" />
            <div>
              <h2>Memuat status verifikasi...</h2>
              <p>Mohon tunggu sebentar sementara data pengajuan disiapkan.</p>
            </div>
          </section>
        ) : error ? (
          <section className="pv-state pv-state--error" role="alert">
            <AlertIcon size={28} />
            <div>
              <h2>Verifikasi belum dapat dimuat</h2>
              <p>{error}</p>
              <button
                type="button"
                className="pv-btn pv-btn--secondary"
                onClick={() => void load()}
              >
                Coba Lagi
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className={`pv-status pv-status--${currentStatus ?? 'unsubmitted'}`}>
              <span className="pv-status__icon" aria-hidden="true">
                {verified ? (
                  <ShieldIcon size={26} />
                ) : pending ? (
                  <ClockIcon size={26} />
                ) : rejected ? (
                  <XCircleIcon size={26} />
                ) : (
                  <InfoIcon size={26} />
                )}
              </span>
              <div className="pv-status__copy">
                <span className="dash-card__eyebrow">Status saat ini</span>
                <h2>
                  {verified
                    ? 'Akun penyedia terverifikasi'
                    : pending
                      ? 'Pengajuan sedang ditinjau admin'
                      : rejected
                        ? 'Pengajuan perlu diperbaiki'
                        : latest?.status === 'withdrawn'
                          ? 'Pengajuan terakhir ditarik'
                          : 'Belum mengajukan verifikasi'}
                </h2>
                <p>
                  {verified
                    ? 'Profil dan layananmu dapat ditampilkan kepada pelanggan. Kamu dapat mengelola seluruh fitur penyedia dari dashboard.'
                    : pending
                      ? 'Data dan dokumen kamu sedang diperiksa. Kamu dapat menarik pengajuan selama admin belum mengambil keputusan.'
                      : rejected
                        ? 'Perbaiki data atau dokumen sesuai alasan penolakan, lalu kirim pengajuan ulang.'
                        : 'Unggah data identitas dan dokumen usaha agar admin dapat memverifikasi akunmu.'}
                </p>
                {pending && latest && (
                  <p className="pv-status__meta">
                    Diajukan {formatDateTime(latest.createdAt)} · {latest.businessName}
                  </p>
                )}
                {verified && latest?.reviewedAt && (
                  <p className="pv-status__meta">
                    Disetujui {formatDateTime(latest.reviewedAt)}
                  </p>
                )}
              </div>

              <div className="pv-status__actions">
                {verified && (
                  <Link href="/provider/dashboard" className="pv-btn pv-btn--primary">
                    Buka Dashboard
                    <ArrowRightIcon size={16} />
                  </Link>
                )}
                {pending && (
                  <button
                    type="button"
                    className="pv-btn pv-btn--danger"
                    onClick={() => void handleWithdraw()}
                    disabled={withdrawing}
                  >
                    {withdrawing ? 'Menarik pengajuan...' : 'Tarik Pengajuan'}
                  </button>
                )}
              </div>
            </section>

            {rejected && (
              <section className="pv-rejection" role="alert">
                <span className="pv-rejection__icon" aria-hidden="true">
                  <XCircleIcon size={22} />
                </span>
                <div>
                  <h2>Alasan penolakan</h2>
                  <p>
                    {rejectionReason?.trim() ||
                      'Admin belum menambahkan alasan penolakan. Hubungi dukungan LOKA untuk informasi lebih lanjut.'}
                  </p>
                </div>
              </section>
            )}

            {pending && latest && (
              <section className="pv-card" aria-labelledby="pv-submitted-title">
                <div className="pv-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Pengajuan aktif</span>
                    <h2 id="pv-submitted-title">Data yang sedang diperiksa</h2>
                  </div>
                  <StatusBadge status={latest.status} />
                </div>

                <dl className="pv-data-list">
                  <div><dt>Nama usaha</dt><dd>{latest.businessName}</dd></div>
                  <div><dt>Nama sesuai identitas</dt><dd>{latest.legalName}</dd></div>
                  <div><dt>NIK</dt><dd>{latest.idNumber}</dd></div>
                  <div><dt>WhatsApp</dt><dd>{latest.whatsappNumber}</dd></div>
                  <div className="pv-data-list__wide"><dt>Alamat</dt><dd>{latest.address}</dd></div>
                </dl>

                <div className="pv-documents-summary">
                  <DocumentLink href={latest.identityDocumentUrl} label="Dokumen identitas" />
                  {latest.businessDocumentName && (
                    <DocumentLink href={latest.businessDocumentUrl} label="Dokumen usaha" />
                  )}
                </div>

                {latest.notes && (
                  <div className="pv-note">
                    <InfoIcon size={15} />
                    <span>{latest.notes}</span>
                  </div>
                )}
              </section>
            )}

            {!verified && !pending && (
              <section className="pv-card" aria-labelledby="pv-form-title">
                <div className="pv-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Formulir verifikasi</span>
                    <h2 id="pv-form-title">
                      {rejected ? 'Perbaiki dan Ajukan Ulang' : 'Kirim Pengajuan Verifikasi'}
                    </h2>
                    <p>
                      Pastikan data sesuai dokumen resmi. Dokumen disimpan secara
                      privat dan hanya dapat dibuka oleh kamu serta admin LOKA.
                    </p>
                  </div>
                </div>

                <ProviderVerificationForm
                  initial={initial}
                  existingIdentityDocument={
                    canReuseDocuments && latest
                      ? { path: latest.identityDocumentPath, name: latest.identityDocumentName }
                      : null
                  }
                  existingBusinessDocument={
                    canReuseDocuments && latest?.businessDocumentPath && latest.businessDocumentName
                      ? { path: latest.businessDocumentPath, name: latest.businessDocumentName }
                      : null
                  }
                  hasProfile={Boolean(profile)}
                  onSuccess={() => void handleSubmitted()}
                />
              </section>
            )}

            {history.length > 0 && (
              <section className="pv-card" aria-labelledby="pv-history-title">
                <div className="pv-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Riwayat</span>
                    <h2 id="pv-history-title">Riwayat Pengajuan</h2>
                    <p>
                      Pengajuan yang ditolak atau ditarik tetap tersimpan sebagai
                      riwayat keputusan.
                    </p>
                  </div>
                </div>

                <div className="pv-history">
                  {history.map((item) => (
                    <article className="pv-history__item" key={item.id}>
                      <div className="pv-history__top">
                        <StatusBadge status={item.status} />
                        <span>{formatDateTime(item.createdAt)}</span>
                      </div>
                      <strong>{item.businessName}</strong>
                      <p>
                        {item.status === 'rejected' && item.rejectionReason
                          ? `Alasan: ${item.rejectionReason}`
                          : item.status === 'approved'
                            ? `Disetujui ${formatDate(item.reviewedAt)}`
                            : item.status === 'withdrawn'
                              ? `Ditarik ${formatDate(item.withdrawnAt)}`
                              : 'Menunggu keputusan admin.'}
                      </p>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {history.length === 0 && !verified && (
              <section className="pv-empty-note">
                <CheckCircleIcon size={17} />
                <span>Belum ada riwayat pengajuan. Riwayat akan muncul setelah kamu mengirim formulir.</span>
              </section>
            )}
          </>
        )}
      </div>
    </DashboardShell>
  )
}

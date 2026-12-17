'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/components/auth/AuthProvider'
import { useToast } from '@/components/ui/ToastProvider'
import { ApiError, openRequestApi } from '@/lib/api'
import { formatRupiah } from '@/data/mock-services'
import { requestActions, type OpenRequestInput, type OpenRequestItem, type OpenRequestRepository } from '@/types/open-request'
import { PlanDialog } from '../recurring-plans/PlanDialog'
import { OpenRequestForm } from './OpenRequestForm'
import { CustomerRequestOffersPanel } from './CustomerRequestOffersPanel'

type View = { mode: 'list' | 'create' } | { mode: 'edit' | 'finish'; item: OpenRequestItem }

export function OpenRequestsClient({ repository = openRequestApi }: { repository?: OpenRequestRepository }) {
  const { user } = useAuth()
  // Account changes unmount all drafts and confirmed records from the previous user.
  return user ? <OpenRequestsWorkspace key={user.id} customerId={user.id} repository={repository} /> : null
}

function OpenRequestsWorkspace({ customerId, repository }: { customerId: string; repository: OpenRequestRepository }) {
  const toast = useToast()
  const [items, setItems] = useState<OpenRequestItem[]>([])
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [conflict, setConflict] = useState<string | undefined>()
  const [view, setView] = useState<View>({ mode: 'list' })
  const [busy, setBusy] = useState(false)
  const mutationLock = useRef(false)
  const generation = useRef(0)
  const createButton = useRef<HTMLButtonElement>(null)

  const load = useCallback(async () => {
    const current = ++generation.current
    setLoadState('loading')
    setLoadError(null)
    try {
      const result = await repository.listMine()
      if (result.some((item) => item.customerId !== customerId)) {
        throw new Error('Kepemilikan data permintaan tidak dapat diverifikasi.')
      }
      if (current !== generation.current) return
      setItems(result)
      setLoadState('ready')
    } catch (reason) {
      if (current !== generation.current) return
      setLoadError(reason instanceof Error ? reason.message : 'Daftar permintaan gagal dimuat.')
      setLoadState('error')
      // Keep only the last confirmed records. A failed load is NOT an empty list.
    }
  }, [customerId, repository])

  useEffect(() => {
    void load()
    return () => { generation.current += 1 }
  }, [load])

  function close() {
    if (mutationLock.current) return
    const wasForm = view.mode === 'create' || view.mode === 'edit'
    setView({ mode: 'list' })
    setActionError(null)
    setConflict(undefined)
    if (wasForm) createButton.current?.focus()
  }

  function open(next: View) {
    setActionError(null)
    setConflict(undefined)
    setView(next)
  }

  function confirmResult(item: OpenRequestItem, expectedId?: string) {
    if (item.customerId !== customerId || (expectedId && item.id !== expectedId)) {
      throw new Error('Respons permintaan tidak sesuai akun atau data yang dipilih. Muat ulang untuk memeriksa hasilnya.')
    }
    // Do not let an older list response overwrite a confirmed mutation.
    generation.current += 1
    setItems((current) => [item, ...current.filter((existing) => existing.id !== item.id)])
  }

  async function handleConflict(reason: unknown) {
    if (reason instanceof ApiError && [403, 404, 409].includes(reason.status)) {
      setConflict('Izin atau status permintaan berubah. Kembali ke daftar dan buka ulang data terbaru sebelum melanjutkan.')
      await load()
    }
  }

  async function save(input: OpenRequestInput) {
    if (mutationLock.current) throw new Error('Permintaan sebelumnya masih diproses.')
    if (view.mode !== 'create' && view.mode !== 'edit') throw new Error('Buka form permintaan sebelum menyimpan.')
    const selected = view.mode === 'edit' ? items.find((item) => item.id === view.item.id) : undefined
    const expectedVersion = view.mode === 'edit' ? view.item.version : undefined
    if (view.mode === 'edit' && (!selected || !requestActions(selected).canEdit || conflict)) {
      throw new Error('Permintaan tidak lagi dapat diubah. Kembali dan muat ulang daftar.')
    }
    mutationLock.current = true
    setBusy(true)
    try {
      const saved = selected ? await repository.update(selected.id, input, expectedVersion) : await repository.create(input)
      confirmResult(saved, selected?.id)
      toast.success(selected ? 'Permintaan berhasil diperbarui.' : 'Permintaan berhasil disimpan.')
      void load()
    } catch (reason) {
      await handleConflict(reason)
      throw reason
    } finally {
      mutationLock.current = false
      setBusy(false)
    }
  }

  const selected = view.mode === 'edit' || view.mode === 'finish'
    ? items.find((item) => item.id === view.item.id) : undefined
  const selectedActions = selected ? requestActions(selected) : undefined
  const editBlocked = conflict ?? (view.mode === 'edit' && (!selected || !selectedActions?.canEdit)
    ? selectedActions?.reason ?? 'Permintaan ini tidak lagi dapat diubah.' : undefined)
  const finishBlocked = conflict ?? (!selectedActions?.finish
    ? selectedActions?.reason ?? 'Tindakan ini tidak lagi tersedia untuk permintaan yang dipilih.' : undefined)

  async function finish() {
    if (mutationLock.current || view.mode !== 'finish' || !selected || finishBlocked) return
    mutationLock.current = true
    setBusy(true)
    setActionError(null)
    try {
      const saved = await repository.finish(selected.id, view.item.version)
      confirmResult(saved, selected.id)
      setView({ mode: 'list' })
      toast.success(`Status permintaan diperbarui: ${saved.statusLabel}.`)
      void load()
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Tindakan gagal diproses. Status terakhir tetap ditampilkan.')
      await handleConflict(reason)
    } finally {
      mutationLock.current = false
      setBusy(false)
    }
  }

  return <div className="request-section">
    {repository.integrationNotice && <aside className="request-notice" aria-label="Status integrasi">
      <strong>Layanan penyimpanan belum tersedia</strong>
      <p>{repository.integrationNotice} Anda dapat membuka dan mengisi form, tetapi belum dapat menyimpan permintaan.</p>
    </aside>}
    <div className="request-actions" style={{ marginTop: '18px', marginBottom: '6px' }}>
      <button type="button" ref={createButton} className="booking-submit" disabled={busy || view.mode !== 'list'}
        onClick={() => open({ mode: 'create' })}>Buat Permintaan Terbuka</button>
      <button type="button" className="booking-secondary" disabled={busy || loadState === 'loading'} onClick={() => void load()}>Muat ulang</button>
    </div>

    {(view.mode === 'create' || view.mode === 'edit') && <OpenRequestForm
      key={view.mode === 'edit' ? view.item.id : 'create'}
      initial={view.mode === 'edit' ? view.item : undefined}
      integrationNotice={repository.integrationNotice} blockedReason={editBlocked}
      onSubmit={save} onClose={close} />}

    {loadState === 'loading' && <p className="request-notice" role="status"><span className="auth-spinner" aria-hidden="true" /> Memuat permintaan...</p>}
    {loadError && <div className="request-notice request-notice--error" role="alert">
      <h2>Daftar permintaan belum dapat dimuat</h2><p>{loadError}</p>
      {items.length > 0 && <p>Data di bawah adalah status terakhir yang berhasil dimuat.</p>}
      <button type="button" className="booking-secondary" disabled={busy} onClick={() => void load()}>Coba lagi</button>
    </div>}
    {loadState === 'ready' && items.length === 0 && <section className="booking-card request-empty">
      <h2>Belum ada permintaan jasa terbuka.</h2>
      <p>Ceritakan kebutuhan, lokasi, dan anggaran Anda untuk mulai mencari penawaran jasa.</p>
      <button type="button" className="booking-secondary" disabled={busy || view.mode !== 'list'}
        onClick={() => open({ mode: 'create' })}>Buat Permintaan Pertama</button>
    </section>}
    <div className="request-list" aria-label="Permintaan milik saya">
      {items.map((item) => {
        const actions = requestActions(item)
        return <article className="booking-card request-card" key={item.id}>
          <div className="request-card-heading"><h2>Permintaan #{item.id.slice(0, 8)}</h2><span className="request-badge">{item.statusLabel}</span></div>
          <dl className="request-details">
            <div><dt>Kebutuhan jasa</dt><dd className="request-description">{item.requirements}</dd></div>
            <div><dt>Lokasi / Area</dt><dd>{item.location}</dd></div>
            <div><dt>Anggaran</dt><dd>{formatRupiah(item.budget)}</dd></div>
          </dl>
          {actions.reason && <p className="booking-helper">{actions.reason}</p>}
          {item.bookingId && <Link className="booking-secondary" href={`/customer/booking/${encodeURIComponent(item.bookingId)}`}>Lihat booking terkait</Link>}
          <div className="request-actions" style={{ marginTop: '18px', marginBottom: '6px' }}>
            {actions.canEdit && <button type="button" className="booking-secondary" disabled={busy || view.mode === 'create' || view.mode === 'edit'}
              onClick={() => open({ mode: 'edit', item })}>Ubah permintaan</button>}
            {actions.finish && <button type="button" className="booking-cancel" disabled={busy || view.mode === 'create' || view.mode === 'edit'}
              style={{ backgroundColor: '#dc2626', color: '#ffffff', border: '1px solid #dc2626' }}
              onClick={() => open({ mode: 'finish', item })}>{actions.finish.label}</button>}
          </div>
          <CustomerRequestOffersPanel requestId={item.id} requestStatus={item.status} />
        </article>
      })}
    </div>
    {view.mode === 'finish' && <PlanDialog title={selectedActions?.finish?.label ?? 'Tindakan Permintaan'} busy={busy} onClose={close}>
      <p className="request-description">{view.item.requirements}</p>
      <p>{selectedActions?.finish?.confirmation ?? 'Periksa status terbaru permintaan sebelum melanjutkan.'}</p>
      <p>Status terakhir: {selected?.statusLabel ?? 'Data tidak tersedia'}. Perubahan hanya ditampilkan setelah server mengonfirmasi.</p>
      {finishBlocked && <p className="booking-error" role="alert">{finishBlocked}</p>}
      {actionError && <p className="booking-error" role="alert">{actionError}</p>}
      <button type="button" className="booking-cancel" disabled={busy || Boolean(finishBlocked)} onClick={() => void finish()}>
        {busy ? 'Memproses...' : `Konfirmasi ${selectedActions?.finish?.label ?? 'Tindakan'}`}
      </button>
    </PlanDialog>}
  </div>
}

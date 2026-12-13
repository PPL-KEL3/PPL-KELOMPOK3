'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/components/auth/AuthProvider'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { ArrowLeftIcon, EyeIcon, SearchIcon, TagIcon } from '@/components/ui/AuthIcons'
import { useToast } from '@/components/ui/ToastProvider'
import { PlusIcon } from '@/components/provider/services/ServiceIcons'
import { usePromotions } from '@/hooks/usePromotions'
import { ApiError, promotionApi, serviceApi, type PromotionMutationPayload } from '@/lib/api'
import { formatRupiah } from '@/lib/package-utils'
import {
  comparePromotions,
  overlappingPromotion,
  PROMOTION_STATUS_LABELS,
  promotionDiscountError,
  todayInWib,
} from '@/lib/promotion-utils'
import type { PromotionItem, PromotionStatus } from '@/types/promotion'
import type { ServiceItem } from '@/types/service'
import { DeletePromotionDialog } from './DeletePromotionDialog'
import { PromotionFormModal, type PromotionFormErrors } from './PromotionFormModal'
import { PromotionTable } from './PromotionTable'

type Filter = 'all' | PromotionStatus

const FILTERS: Filter[] = ['all', 'active', 'scheduled', 'expired', 'inactive']

function filterLabel(filter: Filter) {
  return filter === 'all' ? 'Semua' : PROMOTION_STATUS_LABELS[filter]
}

function StatePanel({ title, testId, icon, children, error }: {
  title: string
  testId: string
  icon?: ReactNode
  children?: ReactNode
  error?: boolean
}) {
  return (
    <div className="prm-state" data-testid={testId}>
      {icon && <span className="prm-state__icon" aria-hidden="true">{icon}</span>}
      <div role={error ? 'alert' : 'status'}>
        <h3>{title}</h3>
      </div>
      {children}
    </div>
  )
}

function ListLoading({ label }: { label: string }) {
  return (
    <div className="prm-skeleton" data-testid="prm-loading" role="status">
      <span className="prm-sr-only">{label}</span>
      <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
    </div>
  )
}

type ServicesState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: ServiceItem[] }

export function PromotionManagementClient() {
  const { user } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [serviceState, setServiceState] = useState<ServicesState>({ status: 'loading' })
  const [serviceAttempt, setServiceAttempt] = useState(0)
  const requestedId = searchParams.get('serviceId')
  const services = serviceState.status === 'ready' ? serviceState.items : []
  const selected = services.find(({ id }) => id === requestedId) ?? services[0]
  const selectedId = selected?.id

  useEffect(() => {
    let current = true
    serviceApi.listMine().then(
      ({ services }) => { if (current) setServiceState({ status: 'ready', items: services }) },
      () => { if (current) setServiceState({ status: 'error' }) }
    )
    return () => { current = false }
  }, [serviceAttempt])

  useEffect(() => {
    if (!selectedId || selectedId === requestedId) return
    const params = new URLSearchParams(searchParams.toString())
    params.set('serviceId', selectedId)
    router.replace(`${pathname}?${params}`, { scroll: false })
  }, [pathname, requestedId, router, searchParams, selectedId])

  function selectService(id: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('serviceId', id)
    router.replace(`${pathname}?${params}`, { scroll: false })
  }

  return (
    <DashboardShell eyebrow="Dashboard Penyedia Jasa" title="Promosi"
      description="Kelola diskon per jasa. Hanya promo yang memenuhi syarat yang tampil ke pelanggan.">
      <div className="prm-workspace" data-testid="prm-dashboard">
        {!selected && <h1 className="prm-mobile-heading">Promosi</h1>}
        <Link href="/provider/dashboard" className="prm-back" data-testid="prm-back">
          <ArrowLeftIcon size={16} /> Kembali ke Dashboard Penyedia Jasa
        </Link>
        {serviceState.status === 'loading' && <ListLoading label="Memuat daftar jasa" />}
        {serviceState.status === 'error' && (
          <StatePanel title="Gagal memuat daftar jasa" testId="prm-services-error" error>
            <button type="button" className="prm-button" data-testid="prm-services-retry" onClick={() => {
              setServiceState({ status: 'loading' })
              setServiceAttempt((value) => value + 1)
            }}>Coba lagi</button>
          </StatePanel>
        )}
        {serviceState.status === 'ready' && (selected ? (
          <PromotionWorkspace key={selected.id} service={selected} services={services}
            verified={user?.providerVerificationStatus === 'verified'} onServiceChange={selectService} />
        ) : (
          <StatePanel title="Belum punya jasa" testId="prm-no-services">
            <p>Buat jasa terlebih dahulu agar kamu bisa menambahkan promosi.</p>
            <Link className="prm-button prm-button--primary" href="/provider/dashboard/services" data-testid="prm-create-service">Buat jasa</Link>
          </StatePanel>
        ))}
      </div>
    </DashboardShell>
  )
}

function PromotionWorkspace({ service, services, verified, onServiceChange }: {
  service: ServiceItem
  services: ServiceItem[]
  verified: boolean
  onServiceChange: (id: string) => void
}) {
  const toast = useToast()
  const { state, reload, save, remove } = usePromotions(service.id)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<{ item?: PromotionItem } | null>(null)
  const [deleting, setDeleting] = useState<PromotionItem | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const listPanel = useRef<HTMLElement>(null)

  const items = state.status === 'ready' ? state.items : []
  const counts: Record<Filter, number> = { all: items.length, active: 0, scheduled: 0, inactive: 0, expired: 0 }
  for (const item of items) counts[item.status] += 1
  const keyword = query.trim().toLocaleLowerCase('id-ID')
  const visible = items
    .filter((item) => (filter === 'all' || item.status === filter) && item.name.toLocaleLowerCase('id-ID').includes(keyword))
    .sort(comparePromotions)
  const canPreview = service.isActive && verified
  const hasPromotions = state.status === 'ready' && items.length > 0
  const openCreate = () => setForm({})

  async function mutate<T>(action: () => Promise<T>): Promise<T> {
    pending.current = true
    setBusy(true)
    try {
      return await action()
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  async function submit(input: PromotionMutationPayload): Promise<PromotionFormErrors | undefined> {
    if (pending.current) return { general: 'Promosi sedang diproses.' }
    const editingId = form?.item?.id
    try {
      return await mutate(async () => {
        const { serviceId, ...update } = input
        if (input.isActive) {
          const candidates = serviceId === service.id ? items : (await promotionApi.listMine(serviceId)).promotions
          const overlap = overlappingPromotion(candidates, input, todayInWib(), editingId)
          if (overlap) return { endDate: `Periode bertumpuk dengan promosi “${overlap.name}”.` }
        }
        const result = editingId
          ? await promotionApi.update(editingId, update)
          : await promotionApi.create(input)
        save(result.promotion)
        toast.success(result.message)
        if (serviceId !== service.id) onServiceChange(serviceId)
      })
    } catch (error) {
      if (error instanceof ApiError) {
        const fields = error.fields ?? {}
        const relevant: PromotionFormErrors = {}
        const editableFields = ['serviceId', 'name', 'description', 'discountType', 'discountValue', 'startDate', 'endDate', 'isActive'] as const
        for (const field of editableFields) {
          if (fields[field]) relevant[field] = fields[field]
        }
        if (error.code === 'PROMOTION_PERIOD_OVERLAP') relevant.endDate ??= error.message
        if (error.code === 'PROMOTION_DISCOUNT_EXCEEDS_PRICE') relevant.discountValue ??= error.message
        if (Object.keys(relevant).length > 0) return relevant
        return { general: error.code === 'REQUEST_FAILED' ? 'Promosi gagal disimpan. Silakan coba lagi.' : error.message }
      }
      return { general: 'Promosi gagal disimpan. Silakan coba lagi.' }
    }
  }

  async function toggle(item: PromotionItem) {
    if (pending.current) return
    if (!item.isActive) {
      const today = todayInWib()
      const discountError = promotionDiscountError(service.price, item)
      const overlap = overlappingPromotion(items, item, today, item.id)
      if (item.endDate < today || discountError || overlap) {
        toast.error(item.endDate < today
          ? 'Perpanjang periode sebelum mengaktifkan promosi.'
          : discountError ?? `Periode bertumpuk dengan promosi “${overlap?.name}”.`)
        return
      }
    }
    try {
      const result = await mutate(() => promotionApi.update(item.id, { isActive: !item.isActive }))
      save(result.promotion)
      toast.success(result.message)
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Status promosi gagal diubah.')
    }
  }

  async function confirmDelete() {
    if (!deleting || pending.current) return
    setDeleteError(null)
    try {
      const result = await mutate(() => promotionApi.remove(deleting.id))
      remove(result.deletedId)
      setDeleting(null)
      toast.success(result.message)
      requestAnimationFrame(() => listPanel.current?.focus({ preventScroll: true }))
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : 'Promosi gagal dihapus.')
    }
  }

  function closeForm() {
    setForm(null)
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) {
        listPanel.current?.focus({ preventScroll: true })
      }
    })
  }

  return (
    <>
      <div className="prm-mobile-heading">
        <h1>Promosi</h1>
        {hasPromotions && (
          <button type="button" className="prm-button prm-button--primary" data-testid="prm-create-mobile"
            disabled={busy} onClick={openCreate}>
            <PlusIcon size={16} /> Buat promosi
          </button>
        )}
      </div>
      <div className="prm-context">
        <label htmlFor="prm-service-select">Pilih jasa</label>
        <select id="prm-service-select" className="prm-input" data-testid="prm-service-select"
          value={service.id} disabled={busy} onChange={(event) => onServiceChange(event.target.value)}>
          {services.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
        <p>Harga dasar: <strong data-testid="prm-base-price">{formatRupiah(service.price)}</strong></p>
        {canPreview ? (
          <Link href={`/preview/services/${encodeURIComponent(service.id)}/promotions`}
            className="prm-button" data-testid="prm-preview">
            <EyeIcon size={16} /> Lihat sebagai pelanggan
          </Link>
        ) : (
          <button type="button" className="prm-button" disabled aria-describedby="prm-preview-notice" data-testid="prm-preview">
            <EyeIcon size={16} /> Lihat sebagai pelanggan
          </button>
        )}
      </div>
      {!canPreview && (
        <div className="prm-notice" id="prm-preview-notice" role="status" data-testid="prm-preview-unavailable">
          <strong>Pratinjau publik tidak tersedia</strong>
          <span>{service.isActive
            ? 'Pratinjau tersedia setelah akun penyedia terverifikasi.'
            : 'Jasa ini tidak aktif. Pratinjau kembali tersedia setelah jasa aktif dan memenuhi syarat publik.'}</span>
        </div>
      )}
      <section ref={listPanel} tabIndex={-1} className={`prm-panel${hasPromotions ? ' prm-panel--populated' : ''}`} aria-labelledby="prm-list-heading">
        <header className="prm-panel__header">
          <h2 id="prm-list-heading">Daftar Promosi</h2>
          {hasPromotions && (
            <button type="button" className="prm-button prm-button--primary" data-testid="prm-create"
              disabled={busy} onClick={openCreate}>
              <PlusIcon size={16} /> Buat promosi
            </button>
          )}
        </header>
        {state.status === 'loading' && <ListLoading label="Memuat daftar promosi" />}
        {state.status === 'error' && (
          <StatePanel title="Gagal memuat promosi" testId="prm-list-error" error>
            <p>{state.message}</p>
            <button type="button" className="prm-button" data-testid="prm-list-retry" onClick={reload}>Coba lagi</button>
          </StatePanel>
        )}
        {state.status === 'ready' && !hasPromotions && (
          <StatePanel title="Belum ada promosi" testId="prm-empty" icon={<TagIcon size={24} />}>
            <p>Buat promosi pertama untuk {service.name}.</p>
            <button type="button" className="prm-button prm-button--primary" data-testid="prm-empty-create" onClick={openCreate}>Buat promosi</button>
          </StatePanel>
        )}
        {hasPromotions && (
          <>
            <div className="prm-toolbar">
              <div className="prm-filters" role="group" aria-label="Filter status promosi">
                {FILTERS.map((value) => (
                  <button key={value} className="prm-filter" type="button" aria-pressed={filter === value}
                    data-testid={`prm-filter-${value}`} onClick={() => setFilter(value)}>
                    {filterLabel(value)} <span data-testid={`prm-count-${value}`}>{counts[value]}</span>
                  </button>
                ))}
              </div>
              <div className="prm-search">
                <SearchIcon size={18} />
                <input type="search" className="prm-input" value={query} placeholder="Cari nama promo…"
                  aria-label="Cari nama promo" data-testid="prm-search" onChange={(event) => setQuery(event.target.value)} />
              </div>
              <select className="prm-input prm-mobile-filter" value={filter} aria-label="Filter status promosi" data-testid="prm-filter-mobile"
                onChange={(event) => setFilter(event.target.value as Filter)}>
                {FILTERS.map((value) => <option key={value} value={value}>{filterLabel(value)} ({counts[value]})</option>)}
              </select>
            </div>
            <p className="prm-result-count" role="status" data-testid="prm-result-count">{visible.length} promosi</p>
            {visible.length === 0 ? (
              <StatePanel title="Tidak ada promosi yang cocok" testId="prm-no-results">
                <p>Coba ubah kata kunci atau pilih status lain.</p>
                <button type="button" className="prm-button" data-testid="prm-reset-filters" onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}>Reset filter dan pencarian</button>
              </StatePanel>
            ) : (
              <PromotionTable items={visible} busy={busy} onEdit={(item) => setForm({ item })} onToggle={(item) => void toggle(item)}
                onDelete={(item) => {
                  setDeleteError(null)
                  setDeleting(item)
                }} />
            )}
          </>
        )}
      </section>
      {form && <PromotionFormModal item={form.item} serviceId={service.id} services={services} busy={busy} onClose={closeForm} onSubmit={submit} />}
      {deleting && <DeletePromotionDialog item={deleting} busy={busy} error={deleteError}
        onClose={() => setDeleting(null)} onConfirm={() => void confirmDelete()} />}
    </>
  )
}

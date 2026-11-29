'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import {
  AlertIcon,
  ArrowLeftIcon,
  BriefcaseIcon,
  CloseIcon,
  PackagePlusIcon,
  RefreshIcon,
  SearchIcon,
  XCircleIcon,
} from '@/components/ui/AuthIcons'
import { useToast } from '@/components/ui/ToastProvider'
import { PlusIcon } from '@/components/provider/services/ServiceIcons'
import { useAddOns } from '@/hooks/useAddOns'
import type {
  AddOnFilter,
  AddOnFormInput,
  AddOnItem,
} from '@/types/addon'
import { AddOnFormModal, type AddOnModalMode } from './AddOnFormModal'
import { AddOnTable } from './AddOnTable'
import { DeleteAddOnDialog } from './DeleteAddOnDialog'

const FILTERS: { value: AddOnFilter; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'active', label: 'Aktif' },
  { value: 'inactive', label: 'Nonaktif' },
]

export function AddOnManagementClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const toast = useToast()
  const urlServiceId = searchParams.get('serviceId')

  const [resolvedServiceId, setResolvedServiceId] = useState<string | null>(
    null
  )
  const {
    services,
    servicesLoading,
    servicesError,
    reloadServices,
    addOns,
    addOnsLoading,
    addOnsError,
    reloadAddOns,
    mutating,
    createAddOn,
    updateAddOn,
    toggleAddOn,
    deleteAddOn,
  } = useAddOns(resolvedServiceId)

  const [filter, setFilter] = useState<AddOnFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<AddOnModalMode>('create')
  const [selectedAddOn, setSelectedAddOn] = useState<AddOnItem | null>(null)
  const [addOnToDelete, setAddOnToDelete] = useState<AddOnItem | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const selectedService = services.find((s) => s.id === resolvedServiceId)

  useEffect(() => {
    if (servicesLoading || servicesError) return
    const valid = services.some((s) => s.id === urlServiceId)
    const next = valid ? urlServiceId : (services[0]?.id ?? null)
    setResolvedServiceId(next)
    if (next && next !== urlServiceId) {
      router.replace(`${pathname}?serviceId=${encodeURIComponent(next)}`)
    }
  }, [servicesLoading, servicesError, services, urlServiceId, pathname, router])

  useEffect(() => {
    setFilter('all')
    setSearchQuery('')
  }, [resolvedServiceId])

  const activeCount = addOns.filter((item) => item.isActive).length
  const counts: Record<AddOnFilter, number> = {
    all: addOns.length,
    active: activeCount,
    inactive: addOns.length - activeCount,
  }

  const trimmedQuery = searchQuery.trim().toLowerCase()
  const visibleAddOns = useMemo(
    () =>
      addOns.filter((item) => {
        const matchesFilter =
          filter === 'all'
            ? true
            : filter === 'active'
              ? item.isActive
              : !item.isActive
        if (!matchesFilter) return false
        if (!trimmedQuery) return true
        return item.name.toLowerCase().includes(trimmedQuery)
      }),
    [addOns, filter, trimmedQuery]
  )

  const listReady =
    !servicesLoading && !servicesError && !addOnsLoading && !addOnsError
  const canAdd = Boolean(selectedService) && listReady

  function handleSelectService(id: string) {
    setResolvedServiceId(id)
    setFilter('all')
    setSearchQuery('')
    router.replace(`${pathname}?serviceId=${encodeURIComponent(id)}`)
  }

  function openCreate() {
    setSelectedAddOn(null)
    setModalMode('create')
    setModalOpen(true)
  }

  function openEdit(item: AddOnItem) {
    setSelectedAddOn(item)
    setModalMode('edit')
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setSelectedAddOn(null)
  }

  function resetFilters() {
    setFilter('all')
    setSearchQuery('')
  }

  async function handleSubmit(input: AddOnFormInput) {
    const result =
      modalMode === 'edit' && selectedAddOn
        ? await updateAddOn(selectedAddOn.id, input)
        : await createAddOn(input)

    if (result.ok) {
      toast.success(result.message)
    } else if (result.errors.general) {
      toast.error(result.errors.general)
    }
    return result
  }

  async function handleToggle(item: AddOnItem) {
    const result = await toggleAddOn(item)
    if (result.ok) toast.success(result.message)
    else toast.error(result.message)
  }

  async function handleConfirmDelete(item: AddOnItem) {
    const result = await deleteAddOn(item)
    if (result.ok) {
      setDeleteError(null)
      setAddOnToDelete(null)
      toast.success(result.message)
    } else {
      setDeleteError(result.message)
      toast.error(result.message)
    }
  }

  function renderFilterEmptyText(): string {
    const filterLabel =
      filter === 'active' ? 'Aktif' : filter === 'inactive' ? 'Nonaktif' : null
    if (trimmedQuery && filterLabel) {
      return `Tidak ditemukan add-on untuk kata kunci "${searchQuery.trim()}" pada filter ${filterLabel}.`
    }
    if (trimmedQuery) {
      return `Tidak ditemukan add-on untuk kata kunci "${searchQuery.trim()}".`
    }
    return `Tidak ada layanan tambahan berstatus ${filterLabel ?? 'dipilih'}.`
  }

  function renderBody() {
    const resolving = !servicesError && services.length > 0 && !resolvedServiceId
    if (servicesLoading || resolving || (addOnsLoading && !servicesError)) {
      return <AddOnSkeleton />
    }

    if (servicesError) {
      return (
        <StatePanel
          tone="error"
          icon={<XCircleIcon size={22} />}
          badge="Gagal memuat"
          title="Gagal memuat daftar jasa."
          text="Periksa koneksi lalu coba lagi. Tidak ada data contoh yang ditampilkan."
          action={
            <button
              type="button"
              className="ao-btn ao-btn--primary"
              onClick={reloadServices}
            >
              <RefreshIcon size={16} />
              <span>Coba Lagi</span>
            </button>
          }
        />
      )
    }

    if (services.length === 0) {
      return (
        <StatePanel
          icon={<BriefcaseIcon size={22} />}
          badge="Belum punya jasa"
          title="Kamu belum punya jasa."
          text="Buat jasa dulu sebelum menambah layanan tambahan. Layanan tambahan selalu menempel pada salah satu jasa kamu."
          action={
            <Link
              href="/provider/dashboard/services"
              className="ao-btn ao-btn--primary"
            >
              <PlusIcon size={16} />
              <span>Buat Jasa</span>
            </Link>
          }
        />
      )
    }

    if (addOnsError) {
      return (
        <StatePanel
          tone="error"
          icon={<XCircleIcon size={22} />}
          badge="Gagal memuat"
          title="Gagal memuat layanan tambahan."
          text="Periksa koneksi lalu coba lagi. Tidak ada data contoh yang ditampilkan."
          action={
            <button
              type="button"
              className="ao-btn ao-btn--primary"
              onClick={reloadAddOns}
            >
              <RefreshIcon size={16} />
              <span>Coba Lagi</span>
            </button>
          }
        />
      )
    }

    if (addOns.length === 0) {
      return (
        <>
          {selectedService && !selectedService.isActive && (
            <InactiveServiceBanner />
          )}
          <StatePanel
            icon={<PackagePlusIcon size={22} />}
            badge="Belum ada add-on"
            title="Belum ada layanan tambahan untuk jasa ini."
            text='Tambahkan layanan ekstra pertama, misalnya "Pembersihan Talang" atau "Disinfektan", supaya pelanggan tahu pilihan dan biayanya.'
            action={
              <button
                type="button"
                className="ao-btn ao-btn--primary"
                data-testid="ao-empty-add"
                onClick={openCreate}
              >
                <PlusIcon size={16} />
                <span>Tambah Add-on</span>
              </button>
            }
          />
        </>
      )
    }

    return (
      <>
        {selectedService && !selectedService.isActive && (
          <InactiveServiceBanner />
        )}

        {visibleAddOns.length === 0 ? (
          <StatePanel
            icon={<SearchIcon size={22} />}
            badge="Hasil pencarian kosong"
            title="Tidak ada layanan tambahan cocok."
            text={renderFilterEmptyText()}
            action={
              <button
                type="button"
                className="ao-btn ao-btn--secondary"
                data-testid="ao-reset-filter"
                onClick={resetFilters}
              >
                Reset Filter &amp; Pencarian
              </button>
            }
          />
        ) : (
          <AddOnTable
            items={visibleAddOns}
            disabled={mutating}
            onToggle={handleToggle}
            onEdit={openEdit}
            onDelete={(target) => {
              setDeleteError(null)
              setAddOnToDelete(target)
            }}
          />
        )}
      </>
    )
  }

  const showPicker = !servicesLoading && !servicesError && services.length > 0

  return (
    <DashboardShell
      eyebrow="Dashboard Penyedia Jasa"
      title="Layanan Tambahan (Add-on)"
      description="Kelola daftar layanan ekstra beserta biayanya (+Rp) untuk tiap jasa. Hanya layanan tambahan aktif yang tampil ke pelanggan."
    >
      <div className="ao-workspace">
        <Link href="/provider/dashboard" className="ao-back">
          <ArrowLeftIcon size={16} />
          <span>Kembali ke Dashboard Penyedia Jasa</span>
        </Link>

        <section className="ao-section" aria-labelledby="ao-heading">
          <div className="ao-head">
            <div className="ao-head__copy">
              <h2 id="ao-heading">Daftar Layanan Tambahan</h2>
              <p>
                Hanya layanan tambahan aktif yang tampil ke pelanggan, diurutkan
                dari biaya termurah. Tanpa batas jumlah per jasa.
              </p>
            </div>
            <button
              type="button"
              className="ao-btn ao-btn--primary"
              data-testid="ao-add"
              onClick={openCreate}
              disabled={!canAdd}
            >
              <PlusIcon size={18} />
              <span>Tambah Add-on</span>
            </button>
          </div>

          {showPicker && (
            <div className="ao-toolbar">
              <div className="ao-toolbar__service">
                <label htmlFor="ao-service-select">
                  Pilih jasa <span className="ao-required">*</span>
                </label>
                <select
                  id="ao-service-select"
                  data-testid="ao-service-select"
                  className="ao-input ao-select"
                  value={resolvedServiceId ?? ''}
                  onChange={(event) => handleSelectService(event.target.value)}
                  disabled={mutating}
                >
                  {services.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name}
                    </option>
                  ))}
                </select>
              </div>

              {listReady && (
                <div className="ao-toolbar__controls">
                  <div
                    className="ao-filters"
                    role="group"
                    aria-label="Filter status layanan tambahan"
                  >
                    {FILTERS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        className={`ao-chip${filter === item.value ? ' ao-chip--on' : ''}`}
                        data-testid={`ao-filter-${item.value}`}
                        aria-pressed={filter === item.value}
                        onClick={() => setFilter(item.value)}
                      >
                        <span>{item.label}</span>
                        <span
                          className="ao-chip__count"
                          data-testid="ao-filter-count"
                        >
                          {counts[item.value]}
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="ao-search">
                    <label htmlFor="ao-search-input" className="ao-sr-only">
                      Cari nama layanan tambahan
                    </label>
                    <span className="ao-search__icon" aria-hidden="true">
                      <SearchIcon size={16} />
                    </span>
                    <input
                      id="ao-search-input"
                      type="text"
                      className="ao-input ao-search__input"
                      data-testid="ao-search"
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      placeholder="Cari nama layanan tambahan..."
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        className="ao-search__clear"
                        data-testid="ao-search-clear"
                        aria-label="Hapus pencarian"
                        onClick={() => setSearchQuery('')}
                      >
                        <CloseIcon size={14} />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {renderBody()}
        </section>

        <AddOnFormModal
          open={modalOpen}
          mode={modalMode}
          serviceName={selectedService?.name ?? ''}
          initialAddOn={selectedAddOn}
          submitting={mutating}
          onClose={closeModal}
          onSubmit={handleSubmit}
        />

        <DeleteAddOnDialog
          open={Boolean(addOnToDelete)}
          item={addOnToDelete}
          serviceName={selectedService?.name ?? ''}
          submitting={mutating}
          errorMessage={deleteError}
          onCancel={() => {
            setDeleteError(null)
            setAddOnToDelete(null)
          }}
          onConfirm={handleConfirmDelete}
        />
      </div>
    </DashboardShell>
  )
}

function InactiveServiceBanner() {
  return (
    <div
      className="ao-notice ao-notice--warning"
      role="status"
      data-testid="ao-inactive-service"
    >
      <AlertIcon size={16} />
      <span>Jasa ini nonaktif, layanan tambahan tidak tampil ke pelanggan.</span>
    </div>
  )
}

interface StatePanelProps {
  icon: ReactNode
  badge: string
  title: string
  text: string
  action: ReactNode
  tone?: 'default' | 'error'
}

function StatePanel({
  icon,
  badge,
  title,
  text,
  action,
  tone = 'default',
}: StatePanelProps) {
  return (
    <div
      className="ao-state"
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid="ao-state"
    >
      <span
        className={`ao-state__badge${tone === 'error' ? ' ao-state__badge--error' : ''}`}
      >
        {badge}
      </span>
      <span
        className={`ao-state__icon${tone === 'error' ? ' ao-state__icon--error' : ''}`}
      >
        {icon}
      </span>
      <h3 data-testid="ao-state-title">{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  )
}

function AddOnSkeleton() {
  return (
    <div
      className="ao-skeleton"
      aria-busy="true"
      aria-label="Memuat daftar layanan tambahan"
    >
      {[0, 1, 2].map((key) => (
        <div key={key} className="ao-skeleton__row">
          <div className="ao-skeleton__copy">
            <span className="ao-skeleton__bar ao-skeleton__bar--title" />
            <span className="ao-skeleton__bar ao-skeleton__bar--desc" />
          </div>
          <span className="ao-skeleton__bar ao-skeleton__bar--price" />
          <span className="ao-skeleton__bar ao-skeleton__bar--actions" />
        </div>
      ))}
    </div>
  )
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CalendarIcon } from '@/components/ui/AuthIcons'
import { PlusIcon } from '@/components/provider/services/ServiceIcons'
import { useAuth } from '@/components/auth/AuthProvider'
import { useToast } from '@/components/ui/ToastProvider'
import { recurringPlanApi, serviceApi } from '@/lib/api'
import { PLAN_FREQUENCIES, PLAN_STATUSES, type RecurringPlan } from '@/types/recurring-plan'
import type { ServiceItem } from '@/types/service'
import { formatBookingDate } from '@/lib/booking-utils'
import { RecurringPlanForm } from './RecurringPlanForm'
import { RecurringPlanDetails } from './RecurringPlanDetails'
import { PlanDialog } from './PlanDialog'

type View = { mode: 'list' } | { mode: 'create' } | { mode: 'edit' | 'detail' | 'cancel'; plan: RecurringPlan }

export function RecurringPlansClient() {
  const { user } = useAuth()
  return user ? <RecurringPlansWorkspace key={user.id} /> : null
}

function RecurringPlansWorkspace() {
  const toast = useToast()
  const [services, setServices] = useState<ServiceItem[]>([])
  const [plans, setPlans] = useState<RecurringPlan[]>([])
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [view, setView] = useState<View>({ mode: 'list' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const mutationLock = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setPlans(await recurringPlanApi.list())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data gagal dimuat.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])
  const close = () => { setError(null); setView({ mode: 'list' }) }

  async function loadCatalog() {
    setCatalogLoading(true)
    setCatalogError(null)
    try {
      const result = await serviceApi.listPublic()
      setServices(result.services.filter((item) => item.isActive))
    } catch (reason) { setCatalogError(reason instanceof Error ? reason.message : 'Daftar jasa gagal dimuat.') }
    finally { setCatalogLoading(false) }
  }

  function create() {
    setView({ mode: 'create' })
    void loadCatalog()
  }

  async function openDetail(plan: RecurringPlan) {
    if (mutationLock.current) return
    mutationLock.current = true
    setBusy(true)
    try { setView({ mode: 'detail', plan: await recurringPlanApi.get(plan.id) }) }
    catch (reason) { toast.error(reason instanceof Error ? reason.message : 'Detail gagal dimuat.') }
    finally { mutationLock.current = false; setBusy(false) }
  }

  async function cancel(plan: RecurringPlan) {
    if (mutationLock.current) return
    mutationLock.current = true
    setBusy(true)
    setError(null)
    try {
      const saved = await recurringPlanApi.cancel(plan.id)
      setPlans((current) => current.map((item) => item.id === saved.id ? saved : item))
      close()
      toast.success('Rencana dibatalkan. Booking yang sudah ada tetap tersimpan.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Pembatalan gagal diproses.') }
    finally { mutationLock.current = false; setBusy(false) }
  }

  // Keep the invoking card mounted behind native dialogs so focus can return
  // to its button after Escape/Kembali instead of falling back to the page.
  const showList = view.mode === 'list' || view.mode === 'detail' || view.mode === 'cancel'

  return <div className="plan-section">
    <p className="booking-detail-note">Rencana menyimpan pengaturan layanan rutin. Booking otomatis belum tersedia; booking yang sudah ada tidak diubah.</p>
    <div className="plan-actions">
      <button type="button" className="booking-submit plan-primary" disabled={busy || loading || !!error || view.mode !== 'list'} onClick={create}><PlusIcon size={16} />Tambah Rencana Berulang</button>
      <button type="button" className="booking-secondary" disabled={busy || loading || view.mode !== 'list'} onClick={() => void load()}>Muat ulang</button>
    </div>
    {loading ? <div className="booking-empty" role="status"><span className="auth-spinner" />Memuat data...</div>
      : error && view.mode === 'list' ? <div role="alert" className="booking-error">{error}<button type="button" onClick={() => void load()}>Coba lagi</button></div>
      : <>
        {view.mode === 'create' && catalogLoading && <p role="status">Memuat daftar jasa...</p>}
        {view.mode === 'create' && catalogError && <div role="alert" className="booking-error">{catalogError}<button type="button" onClick={() => void loadCatalog()}>Coba lagi</button></div>}
        {view.mode === 'create' && (catalogLoading || catalogError) && <button type="button" className="booking-secondary" onClick={close}>Batal</button>}
        {(view.mode === 'edit' || (view.mode === 'create' && !catalogLoading && !catalogError)) && <RecurringPlanForm key={view.mode === 'edit' ? view.plan.id : 'create'}
          services={services} initial={view.mode === 'edit' ? view.plan : undefined} onClose={close}
          onSubmit={async (input) => {
            let saved: RecurringPlan
            if (view.mode === 'edit') {
              saved = await recurringPlanApi.update(view.plan.id, { frequency: input.frequency, startDate: input.startDate, endDate: input.endDate, workTime: input.workTime })
              setPlans((current) => current.map((item) => item.id === saved.id ? saved : item))
            } else {
              saved = await recurringPlanApi.create(input)
              setPlans((current) => [saved, ...current])
            }
            toast.success('Rencana berulang berhasil disimpan.')
          }} />}
        {showList && (plans.length === 0 ? <section className="booking-card plan-empty">
          <CalendarIcon size={30} /><h2>Belum ada rencana jasa berulang.</h2>
          <p>Atur rencana layanan rutin dengan jasa yang tersedia.</p>
          <button type="button" className="booking-secondary" onClick={create}>Buat Rencana Pertama</button>
        </section> : <div className="plan-list">{plans.map((plan) => <article className="booking-card" key={plan.id} id={`plan-${plan.id}`}>
          <div className="plan-card-heading"><h2>{plan.serviceName}</h2><span className={`plan-badge plan-badge--${plan.status}`}>{PLAN_STATUSES[plan.status]}</span></div>
          <p>{plan.providerName} · {plan.packageName ?? 'Tanpa paket'}</p>
          <p>{PLAN_FREQUENCIES[plan.frequency]} · {plan.workTime}</p>
          <p className="booking-helper">Mulai {formatBookingDate(plan.startDate)}{plan.endDate ? ` — ${formatBookingDate(plan.endDate)}` : ''}</p>
          <div className="plan-actions">
            <button type="button" className="booking-secondary" disabled={busy} onClick={() => void openDetail(plan)}>{busy ? 'Memuat...' : 'Lihat detail'}</button>
            {plan.status === 'active' && <>
              <button type="button" className="booking-secondary" disabled={busy} onClick={() => setView({ mode: 'edit', plan })}>Edit rencana</button>
              <Link className="booking-secondary" href={`/customer/booking/new?serviceId=${plan.serviceId}&recurringPlanId=${plan.id}`}>Buat booking dari rencana</Link>
              <button type="button" className="booking-cancel" disabled={busy} onClick={() => setView({ mode: 'cancel', plan })}>Batalkan rencana</button>
            </>}
          </div>
        </article>)}</div>)}
      </>}
    {view.mode === 'detail' && <PlanDialog title="Detail Rencana Berulang" onClose={close}><RecurringPlanDetails plan={view.plan} /></PlanDialog>}
    {view.mode === 'cancel' && <PlanDialog title="Batalkan Rencana Berulang?" busy={busy} onClose={close}>
      <p><strong>{view.plan.serviceName}</strong> · {view.plan.providerName}</p>
      <p>Pembatalan akan menghentikan rencana layanan mendatang. Booking yang sudah dikonfirmasi tidak otomatis dibatalkan.</p>
      <p className="booking-helper">Seluruh booking existing tetap tersimpan. Pembatalan ini hanya mengubah status rencana.</p>
      {error && <p className="booking-error" role="alert">{error}</p>}
      <button type="button" className="booking-cancel" disabled={busy} onClick={() => void cancel(view.plan)}>{busy ? 'Memproses...' : 'Konfirmasi Pembatalan'}</button>
    </PlanDialog>}
  </div>
}

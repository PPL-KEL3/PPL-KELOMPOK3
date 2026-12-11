'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarIcon } from '@/components/ui/AuthIcons'
import { PlusIcon } from '@/components/provider/services/ServiceIcons'
import { useAuth } from '@/components/auth/AuthProvider'
import { useToast } from '@/components/ui/ToastProvider'
import { packageApi, serviceApi } from '@/lib/api'
import { createPreviewPlanRepository } from '@/lib/recurring-plan-preview'
import { PLAN_FREQUENCIES, PLAN_STATUSES, type RecurringPlan, type RecurringPlanRepository } from '@/types/recurring-plan'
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
  const repository = useRef<RecurringPlanRepository | null>(null)
  const [view, setView] = useState<View>({ mode: 'list' })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const mutationLock = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await serviceApi.listPublic()
      setServices(result.services.filter((item) => item.isActive))
      repository.current ??= createPreviewPlanRepository(result.services, async (id) => (await packageApi.listByService(id)).packages)
      setPlans(await repository.current.list())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Data gagal dimuat.')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])
  const close = () => { setError(null); setView({ mode: 'list' }) }

  async function cancel(plan: RecurringPlan) {
    if (mutationLock.current || !repository.current) return
    mutationLock.current = true
    setBusy(true)
    setError(null)
    try {
      await repository.current.cancel(plan.id)
      setPlans(await repository.current.list())
      close()
      toast.info('Pratinjau dibatalkan di halaman ini saja. Database dan booking tidak diubah.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Pembatalan gagal diproses.') }
    finally { mutationLock.current = false; setBusy(false) }
  }

  return <div className="plan-section">
    <p className="booking-detail-note">Mode pratinjau TPR-81. Data rencana hanya berada di memori halaman dan hilang saat dimuat ulang/ditinggalkan. Belum terhubung ke database.</p>
    <div className="plan-actions">
      <button type="button" className="booking-submit plan-primary" disabled={loading || !!error || view.mode !== 'list'} onClick={() => setView({ mode: 'create' })}><PlusIcon size={16} />Tambah Rencana Berulang</button>
      <button type="button" className="booking-secondary" disabled={loading || view.mode !== 'list'} onClick={() => void load()}>Muat ulang</button>
    </div>
    {loading ? <div className="booking-empty" role="status"><span className="auth-spinner" />Memuat data...</div>
      : error && view.mode === 'list' ? <div role="alert" className="booking-error">{error}<button type="button" onClick={() => void load()}>Coba lagi</button></div>
      : <>
        {(view.mode === 'create' || view.mode === 'edit') && <RecurringPlanForm key={view.mode === 'edit' ? view.plan.id : 'create'}
          services={services} initial={view.mode === 'edit' ? view.plan : undefined} onClose={close}
          onSubmit={async (input) => {
            if (!repository.current) throw new Error('Data belum siap.')
            if (view.mode === 'edit') {
              await repository.current.update(view.plan.id, { frequency: input.frequency, startDate: input.startDate, endDate: input.endDate, workTime: input.workTime })
            } else await repository.current.create(input)
            setPlans(await repository.current.list())
            toast.info('Pratinjau diperbarui di halaman ini saja, bukan disimpan ke database.')
          }} />}
        {view.mode === 'list' && (plans.length === 0 ? <section className="booking-card plan-empty">
          <CalendarIcon size={30} /><h2>Belum ada rencana jasa berulang.</h2>
          <p>Mulai pratinjau rencana layanan rutin dengan jasa yang tersedia.</p>
          <button type="button" className="booking-secondary" onClick={() => setView({ mode: 'create' })}>Buat Rencana Pertama</button>
          {!services.length && <p>Belum ada jasa tersedia saat ini.</p>}
        </section> : <div className="plan-list">{plans.map((plan) => <article className="booking-card" key={plan.id}>
          <div className="plan-card-heading"><h2>{plan.serviceName}</h2><span className={`plan-badge plan-badge--${plan.status}`}>{PLAN_STATUSES[plan.status]}</span></div>
          <p>{plan.providerName} · {plan.packageName ?? 'Tanpa paket'}</p>
          <p>{PLAN_FREQUENCIES[plan.frequency]} · {plan.workTime}</p>
          <p className="booking-helper">Mulai {formatBookingDate(plan.startDate)}{plan.endDate ? ` — ${formatBookingDate(plan.endDate)}` : ''}</p>
          <div className="plan-actions">
            <button type="button" className="booking-secondary" onClick={() => setView({ mode: 'detail', plan })}>Lihat detail</button>
            {plan.status === 'active' && <>
              <button type="button" className="booking-secondary" onClick={() => setView({ mode: 'edit', plan })}>Edit rencana</button>
              <button type="button" className="booking-cancel" onClick={() => setView({ mode: 'cancel', plan })}>Batalkan rencana</button>
            </>}
          </div>
        </article>)}</div>)}
      </>}
    {view.mode === 'detail' && <PlanDialog title="Detail Rencana Berulang" onClose={close}><RecurringPlanDetails plan={view.plan} /></PlanDialog>}
    {view.mode === 'cancel' && <PlanDialog title="Batalkan Rencana Berulang?" busy={busy} onClose={close}>
      <p><strong>{view.plan.serviceName}</strong> · {view.plan.providerName}</p>
      <p>Pembatalan akan menghentikan rencana layanan mendatang. Booking yang sudah dikonfirmasi tidak otomatis dibatalkan.</p>
      <p className="booking-helper">Dalam mode pratinjau, hanya status sementara di halaman ini yang diubah.</p>
      {error && <p className="booking-error" role="alert">{error}</p>}
      <button type="button" className="booking-cancel" disabled={busy} onClick={() => void cancel(view.plan)}>{busy ? 'Memproses...' : 'Konfirmasi Pembatalan Pratinjau'}</button>
    </PlanDialog>}
  </div>
}

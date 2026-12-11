import type { ServiceItem } from '@/types/service'
import type { PackageItem } from '@/types/package'
import type { RecurringPlan, RecurringPlanRepository } from '@/types/recurring-plan'

/**
 * Adapter pratinjau per mount Customer. Tidak ada HTTP mutasi, localStorage,
 * fixture Customer, ataupun booking. Ganti factory ini dengan adapter TPR-82.
 */
export function createPreviewPlanRepository(
  services: ServiceItem[],
  loadPackages: (serviceId: string) => Promise<PackageItem[]>,
): RecurringPlanRepository {
  let plans: RecurringPlan[] = []
  const copy = (plan: RecurringPlan): RecurringPlan => ({ ...plan })
  function active(id: string) {
    const plan = plans.find((item) => item.id === id)
    if (!plan || plan.status !== 'active') throw new Error('Rencana tidak lagi aktif.')
    return plan
  }
  return {
    async list() { return plans.map(copy) },
    async create(input) {
      const service = services.find((item) => item.id === input.serviceId && item.isActive)
      if (!service) throw new Error('Jasa tidak tersedia.')
      const packages = await loadPackages(service.id)
      const selected = packages.find((item) => item.id === input.packageId && item.isActive && item.serviceId === service.id)
      if (input.packageId && !selected) throw new Error('Paket tidak tersedia untuk jasa ini.')
      const plan: RecurringPlan = {
        ...input,
        id: `preview-${crypto.randomUUID()}`,
        providerId: service.providerId,
        serviceName: service.name,
        providerName: service.businessName || service.providerName || 'Penyedia jasa',
        packageName: selected?.name ?? null,
        status: 'active',
      }
      plans = [plan, ...plans]
      return copy(plan)
    },
    async update(id, input) {
      const plan = active(id)
      // Whitelist: jasa, paket, provider dan booking tidak dapat diubah.
      Object.assign(plan, { frequency: input.frequency, startDate: input.startDate, endDate: input.endDate, workTime: input.workTime })
      return copy(plan)
    },
    async cancel(id) {
      const plan = active(id)
      plan.status = 'cancelled'
      return copy(plan)
    },
  }
}

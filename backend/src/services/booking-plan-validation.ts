import { AppError } from '../lib/errors'

/** A plan is an immutable origin, not permission to bypass booking validation. */
export function assertBookingPlanMatches(
  plan: { status: string; serviceId: string; providerId: string; packageId: string | null; startDate: string; endDate: string | null },
  input: { serviceId: string; packageId?: string | null; workDate: string },
  providerId: string,
) {
  if (plan.status !== 'active' || plan.serviceId !== input.serviceId
    || plan.providerId !== providerId || plan.packageId !== (input.packageId || null)
    || input.workDate < plan.startDate || (plan.endDate && input.workDate > plan.endDate)) {
    throw new AppError(409, 'BOOKING_PLAN_UNAVAILABLE', 'Rencana tidak aktif atau jasa, paket, dan tanggal booking tidak sesuai rencana.')
  }
}

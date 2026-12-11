import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'
import {
  assertFuturePlanDates, assertPlanCancellable, assertPlanEditable, validatePlanSchedule, validatePlanUpdate,
  type CreatePlanInput, type PlanScheduleInput, type PlanStatus,
} from './recurring-plan-validation'
import { getPublicDayAvailability, todayUtc, type DailyAvailability } from './provider-availability.service'

export interface RecurringPlanRow {
  id: string
  customer_id: string
  provider_id: string
  service_id: string
  package_id: string | null
  service_name: string
  provider_name: string
  package_name: string | null
  frequency: PlanScheduleInput['frequency']
  start_date: string
  end_date: string | null
  work_time: string
  status: PlanStatus
  version: number
  created_at: string
  updated_at: string
}

type Result<T> = Promise<{ data: T | null; error: DatabaseErrorLike | null }>
export interface RecurringPlanStore {
  findService(id: string, token: string): Result<{ id: string; provider_id: string; is_active: boolean }>
  findProvider(providerId: string, token: string): Result<{ profile_id: string; is_public: boolean }>
  findPackage(id: string, serviceId: string, token: string): Result<{ id: string; is_active: boolean; deleted_at: string | null }>
  list(customerId: string, token: string): Result<RecurringPlanRow[]>
  find(id: string, customerId: string, token: string): Result<RecurringPlanRow>
  insert(input: Record<string, unknown>, token: string): Result<RecurringPlanRow>
  update(id: string, customerId: string, version: number, input: Record<string, unknown>, token: string): Result<RecurringPlanRow>
}

function client(token: string) {
  if (!supabaseConfigured) throw new AppError(503, 'PLAN_SERVICE_UNAVAILABLE', 'Layanan rencana berulang belum dikonfigurasi.')
  return createSupabaseClient(token)
}

export const supabaseRecurringPlanStore: RecurringPlanStore = {
  async findService(id, token) {
    const { data, error } = await client(token).from('services').select('id, provider_id, is_active').eq('id', id).maybeSingle()
    return { data, error }
  },
  async findProvider(providerId, token) {
    const { data, error } = await client(token).from('provider_profiles').select('profile_id, is_public').eq('profile_id', providerId).maybeSingle()
    return { data, error }
  },
  async findPackage(id, serviceId, token) {
    const { data, error } = await client(token).from('service_packages').select('id, is_active, deleted_at').eq('id', id).eq('service_id', serviceId).maybeSingle()
    return { data, error }
  },
  async list(customerId, token) {
    const { data, error } = await client(token).from('recurring_service_plans').select('*').eq('customer_id', customerId).order('created_at', { ascending: false }).order('id', { ascending: false })
    return { data: data as RecurringPlanRow[] | null, error }
  },
  async find(id, customerId, token) {
    const { data, error } = await client(token).from('recurring_service_plans').select('*').eq('id', id).eq('customer_id', customerId).maybeSingle()
    return { data: data as RecurringPlanRow | null, error }
  },
  async insert(input, token) {
    const { data, error } = await client(token).from('recurring_service_plans').insert(input).select('*').single()
    return { data: data as RecurringPlanRow | null, error }
  },
  async update(id, customerId, version, input, token) {
    // Single atomic conditional UPDATE. No read/modify/write of bookings.
    const { data, error } = await client(token).from('recurring_service_plans').update(input)
      .eq('id', id).eq('customer_id', customerId).eq('status', 'active').eq('version', version).select('*').maybeSingle()
    return { data: data as RecurringPlanRow | null, error }
  },
}

export function mapPlanDatabaseError(error: DatabaseErrorLike): AppError {
  if (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703' || error.code === 'PGRST204') return new AppError(503, 'PLAN_SCHEMA_UNAVAILABLE', 'Schema rencana berulang belum tersedia. Hubungi administrator.')
  if (error.code === '23503') return new AppError(400, 'INVALID_PLAN_REFERENCE', 'Jasa, paket, atau penyedia rencana tidak tersedia.')
  if (error.code === '42501') return new AppError(403, 'PLAN_FORBIDDEN', 'Kamu tidak memiliki izin untuk mengelola rencana ini.')
  if (error.code === '23514') {
    if (error.message?.includes('PLAN_LOCKED')) return new AppError(409, 'PLAN_LOCKED', 'Rencana ini tidak dapat diubah.', { status: 'Muat ulang status rencana.' })
    if (error.message?.includes('PLAN_DATE_IN_PAST')) return new AppError(400, 'PLAN_DATE_IN_PAST', 'Tanggal jadwal baru tidak boleh di masa lalu.', { startDate: 'Periksa kembali tanggal jadwal.' })
    if (error.message?.includes('PLAN_IDENTITY_IMMUTABLE')) return new AppError(400, 'PLAN_FIELD_FORBIDDEN', 'Identitas jasa, paket, dan pemilik rencana tidak dapat diubah.')
    if (error.message?.includes('PLAN_REFERENCE_UNAVAILABLE')) return new AppError(409, 'PLAN_REFERENCE_UNAVAILABLE', 'Jasa atau paket sudah tidak tersedia. Muat ulang pilihan jasa.', { serviceId: 'Periksa ketersediaan jasa dan paket.' })
    return new AppError(400, 'VALIDATION_ERROR', 'Data rencana berulang tidak valid.')
  }
  console.error('[recurring-plan] Database error', { code: error.code ?? 'unknown' })
  return new AppError(502, 'PLAN_SERVICE_ERROR', 'Rencana berulang gagal diproses. Silakan coba lagi.')
}

export function mapPlan(row: RecurringPlanRow) {
  return {
    id: row.id, customerId: row.customer_id, providerId: row.provider_id,
    serviceId: row.service_id, packageId: row.package_id,
    serviceName: row.service_name, providerName: row.provider_name, packageName: row.package_name,
    frequency: row.frequency, startDate: row.start_date, endDate: row.end_date,
    workTime: row.work_time, status: row.status, version: row.version,
    createdAt: row.created_at, updatedAt: row.updated_at,
  }
}

export function createRecurringPlanService(
  store: RecurringPlanStore = supabaseRecurringPlanStore,
  loadDay: (providerId: string, date: string) => Promise<DailyAvailability> = getPublicDayAvailability,
) {
  async function validateReferences(serviceId: string, packageId: string | null, token: string, providerId?: string) {
    const service = await store.findService(serviceId, token)
    if (service.error) throw mapPlanDatabaseError(service.error)
    if (!service.data?.is_active) throw new AppError(404, 'SERVICE_NOT_FOUND', 'Jasa tidak ditemukan atau sudah tidak aktif.', { serviceId: 'Jasa tidak tersedia.' })
    if (providerId && service.data.provider_id !== providerId) {
      throw new AppError(409, 'PLAN_REFERENCE_UNAVAILABLE', 'Penyedia jasa berubah. Rencana ini tidak dapat diperbarui.', { serviceId: 'Referensi penyedia tidak lagi sesuai.' })
    }
    const provider = await store.findProvider(service.data.provider_id, token)
    if (provider.error) throw mapPlanDatabaseError(provider.error)
    if (!provider.data?.is_public) {
      throw new AppError(409, 'PLAN_REFERENCE_UNAVAILABLE', 'Profil publik penyedia tidak lagi tersedia.', { serviceId: 'Penyedia belum dapat digunakan.' })
    }
    if (packageId) {
      const pkg = await store.findPackage(packageId, serviceId, token)
      if (pkg.error) throw mapPlanDatabaseError(pkg.error)
      if (!pkg.data?.is_active || pkg.data.deleted_at) throw new AppError(404, 'PACKAGE_NOT_FOUND', 'Paket tidak ditemukan atau tidak sesuai jasa.', { packageId: 'Paket tidak tersedia untuk jasa ini.' })
    }
    return service.data
  }
  async function validateAnchor(providerId: string, schedule: PlanScheduleInput) {
    let day: DailyAvailability
    try { day = await loadDay(providerId, schedule.startDate) }
    catch (error) {
      if (error instanceof AppError && error.status === 404) {
        throw new AppError(409, 'PLAN_REFERENCE_UNAVAILABLE', 'Profil atau jadwal publik penyedia tidak tersedia.', { serviceId: 'Periksa ketersediaan penyedia.' })
      }
      throw new AppError(503, 'PLAN_AVAILABILITY_UNAVAILABLE', 'Ketersediaan penyedia belum dapat diperiksa. Silakan coba lagi.', { workTime: 'Coba periksa jadwal kembali.' })
    }
    if (!day || day.date !== schedule.startDate) {
      throw new AppError(503, 'PLAN_AVAILABILITY_UNAVAILABLE', 'Jadwal penyedia untuk tanggal ini belum dapat diperiksa.', { startDate: 'Coba periksa jadwal kembali.' })
    }
    if (!day.isOpen || day.isDayOff) {
      throw new AppError(409, 'PLAN_DAY_UNAVAILABLE', 'Penyedia tidak tersedia pada tanggal mulai tersebut.', { startDate: 'Pilih hari operasional penyedia yang tersedia.' })
    }
    // Reuse actual TPR-12 slots; no invented duration or recurrence expansion.
    if (!day.slots.some((slot) => slot.startTime === schedule.workTime && slot.status === 'available')) {
      throw new AppError(409, 'PLAN_SLOT_UNAVAILABLE', 'Waktu mulai tidak cocok dengan slot tersedia penyedia.', { workTime: 'Pilih waktu mulai dari slot yang tersedia.' })
    }
  }
  async function load(id: string, customerId: string, token: string) {
    const result = await store.find(id, customerId, token)
    if (result.error) throw mapPlanDatabaseError(result.error)
    // Same 404 for absent and foreign records; defense beyond RLS/store filter.
    if (!result.data || result.data.customer_id !== customerId) throw new AppError(404, 'PLAN_NOT_FOUND', 'Rencana tidak ditemukan.')
    return result.data
  }
  async function write(existing: RecurringPlanRow, input: Record<string, unknown>, token: string) {
    const result = await store.update(existing.id, existing.customer_id, existing.version, input, token)
    if (result.error) throw mapPlanDatabaseError(result.error)
    if (!result.data) throw new AppError(409, 'PLAN_UPDATE_CONFLICT', 'Rencana berubah bersamaan. Muat ulang dan coba lagi.')
    return mapPlan(result.data)
  }
  return {
    async list(customerId: string, token: string) {
      const result = await store.list(customerId, token)
      if (result.error) throw mapPlanDatabaseError(result.error)
      if (!result.data) throw new AppError(502, 'PLAN_SERVICE_ERROR', 'Daftar rencana gagal dimuat.')
      return result.data.filter((row) => row.customer_id === customerId).map(mapPlan)
    },
    async get(id: string, customerId: string, token: string) { return mapPlan(await load(id, customerId, token)) },
    async create(input: CreatePlanInput, customerId: string, token: string) {
      validatePlanSchedule(input)
      assertFuturePlanDates(input)
      const service = await validateReferences(input.serviceId, input.packageId, token)
      await validateAnchor(service.provider_id, input)
      const result = await store.insert({
        customer_id: customerId, provider_id: service.provider_id, service_id: input.serviceId, package_id: input.packageId,
        frequency: input.frequency, start_date: input.startDate, end_date: input.endDate, work_time: input.workTime,
      }, token)
      if (result.error) throw mapPlanDatabaseError(result.error)
      if (!result.data) throw new AppError(502, 'PLAN_CREATE_FAILED', 'Rencana gagal disimpan.')
      return mapPlan(result.data)
    },
    async update(id: string, input: Partial<PlanScheduleInput>, customerId: string, token: string) {
      const existing = await load(id, customerId, token)
      assertPlanEditable(existing.status)
      const schedule = validatePlanUpdate({
        frequency: existing.frequency, startDate: existing.start_date,
        endDate: existing.end_date, workTime: existing.work_time,
      }, input)
      await validateReferences(existing.service_id, existing.package_id, token, existing.provider_id)
      const anchorChanged = schedule.startDate !== existing.start_date || schedule.workTime !== existing.work_time
      if (anchorChanged && schedule.startDate >= todayUtc()) {
        await validateAnchor(existing.provider_id, schedule)
      }
      return write(existing, { frequency: schedule.frequency, start_date: schedule.startDate, end_date: schedule.endDate, work_time: schedule.workTime }, token)
    },
    async cancel(id: string, customerId: string, token: string) {
      const existing = await load(id, customerId, token)
      assertPlanCancellable(existing.status)
      if (existing.status === 'cancelled') return mapPlan(existing)
      return write(existing, { status: 'cancelled' }, token)
    },
  }
}

import { AppError } from '../lib/errors'
import { isValidCalendarDate, isValidTime, todayUtc } from './provider-availability.service'

export const PLAN_FREQUENCIES = ['weekly', 'fortnightly', 'monthly'] as const
export type PlanFrequency = typeof PLAN_FREQUENCIES[number]
export type PlanStatus = 'active' | 'cancelled' | 'completed'

export interface PlanScheduleInput {
  frequency: PlanFrequency
  startDate: string
  endDate: string | null
  workTime: string
}

export interface CreatePlanInput extends PlanScheduleInput {
  serviceId: string
  packageId: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SCHEDULE_FIELDS = ['frequency', 'startDate', 'endDate', 'workTime']

export function parsePlanId(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new AppError(400, 'INVALID_PLAN_ID', 'Format ID rencana tidak valid.')
  }
  return value
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Payload harus berupa objek.')
  }
  return value as Record<string, unknown>
}

function rejectUnknown(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some((key) => !allowed.includes(key))) {
    throw new AppError(400, 'PLAN_FIELD_FORBIDDEN', 'Field identitas, status, atau field lain di luar kontrak tidak dapat dikirim.')
  }
}

export function validatePlanSchedule(input: PlanScheduleInput): void {
  const errors: Record<string, string> = {}
  const validDate = (value: unknown): value is string => {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false
    return isValidCalendarDate(value)
  }
  if (!PLAN_FREQUENCIES.includes(input.frequency)) errors.frequency = 'Pilih weekly, fortnightly, atau monthly.'
  if (!validDate(input.startDate)) errors.startDate = 'Gunakan tanggal mulai yang valid (YYYY-MM-DD).'
  if (input.endDate !== null && !validDate(input.endDate)) errors.endDate = 'Gunakan tanggal akhir yang valid atau null.'
  if (typeof input.workTime !== 'string' || input.workTime.length !== 5 || !isValidTime(input.workTime)) errors.workTime = 'Gunakan waktu HH:mm, misalnya 09:00.'
  if (!errors.startDate && !errors.endDate && input.endDate && input.endDate < input.startDate) errors.endDate = 'Tanggal akhir tidak boleh sebelum tanggal mulai.'
  if (Object.keys(errors).length) throw new AppError(400, 'VALIDATION_ERROR', Object.values(errors)[0], errors)
}

export function assertFuturePlanDates(input: Partial<PlanScheduleInput>, today = todayUtc()): void {
  // Sama dengan tanggal acuan UTC pada booking-validation.service.ts.
  const errors: Record<string, string> = {}
  if (input.startDate && input.startDate < today) errors.startDate = 'Tanggal jadwal baru tidak boleh di masa lalu.'
  if (input.endDate && input.endDate < today) errors.endDate = 'Tanggal akhir baru tidak boleh di masa lalu.'
  if (Object.keys(errors).length) throw new AppError(400, 'PLAN_DATE_IN_PAST', Object.values(errors)[0], errors)
}

export function assertPlanEditable(status: PlanStatus): void {
  if (status !== 'active') throw new AppError(409, 'PLAN_LOCKED', 'Hanya rencana aktif yang dapat diubah.', { status: 'Rencana ini tidak lagi aktif.' })
}

export function assertPlanCancellable(status: PlanStatus): void {
  if (status !== 'active' && status !== 'cancelled') {
    throw new AppError(409, 'PLAN_LOCKED', 'Rencana selesai tidak dapat dibatalkan.', { status: 'Rencana sudah selesai.' })
  }
}

/** Validate exactly the merged value that will be saved, including explicit nulls. */
export function validatePlanUpdate(
  current: PlanScheduleInput,
  input: Partial<PlanScheduleInput>,
  today = todayUtc(),
): PlanScheduleInput {
  const schedule = { ...current, ...input }
  validatePlanSchedule(schedule)
  // Historical anchor can stay unchanged. A replacement anchor must be future.
  // The final end date must still allow future service, even when omitted.
  assertFuturePlanDates({
    ...(schedule.startDate !== current.startDate ? { startDate: schedule.startDate } : {}),
    endDate: schedule.endDate,
  }, today)
  return schedule
}

export function parseCreatePlan(value: unknown): CreatePlanInput {
  const input = object(value)
  rejectUnknown(input, [...SCHEDULE_FIELDS, 'serviceId', 'packageId'])
  const errors: Record<string, string> = {}
  if (typeof input.serviceId !== 'string' || !UUID.test(input.serviceId)) errors.serviceId = 'ID jasa tidak valid.'
  const packageId = input.packageId === undefined || input.packageId === '' ? null : input.packageId
  if (packageId !== null && (typeof packageId !== 'string' || !UUID.test(packageId))) errors.packageId = 'ID paket tidak valid.'
  if (Object.keys(errors).length) throw new AppError(400, 'VALIDATION_ERROR', Object.values(errors)[0], errors)
  const result = {
    serviceId: input.serviceId, packageId,
    frequency: input.frequency, startDate: input.startDate,
    endDate: input.endDate === undefined ? null : input.endDate, workTime: input.workTime,
  } as CreatePlanInput
  validatePlanSchedule(result)
  assertFuturePlanDates(result)
  return result
}

export function parseUpdatePlan(value: unknown): Partial<PlanScheduleInput> {
  const input = object(value)
  rejectUnknown(input, SCHEDULE_FIELDS)
  if (!Object.keys(input).length) throw new AppError(400, 'VALIDATION_ERROR', 'Minimal satu jadwal atau frekuensi harus diubah.')
  // Validasi nilai dan hubungan tanggal dilakukan sesudah digabung dengan record.
  return input as Partial<PlanScheduleInput>
}

export function parseCancelPlan(value: unknown): void {
  if (value !== undefined) rejectUnknown(object(value), [])
}

import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'
import {
  normalizeOperatingHours,
  type OperatingHours,
} from './provider-profile.service'

export const ACTIVE_BOOKING_STATUSES = [
  'pending_provider_confirmation',
  'accepted',
] as const

export const MAX_AVAILABILITY_RANGE_DAYS = 62
export const MAX_TIME_OFF_DAYS = 31
export const SLOT_MINUTES = 60

const DAY_KEYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const

type DayKey = (typeof DAY_KEYS)[number]

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01][0-9]|2[0-3]):([0-5][0-9])$/
const SLOT_PATTERN =
  /^([01][0-9]|2[0-3])[:.]([0-5][0-9])\s*[–-]\s*([01][0-9]|2[0-3])[:.]([0-5][0-9])$/

export type AvailabilitySlotStatus = 'available' | 'booked' | 'closed'
export type ScheduleOverrideKind = 'day_off' | 'closed' | 'open'

export interface AvailabilitySlot {
  time: string
  startTime: string
  endTime: string
  status: AvailabilitySlotStatus
  isCustom: boolean
}

export interface DailyAvailability {
  date: string
  dayKey: DayKey
  isOpen: boolean
  isDayOff: boolean
  dayOffReason: string | null
  open: string | null
  close: string | null
  slots: AvailabilitySlot[]
  availableCount: number
  bookedCount: number
  closedCount: number
}

export interface ProviderAvailabilityRange {
  from: string
  to: string
  operatingHours: OperatingHours
  days: DailyAvailability[]
}

export interface ScheduleOverrideInput {
  workDate: string
  kind: ScheduleOverrideKind
  startTime: string | null
  endTime: string | null
  reason: string | null
}

export interface ScheduleOverride {
  id: string
  workDate: string
  kind: ScheduleOverrideKind
  startTime: string | null
  endTime: string | null
  reason: string | null
  createdAt: string
  updatedAt: string
}

export interface ScheduleProfileRow {
  operating_hours: unknown
  is_public: boolean
}

export interface ScheduleOverrideRow {
  id: string
  provider_id: string
  work_date: string
  kind: ScheduleOverrideKind
  start_time: string | null
  end_time: string | null
  reason: string | null
  created_at: string
  updated_at: string
}

export interface BookedSlotRow {
  work_date: string
  work_time: string
}

export interface ProviderAvailabilityStore {
  findProfile(
    providerId: string,
    accessToken?: string
  ): Promise<{ data: ScheduleProfileRow | null; error: DatabaseErrorLike | null }>
  listOverrides(
    providerId: string,
    from: string,
    to: string,
    accessToken?: string
  ): Promise<{ data: ScheduleOverrideRow[] | null; error: DatabaseErrorLike | null }>
  listBookedSlots(
    providerId: string,
    from: string,
    to: string,
    accessToken?: string
  ): Promise<{ data: BookedSlotRow[] | null; error: DatabaseErrorLike | null }>
  updateOperatingHours(
    providerId: string,
    operatingHours: OperatingHours,
    accessToken: string
  ): Promise<{ data: ScheduleProfileRow | null; error: DatabaseErrorLike | null }>
  insertOverrides(
    rows: Array<{
      provider_id: string
      work_date: string
      kind: ScheduleOverrideKind
      start_time: string | null
      end_time: string | null
      reason: string | null
    }>,
    accessToken: string
  ): Promise<{ error: DatabaseErrorLike | null }>
  deleteDayOffRange(
    providerId: string,
    from: string,
    to: string,
    accessToken: string
  ): Promise<{ error: DatabaseErrorLike | null }>
  deleteDayOff(
    providerId: string,
    workDate: string,
    accessToken: string
  ): Promise<{ error: DatabaseErrorLike | null }>
  deleteOverridesInSlot(
    providerId: string,
    workDate: string,
    startTime: string,
    endTime: string,
    accessToken: string
  ): Promise<{ error: DatabaseErrorLike | null }>
}

function ensureConfigured(): void {
  if (!supabaseConfigured) {
    throw new AppError(
      503,
      'PROVIDER_AVAILABILITY_UNAVAILABLE',
      'Layanan jadwal penyedia belum dikonfigurasi. Hubungi administrator LOKA.'
    )
  }
}

function asTime(value: string | null | undefined): string | null {
  if (!value) return null
  return value.slice(0, 5)
}

function mapOverrideRow(row: ScheduleOverrideRow): ScheduleOverride {
  return {
    id: row.id,
    workDate: row.work_date,
    kind: row.kind,
    startTime: asTime(row.start_time),
    endTime: asTime(row.end_time),
    reason: row.reason ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const supabaseAvailabilityStore: ProviderAvailabilityStore = {
  async findProfile(providerId, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_profiles')
      .select('operating_hours, is_public')
      .eq('profile_id', providerId)
      .maybeSingle()
    return { data: (data as ScheduleProfileRow | null) ?? null, error }
  },

  async listOverrides(providerId, from, to, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_schedule_overrides')
      .select(
        'id, provider_id, work_date, kind, start_time, end_time, reason, created_at, updated_at'
      )
      .eq('provider_id', providerId)
      .gte('work_date', from)
      .lte('work_date', to)
      .order('work_date', { ascending: true })
    return { data: (data as ScheduleOverrideRow[] | null) ?? null, error }
  },

  async listBookedSlots(providerId, from, to, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(
      accessToken
    ).rpc('provider_booked_slots', {
      p_provider_id: providerId,
      p_from: from,
      p_to: to,
    })
    return { data: (data as BookedSlotRow[] | null) ?? null, error }
  },

  async updateOperatingHours(providerId, operatingHours, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_profiles')
      .update({ operating_hours: operatingHours })
      .eq('profile_id', providerId)
      .select('operating_hours, is_public')
      .maybeSingle()
    return { data: (data as ScheduleProfileRow | null) ?? null, error }
  },

  async insertOverrides(rows, accessToken) {
    ensureConfigured()
    const { error } = await createSupabaseClient(accessToken)
      .from('provider_schedule_overrides')
      .insert(rows)
    return { error }
  },

  async deleteDayOffRange(providerId, from, to, accessToken) {
    ensureConfigured()
    const { error } = await createSupabaseClient(accessToken)
      .from('provider_schedule_overrides')
      .delete()
      .eq('provider_id', providerId)
      .eq('kind', 'day_off')
      .gte('work_date', from)
      .lte('work_date', to)
    return { error }
  },

  async deleteDayOff(providerId, workDate, accessToken) {
    ensureConfigured()
    const { error } = await createSupabaseClient(accessToken)
      .from('provider_schedule_overrides')
      .delete()
      .eq('provider_id', providerId)
      .eq('kind', 'day_off')
      .eq('work_date', workDate)
    return { error }
  },

  async deleteOverridesInSlot(
    providerId,
    workDate,
    startTime,
    endTime,
    accessToken
  ) {
    ensureConfigured()
    const { error } = await createSupabaseClient(accessToken)
      .from('provider_schedule_overrides')
      .delete()
      .eq('provider_id', providerId)
      .eq('work_date', workDate)
      .in('kind', ['closed', 'open'])
      .lt('start_time', endTime)
      .gt('end_time', startTime)
    return { error }
  },
}

let activeAvailabilityStore: ProviderAvailabilityStore =
  supabaseAvailabilityStore

export function setProviderAvailabilityStoreForTesting(
  store: ProviderAvailabilityStore | null
): void {
  activeAvailabilityStore = store ?? supabaseAvailabilityStore
}

function logDatabaseError(action: string, error: DatabaseErrorLike): void {
  console.error('[provider-availability] Database error', {
    action,
    code: error.code ?? 'unknown',
  })
}

function isConflictError(error: DatabaseErrorLike): boolean {
  const text = `${error.message ?? ''} ${error.details ?? ''}`
  return (
    text.includes('PROVIDER_AVAILABILITY_CONFLICT') ||
    text.includes('PROVIDER_SCHEDULE_CONFLICT')
  )
}

export function mapAvailabilityDatabaseError(
  action: string,
  error: DatabaseErrorLike
): AppError {
  const code = error.code ?? ''

  if (isConflictError(error)) {
    return new AppError(
      409,
      'AVAILABILITY_BOOKING_CONFLICT',
      'Jadwal tidak dapat diubah karena masih ada booking aktif pada slot tersebut. Selesaikan atau batalkan booking terlebih dahulu.'
    )
  }

  if (code === '23505') {
    return new AppError(
      409,
      'AVAILABILITY_DUPLICATE',
      'Slot tersebut sudah memiliki pengaturan yang sama. Muat ulang kalender lalu coba lagi.'
    )
  }

  if (code === '23503') {
    return new AppError(
      400,
      'INVALID_PROVIDER_REFERENCE',
      'Profil penyedia tidak ditemukan.'
    )
  }

  if (code === '22P02') {
    return new AppError(
      400,
      'INVALID_AVAILABILITY_ID',
      'Format data jadwal tidak valid.'
    )
  }

  if (code === '42501') {
    return new AppError(
      403,
      'AVAILABILITY_FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengelola jadwal penyedia ini.'
    )
  }

  if (code === '42P01' || code === 'PGRST205' || code === '42883') {
    logDatabaseError(action, error)
    return new AppError(
      503,
      'AVAILABILITY_TABLE_UNAVAILABLE',
      'Fitur jadwal penyedia belum tersedia pada database. Hubungi administrator LOKA.'
    )
  }

  logDatabaseError(action, error)
  return new AppError(
    502,
    'AVAILABILITY_SERVICE_ERROR',
    'Layanan jadwal penyedia sedang bermasalah. Silakan coba lagi.'
  )
}

export function isValidCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  )
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10)
}

export function addDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  const start = new Date(`${from}T00:00:00.000Z`).getTime()
  const end = new Date(`${to}T00:00:00.000Z`).getTime()
  return Math.floor((end - start) / 86_400_000) + 1
}

export function eachDate(from: string, to: string): string[] {
  const dates: string[] = []
  let cursor = from
  while (cursor <= to) {
    dates.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return dates
}

export function assertAvailabilityRange(from: string, to: string): void {
  if (!isValidCalendarDate(from) || !isValidCalendarDate(to)) {
    throw new AppError(
      400,
      'INVALID_AVAILABILITY_RANGE',
      'Rentang tanggal jadwal tidak valid.'
    )
  }
  if (from > to) {
    throw new AppError(
      400,
      'INVALID_AVAILABILITY_RANGE',
      'Tanggal awal tidak boleh melewati tanggal akhir.'
    )
  }
  if (daysBetween(from, to) > MAX_AVAILABILITY_RANGE_DAYS) {
    throw new AppError(
      400,
      'AVAILABILITY_RANGE_TOO_LONG',
      `Rentang jadwal maksimal ${MAX_AVAILABILITY_RANGE_DAYS} hari.`
    )
  }
}

export function isValidTime(value: string): boolean {
  return TIME_PATTERN.test(value)
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

export function minutesToTime(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

export function formatSlotLabel(startMinutes: number, endMinutes: number): string {
  const display = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, '0')}.${String(
      minutes % 60
    ).padStart(2, '0')}`
  return `${display(startMinutes)}–${display(endMinutes)}`
}

export interface ParsedSlot {
  start: number
  end: number
  label: string
}

export function parseSlotLabel(value: string): ParsedSlot | null {
  const match = SLOT_PATTERN.exec(value.trim())
  if (!match) return null
  const start = timeToMinutes(`${match[1]}:${match[2]}`)
  const end = timeToMinutes(`${match[3]}:${match[4]}`)
  if (end <= start) return null
  return { start, end, label: formatSlotLabel(start, end) }
}

function buildSlotsFromRange(start: string, end: string): ParsedSlot[] {
  const startMinutes = timeToMinutes(start)
  const endMinutes = timeToMinutes(end)
  if (endMinutes <= startMinutes) return []

  const slots: ParsedSlot[] = []
  let cursor = startMinutes
  while (cursor + SLOT_MINUTES <= endMinutes) {
    slots.push({
      start: cursor,
      end: cursor + SLOT_MINUTES,
      label: formatSlotLabel(cursor, cursor + SLOT_MINUTES),
    })
    cursor += SLOT_MINUTES
  }
  return slots
}

function dayKeyForDate(value: string): DayKey {
  return DAY_KEYS[new Date(`${value}T00:00:00.000Z`).getUTCDay()]
}

function overlaps(
  firstStart: number,
  firstEnd: number,
  secondStart: number,
  secondEnd: number
): boolean {
  return firstStart < secondEnd && firstEnd > secondStart
}

export interface BuildDayAvailabilityOptions {
  includeReason?: boolean
}

/**
 * Fungsi murni agar aturan ketersediaan dapat diuji tanpa database.
 * Urutan prioritas: hari libur > booking aktif > slot ditutup > tersedia.
 */
export function buildDayAvailability(
  date: string,
  operatingHours: OperatingHours | null | undefined,
  overrides: ScheduleOverride[],
  bookedSlotLabels: string[],
  options: BuildDayAvailabilityOptions = {}
): DailyAvailability {
  const dayKey = dayKeyForDate(date)
  const dayOff = overrides.find((override) => override.kind === 'day_off')

  if (dayOff) {
    return {
      date,
      dayKey,
      isOpen: false,
      isDayOff: true,
      dayOffReason: options.includeReason ? dayOff.reason : null,
      open: null,
      close: null,
      slots: [],
      availableCount: 0,
      bookedCount: 0,
      closedCount: 0,
    }
  }

  const schedule = operatingHours?.[dayKey]
  const baseSlots =
    schedule?.isOpen && schedule.open && schedule.close
      ? buildSlotsFromRange(schedule.open, schedule.close)
      : []

  const openSlots = overrides
    .filter(
      (override) =>
        override.kind === 'open' && override.startTime && override.endTime
    )
    .flatMap((override) =>
      buildSlotsFromRange(override.startTime!, override.endTime!)
    )

  const baseLabels = new Set(baseSlots.map((slot) => slot.label))
  const slotMap = new Map<string, ParsedSlot>()
  for (const slot of [...baseSlots, ...openSlots]) {
    slotMap.set(slot.label, slot)
  }

  const bookedRanges = bookedSlotLabels
    .map(parseSlotLabel)
    .filter((slot): slot is ParsedSlot => slot !== null)

  for (const booking of bookedRanges) {
    if (!slotMap.has(booking.label)) {
      slotMap.set(booking.label, booking)
    }
  }

  const closedRanges = overrides
    .filter(
      (override) =>
        override.kind === 'closed' && override.startTime && override.endTime
    )
    .map((override) => ({
      start: timeToMinutes(override.startTime!),
      end: timeToMinutes(override.endTime!),
    }))

  const slots = [...slotMap.values()]
    .sort((first, second) => first.start - second.start)
    .map<AvailabilitySlot>((slot) => {
      const isBooked = bookedRanges.some((booking) =>
        overlaps(slot.start, slot.end, booking.start, booking.end)
      )
      const isClosed = closedRanges.some((range) =>
        overlaps(slot.start, slot.end, range.start, range.end)
      )

      return {
        time: slot.label,
        startTime: minutesToTime(slot.start),
        endTime: minutesToTime(slot.end),
        status: isBooked ? 'booked' : isClosed ? 'closed' : 'available',
        isCustom: !baseLabels.has(slot.label),
      }
    })

  const firstSlot = slots[0]
  const lastSlot = slots[slots.length - 1]

  return {
    date,
    dayKey,
    isOpen: slots.length > 0,
    isDayOff: false,
    dayOffReason: null,
    open:
      schedule?.isOpen && schedule.open
        ? schedule.open
        : firstSlot?.startTime ?? null,
    close:
      schedule?.isOpen && schedule.close
        ? schedule.close
        : lastSlot?.endTime ?? null,
    slots,
    availableCount: slots.filter((slot) => slot.status === 'available').length,
    bookedCount: slots.filter((slot) => slot.status === 'booked').length,
    closedCount: slots.filter((slot) => slot.status === 'closed').length,
  }
}

async function loadRange(
  providerId: string,
  from: string,
  to: string,
  options: {
    accessToken?: string
    includeReason: boolean
    requirePublic: boolean
  }
): Promise<ProviderAvailabilityRange> {
  const profileResult = await activeAvailabilityStore.findProfile(
    providerId,
    options.accessToken
  )
  if (profileResult.error) {
    throw mapAvailabilityDatabaseError('find_profile', profileResult.error)
  }
  if (!profileResult.data) {
    throw new AppError(
      404,
      'PROVIDER_PROFILE_NOT_FOUND',
      'Profil penyedia belum dibuat atau belum dipublikasikan.'
    )
  }
  if (options.requirePublic && !profileResult.data.is_public) {
    throw new AppError(
      404,
      'PROVIDER_PROFILE_NOT_FOUND',
      'Profil penyedia belum dipublikasikan.'
    )
  }

  const [overridesResult, bookingsResult] = await Promise.all([
    activeAvailabilityStore.listOverrides(
      providerId,
      from,
      to,
      options.accessToken
    ),
    activeAvailabilityStore.listBookedSlots(
      providerId,
      from,
      to,
      options.accessToken
    ),
  ])

  if (overridesResult.error) {
    throw mapAvailabilityDatabaseError('list_overrides', overridesResult.error)
  }
  if (bookingsResult.error) {
    throw mapAvailabilityDatabaseError('list_bookings', bookingsResult.error)
  }

  const operatingHours = normalizeOperatingHours(
    profileResult.data.operating_hours
  )
  const overrides = (overridesResult.data ?? []).map(mapOverrideRow)
  const bookings = bookingsResult.data ?? []

  const days = eachDate(from, to).map((date) =>
    buildDayAvailability(
      date,
      operatingHours,
      overrides.filter((override) => override.workDate === date),
      bookings
        .filter((booking) => booking.work_date === date)
        .map((booking) => booking.work_time),
      { includeReason: options.includeReason }
    )
  )

  return {
    from,
    to,
    operatingHours,
    days,
  }
}

export async function getMyAvailability(
  providerId: string,
  from: string,
  to: string,
  accessToken: string
): Promise<ProviderAvailabilityRange> {
  assertAvailabilityRange(from, to)
  return loadRange(providerId, from, to, {
    accessToken,
    includeReason: true,
    requirePublic: false,
  })
}

export async function getPublicAvailability(
  providerId: string,
  from: string,
  to: string
): Promise<ProviderAvailabilityRange> {
  assertAvailabilityRange(from, to)
  return loadRange(providerId, from, to, {
    includeReason: false,
    requirePublic: true,
  })
}

export async function getPublicDayAvailability(
  providerId: string,
  workDate: string
): Promise<DailyAvailability> {
  const range = await getPublicAvailability(providerId, workDate, workDate)
  return range.days[0]
}

export interface ScheduleConflict {
  bookingId: string
  workDate: string
  workTime: string
}

export function findBookingScheduleConflicts(
  bookings: Array<{ id: string; workDate: string; workTime: string }>,
  operatingHours: OperatingHours
): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = []

  for (const booking of bookings) {
    const dayKey = dayKeyForDate(booking.workDate)
    const schedule = operatingHours[dayKey]
    const slot = parseSlotLabel(booking.workTime)

    if (!schedule?.isOpen || !schedule.open || !schedule.close || !slot) {
      conflicts.push({
        bookingId: booking.id,
        workDate: booking.workDate,
        workTime: booking.workTime,
      })
      continue
    }

    const open = timeToMinutes(schedule.open)
    const close = timeToMinutes(schedule.close)
    if (slot.start < open || slot.end > close) {
      conflicts.push({
        bookingId: booking.id,
        workDate: booking.workDate,
        workTime: booking.workTime,
      })
    }
  }

  return conflicts
}

async function loadActiveBookings(
  providerId: string,
  from: string,
  to: string,
  accessToken: string
): Promise<BookedSlotRow[]> {
  const result = await activeAvailabilityStore.listBookedSlots(
    providerId,
    from,
    to,
    accessToken
  )
  if (result.error) {
    throw mapAvailabilityDatabaseError('list_bookings', result.error)
  }
  return result.data ?? []
}

export async function updateMyOperatingHours(
  providerId: string,
  operatingHours: OperatingHours,
  accessToken: string
): Promise<OperatingHours> {
  const bookings = await loadActiveBookings(
    providerId,
    todayUtc(),
    addDays(todayUtc(), 730),
    accessToken
  )
  const conflicts = findBookingScheduleConflicts(
    bookings.map((booking, index) => ({
      id: String(index),
      workDate: booking.work_date,
      workTime: booking.work_time,
    })),
    operatingHours
  )

  if (conflicts.length > 0) {
    throw new AppError(
      409,
      'SCHEDULE_CONFLICT_WITH_BOOKINGS',
      `Jadwal mingguan tidak dapat diubah karena ${conflicts.length} booking aktif berada di luar jam operasional baru. Selesaikan atau ubah jadwal booking tersebut terlebih dahulu.`,
      {
        operatingHours:
          'Perubahan jam operasional bertentangan dengan booking yang sudah ada.',
      }
    )
  }

  const result = await activeAvailabilityStore.updateOperatingHours(
    providerId,
    operatingHours,
    accessToken
  )
  if (result.error) {
    throw mapAvailabilityDatabaseError('update_schedule', result.error)
  }
  if (!result.data) {
    throw new AppError(
      404,
      'PROVIDER_PROFILE_NOT_FOUND',
      'Profil penyedia belum dibuat. Lengkapi profil terlebih dahulu.'
    )
  }

  return normalizeOperatingHours(result.data.operating_hours)
}

export interface TimeOffInput {
  startDate: string
  endDate: string
  reason: string | null
}

export async function createTimeOff(
  providerId: string,
  input: TimeOffInput,
  accessToken: string
): Promise<{ startDate: string; endDate: string; reason: string | null }> {
  assertAvailabilityRange(input.startDate, input.endDate)

  if (input.startDate < todayUtc()) {
    throw new AppError(
      400,
      'TIME_OFF_DATE_IN_PAST',
      'Waktu libur hanya dapat ditambahkan untuk hari ini atau tanggal mendatang.',
      { startDate: 'Pilih tanggal hari ini atau setelahnya.' }
    )
  }

  if (daysBetween(input.startDate, input.endDate) > MAX_TIME_OFF_DAYS) {
    throw new AppError(
      400,
      'TIME_OFF_RANGE_TOO_LONG',
      `Waktu libur maksimal ${MAX_TIME_OFF_DAYS} hari dalam sekali pengaturan.`,
      { endDate: `Maksimal ${MAX_TIME_OFF_DAYS} hari.` }
    )
  }

  const bookings = await loadActiveBookings(
    providerId,
    input.startDate,
    input.endDate,
    accessToken
  )
  if (bookings.length > 0) {
    throw new AppError(
      409,
      'TIME_OFF_CONFLICT_WITH_BOOKINGS',
      'Waktu libur tidak dapat ditambahkan karena masih ada booking aktif pada rentang tanggal tersebut. Selesaikan atau batalkan booking terlebih dahulu.',
      {
        startDate:
          'Pilih tanggal yang tidak memiliki booking aktif atau selesaikan booking tersebut.',
      }
    )
  }

  await activeAvailabilityStore.deleteDayOffRange(
    providerId,
    input.startDate,
    input.endDate,
    accessToken
  )

  const rows = eachDate(input.startDate, input.endDate).map((workDate) => ({
    provider_id: providerId,
    work_date: workDate,
    kind: 'day_off' as const,
    start_time: null,
    end_time: null,
    reason: input.reason,
  }))

  const insertResult = await activeAvailabilityStore.insertOverrides(
    rows,
    accessToken
  )
  if (insertResult.error) {
    throw mapAvailabilityDatabaseError('create_time_off', insertResult.error)
  }

  return {
    startDate: input.startDate,
    endDate: input.endDate,
    reason: input.reason,
  }
}

export async function removeTimeOff(
  providerId: string,
  workDate: string,
  accessToken: string
): Promise<void> {
  if (!isValidCalendarDate(workDate)) {
    throw new AppError(
      400,
      'INVALID_AVAILABILITY_DATE',
      'Tanggal waktu libur tidak valid.'
    )
  }

  const result = await activeAvailabilityStore.deleteDayOff(
    providerId,
    workDate,
    accessToken
  )
  if (result.error) {
    throw mapAvailabilityDatabaseError('remove_time_off', result.error)
  }
}

export interface SlotAvailabilityInput {
  workDate: string
  startTime: string
  endTime: string
  isAvailable: boolean
}

export async function updateSlotAvailability(
  providerId: string,
  input: SlotAvailabilityInput,
  accessToken: string
): Promise<{ workDate: string; time: string; isAvailable: boolean }> {
  if (!isValidCalendarDate(input.workDate)) {
    throw new AppError(
      400,
      'INVALID_AVAILABILITY_DATE',
      'Tanggal slot tidak valid.'
    )
  }
  if (input.workDate < todayUtc()) {
    throw new AppError(
      400,
      'AVAILABILITY_DATE_IN_PAST',
      'Slot pada tanggal yang sudah lewat tidak dapat diubah.'
    )
  }
  if (!isValidTime(input.startTime) || !isValidTime(input.endTime)) {
    throw new AppError(
      400,
      'INVALID_SLOT_TIME',
      'Format waktu slot harus HH:mm.'
    )
  }

  const startMinutes = timeToMinutes(input.startTime)
  const endMinutes = timeToMinutes(input.endTime)
  if (endMinutes - startMinutes !== SLOT_MINUTES) {
    throw new AppError(
      400,
      'INVALID_SLOT_DURATION',
      'Satu slot harus berdurasi tepat 60 menit.'
    )
  }

  const label = formatSlotLabel(startMinutes, endMinutes)
  const range = await loadRange(providerId, input.workDate, input.workDate, {
    accessToken,
    includeReason: true,
    requirePublic: false,
  })
  const day = range.days[0]

  if (day.isDayOff) {
    throw new AppError(
      409,
      'DAY_OFF_ACTIVE',
      'Tanggal ini sedang ditandai sebagai waktu libur. Buka kembali tanggal tersebut terlebih dahulu.'
    )
  }

  const existingSlot = day.slots.find((slot) => slot.time === label)

  if (input.isAvailable) {
    if (existingSlot?.status === 'available') {
      return { workDate: input.workDate, time: label, isAvailable: true }
    }
    if (existingSlot?.status === 'booked') {
      throw new AppError(
        409,
        'SLOT_ALREADY_BOOKED',
        'Slot ini sudah dipesan dan tetap tersedia untuk booking tersebut. Tidak perlu dibuka kembali.'
      )
    }

    if (!existingSlot) {
      const overlapsExisting = day.slots.some(
        (item) =>
          startMinutes < timeToMinutes(item.endTime) &&
          endMinutes > timeToMinutes(item.startTime)
      )
      if (overlapsExisting) {
        throw new AppError(
          409,
          'SLOT_OVERLAPS_EXISTING',
          'Slot yang ditambahkan bertabrakan dengan slot lain pada tanggal ini. Pilih jam yang tidak bertabrakan.'
        )
      }
    }

    const openResult = await activeAvailabilityStore.deleteOverridesInSlot(
      providerId,
      input.workDate,
      input.startTime,
      input.endTime,
      accessToken
    )
    if (openResult.error) {
      throw mapAvailabilityDatabaseError('reopen_slot', openResult.error)
    }

    // Slot di dalam jam operasional mingguan cukup dibuka dengan menghapus
    // pengecualian "closed". Slot di luar jam operasional butuh "open" baru.
    const dayKey = dayKeyForDate(input.workDate)
    const schedule = range.operatingHours[dayKey]
    const isInsideWeeklyHours =
      schedule?.isOpen &&
      schedule.open &&
      schedule.close &&
      startMinutes >= timeToMinutes(schedule.open) &&
      endMinutes <= timeToMinutes(schedule.close)

    if (!isInsideWeeklyHours) {
      const insertResult = await activeAvailabilityStore.insertOverrides(
        [
          {
            provider_id: providerId,
            work_date: input.workDate,
            kind: 'open',
            start_time: input.startTime,
            end_time: input.endTime,
            reason: null,
          },
        ],
        accessToken
      )
      if (insertResult.error) {
        throw mapAvailabilityDatabaseError('open_slot', insertResult.error)
      }
    }

    return { workDate: input.workDate, time: label, isAvailable: true }
  }

  if (existingSlot?.status === 'booked') {
    throw new AppError(
      409,
      'SLOT_PROTECTED_BY_BOOKING',
      'Slot ini masih memiliki booking aktif dan tidak dapat ditutup. Selesaikan atau batalkan booking terlebih dahulu.'
    )
  }
  if (existingSlot?.status === 'closed') {
    return { workDate: input.workDate, time: label, isAvailable: false }
  }

  if (!existingSlot) {
    throw new AppError(
      409,
      'SLOT_NOT_AVAILABLE',
      'Slot tersebut tidak ada pada jadwal penyedia untuk tanggal ini.'
    )
  }

  const insertResult = await activeAvailabilityStore.insertOverrides(
    [
      {
        provider_id: providerId,
        work_date: input.workDate,
        kind: 'closed',
        start_time: input.startTime,
        end_time: input.endTime,
        reason: null,
      },
    ],
    accessToken
  )
  if (insertResult.error) {
    throw mapAvailabilityDatabaseError('close_slot', insertResult.error)
  }

  return { workDate: input.workDate, time: label, isAvailable: false }
}

export async function assertBookingSlotAvailable(
  providerId: string,
  workDate: string,
  workTime: string
): Promise<void> {
  const slot = parseSlotLabel(workTime)
  if (!slot) {
    throw new AppError(
      400,
      'BOOKING_SLOT_INVALID',
      'Format waktu pengerjaan tidak valid.'
    )
  }

  const day = await getPublicDayAvailability(providerId, workDate)
  const match = day.slots.find((item) => item.time === slot.label)

  if (!match) {
    throw new AppError(
      409,
      'BOOKING_SLOT_UNAVAILABLE',
      day.isDayOff
        ? 'Penyedia jasa sedang libur pada tanggal tersebut. Silakan pilih tanggal lain.'
        : 'Slot tersebut tidak tersedia pada jadwal penyedia. Silakan pilih slot lain.',
      { workTime: 'Pilih slot yang masih tersedia.' }
    )
  }

  if (match.status === 'booked') {
    throw new AppError(
      409,
      'BOOKING_SLOT_UNAVAILABLE',
      'Slot tersebut sudah dipesan. Silakan pilih waktu lain.',
      { workTime: 'Slot ini sudah terisi.' }
    )
  }

  if (match.status === 'closed') {
    throw new AppError(
      409,
      'BOOKING_SLOT_UNAVAILABLE',
      'Slot tersebut sedang ditutup oleh penyedia jasa. Silakan pilih waktu lain.',
      { workTime: 'Pilih slot yang masih tersedia.' }
    )
  }
}

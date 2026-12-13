import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'

export type PromotionDiscountType = 'percentage' | 'fixed'
type PromotionStatus = 'inactive' | 'scheduled' | 'active' | 'expired'

export interface PromotionSummary {
  discountType: PromotionDiscountType
  discountValue: number
}

export interface PromotionRow {
  id: string
  service_id: string
  name: string
  description: string | null
  discount_type: PromotionDiscountType
  discount_value: number
  starts_at: string
  ends_at: string
  is_active: boolean
  deleted_at: string | null
  created_at: string
  updated_at: string
}

interface PromotionServiceRow {
  id: string
  provider_id: string
  price: number
}

export type PromotionChanges = Partial<Pick<PromotionRow,
  'name' | 'description' | 'discount_type' | 'discount_value' |
  'starts_at' | 'ends_at' | 'is_active'
>>

export type CreatePromotionInput = Required<PromotionChanges> & Pick<PromotionRow, 'service_id'>

type StoreResult<T> = Promise<{ data: T | null; error: DatabaseErrorLike | null }>

export interface PromotionStore {
  findPublicService(id: string): StoreResult<{
    price: number
    service_promotions: PromotionRow[]
  }>
  isServicePubliclyVisible(id: string): StoreResult<boolean>
  findService(id: string, accessToken: string): StoreResult<PromotionServiceRow>
  findByServiceId(serviceId: string, accessToken: string): StoreResult<PromotionRow[]>
  findById(id: string, accessToken: string): StoreResult<PromotionRow>
  findOverlap(
    serviceId: string, candidate: PromotionPeriod, now: Date, accessToken: string, excludedId?: string
  ): StoreResult<{ id: string }>
  insert(input: CreatePromotionInput, accessToken: string): StoreResult<PromotionRow>
  updateById(
    id: string,
    input: PromotionChanges & Partial<Pick<PromotionRow, 'deleted_at'>>,
    accessToken: string
  ): StoreResult<PromotionRow>
}

const PROMOTION_COLUMNS =
  'id, service_id, name, description, discount_type, discount_value, starts_at, ends_at, is_active, deleted_at, created_at, updated_at'
export const PUBLIC_PROMOTIONS_SELECT = `service_promotions (${PROMOTION_COLUMNS})`

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_PRICE = 1000
type PromotionPeriod = Pick<PromotionRow, 'starts_at' | 'ends_at'>
type PromotionDiscount = Pick<PromotionRow, 'discount_type' | 'discount_value'>

const statusOrder: Record<PromotionStatus, number> = {
  active: 0,
  scheduled: 1,
  inactive: 2,
  expired: 3,
}

export function parsePromotionDate(date: unknown, exclusiveEnd = false): string | null {
  if (typeof date !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const midnight = new Date(`${date}T00:00:00Z`)
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== date) return null
  return new Date(midnight.getTime() - WIB_OFFSET_MS + (exclusiveEnd ? DAY_MS : 0)).toISOString()
}

function formatPromotionDate(timestamp: string, exclusiveEnd = false): string {
  return new Date(Date.parse(timestamp) + WIB_OFFSET_MS - (exclusiveEnd ? DAY_MS : 0))
    .toISOString().slice(0, 10)
}

export function getPromotionStatus(row: PromotionRow, now: Date = new Date()): PromotionStatus {
  if (!row.is_active) return 'inactive'
  if (now.getTime() < Date.parse(row.starts_at)) return 'scheduled'
  if (now.getTime() >= Date.parse(row.ends_at)) return 'expired'
  return 'active'
}

function getDiscountedPrice(row: PromotionDiscount, servicePrice: number): number | null {
  const { discount_type: type, discount_value: value } = row
  if (!Number.isSafeInteger(value)) return null
  if (type === 'percentage' && (value < 1 || value > 90)) return null
  if (type === 'fixed' && value < MIN_PRICE) return null

  const price = row.discount_type === 'percentage'
    ? Math.round(servicePrice * (100 - row.discount_value) / 100)
    : servicePrice - row.discount_value
  return price >= MIN_PRICE ? price : null
}

function mapPromotionDetails(row: PromotionRow, servicePrice: number) {
  return {
    id: row.id,
    serviceId: row.service_id,
    name: row.name,
    description: row.description,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    startDate: formatPromotionDate(row.starts_at),
    endDate: formatPromotionDate(row.ends_at, true),
    servicePrice,
  }
}

function mapOwnerPromotion(row: PromotionRow, servicePrice: number, serviceVisible: boolean, now: Date) {
  const status = getPromotionStatus(row, now)
  const discountedPrice = getDiscountedPrice(row, servicePrice)
  const isDiscountValid = discountedPrice !== null
  return {
    ...mapPromotionDetails(row, servicePrice),
    discountedPrice,
    isActive: row.is_active,
    status,
    isDiscountValid,
    isPubliclyVisible: serviceVisible && !row.deleted_at && status === 'active' && isDiscountValid,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function getPublicPromotions(rows: PromotionRow[], servicePrice: number, now: Date) {
  // Public stores read anonymously so RLS also independently checks service visibility.
  return rows.flatMap((row) => {
    if (row.deleted_at || getPromotionStatus(row, now) !== 'active') return []
    const discountedPrice = getDiscountedPrice(row, servicePrice)
    return discountedPrice === null ? [] : [{ row, discountedPrice }]
  }).sort((a, b) =>
    Date.parse(b.row.starts_at) - Date.parse(a.row.starts_at) || a.row.id.localeCompare(b.row.id)
  )
}

export function getPromotionSummary(
  rows: PromotionRow[], servicePrice: number, now: Date = new Date()
): PromotionSummary | null {
  const first = getPublicPromotions(rows, servicePrice, now)[0]
  return first ? { discountType: first.row.discount_type, discountValue: first.row.discount_value } : null
}

function promotionClient(accessToken?: string) {
  if (!supabaseConfigured) {
    throw new AppError(503, 'PROMOTION_SERVICE_UNAVAILABLE', 'Database promosi belum dikonfigurasi.')
  }
  return createSupabaseClient(accessToken)
}

const supabasePromotionStore: PromotionStore = {
  async findPublicService(id) {
    const { data, error } = await promotionClient().from('services')
      .select(`price, ${PUBLIC_PROMOTIONS_SELECT}`)
      .eq('id', id).eq('is_active', true).maybeSingle()
    return { data, error }
  },
  async isServicePubliclyVisible(id) {
    const { data, error } = await promotionClient().rpc(
      'is_service_publicly_visible', { p_service_id: id }
    )
    return { data: typeof data === 'boolean' ? data : null, error }
  },
  async findService(id, accessToken) {
    const { data, error } = await promotionClient(accessToken).from('services')
      .select('id, provider_id, price').eq('id', id).maybeSingle()
    return { data, error }
  },
  async findByServiceId(serviceId, accessToken) {
    const { data, error } = await promotionClient(accessToken).from('service_promotions')
      .select(PROMOTION_COLUMNS).eq('service_id', serviceId).is('deleted_at', null)
    return { data, error }
  },
  async findById(id, accessToken) {
    const { data, error } = await promotionClient(accessToken).from('service_promotions')
      .select(PROMOTION_COLUMNS).eq('id', id).is('deleted_at', null).maybeSingle()
    return { data, error }
  },
  async findOverlap(serviceId, candidate, now, accessToken, excludedId) {
    let query = promotionClient(accessToken).from('service_promotions')
      .select('id').eq('service_id', serviceId).eq('is_active', true).is('deleted_at', null)
      .lt('starts_at', candidate.ends_at).gt('ends_at', candidate.starts_at).gt('ends_at', now.toISOString())
    if (excludedId) query = query.neq('id', excludedId)
    const { data, error } = await query.limit(1).maybeSingle()
    return { data, error }
  },
  async insert(input, accessToken) {
    const { data, error } = await promotionClient(accessToken).from('service_promotions')
      .insert(input).select(PROMOTION_COLUMNS).single()
    return { data, error }
  },
  async updateById(id, input, accessToken) {
    const { data, error } = await promotionClient(accessToken).from('service_promotions')
      .update(input).eq('id', id).is('deleted_at', null)
      .select(PROMOTION_COLUMNS).maybeSingle()
    return { data, error }
  },
}

let activePromotionStore = supabasePromotionStore

export function setPromotionStoreForTesting(store: PromotionStore | null): void {
  activePromotionStore = store ?? supabasePromotionStore
}

function serviceNotFound() {
  return new AppError(404, 'SERVICE_NOT_FOUND', 'Jasa tidak ditemukan.')
}

function promotionNotFound() {
  return new AppError(404, 'PROMOTION_NOT_FOUND', 'Promosi tidak ditemukan.')
}

function ownershipForbidden() {
  return new AppError(403, 'PROMOTION_OWNERSHIP_FORBIDDEN', 'Kamu hanya dapat mengelola promosi untuk jasa milikmu.')
}

function validationError(fields: Record<string, string>) {
  return new AppError(400, 'VALIDATION_ERROR', Object.values(fields)[0], fields)
}

function overlapError() {
  const message = 'Periode bertumpuk dengan promosi aktif atau terjadwal di jasa ini.'
  return new AppError(409, 'PROMOTION_PERIOD_OVERLAP', message, { endDate: message })
}

function discountExceedsPriceError() {
  const message = 'Harga setelah diskon harus minimal Rp1.000 berdasarkan harga jasa terkini.'
  return new AppError(400, 'PROMOTION_DISCOUNT_EXCEEDS_PRICE', message, { discountValue: message })
}

function activeCannotDeleteError() {
  return new AppError(409, 'PROMOTION_ACTIVE_CANNOT_DELETE', 'Nonaktifkan promosi aktif sebelum menghapusnya.')
}

const periodErrors = {
  invalid: 'Tanggal berakhir tidak boleh sebelum tanggal mulai.',
  start: 'Tanggal mulai paling awal adalah hari ini (WIB).',
  end: 'Tanggal berakhir paling awal adalah hari ini (WIB).',
  duration: 'Masa berlaku maksimal 365 hari kalender.',
  reactivate: 'Perpanjang periode sebelum mengaktifkan promosi.',
}

function promotionDatabaseError(action: string, error: DatabaseErrorLike) {
  if (error.code === '42501') return ownershipForbidden()
  if (error.code === '23503') return serviceNotFound()
  if (error.code === '23P01' && error.message === 'promotion_period_overlap') return overlapError()
  if (error.code === 'P5501') return activeCannotDeleteError()
  if (error.code === '40001' || error.code === '40P01') {
    return new AppError(409, 'PROMOTION_WRITE_CONFLICT', 'Promosi sedang diperbarui. Silakan coba lagi.')
  }
  if (error.code === '23514') {
    switch (error.message) {
      case 'promotion_discount_exceeds_price': return discountExceedsPriceError()
      case 'promotion_start_in_past': return validationError({ startDate: periodErrors.start })
      case 'promotion_end_in_past': return validationError({ endDate: periodErrors.end })
      case 'promotion_period_too_long': return validationError({ endDate: periodErrors.duration })
      case 'promotion_period_invalid': return validationError({ endDate: periodErrors.invalid })
      case 'promotion_reactivation_expired': return validationError({ endDate: periodErrors.reactivate })
    }
  }
  if (error.code === '23514' || error.code === '22003') {
    return new AppError(400, 'VALIDATION_ERROR', 'Data promosi tidak valid.')
  }
  console.error('[promotion] Database error', { action, code: error.code ?? 'unknown' })
  if (['42P01', 'PGRST205', 'PGRST200'].includes(error.code ?? '')) {
    return new AppError(503, 'PROMOTION_TABLE_UNAVAILABLE', 'Tabel promosi belum tersedia pada database.')
  }
  return new AppError(502, 'PROMOTION_SERVICE_ERROR', 'Layanan promosi sedang bermasalah. Silakan coba lagi.')
}

async function isServiceVisible(serviceId: string): Promise<boolean> {
  const { data, error } = await activePromotionStore.isServicePubliclyVisible(serviceId)
  if (error) throw promotionDatabaseError('check_service_visible', error)
  return data === true
}

async function loadOwnedService(serviceId: string, providerId: string, accessToken: string) {
  const { data, error } = await activePromotionStore.findService(serviceId, accessToken)
  if (error) throw promotionDatabaseError('find_service', error)
  if (!data) throw serviceNotFound()
  if (data.provider_id !== providerId) throw ownershipForbidden()
  return data
}

async function loadOwnedPromotion(id: string, providerId: string, accessToken: string) {
  const { data: promotion, error } = await activePromotionStore.findById(id, accessToken)
  if (error) throw promotionDatabaseError('find_promotion', error)
  if (!promotion) throw promotionNotFound()
  const service = await loadOwnedService(promotion.service_id, providerId, accessToken)
  return { promotion, service }
}

async function validatePromotionWrite(
  candidate: CreatePromotionInput, servicePrice: number, now: Date, accessToken: string, previous?: PromotionRow
) {
  const start = Date.parse(candidate.starts_at)
  const end = Date.parse(candidate.ends_at)
  const today = Math.floor((now.getTime() + WIB_OFFSET_MS) / DAY_MS) * DAY_MS - WIB_OFFSET_MS
  const hasSameStart = previous && start === Date.parse(previous.starts_at)
  const hasSamePeriod = hasSameStart && end === Date.parse(previous.ends_at)
  const errors: Record<string, string> = {}

  if (start < today && !hasSameStart) errors.startDate = periodErrors.start
  if (end <= start) errors.endDate = periodErrors.invalid
  else if (end <= today) {
    errors.endDate = previous && !previous.is_active && candidate.is_active && hasSamePeriod
      ? periodErrors.reactivate
      : periodErrors.end
  } else if (end - start > 365 * DAY_MS) errors.endDate = periodErrors.duration

  const { discount_type: type, discount_value: value } = candidate
  if (!Number.isSafeInteger(value)) errors.discountValue = 'Nilai diskon harus berupa bilangan bulat.'
  else if (type === 'percentage' && (value < 1 || value > 90)) {
    errors.discountValue = 'Masukkan persentase bulat antara 1% dan 90%.'
  } else if (type === 'fixed' && value < MIN_PRICE) {
    errors.discountValue = 'Diskon nominal minimal Rp1.000.'
  }

  if (Object.keys(errors).length > 0) throw validationError(errors)
  if (getDiscountedPrice(candidate, servicePrice) === null) throw discountExceedsPriceError()
  if (!candidate.is_active) return

  const { data, error } = await activePromotionStore.findOverlap(
    candidate.service_id, candidate, now, accessToken, previous?.id
  )
  if (error) throw promotionDatabaseError('check_overlap', error)
  if (data) throw overlapError()
}

export async function listPublicPromotions(serviceId: string, now: Date = new Date()) {
  if (!(await isServiceVisible(serviceId))) throw serviceNotFound()
  const { data, error } = await activePromotionStore.findPublicService(serviceId)
  if (error) throw promotionDatabaseError('list_public', error)
  if (!data) throw serviceNotFound()
  return getPublicPromotions(data.service_promotions, data.price, now).map(({ row, discountedPrice }) => ({
    ...mapPromotionDetails(row, data.price),
    discountedPrice,
  }))
}

export async function listProviderPromotions(
  serviceId: string, providerId: string, accessToken: string, now: Date = new Date()
) {
  const service = await loadOwnedService(serviceId, providerId, accessToken)
  const [serviceVisible, { data, error }] = await Promise.all([
    isServiceVisible(service.id),
    activePromotionStore.findByServiceId(service.id, accessToken),
  ])
  if (error) throw promotionDatabaseError('list_provider', error)
  return (data ?? []).map((row) => mapOwnerPromotion(row, service.price, serviceVisible, now))
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] ||
      (a.status === 'scheduled' ? a.startDate.localeCompare(b.startDate) : b.startDate.localeCompare(a.startDate)) ||
      a.id.localeCompare(b.id))
}

export async function createPromotion(
  input: CreatePromotionInput, providerId: string, accessToken: string, now: Date = new Date()
) {
  const service = await loadOwnedService(input.service_id, providerId, accessToken)
  await validatePromotionWrite(input, service.price, now, accessToken)
  const serviceVisible = await isServiceVisible(service.id)
  const { data, error } = await activePromotionStore.insert(input, accessToken)
  if (error) throw promotionDatabaseError('create', error)
  if (!data) throw new AppError(502, 'PROMOTION_SERVICE_ERROR', 'Promosi gagal disimpan. Silakan coba lagi.')
  return mapOwnerPromotion(data, service.price, serviceVisible, now)
}

export async function updatePromotion(
  id: string, input: PromotionChanges, providerId: string, accessToken: string, now: Date = new Date()
) {
  const { promotion, service } = await loadOwnedPromotion(id, providerId, accessToken)
  const disablingOnly = input.is_active === false && Object.keys(input).length === 1
  if (!disablingOnly) {
    await validatePromotionWrite({ ...promotion, ...input }, service.price, now, accessToken, promotion)
  }
  const serviceVisible = await isServiceVisible(service.id)
  const { data, error } = await activePromotionStore.updateById(id, input, accessToken)
  if (error) throw promotionDatabaseError('update', error)
  if (!data) throw promotionNotFound()
  return mapOwnerPromotion(data, service.price, serviceVisible, now)
}

export async function deletePromotion(
  id: string, providerId: string, accessToken: string, now: Date = new Date()
) {
  const { promotion, service } = await loadOwnedPromotion(id, providerId, accessToken)
  if (getPromotionStatus(promotion, now) === 'active') throw activeCannotDeleteError()
  const { data, error } = await activePromotionStore.updateById(id, { deleted_at: now.toISOString() }, accessToken)
  if (error) throw promotionDatabaseError('delete', error)
  if (!data) throw promotionNotFound()
  return mapOwnerPromotion(data, service.price, false, now)
}

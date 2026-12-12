import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'
import {
  assertOpenRequestEditable, canEditOpenRequest, isRepeatedOpenRequestCancellation,
  openRequestLockReason, parseCreateOpenRequest, parseOpenRequestVersion, validateOpenRequestUpdate,
  type OpenRequestInput, type OpenRequestStatus,
} from './open-request-validation'

export interface OpenRequestRow {
  id: string
  customer_id: string
  requirements: string
  location: string
  budget: number
  status: OpenRequestStatus
  booking_id: string | null
  version: number
  created_at: string
  updated_at: string
}
type Result<T> = Promise<{ data: T | null; error: DatabaseErrorLike | null }>
export interface OpenRequestStore {
  list(customerId: string, token: string): Result<OpenRequestRow[]>
  find(id: string, customerId: string, token: string): Result<OpenRequestRow>
  insert(input: OpenRequestInput & { customer_id: string }, token: string): Result<OpenRequestRow>
  update(id: string, customerId: string, version: number, input: Partial<OpenRequestInput> & { status?: 'cancelled' }, token: string): Result<OpenRequestRow>
}

function client(token: string) {
  if (!supabaseConfigured) throw new AppError(503, 'OPEN_REQUEST_SERVICE_UNAVAILABLE', 'Layanan permintaan belum dikonfigurasi.')
  return createSupabaseClient(token)
}
export const supabaseOpenRequestStore: OpenRequestStore = {
  async list(customerId, token) {
    const { data, error } = await client(token).from('open_service_requests').select('*')
      .eq('customer_id', customerId).order('created_at', { ascending: false }).order('id', { ascending: false })
    return { data: data as OpenRequestRow[] | null, error }
  },
  async find(id, customerId, token) {
    const { data, error } = await client(token).from('open_service_requests').select('*')
      .eq('id', id).eq('customer_id', customerId).maybeSingle()
    return { data: data as OpenRequestRow | null, error }
  },
  async insert(input, token) {
    const { data, error } = await client(token).from('open_service_requests').insert(input).select('*').single()
    return { data: data as OpenRequestRow | null, error }
  },
  async update(id, customerId, version, input, token) {
    // One atomic conditional UPDATE, serialized with any future booking link.
    const { data, error } = await client(token).from('open_service_requests').update(input)
      .eq('id', id).eq('customer_id', customerId).eq('status', 'open')
      .is('booking_id', null).eq('version', version).select('*').maybeSingle()
    return { data: data as OpenRequestRow | null, error }
  },
}

export function mapOpenRequestDatabaseError(error: DatabaseErrorLike): AppError {
  if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error.code ?? '')) {
    return new AppError(503, 'OPEN_REQUEST_SCHEMA_UNAVAILABLE', 'Schema permintaan terbuka belum tersedia. Jalankan migration open_service_requests.')
  }
  if (error.code === '42501') return new AppError(403, 'OPEN_REQUEST_FORBIDDEN', 'Kamu tidak memiliki izin untuk mengelola permintaan ini.')
  if (error.code === '23514') {
    if (error.message?.includes('OPEN_REQUEST_LOCKED')) return new AppError(409, 'OPEN_REQUEST_LOCKED', 'Permintaan tidak lagi terbuka atau sudah terikat booking. Muat ulang data.')
    if (error.message?.includes('OPEN_REQUEST_IDENTITY_IMMUTABLE')) return new AppError(400, 'OPEN_REQUEST_FIELD_FORBIDDEN', 'Identitas dan hubungan booking tidak dapat diubah.')
    return new AppError(400, 'VALIDATION_ERROR', 'Data permintaan terbuka tidak valid.')
  }
  if (error.code === '23503') return new AppError(400, 'INVALID_OPEN_REQUEST_REFERENCE', 'Referensi pemilik atau booking tidak valid.')
  if (error.code === '23505') return new AppError(409, 'OPEN_REQUEST_CONFLICT', 'Relasi permintaan atau booking sudah digunakan.')
  if (error.code === '40001' || error.code === '40P01') return new AppError(409, 'OPEN_REQUEST_UPDATE_CONFLICT', 'Permintaan diproses bersamaan. Muat ulang data sebelum mencoba lagi.')
  if (error.code === '22P05' || error.code === '22021') return new AppError(400, 'VALIDATION_ERROR', 'Teks mengandung karakter yang tidak dapat disimpan. Periksa kebutuhan jasa dan lokasi.')
  if (error.code === '23502') return new AppError(400, 'VALIDATION_ERROR', 'Data wajib permintaan belum lengkap.')
  if (error.code === '22P02' || error.code === '22003') return new AppError(400, 'VALIDATION_ERROR', 'Format data permintaan tidak valid.')
  console.error('[open-request] Database error', { code: error.code ?? 'unknown' })
  return new AppError(502, 'OPEN_REQUEST_SERVICE_ERROR', 'Permintaan gagal diproses. Silakan coba lagi.')
}

const LABELS: Record<OpenRequestStatus, string> = { open: 'Terbuka', cancelled: 'Dibatalkan', booked: 'Terikat booking' }
export function mapOpenRequest(row: OpenRequestRow) {
  const editable = canEditOpenRequest(row.status, row.booking_id)
  return {
    id: row.id, customerId: row.customer_id, requirements: row.requirements,
    location: row.location, budget: Number(row.budget), status: row.status, statusLabel: LABELS[row.status],
    bookingId: row.booking_id, version: row.version, createdAt: row.created_at, updatedAt: row.updated_at,
    actions: {
      canEdit: editable,
      finish: editable ? {
        label: 'Batalkan permintaan',
        confirmation: 'Permintaan akan dibatalkan dan tidak dapat diubah lagi. Tidak ada booking yang dihapus atau dibatalkan melalui tindakan ini.',
      } : null,
      ...(!editable ? { reason: openRequestLockReason(row.status, row.booking_id) } : {}),
    },
  }
}

export function createOpenRequestService(store: OpenRequestStore = supabaseOpenRequestStore) {
  async function load(id: string, customerId: string, token: string) {
    const result = await store.find(id, customerId, token)
    if (result.error) throw mapOpenRequestDatabaseError(result.error)
    if (!result.data || result.data.customer_id !== customerId) throw new AppError(404, 'OPEN_REQUEST_NOT_FOUND', 'Permintaan tidak ditemukan.')
    return result.data
  }
  async function write(row: OpenRequestRow, input: Partial<OpenRequestInput> & { status?: 'cancelled' }, token: string, expectedVersion?: number) {
    parseOpenRequestVersion(expectedVersion)
    if (expectedVersion !== undefined && expectedVersion !== row.version) throw new AppError(409, 'OPEN_REQUEST_UPDATE_CONFLICT', 'Versi permintaan berubah. Muat ulang sebelum melanjutkan.')
    const result = await store.update(row.id, row.customer_id, row.version, input, token)
    if (result.error) throw mapOpenRequestDatabaseError(result.error)
    if (!result.data) throw new AppError(409, 'OPEN_REQUEST_UPDATE_CONFLICT', 'Permintaan berubah bersamaan atau sudah diproses menjadi booking. Muat ulang data.')
    return mapOpenRequest(result.data)
  }
  return {
    async list(customerId: string, token: string) {
      const result = await store.list(customerId, token)
      if (result.error) throw mapOpenRequestDatabaseError(result.error)
      if (!result.data) throw new AppError(502, 'OPEN_REQUEST_SERVICE_ERROR', 'Daftar permintaan gagal dimuat.')
      return result.data.filter((row) => row.customer_id === customerId).map(mapOpenRequest)
    },
    async get(id: string, customerId: string, token: string) { return mapOpenRequest(await load(id, customerId, token)) },
    async create(input: OpenRequestInput, customerId: string, token: string) {
      const result = await store.insert({ ...parseCreateOpenRequest(input), customer_id: customerId }, token)
      if (result.error) throw mapOpenRequestDatabaseError(result.error)
      if (!result.data) throw new AppError(502, 'OPEN_REQUEST_CREATE_FAILED', 'Permintaan gagal disimpan.')
      return mapOpenRequest(result.data)
    },
    async update(id: string, changes: Partial<OpenRequestInput>, customerId: string, token: string, expectedVersion?: number) {
      const row = await load(id, customerId, token)
      assertOpenRequestEditable(row.status, row.booking_id)
      const input = validateOpenRequestUpdate({ requirements: row.requirements, location: row.location, budget: Number(row.budget) }, changes)
      return write(row, input, token, expectedVersion)
    },
    async cancel(id: string, customerId: string, token: string, expectedVersion?: number) {
      const row = await load(id, customerId, token)
      parseOpenRequestVersion(expectedVersion)
      if (isRepeatedOpenRequestCancellation(row.status, row.booking_id)) return mapOpenRequest(row)
      assertOpenRequestEditable(row.status, row.booking_id)
      return write(row, { status: 'cancelled' }, token, expectedVersion)
    },
  }
}

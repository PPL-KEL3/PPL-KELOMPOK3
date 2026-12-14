import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'

export const MIN_OFFER_PRICE = 1000
export const MAX_OFFER_PRICE = 1000000000
export const MIN_OFFER_MESSAGE_LENGTH = 10
export const MAX_OFFER_MESSAGE_LENGTH = 1500

export type OfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn'

export interface OpenRequestSummaryRow {
  id: string
  customer_id: string
  requirements: string
  location: string
  budget: number
  status: string
  booking_id: string | null
  created_at: string
  customer?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null
}

export interface OpenRequestOfferRow {
  id: string
  request_id: string
  provider_id: string
  service_id: string | null
  price: number
  message: string
  status: OfferStatus
  booking_id: string | null
  created_at: string
  updated_at: string
  provider?: { full_name?: string | null } | Array<{ full_name?: string | null }> | null
  provider_profile?: { business_name?: string | null } | Array<{ business_name?: string | null }> | null
  request?: OpenRequestSummaryRow | OpenRequestSummaryRow[] | null
}

export interface OpenRequestOfferDto {
  id: string
  requestId: string
  providerId: string
  providerName: string
  serviceId: string | null
  price: number
  message: string
  status: OfferStatus
  bookingId: string | null
  canEdit: boolean
  canWithdraw: boolean
  createdAt: string
  updatedAt: string
}

export interface ProviderOpenRequestDto {
  id: string
  customerId: string
  customerName: string
  requirements: string
  location: string
  budget: number
  status: string
  createdAt: string
  myOffer: OpenRequestOfferDto | null
}

export interface CreateOfferInput {
  price: number
  message: string
  serviceId?: string | null
}

export interface UpdateOfferInput {
  price?: number
  message?: string
}

export interface OpenRequestOfferStore {
  listOpenRequests(accessToken?: string): Promise<{
    data: OpenRequestSummaryRow[] | null
    error: DatabaseErrorLike | null
  }>

  findRequestById(requestId: string, accessToken?: string): Promise<{
    data: OpenRequestSummaryRow | null
    error: DatabaseErrorLike | null
  }>

  findOfferById(offerId: string, accessToken?: string): Promise<{
    data: OpenRequestOfferRow | null
    error: DatabaseErrorLike | null
  }>

  findActiveOfferByRequestAndProvider(
    requestId: string,
    providerId: string,
    accessToken?: string
  ): Promise<{ data: OpenRequestOfferRow | null; error: DatabaseErrorLike | null }>

  listOffersByProvider(providerId: string, accessToken?: string): Promise<{
    data: OpenRequestOfferRow[] | null
    error: DatabaseErrorLike | null
  }>

  listOffersByRequest(requestId: string, accessToken?: string): Promise<{
    data: OpenRequestOfferRow[] | null
    error: DatabaseErrorLike | null
  }>

  insertOffer(
    payload: {
      request_id: string
      provider_id: string
      service_id: string | null
      price: number
      message: string
    },
    accessToken?: string
  ): Promise<{ data: OpenRequestOfferRow | null; error: DatabaseErrorLike | null }>

  updateOffer(
    offerId: string,
    payload: {
      price?: number
      message?: string
      status?: OfferStatus
      booking_id?: string | null
    },
    accessToken?: string
  ): Promise<{ data: OpenRequestOfferRow | null; error: DatabaseErrorLike | null }>
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function validateOfferUuid(raw: unknown, fieldName: string): string {
  if (typeof raw !== 'string' || !UUID_REGEX.test(raw.trim())) {
    throw new AppError(400, 'VALIDATION_ERROR', `Format ${fieldName} tidak valid.`, {
      [fieldName]: `Format ${fieldName} tidak valid.`,
    })
  }
  return raw.trim()
}

export function validateCreateOfferInput(raw: unknown): CreateOfferInput {
  if (typeof raw !== 'object' || raw === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Payload penawaran tidak valid.')
  }
  const body = raw as Record<string, unknown>
  const errors: Record<string, string> = {}

  const price = Number(body.price)
  if (
    body.price === undefined ||
    body.price === null ||
    Number.isNaN(price) ||
    !Number.isFinite(price) ||
    !Number.isInteger(price) ||
    price < MIN_OFFER_PRICE ||
    price > MAX_OFFER_PRICE
  ) {
    errors.price = `Harga penawaran harus bilangan bulat antara Rp ${MIN_OFFER_PRICE.toLocaleString('id-ID')} dan Rp ${MAX_OFFER_PRICE.toLocaleString('id-ID')}.`
  }

  if (typeof body.message !== 'string') {
    errors.message = 'Deskripsi penawaran wajib berupa teks.'
  } else {
    const trimmed = body.message.trim()
    if (trimmed.length < MIN_OFFER_MESSAGE_LENGTH) {
      errors.message = `Deskripsi penawaran minimal ${MIN_OFFER_MESSAGE_LENGTH} karakter.`
    } else if (trimmed.length > MAX_OFFER_MESSAGE_LENGTH) {
      errors.message = `Deskripsi penawaran maksimal ${MAX_OFFER_MESSAGE_LENGTH} karakter.`
    }
  }

  let serviceId: string | null = null
  if (body.serviceId !== undefined && body.serviceId !== null && body.serviceId !== '') {
    if (typeof body.serviceId !== 'string' || !UUID_REGEX.test(body.serviceId.trim())) {
      errors.serviceId = 'Format ID layanan tidak valid.'
    } else {
      serviceId = body.serviceId.trim()
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Data penawaran tidak valid.', errors)
  }

  return {
    price,
    message: (body.message as string).trim(),
    serviceId,
  }
}

export function validateUpdateOfferInput(raw: unknown): UpdateOfferInput {
  if (typeof raw !== 'object' || raw === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Payload pembaruan penawaran tidak valid.')
  }
  const body = raw as Record<string, unknown>
  if (body.price === undefined && body.message === undefined) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Minimal harga atau deskripsi penawaran harus diisi untuk perubahan.'
    )
  }

  const errors: Record<string, string> = {}
  let price: number | undefined
  if (body.price !== undefined) {
    price = Number(body.price)
    if (
      Number.isNaN(price) ||
      !Number.isFinite(price) ||
      !Number.isInteger(price) ||
      price < MIN_OFFER_PRICE ||
      price > MAX_OFFER_PRICE
    ) {
      errors.price = `Harga penawaran harus bilangan bulat antara Rp ${MIN_OFFER_PRICE.toLocaleString('id-ID')} dan Rp ${MAX_OFFER_PRICE.toLocaleString('id-ID')}.`
    }
  }

  let message: string | undefined
  if (body.message !== undefined) {
    if (typeof body.message !== 'string') {
      errors.message = 'Deskripsi penawaran wajib berupa teks.'
    } else {
      message = body.message.trim()
      if (message.length < MIN_OFFER_MESSAGE_LENGTH) {
        errors.message = `Deskripsi penawaran minimal ${MIN_OFFER_MESSAGE_LENGTH} karakter.`
      } else if (message.length > MAX_OFFER_MESSAGE_LENGTH) {
        errors.message = `Deskripsi penawaran maksimal ${MAX_OFFER_MESSAGE_LENGTH} karakter.`
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Perubahan penawaran tidak valid.', errors)
  }

  return {
    ...(price !== undefined ? { price } : {}),
    ...(message !== undefined ? { message } : {}),
  }
}

export function mapOfferRowToDto(row: OpenRequestOfferRow): OpenRequestOfferDto {
  let providerName = 'Penyedia Jasa LOKA'
  const prof = Array.isArray(row.provider_profile)
    ? row.provider_profile[0]
    : row.provider_profile
  const user = Array.isArray(row.provider) ? row.provider[0] : row.provider
  if (prof?.business_name) {
    providerName = prof.business_name
  } else if (user?.full_name) {
    providerName = user.full_name
  }

  const isPending = row.status === 'pending' && !row.booking_id

  return {
    id: row.id,
    requestId: row.request_id,
    providerId: row.provider_id,
    providerName,
    serviceId: row.service_id,
    price: Number(row.price),
    message: row.message,
    status: row.status,
    bookingId: row.booking_id,
    canEdit: isPending,
    canWithdraw: isPending,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const OFFER_SELECT_COLUMNS = `
  id,
  request_id,
  provider_id,
  service_id,
  price,
  message,
  status,
  booking_id,
  created_at,
  updated_at,
  provider:profiles!open_request_offers_provider_id_fkey ( full_name )
`

export class SupabaseOpenRequestOfferStore implements OpenRequestOfferStore {
  async listOpenRequests(accessToken?: string) {
    if (!supabaseConfigured) return { data: [], error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_service_requests')
      .select('id, customer_id, requirements, location, budget, status, booking_id, created_at')
      .eq('status', 'open')
      .order('created_at', { ascending: false })
    return { data: (data as unknown as OpenRequestSummaryRow[]) ?? null, error }
  }

  async findRequestById(requestId: string, accessToken?: string) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_service_requests')
      .select('id, customer_id, requirements, location, budget, status, booking_id, created_at')
      .eq('id', requestId)
      .maybeSingle()
    return { data: (data as unknown as OpenRequestSummaryRow) ?? null, error }
  }

  async findOfferById(offerId: string, accessToken?: string) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_request_offers')
      .select(OFFER_SELECT_COLUMNS)
      .eq('id', offerId)
      .maybeSingle()
    return { data: (data as unknown as OpenRequestOfferRow) ?? null, error }
  }

  async findActiveOfferByRequestAndProvider(
    requestId: string,
    providerId: string,
    accessToken?: string
  ) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_request_offers')
      .select(OFFER_SELECT_COLUMNS)
      .eq('request_id', requestId)
      .eq('provider_id', providerId)
      .in('status', ['pending', 'accepted'])
      .maybeSingle()
    return { data: (data as unknown as OpenRequestOfferRow) ?? null, error }
  }

  async listOffersByProvider(providerId: string, accessToken?: string) {
    if (!supabaseConfigured) return { data: [], error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_request_offers')
      .select(OFFER_SELECT_COLUMNS)
      .eq('provider_id', providerId)
      .order('created_at', { ascending: false })
    return { data: (data as unknown as OpenRequestOfferRow[]) ?? null, error }
  }

  async listOffersByRequest(requestId: string, accessToken?: string) {
    if (!supabaseConfigured) return { data: [], error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_request_offers')
      .select(OFFER_SELECT_COLUMNS)
      .eq('request_id', requestId)
      .neq('status', 'withdrawn')
      .order('created_at', { ascending: false })
    return { data: (data as unknown as OpenRequestOfferRow[]) ?? null, error }
  }

  async insertOffer(
    payload: {
      request_id: string
      provider_id: string
      service_id: string | null
      price: number
      message: string
    },
    accessToken?: string
  ) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_request_offers')
      .insert(payload)
      .select(OFFER_SELECT_COLUMNS)
      .single()
    return { data: (data as unknown as OpenRequestOfferRow) ?? null, error }
  }

  async updateOffer(
    offerId: string,
    payload: {
      price?: number
      message?: string
      status?: OfferStatus
      booking_id?: string | null
    },
    accessToken?: string
  ) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('open_request_offers')
      .update(payload)
      .eq('id', offerId)
      .select(OFFER_SELECT_COLUMNS)
      .maybeSingle()
    return { data: (data as unknown as OpenRequestOfferRow) ?? null, error }
  }
}

let activeOfferStore: OpenRequestOfferStore = new SupabaseOpenRequestOfferStore()

export function setOpenRequestOfferStoreForTesting(
  store: OpenRequestOfferStore
): void {
  activeOfferStore = store
}

export function resetOpenRequestOfferStore(): void {
  activeOfferStore = new SupabaseOpenRequestOfferStore()
}

export async function listOpenRequestsForProvider(
  providerId: string,
  accessToken?: string
): Promise<ProviderOpenRequestDto[]> {
  const [{ data: requests, error: reqErr }, { data: myOffers, error: offErr }] =
    await Promise.all([
      activeOfferStore.listOpenRequests(accessToken),
      activeOfferStore.listOffersByProvider(providerId, accessToken),
    ])

  if (reqErr || offErr) {
    throw new AppError(
      500,
      'DATABASE_ERROR',
      'Gagal memuat daftar permintaan jasa terbuka.'
    )
  }

  const offerByRequest = new Map<string, OpenRequestOfferDto>()
  for (const off of myOffers ?? []) {
    if (off.status !== 'withdrawn' || !offerByRequest.has(off.request_id)) {
      offerByRequest.set(off.request_id, mapOfferRowToDto(off))
    }
  }

  return (requests ?? []).map((r) => ({
    id: r.id,
    customerId: r.customer_id,
    customerName: 'Pelanggan LOKA',
    requirements: r.requirements,
    location: r.location,
    budget: Number(r.budget),
    status: r.status,
    createdAt: r.created_at,
    myOffer: offerByRequest.get(r.id) ?? null,
  }))
}

export async function listProviderOffers(
  providerId: string,
  accessToken?: string
): Promise<OpenRequestOfferDto[]> {
  const { data, error } = await activeOfferStore.listOffersByProvider(
    providerId,
    accessToken
  )
  if (error) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memuat daftar penawaran Anda.')
  }
  return (data ?? []).map(mapOfferRowToDto)
}

export async function createOffer(
  requestId: string,
  providerId: string,
  rawInput: unknown,
  accessToken?: string
): Promise<OpenRequestOfferDto> {
  const validatedRequestId = validateOfferUuid(requestId, 'requestId')
  const input = validateCreateOfferInput(rawInput)

  const { data: reqRow, error: reqErr } = await activeOfferStore.findRequestById(
    validatedRequestId,
    accessToken
  )
  if (reqErr) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memeriksa permintaan terbuka.')
  }
  if (!reqRow) {
    throw new AppError(
      404,
      'OPEN_REQUEST_NOT_FOUND',
      'Permintaan jasa terbuka tidak ditemukan.'
    )
  }
  if (reqRow.status !== 'open' || reqRow.booking_id !== null) {
    throw new AppError(
      409,
      'OPEN_REQUEST_NOT_OPEN',
      'Permintaan jasa ini sudah tidak terbuka untuk penawaran.'
    )
  }

  const { data: existing, error: existingErr } =
    await activeOfferStore.findActiveOfferByRequestAndProvider(
      validatedRequestId,
      providerId,
      accessToken
    )
  if (existingErr) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memeriksa penawaran sebelumnya.')
  }
  if (existing) {
    throw new AppError(
      409,
      'OFFER_ALREADY_EXISTS',
      'Anda sudah memiliki penawaran aktif pada permintaan ini. Silakan ubah penawaran yang ada.'
    )
  }

  const { data: created, error: insertErr } = await activeOfferStore.insertOffer(
    {
      request_id: validatedRequestId,
      provider_id: providerId,
      service_id: input.serviceId ?? null,
      price: input.price,
      message: input.message,
    },
    accessToken
  )
  if (insertErr || !created) {
    if (insertErr?.code === '23505') {
      throw new AppError(
        409,
        'OFFER_ALREADY_EXISTS',
        'Anda sudah memiliki penawaran aktif pada permintaan ini.'
      )
    }
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal mengirim penawaran.')
  }

  return mapOfferRowToDto(created)
}

function assertOfferMutableByProvider(
  offer: OpenRequestOfferRow,
  providerId: string
): void {
  if (offer.provider_id !== providerId) {
    throw new AppError(
      403,
      'OFFER_FORBIDDEN',
      'Anda tidak berhak mengelola penawaran milik penyedia lain.'
    )
  }
  if (offer.status === 'accepted' || offer.booking_id !== null) {
    throw new AppError(
      409,
      'OFFER_ALREADY_ACCEPTED',
      'Penawaran yang sudah dipilih pelanggan dan membentuk booking tidak dapat diubah atau ditarik.'
    )
  }
  if (offer.status !== 'pending') {
    throw new AppError(
      409,
      'OFFER_NOT_EDITABLE',
      'Penawaran dengan status saat ini tidak dapat diubah atau ditarik lagi.'
    )
  }
}

export async function updateOffer(
  offerId: string,
  providerId: string,
  rawInput: unknown,
  accessToken?: string
): Promise<OpenRequestOfferDto> {
  const validatedId = validateOfferUuid(offerId, 'id')
  const input = validateUpdateOfferInput(rawInput)

  const { data: existing, error: findErr } = await activeOfferStore.findOfferById(
    validatedId,
    accessToken
  )
  if (findErr) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memuat penawaran.')
  }
  if (!existing) {
    throw new AppError(404, 'OFFER_NOT_FOUND', 'Penawaran tidak ditemukan.')
  }

  assertOfferMutableByProvider(existing, providerId)

  const { data: updated, error: updateErr } = await activeOfferStore.updateOffer(
    validatedId,
    {
      ...(input.price !== undefined ? { price: input.price } : {}),
      ...(input.message !== undefined ? { message: input.message } : {}),
    },
    accessToken
  )
  if (updateErr || !updated) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memperbarui penawaran.')
  }

  return mapOfferRowToDto(updated)
}

export async function withdrawOffer(
  offerId: string,
  providerId: string,
  accessToken?: string
): Promise<OpenRequestOfferDto> {
  const validatedId = validateOfferUuid(offerId, 'id')

  const { data: existing, error: findErr } = await activeOfferStore.findOfferById(
    validatedId,
    accessToken
  )
  if (findErr) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memuat penawaran.')
  }
  if (!existing) {
    throw new AppError(404, 'OFFER_NOT_FOUND', 'Penawaran tidak ditemukan.')
  }

  assertOfferMutableByProvider(existing, providerId)

  const { data: updated, error: updateErr } = await activeOfferStore.updateOffer(
    validatedId,
    { status: 'withdrawn' },
    accessToken
  )
  if (updateErr || !updated) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal menarik penawaran.')
  }

  return mapOfferRowToDto(updated)
}

export async function listOffersForCustomerRequest(
  requestId: string,
  customerId: string,
  accessToken?: string
): Promise<OpenRequestOfferDto[]> {
  const validatedRequestId = validateOfferUuid(requestId, 'requestId')
  const { data: reqRow, error: reqErr } = await activeOfferStore.findRequestById(
    validatedRequestId,
    accessToken
  )
  if (reqErr) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memeriksa permintaan terbuka.')
  }
  if (!reqRow) {
    throw new AppError(
      404,
      'OPEN_REQUEST_NOT_FOUND',
      'Permintaan jasa terbuka tidak ditemukan.'
    )
  }
  if (reqRow.customer_id !== customerId) {
    throw new AppError(
      403,
      'OPEN_REQUEST_FORBIDDEN',
      'Anda tidak berhak melihat penawaran untuk permintaan milik pelanggan lain.'
    )
  }

  const { data: offers, error: offErr } = await activeOfferStore.listOffersByRequest(
    validatedRequestId,
    accessToken
  )
  if (offErr) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memuat daftar penawaran masuk.')
  }

  return (offers ?? []).map(mapOfferRowToDto)
}

export async function acceptOfferByCustomer(
  offerId: string,
  customerId: string,
  accessToken?: string
): Promise<OpenRequestOfferDto> {
  const validatedId = validateOfferUuid(offerId, 'id')
  const { data: existing, error: findErr } = await activeOfferStore.findOfferById(
    validatedId,
    accessToken
  )
  if (findErr) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memuat penawaran.')
  }
  if (!existing) {
    throw new AppError(404, 'OFFER_NOT_FOUND', 'Penawaran tidak ditemukan.')
  }

  const { data: reqRow, error: reqErr } = await activeOfferStore.findRequestById(
    existing.request_id,
    accessToken
  )
  if (reqErr || !reqRow) {
    throw new AppError(404, 'OPEN_REQUEST_NOT_FOUND', 'Permintaan jasa tidak ditemukan.')
  }
  if (reqRow.customer_id !== customerId) {
    throw new AppError(
      403,
      'OFFER_FORBIDDEN',
      'Anda tidak berhak memilih penawaran untuk permintaan milik pelanggan lain.'
    )
  }
  if (existing.status !== 'pending') {
    throw new AppError(
      409,
      'OFFER_NOT_SELECTABLE',
      'Hanya penawaran berstatus menunggu yang dapat dipilih.'
    )
  }

  const { data: updated, error: updateErr } = await activeOfferStore.updateOffer(
    validatedId,
    { status: 'accepted' },
    accessToken
  )
  if (updateErr || !updated) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memilih penawaran.')
  }

  return mapOfferRowToDto(updated)
}

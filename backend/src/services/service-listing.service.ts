import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'
import {
  getPromotionSummary,
  PUBLIC_PROMOTIONS_SELECT,
  type PromotionRow,
  type PromotionSummary,
} from './promotion.service'

export interface ServiceAreaOption {
  id: string
  areaName: string
  radiusKm: number
}

export interface ServiceSearchFilter {
  q?: string
  categoryId?: string
  providerId?: string
  location?: string
  radiusKm?: number
}

export interface ProviderLocationRow {
  profile_id: string
  business_name: string | null
  service_area: string | null
  service_areas: unknown
}

export interface ServiceListingDto {
  id: string
  providerId: string
  providerName: string
  businessName?: string
  serviceArea?: string
  serviceAreas?: ServiceAreaOption[]
  categoryId: string
  categoryName: string
  name: string
  description: string
  price: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface PublicServiceListingDto extends ServiceListingDto {
  promotion: PromotionSummary | null
}

export interface ServiceListingRow {
  id: string
  provider_id: string
  provider_name?: string | null
  business_name?: string | null
  service_area?: string | null
  service_areas?: ServiceAreaOption[] | null
  category_id: string
  category_name?: string | null
  name: string
  description: string
  price: number
  is_active: boolean
  created_at: string
  updated_at: string
  service_promotions?: PromotionRow[]
  categories?: { name?: string | null } | Array<{ name?: string | null }> | null
  profiles?:
    | { full_name?: string | null }
    | Array<{ full_name?: string | null }>
    | null
}

export interface CreateServiceListingInput {
  categoryId: string
  name: string
  description: string
  price: number
  isActive?: boolean
}

export interface UpdateServiceListingInput {
  categoryId?: string
  name?: string
  description?: string
  price?: number
  isActive?: boolean
}

export interface ServiceListingStore {
  categoryExists(categoryId: string): Promise<{
    exists: boolean
    error: DatabaseErrorLike | null
  }>
  findPublic(filter?: {
    categoryId?: string
    providerId?: string
    includePromotions?: boolean
  }): Promise<{
    data: ServiceListingRow[] | null
    error: DatabaseErrorLike | null
  }>
  findPublicProviderLocations?(providerIds: string[]): Promise<{
    data: ProviderLocationRow[] | null
    error: DatabaseErrorLike | null
  }>
  findByProviderId(
    providerId: string,
    accessToken: string
  ): Promise<{
    data: ServiceListingRow[] | null
    error: DatabaseErrorLike | null
  }>
  findById(
    id: string,
    accessToken?: string
  ): Promise<{
    data: ServiceListingRow | null
    error: DatabaseErrorLike | null
  }>
  insert(
    providerId: string,
    providerName: string,
    input: CreateServiceListingInput,
    accessToken: string
  ): Promise<{
    data: ServiceListingRow | null
    error: DatabaseErrorLike | null
  }>
  updateById(
    id: string,
    input: UpdateServiceListingInput,
    accessToken: string
  ): Promise<{
    data: ServiceListingRow | null
    error: DatabaseErrorLike | null
  }>
  deleteById(
    id: string,
    accessToken: string
  ): Promise<{
    data: ServiceListingRow | null
    error: DatabaseErrorLike | null
  }>
}

const SERVICE_SELECT_COLUMNS =
  'id, provider_id, category_id, name, description, price, is_active, created_at, updated_at, categories(name), profiles!services_provider_id_fkey(full_name)'

function ensureSupabaseConfigured(): void {
  if (!supabaseConfigured) {
    throw new AppError(
      503,
      'SERVICE_LISTING_UNAVAILABLE',
      'Layanan database katalog jasa belum dikonfigurasi. Hubungi administrator LOKA.'
    )
  }
}

function resolveJoinedCategoryName(row: ServiceListingRow): string {
  if (row.category_name && row.category_name.trim()) {
    return row.category_name.trim()
  }

  const joined = row.categories
  if (Array.isArray(joined)) {
    const first = joined[0]?.name
    if (first && first.trim()) return first.trim()
  } else if (joined && typeof joined === 'object' && joined.name?.trim()) {
    return joined.name.trim()
  }

  return 'Kategori Jasa'
}

function resolveJoinedProviderName(row: ServiceListingRow): string {
  if (row.provider_name && row.provider_name.trim()) {
    return row.provider_name.trim()
  }

  const joined = row.profiles
  if (Array.isArray(joined)) {
    const first = joined[0]?.full_name
    if (first && first.trim()) return first.trim()
  } else if (joined && typeof joined === 'object' && joined.full_name?.trim()) {
    return joined.full_name.trim()
  }

  return 'Penyedia Jasa LOKA'
}

function normalizeServiceAreas(raw: unknown): ServiceAreaOption[] {
  if (!Array.isArray(raw)) return []

  return raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === 'object')
    )
    .map((item, index) => ({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : `area-${index + 1}`,
      areaName:
        typeof item.areaName === 'string' ? item.areaName.trim() : '',
      radiusKm: Number(item.radiusKm),
    }))
    .filter(
      (area) =>
        area.areaName.length > 0 &&
        Number.isFinite(area.radiusKm) &&
        area.radiusKm > 0
    )
}

export function mapServiceListingRow(row: ServiceListingRow): ServiceListingDto {
  const serviceAreas = normalizeServiceAreas(row.service_areas)

  return {
    id: row.id,
    providerId: row.provider_id,
    providerName: resolveJoinedProviderName(row),
    ...(row.business_name?.trim()
      ? { businessName: row.business_name.trim() }
      : {}),
    ...(row.service_area?.trim()
      ? { serviceArea: row.service_area.trim() }
      : {}),
    ...(serviceAreas.length > 0 ? { serviceAreas } : {}),
    categoryId: row.category_id,
    categoryName: resolveJoinedCategoryName(row),
    name: row.name,
    description: row.description,
    price: Number(row.price),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function logServiceDatabaseError(action: string, error: DatabaseErrorLike): void {
  const transportCode = error.details?.match(
    /\b(?:UND_ERR_[A-Z_]+|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|EPIPE|CERT_HAS_EXPIRED|UNABLE_TO_VERIFY_LEAF_SIGNATURE)\b/
  )?.[0]

  console.error('[service-listing] Database error', {
    action,
    code: error.code || 'unknown',
    ...(transportCode ? { transportCode } : {}),
    ...(error.message?.includes('fetch failed') ? { transportError: 'fetch failed' } : {}),
  })
}

export function mapServiceListingDatabaseError(
  action: string,
  error: DatabaseErrorLike
): AppError {
  const code = error.code ?? ''

  // Bedakan FK `on delete restrict` saat hapus jasa berdasarkan constraint/detail.
  if ((code === '23503' || code === '23001') && action === 'delete') {
    const context = `${error.details ?? ''} ${error.message ?? ''}`.toLowerCase()

    if (context.includes('recurring_service_plans')) {
      return new AppError(
        409,
        'SERVICE_HAS_RECURRING_PLANS',
        'Jasa ini masih terhubung dengan rencana berulang, nonaktifkan saja.'
      )
    }

    if (context.includes('service_add_ons')) {
      return new AppError(
        409,
        'SERVICE_HAS_ADDONS',
        'Jasa ini masih punya layanan tambahan, nonaktifkan saja.'
      )
    }

    if (context.includes('service_promotions')) {
      return new AppError(
        409,
        'SERVICE_HAS_PROMOTIONS',
        'Jasa ini memiliki riwayat promosi dan tidak bisa dihapus permanen. Nonaktifkan jasa ini saja.'
      )
    }

    if (context.includes('bookings')) {
      return new AppError(
        409,
        'SERVICE_IN_USE',
        'Jasa ini masih terhubung dengan data lain, nonaktifkan saja.'
      )
    }

    return new AppError(
      409,
      'SERVICE_HAS_PACKAGES',
      'Jasa ini masih punya paket, nonaktifkan saja.'
    )
  }

  if (code === '23503') {
    return new AppError(
      400,
      'INVALID_CATEGORY_REFERENCE',
      'Kategori jasa yang dipilih tidak ditemukan pada sistem.',
      {
        categoryId: 'Kategori jasa yang dipilih tidak ditemukan pada sistem.',
      }
    )
  }

  if (code === '22P02') {
    return new AppError(400, 'INVALID_SERVICE_ID', 'Format ID layanan tidak valid.')
  }

  if (code === '42501') {
    return new AppError(
      403,
      'FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengelola layanan jasa ini.'
    )
  }

  if (code === '42P01' || code === 'PGRST205') {
    logServiceDatabaseError(action, error)
    return new AppError(
      503,
      'SERVICE_TABLE_UNAVAILABLE',
      'Tabel layanan jasa belum tersedia pada database. Hubungi administrator LOKA.'
    )
  }

  logServiceDatabaseError(action, error)
  return new AppError(
    502,
    'SERVICE_LISTING_ERROR',
    'Layanan katalog jasa sedang bermasalah. Silakan coba lagi.'
  )
}

const supabaseServiceListingStore: ServiceListingStore = {
  async categoryExists(categoryId: string) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient()
    const { data, error } = await client
      .from('categories')
      .select('id')
      .eq('id', categoryId)
      .maybeSingle()

    return {
      exists: Boolean(data?.id),
      error,
    }
  },

  async findPublic(filter) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient()
    const findServices = (columns: string) => {
      let query = client
        .from('services')
        .select(columns)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (filter?.categoryId) {
        query = query.eq('category_id', filter.categoryId)
      }

      if (filter?.providerId) {
        query = query.eq('provider_id', filter.providerId)
      }

      return query
    }

    const columns = filter?.includePromotions
      ? `${SERVICE_SELECT_COLUMNS}, ${PUBLIC_PROMOTIONS_SELECT}`
      : SERVICE_SELECT_COLUMNS
    let { data, error } = await findServices(columns)
    // Keep search available while the promotion migration is pending.
    if (filter?.includePromotions && error?.code === 'PGRST200' && error.message.includes('service_promotions')) {
      ({ data, error } = await findServices(SERVICE_SELECT_COLUMNS))
    }
    return {
      data: (data as ServiceListingRow[] | null) ?? null,
      error,
    }
  },

  async findPublicProviderLocations(providerIds: string[]) {
    if (providerIds.length === 0) {
      return { data: [], error: null }
    }

    ensureSupabaseConfigured()
    const client = createSupabaseClient()
    const { data, error } = await client
      .from('provider_profiles')
      .select('profile_id, business_name, service_area, service_areas')
      .in('profile_id', providerIds)
      .eq('is_public', true)

    return {
      data: (data as ProviderLocationRow[] | null) ?? null,
      error,
    }
  },

  async findByProviderId(providerId: string, accessToken: string) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('services')
      .select(SERVICE_SELECT_COLUMNS)
      .eq('provider_id', providerId)
      .order('created_at', { ascending: false })

    return {
      data: (data as ServiceListingRow[] | null) ?? null,
      error,
    }
  },

  async findById(id: string, accessToken?: string) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('services')
      .select(SERVICE_SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle()

    return {
      data: (data as ServiceListingRow | null) ?? null,
      error,
    }
  },

  async insert(
    providerId: string,
    _providerName: string,
    input: CreateServiceListingInput,
    accessToken: string
  ) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const insertService = () => client
      .from('services')
      .insert({
        provider_id: providerId,
        category_id: input.categoryId,
        name: input.name,
        description: input.description,
        price: input.price,
        is_active: input.isActive ?? true,
      })
      .select(SERVICE_SELECT_COLUMNS)
      .single()

    let result = await insertService()
    // A connect timeout happens before the insert is sent. Do not retry lost responses.
    if (result.status === 0 && result.error?.details?.includes('(UND_ERR_CONNECT_TIMEOUT)')) {
      console.warn('[service-listing] Retrying create after Supabase connect timeout')
      result = await insertService()
    }

    return {
      data: (result.data as ServiceListingRow | null) ?? null,
      error: result.error,
    }
  },

  async updateById(
    id: string,
    input: UpdateServiceListingInput,
    accessToken: string
  ) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)

    const payload: Record<string, unknown> = {}
    if (input.categoryId !== undefined) payload.category_id = input.categoryId
    if (input.name !== undefined) payload.name = input.name
    if (input.description !== undefined) payload.description = input.description
    if (input.price !== undefined) payload.price = input.price
    if (input.isActive !== undefined) payload.is_active = input.isActive

    const { data, error } = await client
      .from('services')
      .update(payload)
      .eq('id', id)
      .select(SERVICE_SELECT_COLUMNS)
      .maybeSingle()

    return {
      data: (data as ServiceListingRow | null) ?? null,
      error,
    }
  },

  async deleteById(id: string, accessToken: string) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('services')
      .delete()
      .eq('id', id)
      .select(SERVICE_SELECT_COLUMNS)
      .maybeSingle()

    return {
      data: (data as ServiceListingRow | null) ?? null,
      error,
    }
  },
}

let activeServiceListingStore: ServiceListingStore = supabaseServiceListingStore

export function setServiceListingStoreForTesting(
  store: ServiceListingStore | null
): void {
  activeServiceListingStore = store ?? supabaseServiceListingStore
}

export function normalizeServiceName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

async function assertCategoryExists(categoryId: string): Promise<void> {
  const { exists, error } =
    await activeServiceListingStore.categoryExists(categoryId)

  if (error) {
    throw mapServiceListingDatabaseError('verify_category', error)
  }

  if (!exists) {
    throw new AppError(
      400,
      'INVALID_CATEGORY_REFERENCE',
      'Kategori jasa yang dipilih tidak ditemukan pada sistem.',
      {
        categoryId: 'Kategori jasa yang dipilih tidak ditemukan pada sistem.',
      }
    )
  }
}

function assertServiceOwnership(
  serviceRow: ServiceListingRow,
  providerId: string
): void {
  if (serviceRow.provider_id !== providerId) {
    throw new AppError(
      403,
      'SERVICE_OWNERSHIP_FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengubah atau menghapus layanan milik penyedia jasa lain.'
    )
  }
}

function matchesServiceKeyword(
  service: ServiceListingDto,
  keyword: string
): boolean {
  const normalized = keyword.trim().toLowerCase()
  if (!normalized) return true

  const areaNames = (service.serviceAreas ?? [])
    .map((area) => area.areaName)
    .join(' ')

  const haystack = [
    service.name,
    service.description,
    service.categoryName,
    service.providerName,
    service.businessName ?? '',
    service.serviceArea ?? '',
    areaNames,
  ]
    .join(' ')
    .toLowerCase()

  return haystack.includes(normalized)
}

function matchesServiceLocationAndRadius(
  service: ServiceListingDto,
  location?: string,
  radiusKm?: number
): boolean {
  const normalizedLocation = location?.trim().toLowerCase() ?? ''
  const areas = service.serviceAreas ?? []
  const primaryArea = (service.serviceArea ?? '').toLowerCase()

  if (normalizedLocation) {
    const matchesPrimary = primaryArea.includes(normalizedLocation)
    const matchesAreaItem = areas.some((area) =>
      area.areaName.toLowerCase().includes(normalizedLocation)
    )
    if (!matchesPrimary && !matchesAreaItem) {
      return false
    }
  }

  if (radiusKm !== undefined) {
    if (areas.length === 0) return false

    const matchingAreas = normalizedLocation
      ? areas.filter((area) =>
          area.areaName.toLowerCase().includes(normalizedLocation)
        )
      : areas

    const candidates = matchingAreas.length > 0 ? matchingAreas : areas
    return candidates.some((area) => area.radiusKm <= radiusKm)
  }

  return true
}

export async function listPublicServices(
  filter: ServiceSearchFilter | undefined,
  includePromotions: true
): Promise<PublicServiceListingDto[]>
export async function listPublicServices(filter?: ServiceSearchFilter): Promise<ServiceListingDto[]>
export async function listPublicServices(
  filter?: ServiceSearchFilter,
  includePromotions = false
): Promise<ServiceListingDto[]> {
  const { data, error } = await activeServiceListingStore.findPublic({
    categoryId: filter?.categoryId,
    providerId: filter?.providerId,
    ...(includePromotions ? { includePromotions } : {}),
  })

  if (error) {
    throw mapServiceListingDatabaseError('list_public', error)
  }

  const rows = data ?? []
  const locationMap = new Map<string, ProviderLocationRow>()

  if (
    rows.length > 0 &&
    typeof activeServiceListingStore.findPublicProviderLocations === 'function'
  ) {
    const providerIds = Array.from(new Set(rows.map((row) => row.provider_id)))
    const { data: locations } =
      await activeServiceListingStore.findPublicProviderLocations(providerIds)

    for (const loc of locations ?? []) {
      locationMap.set(loc.profile_id, loc)
    }
  }

  const now = new Date()
  const enriched = rows.map((row) => {
    const loc = locationMap.get(row.provider_id)
    const service = mapServiceListingRow(loc ? {
      ...row,
      business_name: row.business_name ?? loc.business_name,
      service_area: row.service_area ?? loc.service_area,
      service_areas:
        row.service_areas ?? normalizeServiceAreas(loc.service_areas),
    } : row)
    if (!includePromotions) return service
    return {
      ...service,
      promotion: getPromotionSummary(row.service_promotions ?? [], service.price, now),
    }
  })

  return enriched.filter(
    (service) =>
      matchesServiceKeyword(service, filter?.q ?? '') &&
      matchesServiceLocationAndRadius(
        service,
        filter?.location,
        filter?.radiusKm
      )
  )
}

export async function listProviderServices(
  providerId: string,
  accessToken: string
): Promise<ServiceListingDto[]> {
  const { data, error } = await activeServiceListingStore.findByProviderId(
    providerId,
    accessToken
  )

  if (error) {
    throw mapServiceListingDatabaseError('list_provider', error)
  }

  return (data ?? []).map(mapServiceListingRow)
}

export async function getServiceListingById(
  id: string,
  accessToken?: string
): Promise<ServiceListingDto> {
  const { data, error } = await activeServiceListingStore.findById(
    id,
    accessToken
  )

  if (error) {
    throw mapServiceListingDatabaseError('detail', error)
  }

  if (!data) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Layanan jasa tidak ditemukan.')
  }

  return mapServiceListingRow(data)
}

export async function createServiceListing(
  providerId: string,
  providerName: string,
  input: CreateServiceListingInput,
  accessToken: string
): Promise<ServiceListingDto> {
  const normalizedInput: CreateServiceListingInput = {
    categoryId: input.categoryId.trim(),
    name: normalizeServiceName(input.name),
    description: input.description.trim(),
    price: input.price,
    isActive: input.isActive ?? true,
  }

  await assertCategoryExists(normalizedInput.categoryId)

  const { data, error } = await activeServiceListingStore.insert(
    providerId,
    providerName,
    normalizedInput,
    accessToken
  )

  if (error) {
    throw mapServiceListingDatabaseError('create', error)
  }

  if (!data) {
    throw new AppError(
      502,
      'SERVICE_LISTING_ERROR',
      'Layanan jasa baru gagal disimpan. Silakan coba lagi.'
    )
  }

  return mapServiceListingRow(data)
}

export async function updateServiceListing(
  id: string,
  providerId: string,
  input: UpdateServiceListingInput,
  accessToken: string
): Promise<ServiceListingDto> {
  const { data: existing, error: findError } =
    await activeServiceListingStore.findById(id, accessToken)

  if (findError) {
    throw mapServiceListingDatabaseError('find_before_update', findError)
  }

  if (!existing) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Layanan jasa tidak ditemukan.')
  }

  assertServiceOwnership(existing, providerId)

  const normalizedInput: UpdateServiceListingInput = {}

  if (input.categoryId !== undefined) {
    const trimmedCategoryId = input.categoryId.trim()
    await assertCategoryExists(trimmedCategoryId)
    normalizedInput.categoryId = trimmedCategoryId
  }

  if (input.name !== undefined) {
    normalizedInput.name = normalizeServiceName(input.name)
  }

  if (input.description !== undefined) {
    normalizedInput.description = input.description.trim()
  }

  if (input.price !== undefined) {
    normalizedInput.price = input.price
  }

  if (input.isActive !== undefined) {
    normalizedInput.isActive = input.isActive
  }

  const { data, error } = await activeServiceListingStore.updateById(
    id,
    normalizedInput,
    accessToken
  )

  if (error) {
    throw mapServiceListingDatabaseError('update', error)
  }

  if (!data) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Layanan jasa tidak ditemukan.')
  }

  return mapServiceListingRow(data)
}

export async function deleteServiceListing(
  id: string,
  providerId: string,
  accessToken: string
): Promise<ServiceListingDto> {
  const { data: existing, error: findError } =
    await activeServiceListingStore.findById(id, accessToken)

  if (findError) {
    throw mapServiceListingDatabaseError('find_before_delete', findError)
  }

  if (!existing) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Layanan jasa tidak ditemukan.')
  }

  assertServiceOwnership(existing, providerId)

  const { data, error } = await activeServiceListingStore.deleteById(
    id,
    accessToken
  )

  if (error) {
    throw mapServiceListingDatabaseError('delete', error)
  }

  if (!data) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Layanan jasa tidak ditemukan.')
  }

  return mapServiceListingRow(data)
}

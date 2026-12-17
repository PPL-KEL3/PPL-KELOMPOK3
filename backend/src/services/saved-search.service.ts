import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'

export interface SavedSearchDto {
  id: string
  customerId: string
  name: string
  keyword: string
  categoryId: string
  categoryName?: string
  location: string
  radiusKm: number | null
  createdAt: string
  updatedAt: string
}

export interface SavedSearchRow {
  id: string
  customer_id: string
  name: string
  keyword: string
  category_id: string | null
  category_name?: string | null
  location: string
  radius_km: number | null
  created_at: string
  updated_at: string
  categories?: { name?: string | null } | Array<{ name?: string | null }> | null
}

export interface CreateSavedSearchInput {
  name: string
  keyword: string
  categoryId: string | null
  location: string
  radiusKm: number | null
}

export interface UpdateSavedSearchInput {
  name?: string
  keyword?: string
  categoryId?: string | null
  location?: string
  radiusKm?: number | null
}

export interface SavedSearchStore {
  categoryExists(categoryId: string): Promise<{
    exists: boolean
    error: DatabaseErrorLike | null
  }>
  findByCustomerId(
    customerId: string,
    accessToken: string
  ): Promise<{
    data: SavedSearchRow[] | null
    error: DatabaseErrorLike | null
  }>
  findById(
    id: string,
    accessToken: string
  ): Promise<{
    data: SavedSearchRow | null
    error: DatabaseErrorLike | null
  }>
  insert(
    customerId: string,
    input: CreateSavedSearchInput,
    accessToken: string
  ): Promise<{
    data: SavedSearchRow | null
    error: DatabaseErrorLike | null
  }>
  updateById(
    id: string,
    input: UpdateSavedSearchInput,
    accessToken: string
  ): Promise<{
    data: SavedSearchRow | null
    error: DatabaseErrorLike | null
  }>
  deleteById(
    id: string,
    accessToken: string
  ): Promise<{
    data: SavedSearchRow | null
    error: DatabaseErrorLike | null
  }>
}

const SAVED_SEARCH_SELECT_COLUMNS =
  'id, customer_id, name, keyword, category_id, location, radius_km, created_at, updated_at, categories(name)'

function ensureSupabaseConfigured(): void {
  if (!supabaseConfigured) {
    throw new AppError(
      503,
      'SAVED_SEARCH_UNAVAILABLE',
      'Layanan database pencarian tersimpan belum dikonfigurasi.'
    )
  }
}

export function normalizeSavedSearchName(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function resolveJoinedCategoryName(row: SavedSearchRow): string | undefined {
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

  return undefined
}

export function mapSavedSearchRow(row: SavedSearchRow): SavedSearchDto {
  const categoryName = resolveJoinedCategoryName(row)
  return {
    id: row.id,
    customerId: row.customer_id,
    name: row.name,
    keyword: row.keyword ?? '',
    categoryId: row.category_id ?? '',
    ...(categoryName ? { categoryName } : {}),
    location: row.location ?? '',
    radiusKm: row.radius_km !== null ? Number(row.radius_km) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function logSavedSearchError(action: string, error: DatabaseErrorLike): void {
  console.error('[saved-search] Database error', {
    action,
    code: error.code ?? 'unknown',
  })
}

export function mapSavedSearchDatabaseError(
  action: string,
  error: DatabaseErrorLike
): AppError {
  const code = error.code ?? ''

  if (code === '23503') {
    return new AppError(
      400,
      'INVALID_CATEGORY_REFERENCE',
      'Kategori layanan yang dipilih tidak ditemukan pada sistem.',
      { categoryId: 'Kategori layanan yang dipilih tidak ditemukan pada sistem.' }
    )
  }

  if (code === '22P02') {
    return new AppError(
      400,
      'INVALID_SAVED_SEARCH_ID',
      'Format ID pencarian tersimpan tidak valid.'
    )
  }

  if (code === '42501') {
    return new AppError(
      403,
      'SAVED_SEARCH_OWNERSHIP_FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengelola pencarian tersimpan milik pengguna lain.'
    )
  }

  if (code === '42P01' || code === 'PGRST205') {
    logSavedSearchError(action, error)
    return new AppError(
      503,
      'SAVED_SEARCH_TABLE_UNAVAILABLE',
      'Tabel pencarian tersimpan belum tersedia pada database.'
    )
  }

  logSavedSearchError(action, error)
  return new AppError(
    502,
    'SAVED_SEARCH_ERROR',
    'Layanan pencarian tersimpan sedang bermasalah. Silakan coba lagi.'
  )
}

const supabaseSavedSearchStore: SavedSearchStore = {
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

  async findByCustomerId(customerId: string, accessToken: string) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('saved_searches')
      .select(SAVED_SEARCH_SELECT_COLUMNS)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })

    return {
      data: (data as SavedSearchRow[] | null) ?? null,
      error,
    }
  },

  async findById(id: string, accessToken: string) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('saved_searches')
      .select(SAVED_SEARCH_SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle()

    return {
      data: (data as SavedSearchRow | null) ?? null,
      error,
    }
  },

  async insert(
    customerId: string,
    input: CreateSavedSearchInput,
    accessToken: string
  ) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('saved_searches')
      .insert({
        customer_id: customerId,
        name: input.name,
        keyword: input.keyword,
        category_id: input.categoryId,
        location: input.location,
        radius_km: input.radiusKm,
      })
      .select(SAVED_SEARCH_SELECT_COLUMNS)
      .single()

    return {
      data: (data as SavedSearchRow | null) ?? null,
      error,
    }
  },

  async updateById(
    id: string,
    input: UpdateSavedSearchInput,
    accessToken: string
  ) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)

    const payload: Record<string, unknown> = {}
    if (input.name !== undefined) payload.name = input.name
    if (input.keyword !== undefined) payload.keyword = input.keyword
    if (input.categoryId !== undefined) payload.category_id = input.categoryId
    if (input.location !== undefined) payload.location = input.location
    if (input.radiusKm !== undefined) payload.radius_km = input.radiusKm

    const { data, error } = await client
      .from('saved_searches')
      .update(payload)
      .eq('id', id)
      .select(SAVED_SEARCH_SELECT_COLUMNS)
      .maybeSingle()

    return {
      data: (data as SavedSearchRow | null) ?? null,
      error,
    }
  },

  async deleteById(id: string, accessToken: string) {
    ensureSupabaseConfigured()
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('saved_searches')
      .delete()
      .eq('id', id)
      .select(SAVED_SEARCH_SELECT_COLUMNS)
      .maybeSingle()

    return {
      data: (data as SavedSearchRow | null) ?? null,
      error,
    }
  },
}

let activeSavedSearchStore: SavedSearchStore = supabaseSavedSearchStore

export function setSavedSearchStoreForTesting(
  store: SavedSearchStore | null
): void {
  activeSavedSearchStore = store ?? supabaseSavedSearchStore
}

async function assertCategoryExists(categoryId: string): Promise<void> {
  const { exists, error } =
    await activeSavedSearchStore.categoryExists(categoryId)

  if (error) {
    throw mapSavedSearchDatabaseError('verify_category', error)
  }

  if (!exists) {
    throw new AppError(
      400,
      'INVALID_CATEGORY_REFERENCE',
      'Kategori layanan yang dipilih tidak ditemukan pada sistem.',
      { categoryId: 'Kategori layanan yang dipilih tidak ditemukan pada sistem.' }
    )
  }
}

function assertSavedSearchOwnership(
  row: SavedSearchRow,
  customerId: string
): void {
  if (row.customer_id !== customerId) {
    throw new AppError(
      403,
      'SAVED_SEARCH_OWNERSHIP_FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengakses atau mengelola pencarian tersimpan milik pengguna lain.'
    )
  }
}

export async function listSavedSearches(
  customerId: string,
  accessToken: string
): Promise<SavedSearchDto[]> {
  const { data, error } = await activeSavedSearchStore.findByCustomerId(
    customerId,
    accessToken
  )

  if (error) {
    throw mapSavedSearchDatabaseError('list', error)
  }

  return (data ?? []).map(mapSavedSearchRow)
}

export async function getSavedSearchById(
  id: string,
  customerId: string,
  accessToken: string
): Promise<SavedSearchDto> {
  const { data, error } = await activeSavedSearchStore.findById(id, accessToken)

  if (error) {
    throw mapSavedSearchDatabaseError('detail', error)
  }

  if (!data) {
    throw new AppError(
      404,
      'SAVED_SEARCH_NOT_FOUND',
      'Pencarian tersimpan tidak ditemukan.'
    )
  }

  assertSavedSearchOwnership(data, customerId)
  return mapSavedSearchRow(data)
}

export async function createSavedSearch(
  customerId: string,
  input: CreateSavedSearchInput,
  accessToken: string
): Promise<SavedSearchDto> {
  if (input.categoryId) {
    await assertCategoryExists(input.categoryId)
  }

  const { data, error } = await activeSavedSearchStore.insert(
    customerId,
    input,
    accessToken
  )

  if (error) {
    throw mapSavedSearchDatabaseError('create', error)
  }

  if (!data) {
    throw new AppError(
      502,
      'SAVED_SEARCH_ERROR',
      'Pencarian tersimpan gagal dibuat. Silakan coba lagi.'
    )
  }

  return mapSavedSearchRow(data)
}

export async function updateSavedSearch(
  id: string,
  customerId: string,
  input: UpdateSavedSearchInput,
  accessToken: string
): Promise<SavedSearchDto> {
  const { data: existing, error: findError } =
    await activeSavedSearchStore.findById(id, accessToken)

  if (findError) {
    throw mapSavedSearchDatabaseError('find_before_update', findError)
  }

  if (!existing) {
    throw new AppError(
      404,
      'SAVED_SEARCH_NOT_FOUND',
      'Pencarian tersimpan tidak ditemukan.'
    )
  }

  assertSavedSearchOwnership(existing, customerId)

  if (input.categoryId) {
    await assertCategoryExists(input.categoryId)
  }

  const mergedKeyword =
    input.keyword !== undefined ? input.keyword : existing.keyword
  const mergedCategoryId =
    input.categoryId !== undefined ? input.categoryId : existing.category_id
  const mergedLocation =
    input.location !== undefined ? input.location : existing.location
  const mergedRadiusKm =
    input.radiusKm !== undefined ? input.radiusKm : existing.radius_km

  if (
    !mergedKeyword.trim() &&
    !mergedCategoryId &&
    !mergedLocation.trim() &&
    mergedRadiusKm === null
  ) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Isi minimal satu kriteria pencarian (kata kunci, kategori, lokasi, atau radius).',
      {
        criteria:
          'Isi minimal satu kriteria pencarian (kata kunci, kategori, lokasi, atau radius).',
      }
    )
  }

  const { data, error } = await activeSavedSearchStore.updateById(
    id,
    input,
    accessToken
  )

  if (error) {
    throw mapSavedSearchDatabaseError('update', error)
  }

  if (!data) {
    throw new AppError(
      404,
      'SAVED_SEARCH_NOT_FOUND',
      'Pencarian tersimpan tidak ditemukan.'
    )
  }

  return mapSavedSearchRow(data)
}

export async function deleteSavedSearch(
  id: string,
  customerId: string,
  accessToken: string
): Promise<SavedSearchDto> {
  const { data: existing, error: findError } =
    await activeSavedSearchStore.findById(id, accessToken)

  if (findError) {
    throw mapSavedSearchDatabaseError('find_before_delete', findError)
  }

  if (!existing) {
    throw new AppError(
      404,
      'SAVED_SEARCH_NOT_FOUND',
      'Pencarian tersimpan tidak ditemukan.'
    )
  }

  assertSavedSearchOwnership(existing, customerId)

  const { data, error } = await activeSavedSearchStore.deleteById(
    id,
    accessToken
  )

  if (error) {
    throw mapSavedSearchDatabaseError('delete', error)
  }

  if (!data) {
    throw new AppError(
      404,
      'SAVED_SEARCH_NOT_FOUND',
      'Pencarian tersimpan tidak ditemukan.'
    )
  }

  return mapSavedSearchRow(data)
}

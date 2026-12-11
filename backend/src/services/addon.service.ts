import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'

export interface AddOnDto {
  id: string
  serviceId: string
  name: string
  description: string | null
  price: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface AddOnRow {
  id: string
  service_id: string
  name: string
  description: string | null
  price: number
  is_active: boolean
  deleted_at?: string | null
  created_at: string
  updated_at: string
}

export interface CreateAddOnInput {
  serviceId: string
  name: string
  description: string | null
  price: number
  isActive: boolean
}

export interface UpdateAddOnInput {
  name?: string
  description?: string | null
  price?: number
  isActive?: boolean
}

export interface AddOnServiceOwnerRow {
  id: string
  provider_id: string
}

type StoreResult<T> = Promise<{ data: T; error: DatabaseErrorLike | null }>

export interface AddOnStore {
  isServicePubliclyVisible(serviceId: string): StoreResult<boolean | null>
  findServiceOwner(
    serviceId: string,
    accessToken: string
  ): StoreResult<AddOnServiceOwnerRow | null>
  findPublicByServiceId(serviceId: string): StoreResult<AddOnRow[] | null>
  findByServiceId(
    serviceId: string,
    accessToken: string
  ): StoreResult<AddOnRow[] | null>
  findById(id: string, accessToken: string): StoreResult<AddOnRow | null>
  insert(
    input: CreateAddOnInput,
    accessToken: string
  ): StoreResult<AddOnRow | null>
  updateById(
    id: string,
    input: UpdateAddOnInput,
    accessToken: string
  ): StoreResult<AddOnRow | null>
  softDeleteById(id: string, accessToken: string): StoreResult<AddOnRow | null>
}

const ADDON_COLUMNS =
  'id, service_id, name, description, price, is_active, deleted_at, created_at, updated_at'

function ensureSupabaseConfigured(): void {
  if (!supabaseConfigured) {
    throw new AppError(
      503,
      'ADDON_SERVICE_UNAVAILABLE',
      'Layanan database add-on belum dikonfigurasi. Hubungi administrator LOKA.'
    )
  }
}

export function mapAddOnRow(row: AddOnRow): AddOnDto {
  return {
    id: row.id,
    serviceId: row.service_id,
    name: row.name,
    description: row.description,
    price: Number(row.price),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapAddOnDatabaseError(
  action: string,
  error: DatabaseErrorLike
): AppError {
  const code = error.code ?? ''

  if (code === '23505') {
    return new AppError(
      409,
      'DUPLICATE_ADDON_NAME',
      'Nama layanan tambahan sudah dipakai di jasa ini.',
      { name: 'Nama layanan tambahan sudah dipakai di jasa ini.' }
    )
  }

  if (code === '23514') {
    return new AppError(
      400,
      'VALIDATION_ERROR',
      'Data layanan tambahan tidak valid.'
    )
  }

  if (code === '22P02') {
    return new AppError(
      400,
      'INVALID_ADDON_ID',
      'Format ID layanan tambahan tidak valid.'
    )
  }

  if (code === '42501') {
    return new AppError(
      403,
      'ADDON_OWNERSHIP_FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengelola layanan tambahan di jasa ini.'
    )
  }

  console.error('[addon] Database error', { action, code: code || 'unknown' })

  if (code === '42P01' || code === 'PGRST205' || code === 'PGRST202') {
    return new AppError(
      503,
      'ADDON_TABLE_UNAVAILABLE',
      'Tabel layanan tambahan belum tersedia pada database. Hubungi administrator LOKA.'
    )
  }

  return new AppError(
    502,
    'ADDON_SERVICE_ERROR',
    'Layanan tambahan sedang bermasalah. Silakan coba lagi.'
  )
}

const supabaseAddOnStore: AddOnStore = {
  async isServicePubliclyVisible(serviceId) {
    ensureSupabaseConfigured()
    const { data, error } = await createSupabaseClient().rpc(
      'is_service_publicly_visible',
      { p_service_id: serviceId }
    )
    return { data: typeof data === 'boolean' ? data : null, error }
  },

  async findServiceOwner(serviceId, accessToken) {
    ensureSupabaseConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('services')
      .select('id, provider_id')
      .eq('id', serviceId)
      .maybeSingle()
    return { data: (data as AddOnServiceOwnerRow | null) ?? null, error }
  },

  async findPublicByServiceId(serviceId) {
    ensureSupabaseConfigured()
    const { data, error } = await createSupabaseClient()
      .from('service_add_ons')
      .select(ADDON_COLUMNS)
      .eq('service_id', serviceId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .order('price', { ascending: true })
      .order('created_at', { ascending: true })
    return { data: (data as AddOnRow[] | null) ?? null, error }
  },

  async findByServiceId(serviceId, accessToken) {
    ensureSupabaseConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('service_add_ons')
      .select(ADDON_COLUMNS)
      .eq('service_id', serviceId)
      .is('deleted_at', null)
      .order('price', { ascending: true })
      .order('created_at', { ascending: true })
    return { data: (data as AddOnRow[] | null) ?? null, error }
  },

  async findById(id, accessToken) {
    ensureSupabaseConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('service_add_ons')
      .select(ADDON_COLUMNS)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle()
    return { data: (data as AddOnRow | null) ?? null, error }
  },

  async insert(input, accessToken) {
    ensureSupabaseConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('service_add_ons')
      .insert({
        service_id: input.serviceId,
        name: input.name,
        description: input.description,
        price: input.price,
        is_active: input.isActive,
      })
      .select(ADDON_COLUMNS)
      .single()
    return { data: (data as AddOnRow | null) ?? null, error }
  },

  async updateById(id, input, accessToken) {
    ensureSupabaseConfigured()
    const payload: Record<string, unknown> = {}
    if (input.name !== undefined) payload.name = input.name
    if (input.description !== undefined) payload.description = input.description
    if (input.price !== undefined) payload.price = input.price
    if (input.isActive !== undefined) payload.is_active = input.isActive

    const { data, error } = await createSupabaseClient(accessToken)
      .from('service_add_ons')
      .update(payload)
      .eq('id', id)
      .is('deleted_at', null)
      .select(ADDON_COLUMNS)
      .maybeSingle()
    return { data: (data as AddOnRow | null) ?? null, error }
  },

  async softDeleteById(id, accessToken) {
    ensureSupabaseConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('service_add_ons')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .is('deleted_at', null)
      .select(ADDON_COLUMNS)
      .maybeSingle()
    return { data: (data as AddOnRow | null) ?? null, error }
  },
}

let activeAddOnStore: AddOnStore = supabaseAddOnStore

export function setAddOnStoreForTesting(store: AddOnStore | null): void {
  activeAddOnStore = store ?? supabaseAddOnStore
}

function addOnNotFound(): AppError {
  return new AppError(
    404,
    'ADDON_NOT_FOUND',
    'Layanan tambahan tidak ditemukan.'
  )
}

function duplicateNameError(): AppError {
  return new AppError(
    409,
    'DUPLICATE_ADDON_NAME',
    'Nama layanan tambahan sudah dipakai di jasa ini.',
    { name: 'Nama layanan tambahan sudah dipakai di jasa ini.' }
  )
}

function sameName(a: string, b: string): boolean {
  return (
    a.trim().replace(/\s+/g, ' ').toLowerCase() ===
    b.trim().replace(/\s+/g, ' ').toLowerCase()
  )
}

// Kepemilikan jasa dicek di backend (pesan jelas) dan tetap dijaga RLS di database.
async function assertServiceOwnedBy(
  serviceId: string,
  providerId: string,
  accessToken: string
): Promise<void> {
  const { data, error } = await activeAddOnStore.findServiceOwner(
    serviceId,
    accessToken
  )
  if (error) throw mapAddOnDatabaseError('find_service_owner', error)
  if (!data) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Jasa tidak ditemukan.')
  }
  if (data.provider_id !== providerId) {
    throw new AppError(
      403,
      'ADDON_OWNERSHIP_FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengelola layanan tambahan di jasa milik penyedia lain.'
    )
  }
}

async function loadOwnedAddOn(
  id: string,
  providerId: string,
  accessToken: string
): Promise<AddOnRow> {
  const { data, error } = await activeAddOnStore.findById(id, accessToken)
  if (error) throw mapAddOnDatabaseError('find_addon', error)
  if (!data) throw addOnNotFound()
  await assertServiceOwnedBy(data.service_id, providerId, accessToken)
  return data
}

async function loadServiceAddOns(
  serviceId: string,
  accessToken: string
): Promise<AddOnRow[]> {
  const { data, error } = await activeAddOnStore.findByServiceId(
    serviceId,
    accessToken
  )
  if (error) throw mapAddOnDatabaseError('list_provider', error)
  return data ?? []
}

export async function listPublicAddOns(serviceId: string): Promise<AddOnDto[]> {
  const visible = await activeAddOnStore.isServicePubliclyVisible(serviceId)
  if (visible.error) {
    throw mapAddOnDatabaseError('check_service_visible', visible.error)
  }
  if (!visible.data) {
    throw new AppError(404, 'SERVICE_NOT_FOUND', 'Jasa tidak ditemukan.')
  }

  const { data, error } = await activeAddOnStore.findPublicByServiceId(serviceId)
  if (error) throw mapAddOnDatabaseError('list_public', error)
  return (data ?? []).map(mapAddOnRow)
}

export async function listProviderAddOns(
  serviceId: string,
  providerId: string,
  accessToken: string
): Promise<AddOnDto[]> {
  await assertServiceOwnedBy(serviceId, providerId, accessToken)
  const rows = await loadServiceAddOns(serviceId, accessToken)
  return rows.map(mapAddOnRow)
}

export async function createAddOn(
  input: CreateAddOnInput,
  providerId: string,
  accessToken: string
): Promise<AddOnDto> {
  await assertServiceOwnedBy(input.serviceId, providerId, accessToken)

  const existing = await loadServiceAddOns(input.serviceId, accessToken)
  if (existing.some((row) => sameName(row.name, input.name))) {
    throw duplicateNameError()
  }

  const { data, error } = await activeAddOnStore.insert(input, accessToken)
  if (error) throw mapAddOnDatabaseError('create', error)
  if (!data) {
    throw new AppError(
      502,
      'ADDON_SERVICE_ERROR',
      'Layanan tambahan baru gagal disimpan. Silakan coba lagi.'
    )
  }
  return mapAddOnRow(data)
}

export async function updateAddOn(
  id: string,
  input: UpdateAddOnInput,
  providerId: string,
  accessToken: string
): Promise<AddOnDto> {
  const current = await loadOwnedAddOn(id, providerId, accessToken)

  if (input.name !== undefined && !sameName(input.name, current.name)) {
    const siblings = await loadServiceAddOns(current.service_id, accessToken)
    if (
      siblings.some((row) => row.id !== id && sameName(row.name, input.name!))
    ) {
      throw duplicateNameError()
    }
  }

  const { data, error } = await activeAddOnStore.updateById(
    id,
    input,
    accessToken
  )
  if (error) throw mapAddOnDatabaseError('update', error)
  if (!data) throw addOnNotFound()
  return mapAddOnRow(data)
}

export async function deleteAddOn(
  id: string,
  providerId: string,
  accessToken: string
): Promise<AddOnDto> {
  await loadOwnedAddOn(id, providerId, accessToken)

  const { data, error } = await activeAddOnStore.softDeleteById(id, accessToken)
  if (error) throw mapAddOnDatabaseError('delete', error)
  if (!data) throw addOnNotFound()
  return mapAddOnRow(data)
}

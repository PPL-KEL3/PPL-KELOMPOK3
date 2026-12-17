import { randomUUID } from 'node:crypto'
import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import type { DatabaseErrorLike } from './category.service'

export const PROVIDER_VERIFICATION_BUCKET = 'provider-verification'
export const MAX_VERIFICATION_FILE_SIZE = 8 * 1024 * 1024
export const MAX_VERIFICATION_HISTORY = 20
export const MAX_VERIFICATION_PAGE_SIZE = 50

export const VERIFICATION_REQUEST_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'withdrawn',
] as const

export type VerificationRequestStatus =
  (typeof VERIFICATION_REQUEST_STATUSES)[number]

export type VerificationListStatus = VerificationRequestStatus | 'all'

export interface ProviderVerificationRow {
  id: string
  provider_id: string
  status: VerificationRequestStatus
  provider_email: string
  provider_full_name: string
  business_name: string
  legal_name: string
  id_number: string
  whatsapp_number: string
  address: string
  identity_document_path: string
  identity_document_name: string
  business_document_path: string | null
  business_document_name: string | null
  notes: string | null
  rejection_reason: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  withdrawn_at: string | null
  created_at: string
  updated_at: string
}

export interface ProviderVerificationDto {
  id: string
  providerId: string
  status: VerificationRequestStatus
  providerEmail: string
  providerFullName: string
  businessName: string
  legalName: string
  idNumber: string
  whatsappNumber: string
  address: string
  identityDocumentPath: string
  identityDocumentName: string
  businessDocumentPath: string | null
  businessDocumentName: string | null
  notes: string | null
  rejectionReason: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  withdrawnAt: string | null
  createdAt: string
  updatedAt: string
  identityDocumentUrl?: string | null
  businessDocumentUrl?: string | null
}

export interface VerificationSubmitInput {
  businessName: string
  legalName: string
  idNumber: string
  whatsappNumber: string
  address: string
  identityDocumentPath: string
  identityDocumentName: string
  businessDocumentPath: string | null
  businessDocumentName: string | null
  notes: string | null
}

export interface VerificationInsertRow {
  provider_id: string
  provider_email: string
  provider_full_name: string
  status: VerificationRequestStatus
  business_name: string
  legal_name: string
  id_number: string
  whatsapp_number: string
  address: string
  identity_document_path: string
  identity_document_name: string
  business_document_path: string | null
  business_document_name: string | null
  notes: string | null
}

export interface VerificationUploadInput {
  fileName: string
  contentType: string
  size: number
}

export interface VerificationUploadResult {
  uploadUrl: string
  storagePath: string
  fileName: string
  contentType: string
  size: number
}

export interface VerificationAdminListQuery {
  status: VerificationListStatus
  search: string
  page: number
  pageSize: number
}

export interface VerificationAdminListResult {
  requests: ProviderVerificationDto[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  counts: Record<VerificationRequestStatus | 'all', number>
}

export interface StoredVerificationFile {
  size: number | null
  contentType: string | null
}

interface ProfileSnapshotRow {
  business_name: string
}

type StoreResult<T> = Promise<{ data: T; error: DatabaseErrorLike | null }>

export interface ProviderVerificationStore {
  findProviderProfile(
    providerId: string,
    accessToken: string
  ): StoreResult<ProfileSnapshotRow | null>
  findLatestByProvider(
    providerId: string,
    accessToken: string
  ): StoreResult<ProviderVerificationRow | null>
  listByProvider(
    providerId: string,
    accessToken: string
  ): StoreResult<ProviderVerificationRow[] | null>
  findById(
    id: string,
    accessToken: string
  ): StoreResult<ProviderVerificationRow | null>
  insert(
    input: VerificationInsertRow,
    accessToken: string
  ): StoreResult<ProviderVerificationRow | null>
  updateStatus(
    id: string,
    input: {
      status: VerificationRequestStatus
      rejection_reason: string | null
      reviewed_by: string | null
      reviewed_at: string | null
      withdrawn_at: string | null
    },
    accessToken: string,
    expectedStatus: VerificationRequestStatus
  ): StoreResult<ProviderVerificationRow | null>
  listAdmin(
    query: VerificationAdminListQuery,
    accessToken: string
  ): StoreResult<{ rows: ProviderVerificationRow[]; total: number }>
  countByStatus(
    status: VerificationRequestStatus,
    accessToken: string
  ): StoreResult<number>
  createSignedUploadUrl(
    path: string,
    accessToken: string
  ): StoreResult<string | null>
  createSignedUrl(path: string, accessToken: string): StoreResult<string | null>
  findFile(
    path: string,
    accessToken: string
  ): StoreResult<StoredVerificationFile | null>
}

const VERIFICATION_COLUMNS =
  'id, provider_id, status, provider_email, provider_full_name, business_name, legal_name, id_number, whatsapp_number, address, identity_document_path, identity_document_name, business_document_path, business_document_name, notes, rejection_reason, reviewed_by, reviewed_at, withdrawn_at, created_at, updated_at'

const EXTENSION_BY_CONTENT_TYPE: Record<string, 'jpg' | 'png' | 'pdf'> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
}

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
}

const DOCUMENT_PATH_PATTERN =
  /^([0-9a-f-]{36})\/([0-9a-f-]{36})\.(jpg|png|pdf)$/i

function ensureConfigured(): void {
  if (!supabaseConfigured) {
    throw new AppError(
      503,
      'VERIFICATION_SERVICE_UNAVAILABLE',
      'Layanan verifikasi penyedia belum dikonfigurasi. Hubungi administrator LOKA.'
    )
  }
}

function storageError(error: { message?: string; statusCode?: string } | null) {
  if (!error) return null
  return {
    code: `STORAGE_${error.statusCode ?? 'ERROR'}`,
    message: error.message,
  }
}

function logDatabaseError(action: string, error: DatabaseErrorLike): void {
  console.error('[provider-verification] Database error', {
    action,
    code: error.code ?? 'unknown',
  })
}

export function mapVerificationDatabaseError(
  action: string,
  error: DatabaseErrorLike
): AppError {
  const code = error.code ?? ''
  const text = `${error.message ?? ''} ${error.details ?? ''}`

  if (code === '23505') {
    return new AppError(
      409,
      'VERIFICATION_ALREADY_PENDING',
      'Kamu masih memiliki pengajuan verifikasi yang sedang ditinjau.'
    )
  }

  if (code === '23514') {
    if (text.includes('VERIFICATION_ALREADY_REVIEWED')) {
      return new AppError(
        409,
        'VERIFICATION_ALREADY_REVIEWED',
        'Pengajuan verifikasi ini sudah diproses dan tidak dapat diubah lagi.'
      )
    }
    if (text.includes('VERIFICATION_REASON_REQUIRED')) {
      return new AppError(
        400,
        'VALIDATION_ERROR',
        'Alasan penolakan minimal 10 karakter.',
        { reason: 'Alasan penolakan minimal 10 karakter.' }
      )
    }
    return new AppError(400, 'VALIDATION_ERROR', 'Data verifikasi tidak valid.')
  }

  if (code === '22P02') {
    return new AppError(
      400,
      'INVALID_VERIFICATION_ID',
      'Format ID pengajuan verifikasi tidak valid.'
    )
  }

  if (code === '42501') {
    return new AppError(
      403,
      'VERIFICATION_FORBIDDEN',
      'Kamu tidak memiliki izin untuk mengakses pengajuan verifikasi ini.'
    )
  }

  if (code === '42P01' || code === 'PGRST205' || code === 'PGRST202') {
    logDatabaseError(action, error)
    return new AppError(
      503,
      'VERIFICATION_TABLE_UNAVAILABLE',
      'Fitur verifikasi penyedia belum tersedia pada database. Hubungi administrator LOKA.'
    )
  }

  logDatabaseError(action, error)
  return new AppError(
    502,
    'VERIFICATION_SERVICE_ERROR',
    'Layanan verifikasi penyedia sedang bermasalah. Silakan coba lagi.'
  )
}

const supabaseVerificationStore: ProviderVerificationStore = {
  async findProviderProfile(providerId, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_profiles')
      .select('business_name')
      .eq('profile_id', providerId)
      .maybeSingle()
    return {
      data: (data as ProfileSnapshotRow | null) ?? null,
      error,
    }
  },

  async findLatestByProvider(providerId, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_verification_requests')
      .select(VERIFICATION_COLUMNS)
      .eq('provider_id', providerId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    return {
      data: (data as ProviderVerificationRow | null) ?? null,
      error,
    }
  },

  async listByProvider(providerId, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_verification_requests')
      .select(VERIFICATION_COLUMNS)
      .eq('provider_id', providerId)
      .order('created_at', { ascending: false })
      .limit(MAX_VERIFICATION_HISTORY)
    return {
      data: (data as ProviderVerificationRow[] | null) ?? null,
      error,
    }
  },

  async findById(id, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_verification_requests')
      .select(VERIFICATION_COLUMNS)
      .eq('id', id)
      .maybeSingle()
    return {
      data: (data as ProviderVerificationRow | null) ?? null,
      error,
    }
  },

  async insert(input, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_verification_requests')
      .insert(input)
      .select(VERIFICATION_COLUMNS)
      .single()
    return {
      data: (data as ProviderVerificationRow | null) ?? null,
      error,
    }
  },

  async updateStatus(id, input, accessToken, expectedStatus) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .from('provider_verification_requests')
      .update(input)
      .eq('id', id)
      .eq('status', expectedStatus)
      .select(VERIFICATION_COLUMNS)
      .maybeSingle()
    return {
      data: (data as ProviderVerificationRow | null) ?? null,
      error,
    }
  },

  async listAdmin(query, accessToken) {
    ensureConfigured()
    const from = (query.page - 1) * query.pageSize
    const to = from + query.pageSize - 1
    let request = createSupabaseClient(accessToken)
      .from('provider_verification_requests')
      .select(VERIFICATION_COLUMNS, { count: 'exact' })

    if (query.status !== 'all') {
      request = request.eq('status', query.status)
    }

    if (query.search) {
      const safe = query.search.replace(/[%(),]/g, ' ').trim()
      if (safe) {
        request = request.or(
          `business_name.ilike.%${safe}%,legal_name.ilike.%${safe}%,provider_full_name.ilike.%${safe}%,provider_email.ilike.%${safe}%`
        )
      }
    }

    const { data, error, count } = await request
      .order('created_at', { ascending: false })
      .range(from, to)

    return {
      data: {
        rows: (data as ProviderVerificationRow[] | null) ?? [],
        total: count ?? 0,
      },
      error,
    }
  },

  async countByStatus(status, accessToken) {
    ensureConfigured()
    const { count, error } = await createSupabaseClient(accessToken)
      .from('provider_verification_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', status)
    return { data: count ?? 0, error }
  },

  async createSignedUploadUrl(path, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .storage.from(PROVIDER_VERIFICATION_BUCKET)
      .createSignedUploadUrl(path)
    return { data: data?.signedUrl ?? null, error: storageError(error) }
  },

  async createSignedUrl(path, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .storage.from(PROVIDER_VERIFICATION_BUCKET)
      .createSignedUrl(path, 60 * 60)
    return { data: data?.signedUrl ?? null, error: storageError(error) }
  },

  async findFile(path, accessToken) {
    ensureConfigured()
    const { data, error } = await createSupabaseClient(accessToken)
      .storage.from(PROVIDER_VERIFICATION_BUCKET)
      .info(path)
    if (error) {
      const status =
        (error as { statusCode?: string; status?: number }).statusCode ??
        String((error as { status?: number }).status ?? '')
      if (status === '404' || status === '400') {
        return { data: null, error: null }
      }
      return { data: null, error: storageError(error) }
    }
    return {
      data: {
        size: typeof data?.size === 'number' ? data.size : null,
        contentType: data?.contentType ?? null,
      },
      error: null,
    }
  },
}

let activeVerificationStore: ProviderVerificationStore =
  supabaseVerificationStore

export function setProviderVerificationStoreForTesting(
  store: ProviderVerificationStore | null
): void {
  activeVerificationStore = store ?? supabaseVerificationStore
}

export function mapVerificationRow(row: ProviderVerificationRow): ProviderVerificationDto {
  return {
    id: row.id,
    providerId: row.provider_id,
    status: row.status,
    providerEmail: row.provider_email,
    providerFullName: row.provider_full_name,
    businessName: row.business_name,
    legalName: row.legal_name,
    idNumber: row.id_number,
    whatsappNumber: row.whatsapp_number,
    address: row.address,
    identityDocumentPath: row.identity_document_path,
    identityDocumentName: row.identity_document_name,
    businessDocumentPath: row.business_document_path,
    businessDocumentName: row.business_document_name,
    notes: row.notes,
    rejectionReason: row.rejection_reason,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    withdrawnAt: row.withdrawn_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    identityDocumentUrl: null,
    businessDocumentUrl: null,
  }
}

export function isVerificationDocumentPathOwnedBy(
  path: string | null,
  providerId: string
): boolean {
  if (!path) return false
  const match = DOCUMENT_PATH_PATTERN.exec(path)
  return Boolean(match && match[1].toLowerCase() === providerId.toLowerCase())
}

function extensionForContentType(contentType: string): 'jpg' | 'png' | 'pdf' | null {
  return EXTENSION_BY_CONTENT_TYPE[contentType] ?? null
}

function mimeMatchesPath(path: string, contentType: string | null): boolean {
  if (!contentType) return true
  const extension = path.split('.').pop()?.toLowerCase() ?? ''
  return CONTENT_TYPE_BY_EXTENSION[extension] === contentType
}

export async function createVerificationUploadUrl(
  providerId: string,
  input: VerificationUploadInput,
  accessToken: string
): Promise<VerificationUploadResult> {
  if (!input.fileName.trim()) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Nama file dokumen wajib diisi.',
      { fileName: 'Nama file dokumen wajib diisi.' }
    )
  }
  if (input.fileName.length > 255) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Nama file dokumen terlalu panjang.',
      { fileName: 'Nama file maksimal 255 karakter.' }
    )
  }

  const extension = extensionForContentType(input.contentType)
  if (!extension) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Format dokumen harus JPG, PNG, atau PDF.',
      { file: 'Gunakan file JPG, PNG, atau PDF.' }
    )
  }

  if (!Number.isFinite(input.size) || input.size <= 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Ukuran dokumen tidak valid.',
      { file: 'Pilih file dokumen yang valid.' }
    )
  }

  if (input.size > MAX_VERIFICATION_FILE_SIZE) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      'Ukuran dokumen maksimal 8 MB.',
      { file: 'Ukuran dokumen maksimal 8 MB.' }
    )
  }

  const storagePath = `${providerId}/${randomUUID()}.${extension}`
  const signed = await activeVerificationStore.createSignedUploadUrl(
    storagePath,
    accessToken
  )
  if (signed.error) {
    console.error('[provider-verification] Upload URL failed', {
      code: signed.error.code ?? 'unknown',
    })
    throw new AppError(
      502,
      'VERIFICATION_UPLOAD_UNAVAILABLE',
      'Dokumen belum dapat diunggah. Silakan coba lagi.'
    )
  }
  if (!signed.data) {
    throw new AppError(
      502,
      'VERIFICATION_UPLOAD_UNAVAILABLE',
      'Dokumen belum dapat diunggah. Silakan coba lagi.'
    )
  }

  return {
    uploadUrl: signed.data,
    storagePath,
    fileName: input.fileName,
    contentType: input.contentType,
    size: input.size,
  }
}

async function assertUploadedDocument(
  path: string,
  providerId: string,
  accessToken: string,
  label: string
): Promise<void> {
  if (!isVerificationDocumentPathOwnedBy(path, providerId)) {
    throw new AppError(
      400,
      'INVALID_DOCUMENT_PATH',
      `Lokasi dokumen ${label} tidak valid. Unggah ulang dokumen tersebut.`,
      { [label]: 'Unggah ulang dokumen.' }
    )
  }

  const file = await activeVerificationStore.findFile(path, accessToken)
  if (file.error) {
    throw new AppError(
      502,
      'VERIFICATION_DOCUMENT_UNAVAILABLE',
      'Dokumen verifikasi tidak dapat diperiksa. Silakan coba lagi.'
    )
  }
  if (!file.data) {
    throw new AppError(
      400,
      'VERIFICATION_DOCUMENT_MISSING',
      `Dokumen ${label} belum selesai diunggah. Silakan unggah ulang.`,
      { [label]: 'Dokumen belum terunggah.' }
    )
  }
  if (file.data.size !== null && file.data.size > MAX_VERIFICATION_FILE_SIZE) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      'Ukuran dokumen maksimal 8 MB.',
      { [label]: 'Ukuran dokumen maksimal 8 MB.' }
    )
  }
  if (file.data.contentType && !(file.data.contentType in EXTENSION_BY_CONTENT_TYPE)) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Format dokumen harus JPG, PNG, atau PDF.',
      { [label]: 'Gunakan file JPG, PNG, atau PDF.' }
    )
  }
  if (!mimeMatchesPath(path, file.data.contentType)) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Isi dokumen tidak sesuai dengan tipe file yang diunggah.',
      { [label]: 'Unggah ulang dokumen yang sesuai.' }
    )
  }
}

async function withDocumentUrls(
  row: ProviderVerificationRow,
  accessToken: string
): Promise<ProviderVerificationDto> {
  const dto = mapVerificationRow(row)
  const [identity, business] = await Promise.all([
    activeVerificationStore.createSignedUrl(
      row.identity_document_path,
      accessToken
    ),
    row.business_document_path
      ? activeVerificationStore.createSignedUrl(
          row.business_document_path,
          accessToken
        )
      : Promise.resolve({ data: null, error: null }),
  ])

  if (identity.error || business.error) {
    throw new AppError(
      502,
      'VERIFICATION_DOCUMENT_UNAVAILABLE',
      'Dokumen verifikasi belum dapat dibuka. Silakan coba lagi.'
    )
  }

  dto.identityDocumentUrl = identity.data
  dto.businessDocumentUrl = business.data
  return dto
}

export interface MyVerificationResult {
  verification: ProviderVerificationDto | null
  history: ProviderVerificationDto[]
}

export async function getMyVerification(
  providerId: string,
  accessToken: string
): Promise<MyVerificationResult> {
  const historyResult = await activeVerificationStore.listByProvider(
    providerId,
    accessToken
  )
  if (historyResult.error) {
    throw mapVerificationDatabaseError('list_mine', historyResult.error)
  }

  const rows = historyResult.data ?? []
  if (rows.length === 0) {
    return { verification: null, history: [] }
  }

  const latest = await withDocumentUrls(rows[0], accessToken)
  return {
    verification: latest,
    history: rows.map((row) => {
      const dto = mapVerificationRow(row)
      dto.identityDocumentUrl = row.id === rows[0].id ? latest.identityDocumentUrl : null
      dto.businessDocumentUrl = row.id === rows[0].id ? latest.businessDocumentUrl : null
      return dto
    }),
  }
}

export async function submitProviderVerification(
  providerId: string,
  providerEmail: string,
  providerFullName: string,
  providerStatus: string | null,
  input: VerificationSubmitInput,
  accessToken: string
): Promise<ProviderVerificationDto> {
  if (providerStatus === 'verified') {
    throw new AppError(
      409,
      'PROVIDER_ALREADY_VERIFIED',
      'Akun penyedia kamu sudah terverifikasi.'
    )
  }

  const latestResult = await activeVerificationStore.findLatestByProvider(
    providerId,
    accessToken
  )
  if (latestResult.error) {
    throw mapVerificationDatabaseError('find_latest', latestResult.error)
  }
  if (latestResult.data?.status === 'pending') {
    throw new AppError(
      409,
      'VERIFICATION_ALREADY_PENDING',
      'Pengajuan verifikasi kamu masih ditinjau oleh admin LOKA.'
    )
  }

  const profileResult = await activeVerificationStore.findProviderProfile(
    providerId,
    accessToken
  )
  if (profileResult.error) {
    throw mapVerificationDatabaseError('find_profile', profileResult.error)
  }
  if (!profileResult.data) {
    throw new AppError(
      409,
      'VERIFICATION_PROFILE_REQUIRED',
      'Lengkapi profil penyedia terlebih dahulu sebelum mengajukan verifikasi.',
      { general: 'Profil penyedia belum dibuat.' }
    )
  }

  await assertUploadedDocument(
    input.identityDocumentPath,
    providerId,
    accessToken,
    'identityDocument'
  )
  if (input.businessDocumentPath) {
    await assertUploadedDocument(
      input.businessDocumentPath,
      providerId,
      accessToken,
      'businessDocument'
    )
  }

  const inserted = await activeVerificationStore.insert(
    {
      provider_id: providerId,
      provider_email: providerEmail,
      provider_full_name: providerFullName,
      status: 'pending',
      business_name: input.businessName,
      legal_name: input.legalName,
      id_number: input.idNumber,
      whatsapp_number: input.whatsappNumber,
      address: input.address,
      identity_document_path: input.identityDocumentPath,
      identity_document_name: input.identityDocumentName,
      business_document_path: input.businessDocumentPath,
      business_document_name: input.businessDocumentName,
      notes: input.notes,
    },
    accessToken
  )
  if (inserted.error) {
    throw mapVerificationDatabaseError('submit', inserted.error)
  }
  if (!inserted.data) {
    throw new AppError(
      502,
      'VERIFICATION_SUBMIT_FAILED',
      'Pengajuan verifikasi gagal disimpan. Silakan coba lagi.'
    )
  }

  return withDocumentUrls(inserted.data, accessToken)
}

export async function withdrawProviderVerification(
  providerId: string,
  accessToken: string
): Promise<ProviderVerificationDto> {
  const latestResult = await activeVerificationStore.findLatestByProvider(
    providerId,
    accessToken
  )
  if (latestResult.error) {
    throw mapVerificationDatabaseError('find_latest_withdraw', latestResult.error)
  }
  if (!latestResult.data) {
    throw new AppError(
      404,
      'VERIFICATION_NOT_FOUND',
      'Pengajuan verifikasi tidak ditemukan.'
    )
  }
  if (latestResult.data.status !== 'pending') {
    throw new AppError(
      409,
      'NO_PENDING_VERIFICATION',
      'Tidak ada pengajuan verifikasi yang sedang menunggu untuk ditarik.'
    )
  }

  const updated = await activeVerificationStore.updateStatus(
    latestResult.data.id,
    {
      status: 'withdrawn',
      rejection_reason: null,
      reviewed_by: null,
      reviewed_at: null,
      withdrawn_at: new Date().toISOString(),
    },
    accessToken,
    'pending'
  )
  if (updated.error) {
    throw mapVerificationDatabaseError('withdraw', updated.error)
  }
  if (!updated.data) {
    throw new AppError(
      409,
      'VERIFICATION_UPDATE_CONFLICT',
      'Pengajuan verifikasi sudah berubah. Muat ulang halaman lalu coba lagi.'
    )
  }

  return mapVerificationRow(updated.data)
}

export async function listAdminVerifications(
  query: VerificationAdminListQuery,
  accessToken: string
): Promise<VerificationAdminListResult> {
  const listResult = await activeVerificationStore.listAdmin(query, accessToken)
  if (listResult.error) {
    throw mapVerificationDatabaseError('list_admin', listResult.error)
  }

  const statuses: VerificationRequestStatus[] = [
    'pending',
    'approved',
    'rejected',
    'withdrawn',
  ]
  const countResults = await Promise.all(
    statuses.map((status) =>
      activeVerificationStore.countByStatus(status, accessToken)
    )
  )
  const counts = {
    pending: 0,
    approved: 0,
    rejected: 0,
    withdrawn: 0,
    all: 0,
  }

  countResults.forEach((result, index) => {
    if (result.error) {
      throw mapVerificationDatabaseError('count_admin', result.error)
    }
    counts[statuses[index]] = result.data
    counts.all += result.data
  })

  const total = listResult.data.total
  return {
    requests: listResult.data.rows.map(mapVerificationRow),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    },
    counts,
  }
}

export async function getAdminVerification(
  id: string,
  accessToken: string
): Promise<ProviderVerificationDto> {
  const result = await activeVerificationStore.findById(id, accessToken)
  if (result.error) {
    throw mapVerificationDatabaseError('find_admin', result.error)
  }
  if (!result.data) {
    throw new AppError(
      404,
      'VERIFICATION_NOT_FOUND',
      'Pengajuan verifikasi tidak ditemukan.'
    )
  }
  return withDocumentUrls(result.data, accessToken)
}

async function reviewVerification(
  id: string,
  adminId: string,
  status: 'approved' | 'rejected',
  rejectionReason: string | null,
  accessToken: string
): Promise<ProviderVerificationDto> {
  const current = await activeVerificationStore.findById(id, accessToken)
  if (current.error) {
    throw mapVerificationDatabaseError('find_review', current.error)
  }
  if (!current.data) {
    throw new AppError(
      404,
      'VERIFICATION_NOT_FOUND',
      'Pengajuan verifikasi tidak ditemukan.'
    )
  }
  if (current.data.status !== 'pending') {
    throw new AppError(
      409,
      'VERIFICATION_ALREADY_REVIEWED',
      'Pengajuan verifikasi ini sudah diproses.'
    )
  }

  const updated = await activeVerificationStore.updateStatus(
    id,
    {
      status,
      rejection_reason: rejectionReason,
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
      withdrawn_at: null,
    },
    accessToken,
    'pending'
  )
  if (updated.error) {
    throw mapVerificationDatabaseError('review', updated.error)
  }
  if (!updated.data) {
    throw new AppError(
      409,
      'VERIFICATION_UPDATE_CONFLICT',
      'Pengajuan verifikasi sudah berubah. Muat ulang antrean lalu coba lagi.'
    )
  }

  return mapVerificationRow(updated.data)
}

export async function approveProviderVerification(
  id: string,
  adminId: string,
  accessToken: string
): Promise<ProviderVerificationDto> {
  return reviewVerification(id, adminId, 'approved', null, accessToken)
}

export async function rejectProviderVerification(
  id: string,
  adminId: string,
  reason: string,
  accessToken: string
): Promise<ProviderVerificationDto> {
  return reviewVerification(id, adminId, 'rejected', reason, accessToken)
}

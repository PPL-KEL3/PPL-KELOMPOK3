import { createSupabaseClient, supabaseConfigured } from '../config/supabase'
import { AppError } from '../lib/errors'
import {
  mapReviewResponseRowToDto,
  validateUuid,
  type DatabaseErrorLike,
  type ReviewResponseDto,
  type ReviewResponseRow,
} from './review.service'

export const MIN_RESPONSE_LENGTH = 5
export const MAX_RESPONSE_LENGTH = 1000

export interface ReviewOwnershipRow {
  id: string
  provider_id: string
}

export interface ReviewResponseMutationInput {
  comment: string
}

export interface ReviewResponseStore {
  findReviewById(reviewId: string, accessToken?: string): Promise<{
    data: ReviewOwnershipRow | null
    error: DatabaseErrorLike | null
  }>

  findResponseByReviewId(reviewId: string, accessToken?: string): Promise<{
    data: ReviewResponseRow | null
    error: DatabaseErrorLike | null
  }>

  insert(
    payload: {
      review_id: string
      provider_id: string
      comment: string
    },
    accessToken?: string
  ): Promise<{ data: ReviewResponseRow | null; error: DatabaseErrorLike | null }>

  update(
    id: string,
    payload: {
      comment: string
      is_edited: boolean
    },
    accessToken?: string
  ): Promise<{ data: ReviewResponseRow | null; error: DatabaseErrorLike | null }>

  delete(id: string, accessToken?: string): Promise<{
    data: ReviewResponseRow | null
    error: DatabaseErrorLike | null
  }>
}

const RESPONSE_SELECT_COLUMNS =
  'id, review_id, provider_id, comment, is_edited, created_at, updated_at'

export function validateReviewResponseInput(
  raw: unknown
): ReviewResponseMutationInput {
  if (typeof raw !== 'object' || raw === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Payload permintaan tidak valid.')
  }

  const body = raw as Record<string, unknown>
  if (typeof body.comment !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Tanggapan ulasan tidak valid.', {
      comment: 'Tanggapan ulasan wajib berupa teks.',
    })
  }

  const trimmed = body.comment.trim()
  if (trimmed.length < MIN_RESPONSE_LENGTH) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Tanggapan ulasan tidak valid.', {
      comment: `Tanggapan ulasan minimal ${MIN_RESPONSE_LENGTH} karakter.`,
    })
  }

  if (trimmed.length > MAX_RESPONSE_LENGTH) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Tanggapan ulasan tidak valid.', {
      comment: `Tanggapan ulasan maksimal ${MAX_RESPONSE_LENGTH} karakter.`,
    })
  }

  return { comment: trimmed }
}

export class SupabaseReviewResponseStore implements ReviewResponseStore {
  async findReviewById(reviewId: string, accessToken?: string) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('reviews')
      .select('id, provider_id')
      .eq('id', reviewId)
      .maybeSingle()
    return { data: (data as unknown as ReviewOwnershipRow) ?? null, error }
  }

  async findResponseByReviewId(reviewId: string, accessToken?: string) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('review_responses')
      .select(RESPONSE_SELECT_COLUMNS)
      .eq('review_id', reviewId)
      .maybeSingle()
    return { data: (data as unknown as ReviewResponseRow) ?? null, error }
  }

  async insert(
    payload: {
      review_id: string
      provider_id: string
      comment: string
    },
    accessToken?: string
  ) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('review_responses')
      .insert(payload)
      .select(RESPONSE_SELECT_COLUMNS)
      .single()
    return { data: (data as unknown as ReviewResponseRow) ?? null, error }
  }

  async update(
    id: string,
    payload: {
      comment: string
      is_edited: boolean
    },
    accessToken?: string
  ) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('review_responses')
      .update(payload)
      .eq('id', id)
      .select(RESPONSE_SELECT_COLUMNS)
      .maybeSingle()
    return { data: (data as unknown as ReviewResponseRow) ?? null, error }
  }

  async delete(id: string, accessToken?: string) {
    if (!supabaseConfigured) return { data: null, error: null }
    const client = createSupabaseClient(accessToken)
    const { data, error } = await client
      .from('review_responses')
      .delete()
      .eq('id', id)
      .select(RESPONSE_SELECT_COLUMNS)
      .maybeSingle()
    return { data: (data as unknown as ReviewResponseRow) ?? null, error }
  }
}

let activeResponseStore: ReviewResponseStore = new SupabaseReviewResponseStore()

export function setReviewResponseStoreForTesting(
  store: ReviewResponseStore
): void {
  activeResponseStore = store
}

export function resetReviewResponseStore(): void {
  activeResponseStore = new SupabaseReviewResponseStore()
}

async function assertReviewOwnedByProvider(
  reviewId: string,
  providerId: string,
  accessToken?: string
): Promise<ReviewOwnershipRow> {
  const { data: review, error } = await activeResponseStore.findReviewById(
    reviewId,
    accessToken
  )

  if (error) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memeriksa ulasan target.')
  }
  if (!review) {
    throw new AppError(404, 'REVIEW_NOT_FOUND', 'Ulasan tidak ditemukan.')
  }
  if (review.provider_id !== providerId) {
    throw new AppError(
      403,
      'REVIEW_RESPONSE_FORBIDDEN',
      'Anda tidak berhak menanggapi ulasan milik layanan penyedia lain.'
    )
  }

  return review
}

async function assertExistingResponseOwnedByProvider(
  reviewId: string,
  providerId: string,
  accessToken?: string
): Promise<ReviewResponseRow> {
  const { data: existing, error } =
    await activeResponseStore.findResponseByReviewId(reviewId, accessToken)

  if (error) {
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal memuat tanggapan ulasan.')
  }
  if (!existing) {
    throw new AppError(
      404,
      'REVIEW_RESPONSE_NOT_FOUND',
      'Tanggapan ulasan belum tersedia.'
    )
  }
  if (existing.provider_id !== providerId) {
    throw new AppError(
      403,
      'REVIEW_RESPONSE_FORBIDDEN',
      'Anda tidak berhak mengelola tanggapan milik penyedia lain.'
    )
  }

  return existing
}

export async function createReviewResponse(
  reviewId: string,
  providerId: string,
  rawInput: unknown,
  accessToken?: string
): Promise<ReviewResponseDto> {
  const validatedReviewId = validateUuid(reviewId, 'reviewId')
  const input = validateReviewResponseInput(rawInput)

  await assertReviewOwnedByProvider(validatedReviewId, providerId, accessToken)

  const { data: existing, error: existingErr } =
    await activeResponseStore.findResponseByReviewId(
      validatedReviewId,
      accessToken
    )
  if (existingErr) {
    throw new AppError(
      500,
      'DATABASE_ERROR',
      'Gagal memeriksa tanggapan ulasan yang ada.'
    )
  }
  if (existing) {
    throw new AppError(
      409,
      'REVIEW_RESPONSE_ALREADY_EXISTS',
      'Ulasan ini sudah memiliki tanggapan. Silakan ubah tanggapan yang ada.'
    )
  }

  const { data: created, error: insertErr } = await activeResponseStore.insert(
    {
      review_id: validatedReviewId,
      provider_id: providerId,
      comment: input.comment,
    },
    accessToken
  )

  if (insertErr || !created) {
    if (insertErr?.code === '23505') {
      throw new AppError(
        409,
        'REVIEW_RESPONSE_ALREADY_EXISTS',
        'Ulasan ini sudah memiliki tanggapan. Silakan ubah tanggapan yang ada.'
      )
    }
    throw new AppError(500, 'DATABASE_ERROR', 'Gagal menyimpan tanggapan ulasan.')
  }

  return mapReviewResponseRowToDto(created)
}

export async function updateReviewResponse(
  reviewId: string,
  providerId: string,
  rawInput: unknown,
  accessToken?: string
): Promise<ReviewResponseDto> {
  const validatedReviewId = validateUuid(reviewId, 'reviewId')
  const input = validateReviewResponseInput(rawInput)

  await assertReviewOwnedByProvider(validatedReviewId, providerId, accessToken)
  const existing = await assertExistingResponseOwnedByProvider(
    validatedReviewId,
    providerId,
    accessToken
  )

  const { data: updated, error: updateErr } = await activeResponseStore.update(
    existing.id,
    {
      comment: input.comment,
      is_edited: true,
    },
    accessToken
  )

  if (updateErr || !updated) {
    throw new AppError(
      500,
      'DATABASE_ERROR',
      'Gagal memperbarui tanggapan ulasan.'
    )
  }

  return mapReviewResponseRowToDto(updated)
}

export async function deleteReviewResponse(
  reviewId: string,
  providerId: string,
  accessToken?: string
): Promise<{ deletedId: string; reviewId: string }> {
  const validatedReviewId = validateUuid(reviewId, 'reviewId')

  await assertReviewOwnedByProvider(validatedReviewId, providerId, accessToken)
  const existing = await assertExistingResponseOwnedByProvider(
    validatedReviewId,
    providerId,
    accessToken
  )

  const { error: deleteErr } = await activeResponseStore.delete(
    existing.id,
    accessToken
  )
  if (deleteErr) {
    throw new AppError(
      500,
      'DATABASE_ERROR',
      'Gagal menghapus tanggapan ulasan.'
    )
  }

  return { deletedId: existing.id, reviewId: validatedReviewId }
}

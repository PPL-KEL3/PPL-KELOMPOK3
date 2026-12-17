import { Router, type Request, type RequestHandler } from 'express'
import { AppError } from '../lib/errors'
import { asyncHandler, sendSuccess } from '../lib/http'
import { asString } from '../lib/validation'
import { requireAuth } from '../middleware/auth.middleware'
import {
  createSavedSearch,
  deleteSavedSearch,
  getSavedSearchById,
  listSavedSearches,
  normalizeSavedSearchName,
  updateSavedSearch,
  type CreateSavedSearchInput,
  type UpdateSavedSearchInput,
} from '../services/saved-search.service'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MIN_NAME_LENGTH = 2
const MAX_NAME_LENGTH = 80
const MAX_TEXT_LENGTH = 100
const MAX_RADIUS_KM = 200

function requestBody(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>
}

export const requireCustomer: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    return next(
      new AppError(
        401,
        'NO_SESSION',
        'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.'
      )
    )
  }

  if (req.auth.profile.role !== 'customer') {
    return next(
      new AppError(
        403,
        'FORBIDDEN',
        'Hanya akun pelanggan yang dapat mengelola pencarian tersimpan.'
      )
    )
  }

  return next()
}

function parseSavedSearchId(rawId: unknown): string {
  const id = asString(rawId).trim()
  if (!id || !UUID_PATTERN.test(id)) {
    throw new AppError(
      400,
      'INVALID_SAVED_SEARCH_ID',
      'Format ID pencarian tersimpan tidak valid.'
    )
  }
  return id
}

function validateSavedSearchName(
  rawName: unknown,
  errors: Record<string, string>
): string {
  const name = normalizeSavedSearchName(asString(rawName))
  if (!name) {
    errors.name = 'Nama pencarian tersimpan wajib diisi.'
  } else if (name.length < MIN_NAME_LENGTH) {
    errors.name = `Nama pencarian minimal ${MIN_NAME_LENGTH} karakter.`
  } else if (name.length > MAX_NAME_LENGTH) {
    errors.name = `Nama pencarian maksimal ${MAX_NAME_LENGTH} karakter.`
  }
  return name
}

function validateRadiusKm(
  rawRadius: unknown,
  errors: Record<string, string>
): number | null {
  if (
    rawRadius === undefined ||
    rawRadius === null ||
    (typeof rawRadius === 'string' && rawRadius.trim() === '')
  ) {
    return null
  }

  const parsed = Number(rawRadius)
  if (
    !Number.isFinite(parsed) ||
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_RADIUS_KM
  ) {
    errors.radiusKm = `Radius harus berupa angka bulat 1 hingga ${MAX_RADIUS_KM} km.`
    return null
  }

  return parsed
}

function validateCategoryId(
  rawCategoryId: unknown,
  errors: Record<string, string>
): string | null {
  const trimmed = asString(rawCategoryId).trim()
  if (!trimmed) return null

  if (!UUID_PATTERN.test(trimmed)) {
    errors.categoryId = 'Format ID kategori layanan tidak valid.'
    return null
  }

  return trimmed
}

function parseCreateSavedSearchPayload(
  body: Record<string, unknown>
): CreateSavedSearchInput {
  const errors: Record<string, string> = {}

  const name = validateSavedSearchName(body.name, errors)
  const keyword = asString(body.keyword).trim()
  const location = asString(body.location).trim()
  const categoryId = validateCategoryId(body.categoryId, errors)
  const radiusKm = validateRadiusKm(body.radiusKm, errors)

  if (keyword.length > MAX_TEXT_LENGTH) {
    errors.keyword = `Kata kunci maksimal ${MAX_TEXT_LENGTH} karakter.`
  }

  if (location.length > MAX_TEXT_LENGTH) {
    errors.location = `Lokasi maksimal ${MAX_TEXT_LENGTH} karakter.`
  }

  if (!keyword && !categoryId && !location && radiusKm === null) {
    errors.criteria =
      'Isi minimal satu kriteria pencarian (kata kunci, kategori, lokasi, atau radius).'
  }

  if (Object.keys(errors).length > 0) {
    const firstMessage =
      errors.name ??
      errors.categoryId ??
      errors.radiusKm ??
      errors.keyword ??
      errors.location ??
      errors.criteria ??
      'Data pencarian tersimpan tidak valid.'
    throw new AppError(400, 'VALIDATION_ERROR', firstMessage, errors)
  }

  return {
    name,
    keyword,
    categoryId,
    location,
    radiusKm,
  }
}

function parseUpdateSavedSearchPayload(
  body: Record<string, unknown>
): UpdateSavedSearchInput {
  const hasName = Object.prototype.hasOwnProperty.call(body, 'name')
  const hasKeyword = Object.prototype.hasOwnProperty.call(body, 'keyword')
  const hasCategoryId = Object.prototype.hasOwnProperty.call(body, 'categoryId')
  const hasLocation = Object.prototype.hasOwnProperty.call(body, 'location')
  const hasRadiusKm = Object.prototype.hasOwnProperty.call(body, 'radiusKm')

  if (
    !hasName &&
    !hasKeyword &&
    !hasCategoryId &&
    !hasLocation &&
    !hasRadiusKm
  ) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Minimal satu data pencarian harus diisi untuk pembaruan.'
    )
  }

  const errors: Record<string, string> = {}
  const payload: UpdateSavedSearchInput = {}

  if (hasName) {
    payload.name = validateSavedSearchName(body.name, errors)
  }

  if (hasKeyword) {
    const keyword = asString(body.keyword).trim()
    if (keyword.length > MAX_TEXT_LENGTH) {
      errors.keyword = `Kata kunci maksimal ${MAX_TEXT_LENGTH} karakter.`
    }
    payload.keyword = keyword
  }

  if (hasCategoryId) {
    payload.categoryId = validateCategoryId(body.categoryId, errors)
  }

  if (hasLocation) {
    const location = asString(body.location).trim()
    if (location.length > MAX_TEXT_LENGTH) {
      errors.location = `Lokasi maksimal ${MAX_TEXT_LENGTH} karakter.`
    }
    payload.location = location
  }

  if (hasRadiusKm) {
    payload.radiusKm = validateRadiusKm(body.radiusKm, errors)
  }

  if (Object.keys(errors).length > 0) {
    const firstMessage =
      errors.name ??
      errors.categoryId ??
      errors.radiusKm ??
      errors.keyword ??
      errors.location ??
      'Data pencarian tersimpan tidak valid.'
    throw new AppError(400, 'VALIDATION_ERROR', firstMessage, errors)
  }

  return payload
}

export function createSavedSearchRouter(
  authMiddleware: RequestHandler = requireAuth
): Router {
  const router = Router()

  router.get(
    '/saved-searches',
    authMiddleware,
    requireCustomer,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const savedSearches = await listSavedSearches(
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, { savedSearches })
    })
  )

  router.get(
    '/saved-searches/:id',
    authMiddleware,
    requireCustomer,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const id = parseSavedSearchId(req.params.id)
      const savedSearch = await getSavedSearchById(
        id,
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, { savedSearch })
    })
  )

  router.post(
    '/saved-searches',
    authMiddleware,
    requireCustomer,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const payload = parseCreateSavedSearchPayload(requestBody(req))
      const savedSearch = await createSavedSearch(
        auth.profile.id,
        payload,
        auth.accessToken
      )
      sendSuccess(
        res,
        {
          savedSearch,
          message: `Pencarian "${savedSearch.name}" berhasil disimpan.`,
        },
        201
      )
    })
  )

  const handleUpdateSavedSearch = () =>
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const id = parseSavedSearchId(req.params.id)
      const payload = parseUpdateSavedSearchPayload(requestBody(req))
      const savedSearch = await updateSavedSearch(
        id,
        auth.profile.id,
        payload,
        auth.accessToken
      )
      sendSuccess(res, {
        savedSearch,
        message: `Pencarian "${savedSearch.name}" berhasil diperbarui.`,
      })
    })

  router.patch(
    '/saved-searches/:id',
    authMiddleware,
    requireCustomer,
    handleUpdateSavedSearch()
  )
  router.put(
    '/saved-searches/:id',
    authMiddleware,
    requireCustomer,
    handleUpdateSavedSearch()
  )

  router.delete(
    '/saved-searches/:id',
    authMiddleware,
    requireCustomer,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const id = parseSavedSearchId(req.params.id)
      const savedSearch = await deleteSavedSearch(
        id,
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, {
        savedSearch,
        deletedId: savedSearch.id,
        message: `Pencarian "${savedSearch.name}" berhasil dihapus.`,
      })
    })
  )

  return router
}

export default createSavedSearchRouter()

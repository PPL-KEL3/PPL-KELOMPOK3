import { Router, type Request, type RequestHandler } from 'express'
import { AppError } from '../lib/errors'
import { asyncHandler, sendSuccess } from '../lib/http'
import { asString } from '../lib/validation'
import { requireAuth } from '../middleware/auth.middleware'
import {
  createPromotion,
  deletePromotion,
  listProviderPromotions,
  listPublicPromotions,
  parsePromotionDate,
  updatePromotion,
  type PromotionChanges,
} from '../services/promotion.service'
import { requireProvider } from './service.routes'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function parseId(raw: unknown, type: 'service' | 'promotion'): string {
  const id = asString(raw).trim()
  if (UUID_PATTERN.test(id)) return id
  if (type === 'service') {
    throw new AppError(400, 'INVALID_SERVICE_ID', 'Format ID jasa tidak valid.')
  }
  throw new AppError(400, 'INVALID_PROMOTION_ID', 'Format ID promosi tidak valid.')
}

function requestBody(req: Request): Record<string, unknown> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) return req.body
  throw new AppError(400, 'VALIDATION_ERROR', 'Data promosi harus berupa objek.')
}

function parseChanges(body: Record<string, unknown>, creating: true): Required<PromotionChanges>
function parseChanges(body: Record<string, unknown>, creating: false): PromotionChanges
function parseChanges(body: Record<string, unknown>, creating: boolean): PromotionChanges {
  const errors: Record<string, string> = {}
  const changes: PromotionChanges = {}
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key)

  if (!creating && has('serviceId')) {
    errors.serviceId = 'Promosi tidak bisa dipindahkan ke jasa lain.'
  }
  if (creating || has('name')) {
    const name = asString(body.name).trim()
    if (!name) errors.name = 'Masukkan nama promosi.'
    else if ([...name].length < 3 || [...name].length > 100) {
      errors.name = 'Nama promosi harus 3–100 karakter.'
    } else changes.name = name
  }
  if (creating || has('description')) {
    if (!has('description') || body.description === null) changes.description = null
    else if (typeof body.description !== 'string') errors.description = 'Deskripsi promosi harus berupa teks.'
    else {
      const description = body.description.trim()
      if ([...description].length > 500) errors.description = 'Deskripsi maksimal 500 karakter.'
      else changes.description = description || null
    }
  }
  if (creating || has('discountType')) {
    if (body.discountType === 'percentage' || body.discountType === 'fixed') {
      changes.discount_type = body.discountType
    } else {
      errors.discountType = 'Pilih tipe diskon persentase atau nominal.'
    }
  }
  if (creating || has('discountValue')) {
    if (typeof body.discountValue === 'number' && Number.isSafeInteger(body.discountValue)) {
      changes.discount_value = body.discountValue
    } else {
      errors.discountValue = 'Nilai diskon harus berupa bilangan bulat.'
    }
  }
  if (creating || has('startDate')) {
    const date = parsePromotionDate(body.startDate)
    if (date) changes.starts_at = date
    else errors.startDate = 'Tanggal mulai harus valid dan berformat YYYY-MM-DD.'
  }
  if (creating || has('endDate')) {
    const date = parsePromotionDate(body.endDate, true)
    if (date) changes.ends_at = date
    else errors.endDate = 'Tanggal akhir harus valid dan berformat YYYY-MM-DD.'
  }
  if (creating || has('isActive')) {
    if (!has('isActive')) changes.is_active = true
    else if (typeof body.isActive === 'boolean') changes.is_active = body.isActive
    else errors.isActive = 'Status promosi harus berupa nilai boolean.'
  }

  const [firstError] = Object.values(errors)
  if (firstError) throw new AppError(400, 'VALIDATION_ERROR', firstError, errors)
  if (Object.keys(changes).length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Minimal satu data promosi harus diisi untuk pembaruan.')
  }
  return changes
}

export function createPromotionRouter(authMiddleware: RequestHandler = requireAuth): Router {
  const router = Router()

  router.get('/services/:serviceId/promotions', asyncHandler(async (req, res) => {
    const serviceId = parseId(req.params.serviceId, 'service')
    sendSuccess(res, { promotions: await listPublicPromotions(serviceId) })
  }))

  router.get('/promotions/mine', authMiddleware, requireProvider, asyncHandler(async (req, res) => {
    const serviceId = parseId(req.query.serviceId, 'service')
    const { profile, accessToken } = req.auth!
    sendSuccess(res, { promotions: await listProviderPromotions(serviceId, profile.id, accessToken) })
  }))

  router.post('/promotions', authMiddleware, requireProvider, asyncHandler(async (req, res) => {
    const body = requestBody(req)
    const serviceId = parseId(body.serviceId, 'service')
    const { profile, accessToken } = req.auth!
    const promotion = await createPromotion(
      { ...parseChanges(body, true), service_id: serviceId }, profile.id, accessToken
    )
    sendSuccess(res, { promotion, message: `Promosi "${promotion.name}" dibuat.` }, 201)
  }))

  router.patch('/promotions/:id', authMiddleware, requireProvider, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id, 'promotion')
    const { profile, accessToken } = req.auth!
    const promotion = await updatePromotion(id, parseChanges(requestBody(req), false), profile.id, accessToken)
    sendSuccess(res, { promotion, message: 'Perubahan promosi disimpan.' })
  }))

  router.delete('/promotions/:id', authMiddleware, requireProvider, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id, 'promotion')
    const { profile, accessToken } = req.auth!
    const promotion = await deletePromotion(id, profile.id, accessToken)
    sendSuccess(res, { promotion, deletedId: promotion.id, message: `Promosi "${promotion.name}" dihapus.` })
  }))

  return router
}

export default createPromotionRouter()

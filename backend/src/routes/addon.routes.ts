import { Router, type Request, type RequestHandler } from 'express'
import { AppError } from '../lib/errors'
import { asyncHandler, sendSuccess } from '../lib/http'
import { asString } from '../lib/validation'
import { requireAuth } from '../middleware/auth.middleware'
import {
  createAddOn,
  deleteAddOn,
  listProviderAddOns,
  listPublicAddOns,
  updateAddOn,
  type CreateAddOnInput,
  type UpdateAddOnInput,
} from '../services/addon.service'
import { requireProvider } from './service.routes'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const NAME_MIN = 3
const NAME_MAX = 100
const DESCRIPTION_MAX = 500
const PRICE_MIN = 1000
const PRICE_MAX = 100000000

type Errors = Record<string, string>

function requestBody(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>
}

function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key)
}

function parseUuid(raw: unknown, code: string, message: string): string {
  const id = asString(raw).trim()
  if (!id || !UUID_PATTERN.test(id)) throw new AppError(400, code, message)
  return id
}

const parseServiceId = (raw: unknown) =>
  parseUuid(raw, 'INVALID_SERVICE_ID', 'Format ID jasa tidak valid.')

const parseAddOnId = (raw: unknown) =>
  parseUuid(raw, 'INVALID_ADDON_ID', 'Format ID layanan tambahan tidak valid.')

function validateName(raw: unknown, errors: Errors): string {
  const name = asString(raw).trim().replace(/\s+/g, ' ')
  if (!name || name.length < NAME_MIN) {
    errors.name = `Nama layanan tambahan wajib diisi (minimal ${NAME_MIN} karakter).`
  } else if (name.length > NAME_MAX) {
    errors.name = `Nama layanan tambahan maksimal ${NAME_MAX} karakter.`
  }
  return name
}

function validateDescription(raw: unknown, errors: Errors): string | null {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'string') {
    errors.description = 'Deskripsi layanan tambahan harus berupa teks.'
    return null
  }
  const description = raw.trim()
  if (description.length > DESCRIPTION_MAX) {
    errors.description = `Deskripsi layanan tambahan maksimal ${DESCRIPTION_MAX} karakter.`
  }
  return description || null
}

function validatePrice(raw: unknown, errors: Errors): number {
  if (
    raw === undefined ||
    raw === null ||
    (typeof raw === 'string' && !raw.trim())
  ) {
    errors.price = 'Harga layanan tambahan wajib diisi.'
    return 0
  }

  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  const validStringPrice =
    typeof raw === 'string' &&
    (/^-?\d+$/.test(trimmed) || /^-?\d{1,3}(?:\.\d{3})+$/.test(trimmed))

  const price =
    typeof raw === 'number'
      ? raw
      : validStringPrice
        ? Number(trimmed.replace(/\./g, ''))
        : Number.NaN

  if (!Number.isInteger(price) || !Number.isSafeInteger(price)) {
    errors.price = 'Harga harus berupa bilangan bulat Rupiah.'
  } else if (price < PRICE_MIN) {
    errors.price =
      'Harga layanan tambahan minimal Rp 1.000 (tidak boleh Rp 0).'
  } else if (price > PRICE_MAX) {
    errors.price =
      'Harga maksimal Rp 100.000.000 dan harus bilangan bulat Rupiah.'
  }
  return price
}

function validateIsActive(raw: unknown, errors: Errors): boolean {
  if (typeof raw !== 'boolean') {
    errors.isActive = 'Status layanan tambahan harus berupa nilai boolean.'
    return true
  }
  return raw
}

function throwIfInvalid(errors: Errors): void {
  const keys = Object.keys(errors)
  if (keys.length === 0) return
  const first =
    errors.serviceId ??
    errors.name ??
    errors.price ??
    errors.description ??
    errors[keys[0]]
  throw new AppError(400, 'VALIDATION_ERROR', first, errors)
}

function parseCreatePayload(body: Record<string, unknown>): CreateAddOnInput {
  const errors: Errors = {}
  const serviceId = asString(body.serviceId).trim()
  if (!serviceId) errors.serviceId = 'Jasa wajib dipilih.'
  else if (!UUID_PATTERN.test(serviceId)) {
    errors.serviceId = 'Format ID jasa tidak valid.'
  }

  const payload: CreateAddOnInput = {
    serviceId,
    name: validateName(body.name, errors),
    description: validateDescription(body.description, errors),
    price: validatePrice(body.price, errors),
    isActive: has(body, 'isActive')
      ? validateIsActive(body.isActive, errors)
      : true,
  }
  throwIfInvalid(errors)
  return payload
}

function parseUpdatePayload(body: Record<string, unknown>): UpdateAddOnInput {
  const errors: Errors = {}
  const payload: UpdateAddOnInput = {}

  if (has(body, 'serviceId')) {
    errors.serviceId = 'Layanan tambahan tidak bisa dipindahkan ke jasa lain.'
  }
  if (has(body, 'name')) payload.name = validateName(body.name, errors)
  if (has(body, 'description')) {
    payload.description = validateDescription(body.description, errors)
  }
  if (has(body, 'price')) payload.price = validatePrice(body.price, errors)
  if (has(body, 'isActive')) {
    payload.isActive = validateIsActive(body.isActive, errors)
  }

  if (Object.keys(payload).length === 0 && Object.keys(errors).length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Minimal satu data layanan tambahan harus diisi untuk pembaruan.'
    )
  }
  throwIfInvalid(errors)
  return payload
}

export function createAddOnRouter(
  authMiddleware: RequestHandler = requireAuth
): Router {
  const router = Router()

  router.get(
    '/services/:serviceId/add-ons',
    asyncHandler(async (req, res) => {
      const serviceId = parseServiceId(req.params.serviceId)
      const addOns = await listPublicAddOns(serviceId)
      sendSuccess(res, { addOns })
    })
  )

  router.get(
    '/add-ons/mine',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req, res) => {
      const serviceId = parseServiceId(req.query.serviceId)
      const addOns = await listProviderAddOns(
        serviceId,
        req.auth!.profile.id,
        req.auth!.accessToken
      )
      sendSuccess(res, { addOns })
    })
  )

  router.post(
    '/add-ons',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req, res) => {
      const payload = parseCreatePayload(requestBody(req))
      const addOn = await createAddOn(
        payload,
        req.auth!.profile.id,
        req.auth!.accessToken
      )
      sendSuccess(
        res,
        {
          addOn,
          message: `Layanan tambahan "${addOn.name}" ditambahkan.`,
        },
        201
      )
    })
  )

  router.patch(
    '/add-ons/:id',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req, res) => {
      const id = parseAddOnId(req.params.id)
      const payload = parseUpdatePayload(requestBody(req))
      const addOn = await updateAddOn(
        id,
        payload,
        req.auth!.profile.id,
        req.auth!.accessToken
      )
      sendSuccess(res, {
        addOn,
        message: 'Perubahan layanan tambahan disimpan.',
      })
    })
  )

  router.delete(
    '/add-ons/:id',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req, res) => {
      const id = parseAddOnId(req.params.id)
      const addOn = await deleteAddOn(
        id,
        req.auth!.profile.id,
        req.auth!.accessToken
      )
      sendSuccess(res, {
        addOn,
        deletedId: addOn.id,
        message: `Layanan tambahan "${addOn.name}" dihapus.`,
      })
    })
  )

  return router
}

export default createAddOnRouter()

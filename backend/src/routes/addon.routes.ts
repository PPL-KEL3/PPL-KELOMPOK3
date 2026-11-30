import { Router, type Request, type RequestHandler } from 'express'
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

function requestBody(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>
}

function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key)
}

function parseCreatePayload(body: Record<string, unknown>): CreateAddOnInput {
  const descriptionRaw =
    typeof body.description === 'string' ? body.description.trim() : ''

  return {
    serviceId: asString(body.serviceId).trim(),
    name: asString(body.name).trim().replace(/\s+/g, ' '),
    description: descriptionRaw || null,
    price: Number(body.price),
    isActive: has(body, 'isActive') ? Boolean(body.isActive) : true,
  }
}

function parseUpdatePayload(body: Record<string, unknown>): UpdateAddOnInput {
  const payload: UpdateAddOnInput = {}

  if (has(body, 'name')) {
    payload.name = asString(body.name).trim().replace(/\s+/g, ' ')
  }
  if (has(body, 'description')) {
    const raw =
      typeof body.description === 'string' ? body.description.trim() : ''
    payload.description = raw || null
  }
  if (has(body, 'price')) {
    payload.price = Number(body.price)
  }
  if (has(body, 'isActive')) {
    payload.isActive = Boolean(body.isActive)
  }

  return payload
}

export function createAddOnRouter(
  authMiddleware: RequestHandler = requireAuth
): Router {
  const router = Router()

  router.get(
    '/services/:serviceId/add-ons',
    asyncHandler(async (req, res) => {
      const serviceId = asString(req.params.serviceId).trim()
      const addOns = await listPublicAddOns(serviceId)
      sendSuccess(res, { addOns })
    })
  )

  router.get(
    '/add-ons/mine',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req, res) => {
      const serviceId = asString(req.query.serviceId).trim()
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
      const id = asString(req.params.id).trim()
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
      const id = asString(req.params.id).trim()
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

import { Router, type RequestHandler } from 'express'
import { asyncHandler, sendSuccess } from '../lib/http'
import { requireAuth } from '../middleware/auth.middleware'
import { requireCustomer } from './booking.routes'
import { createOpenRequestService } from '../services/open-request.service'
import {
  parseCancelOpenRequest, parseCreateOpenRequest, parseOpenRequestId, parseUpdateOpenRequest,
} from '../services/open-request-validation'

export function createOpenRequestRouter(
  authMiddleware: RequestHandler = requireAuth,
  service = createOpenRequestService(),
): Router {
  const router = Router()
  router.use('/open-requests', authMiddleware, requireCustomer)
  router.post('/open-requests', asyncHandler(async (req, res) => {
    const request = await service.create(parseCreateOpenRequest(req.body), req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { request }, 201)
  }))
  router.get('/open-requests', asyncHandler(async (req, res) => {
    const requests = await service.list(req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { requests })
  }))
  router.get('/open-requests/:id', asyncHandler(async (req, res) => {
    const request = await service.get(parseOpenRequestId(req.params.id), req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { request })
  }))
  router.patch('/open-requests/:id', asyncHandler(async (req, res) => {
    const { changes, version } = parseUpdateOpenRequest(req.body)
    const request = await service.update(parseOpenRequestId(req.params.id), changes, req.auth!.profile.id, req.auth!.accessToken, version)
    sendSuccess(res, { request })
  }))
  router.post('/open-requests/:id/cancel', asyncHandler(async (req, res) => {
    const version = parseCancelOpenRequest(req.body)
    const request = await service.cancel(parseOpenRequestId(req.params.id), req.auth!.profile.id, req.auth!.accessToken, version)
    sendSuccess(res, { request })
  }))
  return router
}

export default createOpenRequestRouter()

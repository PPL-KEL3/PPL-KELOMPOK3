import { Router, type RequestHandler } from 'express'
import { asyncHandler, sendSuccess } from '../lib/http'
import { requireAuth } from '../middleware/auth.middleware'
import { requireCustomer } from './booking.routes'
import { createRecurringPlanService } from '../services/recurring-plan.service'
import { parseCancelPlan, parseCreatePlan, parsePlanId, parseUpdatePlan } from '../services/recurring-plan-validation'

export function createRecurringPlanRouter(
  authMiddleware: RequestHandler = requireAuth,
  service = createRecurringPlanService(),
): Router {
  const router = Router()
  router.use('/recurring-plans', authMiddleware, requireCustomer)

  router.post('/recurring-plans', asyncHandler(async (req, res) => {
    const plan = await service.create(parseCreatePlan(req.body), req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { plan }, 201)
  }))
  router.get('/recurring-plans', asyncHandler(async (req, res) => {
    const plans = await service.list(req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { plans })
  }))
  router.get('/recurring-plans/:id', asyncHandler(async (req, res) => {
    const plan = await service.get(parsePlanId(req.params.id), req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { plan })
  }))
  router.patch('/recurring-plans/:id', asyncHandler(async (req, res) => {
    const plan = await service.update(parsePlanId(req.params.id), parseUpdatePlan(req.body), req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { plan })
  }))
  router.post('/recurring-plans/:id/cancel', asyncHandler(async (req, res) => {
    parseCancelPlan(req.body)
    const plan = await service.cancel(parsePlanId(req.params.id), req.auth!.profile.id, req.auth!.accessToken)
    sendSuccess(res, { plan })
  }))
  return router
}

export default createRecurringPlanRouter()

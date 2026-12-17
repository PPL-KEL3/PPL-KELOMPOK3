import { Router, type Request, type RequestHandler } from 'express'
import { asyncHandler, sendSuccess } from '../lib/http'
import { requireAuth } from '../middleware/auth.middleware'
import { requireCustomer } from './booking.routes'
import { requireProvider } from './service.routes'
import {
  acceptOfferByCustomer,
  createOffer,
  listOffersForCustomerRequest,
  listOpenRequestsForProvider,
  listProviderOffers,
  updateOffer,
  withdrawOffer,
} from '../services/open-request-offer.service'

export function createOpenRequestOfferRouter(
  authMiddleware: RequestHandler = requireAuth
): Router {
  const router = Router()

  router.get(
    '/provider/open-requests',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const requests = await listOpenRequestsForProvider(
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, { requests })
    })
  )

  router.get(
    '/provider/offers',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const offers = await listProviderOffers(auth.profile.id, auth.accessToken)
      sendSuccess(res, { offers })
    })
  )

  router.post(
    '/open-requests/:requestId/offers',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req: Request, res) => {
      const auth = req.auth!
      const offer = await createOffer(
        req.params.requestId as string,
        auth.profile.id,
        req.body,
        auth.accessToken
      )
      sendSuccess(
        res,
        {
          offer,
          message: 'Penawaran Anda berhasil dikirim ke pelanggan.',
        },
        201
      )
    })
  )

  router.patch(
    '/offers/:id',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req: Request, res) => {
      const auth = req.auth!
      const offer = await updateOffer(
        req.params.id as string,
        auth.profile.id,
        req.body,
        auth.accessToken
      )
      sendSuccess(res, {
        offer,
        message: 'Penawaran berhasil diperbarui.',
      })
    })
  )

  router.post(
    '/offers/:id/withdraw',
    authMiddleware,
    requireProvider,
    asyncHandler(async (req: Request, res) => {
      const auth = req.auth!
      const offer = await withdrawOffer(
        req.params.id as string,
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, {
        offer,
        message: 'Penawaran berhasil ditarik.',
      })
    })
  )

  router.get(
    '/open-requests/:requestId/offers',
    authMiddleware,
    requireCustomer,
    asyncHandler(async (req: Request, res) => {
      const auth = req.auth!
      const offers = await listOffersForCustomerRequest(
        req.params.requestId as string,
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, { offers })
    })
  )

  router.post(
    '/offers/:id/accept',
    authMiddleware,
    requireCustomer,
    asyncHandler(async (req: Request, res) => {
      const auth = req.auth!
      const offer = await acceptOfferByCustomer(
        req.params.id as string,
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, {
        offer,
        message: 'Penawaran berhasil dipilih.',
      })
    })
  )

  return router
}

export default createOpenRequestOfferRouter()

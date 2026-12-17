
import {
  Router,
  type Request,
  type RequestHandler,
} from 'express'

import { AppError } from '../lib/errors'
import { asyncHandler, sendSuccess } from '../lib/http'
import { asString } from '../lib/validation'
import { requireAuth } from '../middleware/auth.middleware'

import {
  listCustomerTransactionHistory,
  listProviderTransactionHistory,
  listAdminPayments,
  getProviderEarningsSummary,
  listProviderEarnings,
} from '../services/payment.service'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const PAYMENT_STATUSES = [
  'all',
  'paid',
  'unpaid',
] as const

type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

function requireRole(role: string): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(
        new AppError(
          401,
          'NO_SESSION',
          'Silakan login terlebih dahulu.',
        ),
      )
    }

    if (req.auth.profile.role !== role) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          'Kamu tidak memiliki akses ke fitur ini.',
        ),
      )
    }

    return next()
  }
}

function isValidDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false

  const date = new Date(`${value}T00:00:00.000Z`)

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  )
}

function getFilters(req: Request) {
  const rawStatus = asString(req.query.status).trim()
  const startDate = asString(req.query.startDate).trim()
  const endDate = asString(req.query.endDate).trim()

  const rawLimit = req.query.limit === undefined
    ? 50
    : Number(req.query.limit)

  if (
    rawStatus &&
    !PAYMENT_STATUSES.includes(rawStatus as PaymentStatus)
  ) {
    throw new AppError(
      400,
      'INVALID_STATUS_FILTER',
      'Filter status tidak valid.',
    )
  }

  if (startDate && !isValidDate(startDate)) {
    throw new AppError(
      400,
      'INVALID_START_DATE',
      'Format tanggal awal tidak valid.',
    )
  }

  if (endDate && !isValidDate(endDate)) {
    throw new AppError(
      400,
      'INVALID_END_DATE',
      'Format tanggal akhir tidak valid.',
    )
  }

  if (startDate && endDate && startDate > endDate) {
    throw new AppError(
      400,
      'INVALID_DATE_RANGE',
      'Tanggal awal tidak boleh melewati tanggal akhir.',
    )
  }

  if (
    !Number.isInteger(rawLimit) ||
    rawLimit < 1
  ) {
    throw new AppError(
      400,
      'INVALID_LIMIT',
      'Limit harus berupa bilangan bulat antara 1 sampai 100.',
    )
  }

  return {
    status: (rawStatus || 'all') as PaymentStatus,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    limit: Math.min(rawLimit, 100),
  }
}

export function createPaymentRouter(
  authMiddleware: RequestHandler = requireAuth,
): Router {
  const router = Router()

  // ==========================================
  // CUSTOMER TRANSACTION HISTORY
  // ==========================================

  router.get(
    '/payments/history/customer',
    authMiddleware,
    requireRole('customer'),
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const filters = getFilters(req)

      const transactions =
        await listCustomerTransactionHistory(
          auth.profile.id,
          auth.accessToken,
          filters,
        )

      sendSuccess(res, {
        transactions,
        total: transactions.length,
      })
    }),
  )

  // ==========================================
  // PROVIDER TRANSACTION HISTORY
  // ==========================================

  router.get(
    '/payments/history/provider',
    authMiddleware,
    requireRole('provider'),
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const filters = getFilters(req)

      const transactions =
        await listProviderTransactionHistory(
          auth.profile.id,
          auth.accessToken,
          filters,
        )

      sendSuccess(res, {
        transactions,
        total: transactions.length,
      })
    }),
  )

  // ==========================================
  // ADMIN PAYMENT HISTORY
  // ==========================================

  router.get(
    '/payments/history/admin',
    authMiddleware,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const auth = req.auth!

      const payments = await listAdminPayments(
        auth.accessToken,
      )

      sendSuccess(res, {
        payments,
        total: payments.length,
      })
    }),
  )

  // ==========================================
  // PROVIDER EARNINGS SUMMARY
  // ==========================================

  router.get(
    '/providers/me/earnings',
    authMiddleware,
    requireRole('provider'),
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const filters = getFilters(req)

      const summary = await getProviderEarningsSummary(
        auth.profile.id,
        auth.accessToken,
        {
          startDate: filters.startDate,
          endDate: filters.endDate,
        },
      )

      sendSuccess(res, {
        earnings: summary,
      })
    }),
  )

  // ==========================================
  // PROVIDER EARNINGS HISTORY
  // ==========================================

  router.get(
    '/providers/me/earnings/history',
    authMiddleware,
    requireRole('provider'),
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const filters = getFilters(req)

      const earnings = await listProviderEarnings(
        auth.profile.id,
        auth.accessToken,
        filters,
      )

      sendSuccess(res, {
        earnings,
        total: earnings.length,
      })
    }),
  )

  return router
}

export default createPaymentRouter()


import 'dotenv/config'
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import cors from 'cors'

import healthRoutes from './routes/health.routes'
import authRoutes from './routes/auth.routes'
import providerVerificationRoutes from './routes/provider-verification.routes'
import categoryRoutes from './routes/category.routes'
import serviceRoutes from './routes/service.routes'
import providerProfileRoutes from './routes/provider-profile.routes'
import providerAvailabilityRoutes from './routes/provider-availability.routes'
import packageRoutes from './routes/package.routes'
import addonRoutes from './routes/addon.routes'
import promotionRoutes from './routes/promotion.routes'
import portfolioRoutes from './routes/portfolio.routes'
import bookingRoutes from './routes/booking.routes'
import paymentVerificationRoutes from './routes/payment-verification.routes'
import paymentRoutes from './routes/payment.routes'
import favoriteRoutes from './routes/favorite.routes'
import reviewRoutes from './routes/review.routes'
import { AppError } from './lib/errors'
import { sendError } from './lib/http'

const app = express()

const frontendOrigin =
  process.env.FRONTEND_URL?.trim() || 'http://localhost:3000'

app.use(
  cors({
    origin: frontendOrigin,
    credentials: true,
  }),
)

app.use(express.json({ limit: '16kb' }))

// =====================================================
// API ROUTES
// =====================================================

app.use('/api', healthRoutes)
app.use('/api', authRoutes)
app.use('/api', providerVerificationRoutes)
app.use('/api', categoryRoutes)
app.use('/api', serviceRoutes)
app.use('/api', providerProfileRoutes)
app.use('/api', providerAvailabilityRoutes)
app.use('/api', packageRoutes)
app.use('/api', addonRoutes)
app.use('/api', promotionRoutes)
app.use('/api', portfolioRoutes)
app.use('/api', bookingRoutes)
app.use('/api', paymentVerificationRoutes)

// PBI-23: Transaction & Payment History
// PBI-24: Provider Earnings
app.use('/api', paymentRoutes)

app.use('/api', favoriteRoutes)
app.use('/api', reviewRoutes)

// =====================================================
// 404 HANDLER
// =====================================================

app.use('/api', (_req: Request, res: Response) => {
  sendError(
    res,
    404,
    'NOT_FOUND',
    'Endpoint tidak ditemukan.',
  )
})

// =====================================================
// GLOBAL ERROR HANDLER
// =====================================================

app.use(
  (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    if (res.headersSent) return

    if (err instanceof AppError) {
      sendError(
        res,
        err.status,
        err.code,
        err.message,
        err.fields,
      )
      return
    }

    if (
      typeof err === 'object' &&
      err !== null &&
      (err as { type?: string }).type === 'entity.parse.failed'
    ) {
      sendError(
        res,
        400,
        'INVALID_JSON',
        'Format permintaan tidak valid.',
      )
      return
    }

    console.error(
      '[api] Unhandled error',
      err instanceof Error
        ? {
            name: err.name,
            message: err.message,
          }
        : {
            name: 'unknown',
          },
    )

    sendError(
      res,
      500,
      'INTERNAL_ERROR',
      'Terjadi kesalahan pada server. Silakan coba lagi.',
    )
  },
)

export default app

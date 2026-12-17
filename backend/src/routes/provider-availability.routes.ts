import { Router, type Request, type RequestHandler } from 'express'
import { AppError } from '../lib/errors'
import { asyncHandler, sendSuccess } from '../lib/http'
import { asString } from '../lib/validation'
import { requireAuth } from '../middleware/auth.middleware'
import {
  normalizeOperatingHours,
  validateOperatingHours,
  type OperatingHours,
} from '../services/provider-profile.service'
import {
  assertAvailabilityRange,
  createTimeOff,
  getMyAvailability,
  getPublicAvailability,
  isValidCalendarDate,
  isValidTime,
  removeTimeOff,
  todayUtc,
  updateMyOperatingHours,
  updateSlotAvailability,
  addDays,
} from '../services/provider-availability.service'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function body(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>
}

function parseProviderId(raw: unknown): string {
  const id = asString(raw).trim()
  if (!id || !UUID_PATTERN.test(id)) {
    throw new AppError(
      400,
      'INVALID_PROVIDER_ID',
      'Format ID penyedia tidak valid.'
    )
  }
  return id
}

function parseDate(raw: unknown, field: string): string {
  const value = asString(raw).trim()
  if (!value) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} wajib diisi.`, {
      [field]: `${field} wajib diisi.`,
    })
  }
  if (!isValidCalendarDate(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} tidak valid.`, {
      [field]: 'Gunakan format YYYY-MM-DD.',
    })
  }
  return value
}

function parseTime(raw: unknown, field: string): string {
  const value = asString(raw).trim()
  if (!isValidTime(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', `${field} tidak valid.`, {
      [field]: 'Gunakan format HH:mm.',
    })
  }
  return value
}

function parseRangeQuery(req: Request): { from: string; to: string } {
  const today = todayUtc()
  const from = asString(req.query.from).trim() || today
  const to = asString(req.query.to).trim() || addDays(today, 30)
  assertAvailabilityRange(from, to)
  return { from, to }
}

const requireProviderRole: RequestHandler = (req, _res, next) => {
  if (!req.auth) {
    return next(
      new AppError(
        401,
        'NO_SESSION',
        'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.'
      )
    )
  }
  if (req.auth.profile.role !== 'provider') {
    return next(
      new AppError(
        403,
        'FORBIDDEN',
        'Hanya akun penyedia jasa yang dapat mengelola jadwal penyedia.'
      )
    )
  }
  return next()
}

export function createProviderAvailabilityRouter(
  authMiddleware: RequestHandler = requireAuth
): Router {
  const router = Router()

  router.get(
    '/providers/me/availability',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const { from, to } = parseRangeQuery(req)
      const availability = await getMyAvailability(
        req.auth!.profile.id,
        from,
        to,
        req.auth!.accessToken
      )
      sendSuccess(res, { availability })
    })
  )

  router.patch(
    '/providers/me/availability/schedule',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const payload = body(req)
      const operatingHoursError = validateOperatingHours(payload.operatingHours)
      if (operatingHoursError) {
        throw new AppError(400, 'VALIDATION_ERROR', operatingHoursError, {
          operatingHours: operatingHoursError,
        })
      }

      const operatingHours = normalizeOperatingHours(
        payload.operatingHours
      ) as OperatingHours
      const updated = await updateMyOperatingHours(
        req.auth!.profile.id,
        operatingHours,
        req.auth!.accessToken
      )

      sendSuccess(res, {
        operatingHours: updated,
        message: 'Jadwal mingguan berhasil diperbarui.',
      })
    })
  )

  router.post(
    '/providers/me/availability/time-off',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const payload = body(req)
      const startDate = parseDate(payload.startDate, 'startDate')
      const endDate = parseDate(payload.endDate ?? payload.startDate, 'endDate')
      const rawReason = asString(payload.reason).trim()

      if (rawReason.length > 200) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Alasan waktu libur maksimal 200 karakter.',
          { reason: 'Maksimal 200 karakter.' }
        )
      }

      const timeOff = await createTimeOff(
        req.auth!.profile.id,
        {
          startDate,
          endDate,
          reason: rawReason || null,
        },
        req.auth!.accessToken
      )

      sendSuccess(
        res,
        {
          timeOff,
          message:
            startDate === endDate
              ? 'Waktu libur berhasil ditambahkan.'
              : `Waktu libur ${startDate} sampai ${endDate} berhasil ditambahkan.`,
        },
        201
      )
    })
  )

  router.delete(
    '/providers/me/availability/time-off/:date',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const workDate = parseDate(req.params.date, 'date')
      await removeTimeOff(
        req.auth!.profile.id,
        workDate,
        req.auth!.accessToken
      )
      sendSuccess(res, {
        date: workDate,
        message: 'Waktu libur berhasil dibuka kembali.',
      })
    })
  )

  router.patch(
    '/providers/me/availability/slots',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const payload = body(req)
      if (typeof payload.isAvailable !== 'boolean') {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Status ketersediaan slot harus berupa boolean.',
          { isAvailable: 'Status slot tidak valid.' }
        )
      }

      const result = await updateSlotAvailability(
        req.auth!.profile.id,
        {
          workDate: parseDate(payload.date, 'date'),
          startTime: parseTime(payload.startTime, 'startTime'),
          endTime: parseTime(payload.endTime, 'endTime'),
          isAvailable: payload.isAvailable,
        },
        req.auth!.accessToken
      )

      sendSuccess(res, {
        slot: result,
        message: result.isAvailable
          ? 'Slot berhasil dibuka kembali.'
          : 'Slot berhasil ditutup.',
      })
    })
  )

  router.get(
    '/providers/:id/availability',
    asyncHandler(async (req, res) => {
      const providerId = parseProviderId(req.params.id)
      const { from, to } = parseRangeQuery(req)
      const availability = await getPublicAvailability(providerId, from, to)
      sendSuccess(res, { availability })
    })
  )

  return router
}

export default createProviderAvailabilityRouter()

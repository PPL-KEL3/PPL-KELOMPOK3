import { Router, type Request, type RequestHandler } from 'express'
import { AppError } from '../lib/errors'
import { asyncHandler, sendSuccess } from '../lib/http'
import { asString } from '../lib/validation'
import { requireAuth } from '../middleware/auth.middleware'
import {
  isValidWhatsAppNumber,
  normalizeWhatsAppNumber,
} from '../services/provider-profile.service'
import {
  approveProviderVerification,
  createVerificationUploadUrl,
  getAdminVerification,
  getMyVerification,
  listAdminVerifications,
  rejectProviderVerification,
  submitProviderVerification,
  withdrawProviderVerification,
  MAX_VERIFICATION_PAGE_SIZE,
  type VerificationAdminListQuery,
  type VerificationListStatus,
  type VerificationSubmitInput,
} from '../services/provider-verification.service'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const LIST_STATUSES: readonly VerificationListStatus[] = [
  'pending',
  'approved',
  'rejected',
  'withdrawn',
  'all',
]

function requestBody(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>
}

function normalization(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function requireRole(role: 'provider' | 'admin'): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(
        new AppError(
          401,
          'NO_SESSION',
          'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.'
        )
      )
    }
    if (req.auth.profile.role !== role) {
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          role === 'admin'
            ? 'Hanya administrator LOKA yang dapat mengelola verifikasi penyedia.'
            : 'Hanya akun penyedia jasa yang dapat mengajukan verifikasi.'
        )
      )
    }
    return next()
  }
}

const requireProviderRole = requireRole('provider')
const requireAdminRole = requireRole('admin')

function validationError(fields: Record<string, string>): AppError {
  return new AppError(
    400,
    'VALIDATION_ERROR',
    Object.values(fields)[0] ?? 'Periksa kembali data verifikasi.',
    fields
  )
}

function parseVerificationId(raw: unknown): string {
  const id = asString(raw).trim()
  if (!UUID_PATTERN.test(id)) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_ID',
      'Format ID pengajuan verifikasi tidak valid.'
    )
  }
  return id
}

function validateText(
  raw: unknown,
  field: string,
  label: string,
  min: number,
  max: number,
  errors: Record<string, string>
): string {
  const value = normalization(asString(raw))
  if (!value) {
    errors[field] = `${label} wajib diisi.`
  } else if (value.length < min) {
    errors[field] = `${label} minimal ${min} karakter.`
  } else if (value.length > max) {
    errors[field] = `${label} maksimal ${max} karakter.`
  }
  return value
}

function validateDocumentPath(
  raw: unknown,
  field: string,
  label: string,
  required: boolean,
  errors: Record<string, string>
): string | null {
  const value = asString(raw).trim()
  if (!value) {
    if (required) errors[field] = `${label} wajib diunggah.`
    return null
  }
  if (value.length > 500) {
    errors[field] = `Lokasi ${label.toLowerCase()} tidak valid.`
    return null
  }
  return value
}

function parseSubmitPayload(body: Record<string, unknown>): VerificationSubmitInput {
  const errors: Record<string, string> = {}
  const businessName = validateText(
    body.businessName,
    'businessName',
    'Nama usaha',
    2,
    80,
    errors
  )
  const legalName = validateText(
    body.legalName,
    'legalName',
    'Nama sesuai identitas',
    3,
    100,
    errors
  )
  const address = validateText(
    body.address,
    'address',
    'Alamat lengkap',
    5,
    255,
    errors
  )

  const rawIdNumber = asString(body.idNumber).replace(/\s+/g, '')
  if (!/^[0-9]{16}$/.test(rawIdNumber)) {
    errors.idNumber = 'NIK harus terdiri dari 16 digit angka.'
  }

  const rawWhatsApp = asString(body.whatsappNumber).trim()
  const whatsappNumber = normalizeWhatsAppNumber(rawWhatsApp)
  if (!rawWhatsApp) {
    errors.whatsappNumber = 'Nomor WhatsApp wajib diisi.'
  } else if (!isValidWhatsAppNumber(whatsappNumber)) {
    errors.whatsappNumber =
      'Masukkan nomor WhatsApp Indonesia yang valid, contoh 081234567890.'
  }

  const identityDocumentPath = validateDocumentPath(
    body.identityDocumentPath,
    'identityDocumentPath',
    'Dokumen identitas',
    true,
    errors
  )
  const businessDocumentPath = validateDocumentPath(
    body.businessDocumentPath,
    'businessDocumentPath',
    'Dokumen usaha',
    false,
    errors
  )

  const identityDocumentName = asString(body.identityDocumentName).trim()
  if (!identityDocumentName || identityDocumentName.length > 255) {
    errors.identityDocumentName = 'Nama file dokumen identitas tidak valid.'
  }

  const businessDocumentName = asString(body.businessDocumentName).trim()
  if (
    businessDocumentPath &&
    (!businessDocumentName || businessDocumentName.length > 255)
  ) {
    errors.businessDocumentName = 'Nama file dokumen usaha tidak valid.'
  }

  const notes = asString(body.notes).trim()
  if (notes.length > 500) {
    errors.notes = 'Catatan tambahan maksimal 500 karakter.'
  }

  if (Object.keys(errors).length > 0) {
    throw validationError(errors)
  }

  return {
    businessName,
    legalName,
    idNumber: rawIdNumber,
    whatsappNumber,
    address,
    identityDocumentPath: identityDocumentPath!,
    identityDocumentName,
    businessDocumentPath,
    businessDocumentName: businessDocumentPath ? businessDocumentName : null,
    notes: notes || null,
  }
}

function parseAdminListQuery(req: Request): VerificationAdminListQuery {
  const rawStatus = asString(req.query.status).trim() || 'pending'
  if (!LIST_STATUSES.includes(rawStatus as VerificationListStatus)) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_STATUS',
      'Filter status verifikasi tidak valid.'
    )
  }

  const pageRaw = Number(asString(req.query.page) || '1')
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1
  const pageSizeRaw = Number(asString(req.query.pageSize) || '10')
  const pageSize =
    Number.isFinite(pageSizeRaw) && pageSizeRaw > 0
      ? Math.min(Math.floor(pageSizeRaw), MAX_VERIFICATION_PAGE_SIZE)
      : 10
  const search = asString(req.query.search).trim().slice(0, 100)

  return {
    status: rawStatus as VerificationListStatus,
    search,
    page,
    pageSize,
  }
}

export function createProviderVerificationRouter(
  authMiddleware: RequestHandler = requireAuth
): Router {
  const router = Router()

  router.get(
    '/provider/verification',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const result = await getMyVerification(
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, {
        ...result,
        profileStatus: auth.profile.providerVerificationStatus,
        profileRejectionReason: auth.profile.providerRejectionReason,
      })
    })
  )

  router.post(
    '/provider/verification/upload-url',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const body = requestBody(req)
      const fileName = asString(body.fileName).trim()
      const contentType = asString(body.contentType).trim().toLowerCase()
      const size = typeof body.size === 'number' ? body.size : Number(body.size)

      const result = await createVerificationUploadUrl(
        auth.profile.id,
        { fileName, contentType, size },
        auth.accessToken
      )
      sendSuccess(res, result)
    })
  )

  router.post(
    '/provider/verification',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const payload = parseSubmitPayload(requestBody(req))
      const verification = await submitProviderVerification(
        auth.profile.id,
        auth.profile.email,
        auth.profile.fullName,
        auth.profile.providerVerificationStatus,
        payload,
        auth.accessToken
      )
      sendSuccess(
        res,
        {
          verification,
          message:
            'Pengajuan verifikasi berhasil dikirim. Admin LOKA akan meninjau data dan dokumen kamu.',
        },
        201
      )
    })
  )

  router.post(
    '/provider/verification/withdraw',
    authMiddleware,
    requireProviderRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const verification = await withdrawProviderVerification(
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, {
        verification,
        message:
          'Pengajuan verifikasi ditarik. Riwayat pengajuan tetap tersimpan.',
      })
    })
  )

  router.get(
    '/admin/provider-verifications',
    authMiddleware,
    requireAdminRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const query = parseAdminListQuery(req)
      const result = await listAdminVerifications(query, auth.accessToken)
      sendSuccess(res, result)
    })
  )

  router.get(
    '/admin/provider-verifications/:id',
    authMiddleware,
    requireAdminRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const id = parseVerificationId(req.params.id)
      const verification = await getAdminVerification(id, auth.accessToken)
      sendSuccess(res, { verification })
    })
  )

  router.post(
    '/admin/provider-verifications/:id/approve',
    authMiddleware,
    requireAdminRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const id = parseVerificationId(req.params.id)
      const verification = await approveProviderVerification(
        id,
        auth.profile.id,
        auth.accessToken
      )
      sendSuccess(res, {
        verification,
        message: 'Pengajuan verifikasi disetujui. Penyedia kini terverifikasi.',
      })
    })
  )

  router.post(
    '/admin/provider-verifications/:id/reject',
    authMiddleware,
    requireAdminRole,
    asyncHandler(async (req, res) => {
      const auth = req.auth!
      const id = parseVerificationId(req.params.id)
      const reason = asString(requestBody(req).reason).trim()

      if (reason.length < 10) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Alasan penolakan minimal 10 karakter.',
          { reason: 'Alasan penolakan minimal 10 karakter.' }
        )
      }
      if (reason.length > 500) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Alasan penolakan maksimal 500 karakter.',
          { reason: 'Alasan penolakan maksimal 500 karakter.' }
        )
      }

      const verification = await rejectProviderVerification(
        id,
        auth.profile.id,
        reason,
        auth.accessToken
      )
      sendSuccess(res, {
        verification,
        message: 'Pengajuan verifikasi ditolak dan alasan sudah disimpan.',
      })
    })
  )

  return router
}

export default createProviderVerificationRouter()

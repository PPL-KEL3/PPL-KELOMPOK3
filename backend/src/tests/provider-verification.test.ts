import assert from 'node:assert/strict'
import http from 'node:http'
import { Duplex } from 'node:stream'
import { beforeEach, describe, it } from 'node:test'
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import { AppError } from '../lib/errors'
import { sendError } from '../lib/http'
import { createProviderVerificationRouter } from '../routes/provider-verification.routes'
import {
  setProviderVerificationStoreForTesting,
  type ProviderVerificationDto,
  type ProviderVerificationRow,
  type ProviderVerificationStore,
  type StoredVerificationFile,
  type VerificationAdminListQuery,
} from '../services/provider-verification.service'

const PROVIDER_A_ID = '11111111-1111-4111-8111-111111111111'
const PROVIDER_B_ID = '22222222-2222-4222-8222-222222222222'
const ADMIN_ID = '33333333-3333-4333-8333-333333333333'
const CUSTOMER_ID = '44444444-4444-4444-8444-444444444444'
const REQUEST_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const REQUEST_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'

type TestRole = 'admin' | 'customer' | 'provider'
type TestVerificationStatus = 'pending' | 'verified' | 'rejected' | null

interface TestIdentity {
  id: string
  role: TestRole
  verification?: TestVerificationStatus
}

class MockSocket extends Duplex {
  public chunks: Buffer[] = []
  public remoteAddress = '127.0.0.1'

  _read(): void {}

  _write(
    chunk: Buffer | string,
    encoding: BufferEncoding,
    callback: (error?: Error | null) => void
  ): void {
    this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding))
    callback(null)
  }
}

interface SimulatedResponse<T> {
  status: number
  body: T
}

interface ApiErrorBody {
  success: false
  error: { code: string; message: string; fields?: Record<string, string> }
}

interface VerificationBody {
  success: boolean
  data: {
    verification: ProviderVerificationDto
    message?: string
  }
}

interface MyVerificationBody {
  success: boolean
  data: {
    verification: ProviderVerificationDto | null
    history: ProviderVerificationDto[]
    profileStatus: TestVerificationStatus
    profileRejectionReason: string | null
  }
}

interface AdminListBody {
  success: boolean
  data: {
    requests: ProviderVerificationDto[]
    pagination: { page: number; pageSize: number; total: number; totalPages: number }
    counts: Record<string, number>
  }
}

function buildTestApp(identity: TestIdentity | null): Express {
  const app = express()

  const mockAuthMiddleware: RequestHandler = (
    req: Request,
    _res: Response,
    next: NextFunction
  ) => {
    if (!identity) {
      throw new AppError(401, 'NO_SESSION', 'Kamu belum masuk. Silakan login terlebih dahulu.')
    }

    req.auth = {
      accessToken: `test-token-${identity.id}`,
      remember: false,
      profile: {
        id: identity.id,
        email: `${identity.role}@loka.test`,
        fullName: `Pengguna ${identity.role}`,
        role: identity.role,
        providerVerificationStatus:
          identity.role === 'provider' ? identity.verification ?? null : null,
        providerRejectionReason: null,
      },
    }
    next()
  }

  app.use('/api', createProviderVerificationRouter(mockAuthMiddleware))

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      sendError(res, err.status, err.code, err.message, err.fields)
      return
    }
    sendError(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server.')
  })

  return app
}

async function sendRequest<T>(
  app: Express,
  options: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; path: string; body?: unknown }
): Promise<SimulatedResponse<T>> {
  return new Promise((resolve, reject) => {
    const socket = new MockSocket()
    const req = new http.IncomingMessage(socket as unknown as import('node:net').Socket)
    req.method = options.method
    req.url = options.path
    req.headers = { host: 'localhost' }
    ;(req as unknown as Request).body = options.body ?? {}

    const res = new http.ServerResponse(req)
    res.assignSocket(socket as unknown as import('node:net').Socket)

    res.on('finish', () => {
      try {
        const rawOutput = Buffer.concat(socket.chunks).toString('utf8')
        const splitIndex = rawOutput.indexOf('\r\n\r\n')
        const rawBody = splitIndex >= 0 ? rawOutput.slice(splitIndex + 4).trim() : ''
        resolve({ status: res.statusCode, body: rawBody ? (JSON.parse(rawBody) as T) : ({} as T) })
      } catch (error) {
        reject(error)
      }
    })

    app(req as unknown as Request, res as unknown as Response)
  })
}

function documentPath(providerId: string, n: number): string {
  return `${providerId}/dddddddd-dddd-4ddd-8ddd-${String(n).padStart(12, '0')}.png`
}

function row(partial: Partial<ProviderVerificationRow> = {}): ProviderVerificationRow {
  const createdAt = partial.created_at ?? '2026-12-03T08:00:00.000Z'
  return {
    id: partial.id ?? REQUEST_A_ID,
    provider_id: partial.provider_id ?? PROVIDER_A_ID,
    status: partial.status ?? 'pending',
    provider_email: partial.provider_email ?? 'provider@loka.test',
    provider_full_name: partial.provider_full_name ?? 'Provider LOKA',
    business_name: partial.business_name ?? 'LOKA Servis AC',
    legal_name: partial.legal_name ?? 'Budi Santoso',
    id_number: partial.id_number ?? '3273010101010001',
    whatsapp_number: partial.whatsapp_number ?? '6281234567890',
    address: partial.address ?? 'Jalan Merdeka No. 1, Bandung',
    identity_document_path:
      partial.identity_document_path ?? documentPath(PROVIDER_A_ID, 1),
    identity_document_name: partial.identity_document_name ?? 'ktp.png',
    business_document_path: partial.business_document_path ?? null,
    business_document_name: partial.business_document_name ?? null,
    notes: partial.notes ?? null,
    rejection_reason: partial.rejection_reason ?? null,
    reviewed_by: partial.reviewed_by ?? null,
    reviewed_at: partial.reviewed_at ?? null,
    withdrawn_at: partial.withdrawn_at ?? null,
    created_at: createdAt,
    updated_at: partial.updated_at ?? createdAt,
  }
}

interface MemoryState {
  rows: ProviderVerificationRow[]
  files: Map<string, StoredVerificationFile>
  profiles: Set<string>
  nextId: number
}

function createMemoryStore(state: MemoryState): ProviderVerificationStore {
  return {
    async findProviderProfile(providerId) {
      return {
        data: state.profiles.has(providerId) ? { business_name: 'LOKA Servis AC' } : null,
        error: null,
      }
    },
    async findLatestByProvider(providerId) {
      const rows = state.rows
        .filter((item) => item.provider_id === providerId)
        .sort((first, second) => second.created_at.localeCompare(first.created_at))
      return { data: rows[0] ?? null, error: null }
    },
    async listByProvider(providerId) {
      return {
        data: state.rows
          .filter((item) => item.provider_id === providerId)
          .sort((first, second) => second.created_at.localeCompare(first.created_at)),
        error: null,
      }
    },
    async findById(id) {
      return { data: state.rows.find((item) => item.id === id) ?? null, error: null }
    },
    async insert(input) {
      if (
        state.rows.some(
          (item) => item.provider_id === input.provider_id && item.status === 'pending'
        )
      ) {
        return {
          data: null,
          error: { code: '23505', message: 'duplicate pending request' },
        }
      }
      const now = '2026-12-03T09:00:00.000Z'
      const inserted = row({
        id: `cccccccc-cccc-4ccc-8ccc-${String(state.nextId).padStart(12, '0')}`,
        provider_id: input.provider_id,
        provider_email: input.provider_email,
        provider_full_name: input.provider_full_name,
        business_name: input.business_name,
        legal_name: input.legal_name,
        id_number: input.id_number,
        whatsapp_number: input.whatsapp_number,
        address: input.address,
        identity_document_path: input.identity_document_path,
        identity_document_name: input.identity_document_name,
        business_document_path: input.business_document_path,
        business_document_name: input.business_document_name,
        notes: input.notes,
        status: 'pending',
        created_at: now,
        updated_at: now,
      })
      state.nextId += 1
      state.rows.push(inserted)
      return { data: inserted, error: null }
    },
    async updateStatus(id, input, _accessToken, expectedStatus) {
      const index = state.rows.findIndex(
        (item) => item.id === id && item.status === expectedStatus
      )
      if (index === -1) return { data: null, error: null }
      const next = {
        ...state.rows[index],
        status: input.status,
        rejection_reason: input.rejection_reason,
        reviewed_by: input.reviewed_by,
        reviewed_at: input.reviewed_at,
        withdrawn_at: input.withdrawn_at,
        updated_at: '2026-12-03T10:00:00.000Z',
      }
      state.rows[index] = next
      return { data: next, error: null }
    },
    async listAdmin(query: VerificationAdminListQuery) {
      let rows = [...state.rows]
      if (query.status !== 'all') {
        rows = rows.filter((item) => item.status === query.status)
      }
      if (query.search) {
        const term = query.search.toLowerCase()
        rows = rows.filter(
          (item) =>
            item.business_name.toLowerCase().includes(term) ||
            item.provider_full_name.toLowerCase().includes(term) ||
            item.provider_email.toLowerCase().includes(term)
        )
      }
      rows.sort((first, second) => second.created_at.localeCompare(first.created_at))
      const total = rows.length
      const from = (query.page - 1) * query.pageSize
      return {
        data: { rows: rows.slice(from, from + query.pageSize), total },
        error: null,
      }
    },
    async countByStatus(status) {
      return {
        data: state.rows.filter((item) => item.status === status).length,
        error: null,
      }
    },
    async createSignedUploadUrl(path) {
      return { data: `https://upload.test/${path}`, error: null }
    },
    async createSignedUrl(path) {
      return { data: `https://download.test/${path}`, error: null }
    },
    async findFile(path) {
      return { data: state.files.get(path) ?? null, error: null }
    },
  }
}

function newState(): MemoryState {
  return {
    rows: [],
    files: new Map(),
    profiles: new Set([PROVIDER_A_ID, PROVIDER_B_ID]),
    nextId: 1,
  }
}

const PROVIDER_A: TestIdentity = { id: PROVIDER_A_ID, role: 'provider', verification: null }
const PROVIDER_PENDING: TestIdentity = {
  id: PROVIDER_B_ID,
  role: 'provider',
  verification: 'pending',
}
const ADMIN: TestIdentity = { id: ADMIN_ID, role: 'admin' }
const CUSTOMER: TestIdentity = { id: CUSTOMER_ID, role: 'customer' }

const VALID_SUBMIT = {
  businessName: 'LOKA Servis AC',
  legalName: 'Budi Santoso',
  idNumber: '3273010101010001',
  whatsappNumber: '081234567890',
  address: 'Jalan Merdeka No. 1, Bandung',
  identityDocumentPath: documentPath(PROVIDER_A_ID, 1),
  identityDocumentName: 'ktp.png',
  businessDocumentPath: null,
  businessDocumentName: null,
  notes: 'Dokumen usaha menyusul.',
}

describe('TPR-11: verifikasi penyedia jasa', () => {
  let state: MemoryState

  beforeEach(() => {
    state = newState()
    state.files.set(documentPath(PROVIDER_A_ID, 1), {
      size: 1024,
      contentType: 'image/png',
    })
    setProviderVerificationStoreForTesting(createMemoryStore(state))
  })

  it('TC-VER-01: penyedia baru melihat status belum mengajukan', async () => {
    const response = await sendRequest<MyVerificationBody>(buildTestApp(PROVIDER_A), {
      method: 'GET',
      path: '/api/provider/verification',
    })

    assert.equal(response.status, 200)
    assert.equal(response.body.data.verification, null)
    assert.deepEqual(response.body.data.history, [])
    assert.equal(response.body.data.profileStatus, null)
  })

  it('TC-VER-02: penyedia dapat meminta upload URL dokumen valid', async () => {
    const response = await sendRequest<{
      success: boolean
      data: { uploadUrl: string; storagePath: string }
    }>(buildTestApp(PROVIDER_A), {
      method: 'POST',
      path: '/api/provider/verification/upload-url',
      body: { fileName: 'ktp.png', contentType: 'image/png', size: 2048 },
    })

    assert.equal(response.status, 200)
    assert.match(response.body.data.storagePath, new RegExp(`^${PROVIDER_A_ID}/[0-9a-f-]{36}\\.png$`))
    assert.equal(response.body.data.uploadUrl, `https://upload.test/${response.body.data.storagePath}`)
  })

  it('TC-VER-03: upload URL menolak format file yang tidak diizinkan', async () => {
    const response = await sendRequest<ApiErrorBody>(buildTestApp(PROVIDER_A), {
      method: 'POST',
      path: '/api/provider/verification/upload-url',
      body: { fileName: 'ktp.exe', contentType: 'application/x-msdownload', size: 2048 },
    })

    assert.equal(response.status, 400)
    assert.equal(response.body.error.code, 'INVALID_FILE_TYPE')
  })

  it('TC-VER-04: penyedia mengirim pengajuan verifikasi lengkap', async () => {
    const response = await sendRequest<VerificationBody>(buildTestApp(PROVIDER_A), {
      method: 'POST',
      path: '/api/provider/verification',
      body: VALID_SUBMIT,
    })

    assert.equal(response.status, 201)
    assert.equal(response.body.data.verification.status, 'pending')
    assert.equal(response.body.data.verification.businessName, 'LOKA Servis AC')
    assert.equal(state.rows.length, 1)
    assert.equal(state.rows[0].provider_id, PROVIDER_A_ID)
  })

  it('TC-VER-05: pengajuan ditolak bila profil penyedia belum dibuat', async () => {
    state.profiles.delete(PROVIDER_A_ID)
    const response = await sendRequest<ApiErrorBody>(buildTestApp(PROVIDER_A), {
      method: 'POST',
      path: '/api/provider/verification',
      body: VALID_SUBMIT,
    })

    assert.equal(response.status, 409)
    assert.equal(response.body.error.code, 'VERIFICATION_PROFILE_REQUIRED')
    assert.equal(state.rows.length, 0)
  })

  it('TC-VER-06: pengajuan kedua saat masih pending ditolak', async () => {
    state.rows.push(row({ id: REQUEST_B_ID, provider_id: PROVIDER_A_ID, status: 'pending' }))
    const response = await sendRequest<ApiErrorBody>(buildTestApp(PROVIDER_A), {
      method: 'POST',
      path: '/api/provider/verification',
      body: VALID_SUBMIT,
    })

    assert.equal(response.status, 409)
    assert.equal(response.body.error.code, 'VERIFICATION_ALREADY_PENDING')
  })

  it('TC-VER-07: dokumen yang belum terunggah ditolak', async () => {
    state.files.clear()
    const response = await sendRequest<ApiErrorBody>(buildTestApp(PROVIDER_A), {
      method: 'POST',
      path: '/api/provider/verification',
      body: VALID_SUBMIT,
    })

    assert.equal(response.status, 400)
    assert.equal(response.body.error.code, 'VERIFICATION_DOCUMENT_MISSING')
  })

  it('TC-VER-08: path dokumen milik penyedia lain ditolak', async () => {
    const foreignPath = documentPath(PROVIDER_B_ID, 2)
    state.files.set(foreignPath, { size: 1024, contentType: 'image/png' })
    const response = await sendRequest<ApiErrorBody>(buildTestApp(PROVIDER_A), {
      method: 'POST',
      path: '/api/provider/verification',
      body: { ...VALID_SUBMIT, identityDocumentPath: foreignPath },
    })

    assert.equal(response.status, 400)
    assert.equal(response.body.error.code, 'INVALID_DOCUMENT_PATH')
  })

  it('TC-VER-09: penyedia dapat menarik pengajuan pending', async () => {
    state.rows.push(row({ id: REQUEST_B_ID, provider_id: PROVIDER_B_ID, status: 'pending' }))
    const response = await sendRequest<VerificationBody>(buildTestApp(PROVIDER_PENDING), {
      method: 'POST',
      path: '/api/provider/verification/withdraw',
    })

    assert.equal(response.status, 200)
    assert.equal(response.body.data.verification.status, 'withdrawn')
    assert.ok(response.body.data.verification.withdrawnAt)
    assert.equal(state.rows[0].status, 'withdrawn')
  })

  it('TC-VER-10: penarikan ditolak bila tidak ada pengajuan pending', async () => {
    const response = await sendRequest<ApiErrorBody>(buildTestApp(PROVIDER_PENDING), {
      method: 'POST',
      path: '/api/provider/verification/withdraw',
    })

    assert.equal(response.status, 404)
    assert.equal(response.body.error.code, 'VERIFICATION_NOT_FOUND')
  })

  it('TC-VER-11: admin melihat antrean dan statistik status', async () => {
    state.rows.push(row({ id: REQUEST_A_ID, provider_id: PROVIDER_A_ID, status: 'pending' }))
    state.rows.push(
      row({
        id: REQUEST_B_ID,
        provider_id: PROVIDER_B_ID,
        status: 'approved',
        reviewed_by: ADMIN_ID,
        reviewed_at: '2026-12-03T09:30:00.000Z',
      })
    )

    const response = await sendRequest<AdminListBody>(buildTestApp(ADMIN), {
      method: 'GET',
      path: '/api/admin/provider-verifications?status=pending',
    })

    assert.equal(response.status, 200)
    assert.equal(response.body.data.requests.length, 1)
    assert.equal(response.body.data.counts.pending, 1)
    assert.equal(response.body.data.counts.approved, 1)
    assert.equal(response.body.data.counts.all, 2)
  })

  it('TC-VER-12: admin membuka detail beserta signed URL dokumen', async () => {
    state.rows.push(row({ id: REQUEST_A_ID, provider_id: PROVIDER_A_ID, status: 'pending' }))
    const response = await sendRequest<VerificationBody>(buildTestApp(ADMIN), {
      method: 'GET',
      path: `/api/admin/provider-verifications/${REQUEST_A_ID}`,
    })

    assert.equal(response.status, 200)
    assert.equal(
      response.body.data.verification.identityDocumentUrl,
      `https://download.test/${state.rows[0].identity_document_path}`
    )
  })

  it('TC-VER-13: admin menyetujui pengajuan pending', async () => {
    state.rows.push(row({ id: REQUEST_A_ID, provider_id: PROVIDER_A_ID, status: 'pending' }))
    const response = await sendRequest<VerificationBody>(buildTestApp(ADMIN), {
      method: 'POST',
      path: `/api/admin/provider-verifications/${REQUEST_A_ID}/approve`,
    })

    assert.equal(response.status, 200)
    assert.equal(response.body.data.verification.status, 'approved')
    assert.equal(state.rows[0].reviewed_by, ADMIN_ID)
    assert.ok(state.rows[0].reviewed_at)
  })

  it('TC-VER-14: admin menolak dengan alasan kurang dari 10 karakter', async () => {
    state.rows.push(row({ id: REQUEST_A_ID, provider_id: PROVIDER_A_ID, status: 'pending' }))
    const response = await sendRequest<ApiErrorBody>(buildTestApp(ADMIN), {
      method: 'POST',
      path: `/api/admin/provider-verifications/${REQUEST_A_ID}/reject`,
      body: { reason: 'salah' },
    })

    assert.equal(response.status, 400)
    assert.equal(response.body.error.code, 'VALIDATION_ERROR')
    assert.equal(state.rows[0].status, 'pending')
  })

  it('TC-VER-15: admin menolak dengan alasan valid dan keputusan tersimpan', async () => {
    state.rows.push(row({ id: REQUEST_A_ID, provider_id: PROVIDER_A_ID, status: 'pending' }))
    const response = await sendRequest<VerificationBody>(buildTestApp(ADMIN), {
      method: 'POST',
      path: `/api/admin/provider-verifications/${REQUEST_A_ID}/reject`,
      body: { reason: 'Dokumen KTP tidak terbaca dengan jelas.' },
    })

    assert.equal(response.status, 200)
    assert.equal(response.body.data.verification.status, 'rejected')
    assert.equal(
      state.rows[0].rejection_reason,
      'Dokumen KTP tidak terbaca dengan jelas.'
    )
  })

  it('TC-VER-16: pengajuan yang sudah final tidak dapat diproses lagi', async () => {
    state.rows.push(
      row({
        id: REQUEST_A_ID,
        provider_id: PROVIDER_A_ID,
        status: 'approved',
        reviewed_by: ADMIN_ID,
        reviewed_at: '2026-12-03T09:30:00.000Z',
      })
    )
    const response = await sendRequest<ApiErrorBody>(buildTestApp(ADMIN), {
      method: 'POST',
      path: `/api/admin/provider-verifications/${REQUEST_A_ID}/reject`,
      body: { reason: 'Alasan penolakan yang cukup panjang.' },
    })

    assert.equal(response.status, 409)
    assert.equal(response.body.error.code, 'VERIFICATION_ALREADY_REVIEWED')
  })

  it('TC-VER-17: customer dan provider tidak dapat mengakses endpoint admin', async () => {
    const customerResponse = await sendRequest<ApiErrorBody>(buildTestApp(CUSTOMER), {
      method: 'GET',
      path: '/api/admin/provider-verifications',
    })
    const providerResponse = await sendRequest<ApiErrorBody>(buildTestApp(PROVIDER_A), {
      method: 'GET',
      path: '/api/admin/provider-verifications',
    })

    assert.equal(customerResponse.status, 403)
    assert.equal(providerResponse.status, 403)
    assert.equal(customerResponse.body.error.code, 'FORBIDDEN')
    assert.equal(providerResponse.body.error.code, 'FORBIDDEN')
  })

  it('TC-VER-18: endpoint provider menolak admin dan customer', async () => {
    const adminResponse = await sendRequest<ApiErrorBody>(buildTestApp(ADMIN), {
      method: 'GET',
      path: '/api/provider/verification',
    })
    const customerResponse = await sendRequest<ApiErrorBody>(buildTestApp(CUSTOMER), {
      method: 'GET',
      path: '/api/provider/verification',
    })

    assert.equal(adminResponse.status, 403)
    assert.equal(customerResponse.status, 403)
  })
})

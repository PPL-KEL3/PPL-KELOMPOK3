import assert from 'node:assert/strict'
import http from 'node:http'
import { Duplex } from 'node:stream'
import { afterEach, beforeEach, describe, it } from 'node:test'
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import { AppError } from '../lib/errors'
import { sendError } from '../lib/http'
import { createReviewRouter } from '../routes/review.routes'
import {
  resetReviewStore,
  setReviewStoreForTesting,
  type BookingReferenceRow,
  type ProviderReviewStats,
  type ReviewDto,
  type ReviewResponseDto,
  type ReviewResponseRow,
  type ReviewRow,
  type ReviewStore,
} from '../services/review.service'
import {
  resetReviewResponseStore,
  setReviewResponseStoreForTesting,
  type ReviewOwnershipRow,
  type ReviewResponseStore,
} from '../services/review-response.service'

const CUSTOMER_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const PROVIDER_A_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const PROVIDER_B_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const SERVICE_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const BOOKING_ID = '11111111-1111-4111-8111-111111111111'
const REVIEW_A_ID = '22222222-2222-4222-8222-222222222222'
const UNKNOWN_UUID = '99999999-9999-4999-8999-999999999999'

interface TestIdentity {
  id: string
  role: 'customer' | 'provider' | 'admin'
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
    this.chunks.push(
      Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding)
    )
    callback(null)
  }
}

interface SimulatedResponse<T> {
  status: number
  body: T
}

interface ApiResponseBody<T> {
  success: boolean
  data?: T
  error?: {
    code: string
    message: string
    fields?: Record<string, string>
  }
}

function buildTestApp(identity: TestIdentity | null): Express {
  const app = express()
  app.use(express.json())

  const mockAuthMiddleware: RequestHandler = (
    req: Request,
    _res: Response,
    next: NextFunction
  ) => {
    if (!identity) {
      throw new AppError(
        401,
        'NO_SESSION',
        'Kamu belum masuk. Silakan login terlebih dahulu.'
      )
    }

    req.auth = {
      accessToken: `token-${identity.id}`,
      remember: false,
      profile: {
        id: identity.id,
        email: `${identity.role}@loka.test`,
        fullName: `Pengguna ${identity.id.slice(0, 4)}`,
        role: identity.role,
        providerVerificationStatus:
          identity.role === 'provider' ? 'verified' : null,
        providerRejectionReason: null,
      },
    }
    next()
  }

  app.use('/api', createReviewRouter(mockAuthMiddleware))

  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (err instanceof AppError) {
        sendError(res, err.status, err.code, err.message, err.fields)
        return
      }
      sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error')
    }
  )

  return app
}

async function requestJson<T>(
  app: Express,
  method: string,
  url: string,
  payload?: unknown
): Promise<SimulatedResponse<ApiResponseBody<T>>> {
  return new Promise((resolve, reject) => {
    const socket = new MockSocket()
    const req = new http.IncomingMessage(socket as unknown as import('node:net').Socket)
    req.method = method
    req.url = url
    req.headers = { host: 'localhost', 'content-type': 'application/json' }
    ;(req as unknown as Request).body = payload ?? {}

    const res = new http.ServerResponse(req)
    res.assignSocket(socket as unknown as import('node:net').Socket)

    res.on('finish', () => {
      const raw = Buffer.concat(socket.chunks).toString('utf8')
      const separatorIndex = raw.indexOf('\r\n\r\n')
      const jsonPart =
        separatorIndex >= 0 ? raw.slice(separatorIndex + 4) : raw

      try {
        resolve({
          status: res.statusCode,
          body: jsonPart ? (JSON.parse(jsonPart) as ApiResponseBody<T>) : ({} as ApiResponseBody<T>),
        })
      } catch (error) {
        reject(error)
      }
    })

    app(req as unknown as Request, res as unknown as Response)
  })
}

class InMemoryReviewAndResponseStore
  implements ReviewStore, ReviewResponseStore
{
  private reviews = new Map<string, ReviewRow>()
  private responses = new Map<string, ReviewResponseRow>()
  private bookings = new Map<string, BookingReferenceRow>()
  private seq = 1

  constructor() {
    const now = new Date().toISOString()
    this.bookings.set(BOOKING_ID, {
      id: BOOKING_ID,
      customer_id: CUSTOMER_A_ID,
      provider_id: PROVIDER_A_ID,
      service_id: SERVICE_ID,
      status: 'accepted',
    })
    this.reviews.set(REVIEW_A_ID, {
      id: REVIEW_A_ID,
      booking_id: BOOKING_ID,
      customer_id: CUSTOMER_A_ID,
      provider_id: PROVIDER_A_ID,
      service_id: SERVICE_ID,
      rating: 5,
      comment: 'Pelayanan sangat baik, ramah, dan tepat waktu.',
      edit_count: 0,
      is_edited: false,
      created_at: now,
      updated_at: now,
      customer: { full_name: 'Pelanggan Uji A' },
      services: { name: 'Servis AC Rumah' },
    })
  }

  private attachResponse(row: ReviewRow): ReviewRow {
    const resp =
      [...this.responses.values()].find((r) => r.review_id === row.id) ?? null
    return { ...row, response: resp }
  }

  async findBookingById(bookingId: string) {
    return { data: this.bookings.get(bookingId) ?? null, error: null }
  }

  async findReviewByBookingId(bookingId: string) {
    const found = [...this.reviews.values()].find(
      (r) => r.booking_id === bookingId
    )
    return { data: found ? this.attachResponse(found) : null, error: null }
  }

  async findReviewById(id: string) {
    const found = this.reviews.get(id)
    return {
      data: found ? (this.attachResponse(found) as ReviewRow & ReviewOwnershipRow) : null,
      error: null,
    }
  }

  async findByProvider(providerId: string) {
    const list = [...this.reviews.values()]
      .filter((r) => r.provider_id === providerId)
      .map((r) => this.attachResponse(r))
    return { data: list, error: null }
  }

  async findByCustomer(customerId: string) {
    const list = [...this.reviews.values()]
      .filter((r) => r.customer_id === customerId)
      .map((r) => this.attachResponse(r))
    return { data: list, error: null }
  }

  async findResponseByReviewId(reviewId: string) {
    const found = [...this.responses.values()].find(
      (r) => r.review_id === reviewId
    )
    return { data: found ?? null, error: null }
  }

  async insert(
    payload:
      | {
          booking_id: string
          customer_id: string
          provider_id: string
          service_id: string
          rating: number
          comment: string
        }
      | {
          review_id: string
          provider_id: string
          comment: string
        }
  ): Promise<{ data: any; error: any }> {
    const now = new Date().toISOString()
    if ('review_id' in payload) {
      const id = `77777777-7777-4777-8777-${String(this.seq++).padStart(12, '0')}`
      const row: ReviewResponseRow = {
        id,
        review_id: payload.review_id,
        provider_id: payload.provider_id,
        comment: payload.comment,
        is_edited: false,
        created_at: now,
        updated_at: now,
      }
      this.responses.set(id, row)
      return { data: row, error: null }
    }

    const id = `88888888-8888-4888-8888-${String(this.seq++).padStart(12, '0')}`
    const row: ReviewRow = {
      id,
      ...payload,
      edit_count: 0,
      is_edited: false,
      created_at: now,
      updated_at: now,
    }
    this.reviews.set(id, row)
    return { data: row, error: null }
  }

  async update(
    id: string,
    payload:
      | { rating?: number; comment?: string; edit_count: number; is_edited: boolean }
      | { comment: string; is_edited: boolean }
  ): Promise<{ data: any; error: any }> {
    const now = new Date().toISOString()
    if (!('edit_count' in payload)) {
      const existing = this.responses.get(id)
      if (!existing) return { data: null, error: null }
      const updated: ReviewResponseRow = {
        ...existing,
        comment: payload.comment,
        is_edited: payload.is_edited,
        updated_at: now,
      }
      this.responses.set(id, updated)
      return { data: updated, error: null }
    }

    const existing = this.reviews.get(id)
    if (!existing) return { data: null, error: null }
    const updated: ReviewRow = {
      ...existing,
      ...payload,
      updated_at: now,
    }
    this.reviews.set(id, updated)
    return { data: updated, error: null }
  }

  async delete(id: string): Promise<{ data: any; error: any }> {
    const existingResp = this.responses.get(id)
    if (existingResp) {
      this.responses.delete(id)
      return { data: existingResp, error: null }
    }
    const existingRev = this.reviews.get(id)
    if (existingRev) {
      this.reviews.delete(id)
      return { data: existingRev, error: null }
    }
    return { data: null, error: null }
  }
}

describe('TPR-104: Pengujian Fitur Tanggapan Ulasan Penyedia (TPR-20)', () => {
  let store: InMemoryReviewAndResponseStore

  beforeEach(() => {
    store = new InMemoryReviewAndResponseStore()
    setReviewStoreForTesting(store)
    setReviewResponseStoreForTesting(store)
  })

  afterEach(() => {
    resetReviewStore()
    resetReviewResponseStore()
  })

  it('TC-RES-01: Penyedia A dapat membuat tanggapan valid pada ulasan layanannya', async () => {
    const app = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })
    const res = await requestJson<{ response: ReviewResponseDto }>(
      app,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Terima kasih banyak atas ulasan dan kepercayaannya!' }
    )

    assert.equal(res.status, 201)
    assert.equal(res.body.success, true)
    assert.equal(res.body.data?.response.reviewId, REVIEW_A_ID)
    assert.equal(res.body.data?.response.providerId, PROVIDER_A_ID)
    assert.equal(res.body.data?.response.isEdited, false)
  })

  it('TC-RES-02: Menolak duplikasi tanggapan pada ulasan yang sudah ditanggapi', async () => {
    const app = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })
    await requestJson(app, 'POST', `/api/reviews/${REVIEW_A_ID}/response`, {
      comment: 'Tanggapan pertama dari penyedia.',
    })

    const res = await requestJson(
      app,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Tanggapan kedua seharusnya ditolak.' }
    )

    assert.equal(res.status, 409)
    assert.equal(res.body.error?.code, 'REVIEW_RESPONSE_ALREADY_EXISTS')
  })

  it('TC-RES-03 & TC-RES-04: Validasi panjang komentar tanggapan (min 5, max 1000)', async () => {
    const app = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })

    const tooShort = await requestJson(
      app,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Ok' }
    )
    assert.equal(tooShort.status, 400)
    assert.equal(tooShort.body.error?.code, 'VALIDATION_ERROR')
    assert.ok(tooShort.body.error?.fields?.comment)

    const tooLong = await requestJson(
      app,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'a'.repeat(1001) }
    )
    assert.equal(tooLong.status, 400)
    assert.equal(tooLong.body.error?.code, 'VALIDATION_ERROR')
    assert.ok(tooLong.body.error?.fields?.comment)
  })

  it('TC-RES-05 & TC-RES-06: Tanggapan tampil bersama ulasan pada profil penyedia & riwayat customer', async () => {
    const providerApp = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })
    await requestJson(
      providerApp,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Kami senang layanan kami memuaskan Anda.' }
    )

    const pubRes = await requestJson<{
      reviews: ReviewDto[]
      stats: ProviderReviewStats
    }>(providerApp, 'GET', `/api/reviews/provider/${PROVIDER_A_ID}`)
    assert.equal(pubRes.status, 200)
    assert.equal(
      pubRes.body.data?.reviews[0].response?.comment,
      'Kami senang layanan kami memuaskan Anda.'
    )

    const inboxRes = await requestJson<{
      reviews: ReviewDto[]
      stats: ProviderReviewStats
    }>(providerApp, 'GET', '/api/provider/reviews')
    assert.equal(inboxRes.status, 200)
    assert.equal(
      inboxRes.body.data?.reviews[0].response?.comment,
      'Kami senang layanan kami memuaskan Anda.'
    )

    const custApp = buildTestApp({ id: CUSTOMER_A_ID, role: 'customer' })
    const custRes = await requestJson<{ reviews: ReviewDto[] }>(
      custApp,
      'GET',
      '/api/reviews/mine'
    )
    assert.equal(custRes.status, 200)
    assert.equal(
      custRes.body.data?.reviews[0].response?.comment,
      'Kami senang layanan kami memuaskan Anda.'
    )
  })

  it('TC-RES-07 & TC-RES-08: Penyedia dapat mengubah tanggapannya, dan 404 jika belum ada', async () => {
    const app = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })

    const notFound = await requestJson(
      app,
      'PATCH',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Tanggapan yang belum dibuat.' }
    )
    assert.equal(notFound.status, 404)
    assert.equal(notFound.body.error?.code, 'REVIEW_RESPONSE_NOT_FOUND')

    await requestJson(app, 'POST', `/api/reviews/${REVIEW_A_ID}/response`, {
      comment: 'Terima kasih atas ulasannya.',
    })

    const updated = await requestJson<{ response: ReviewResponseDto }>(
      app,
      'PATCH',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Terima kasih banyak! Ditunggu pemesanan berikutnya.' }
    )
    assert.equal(updated.status, 200)
    assert.equal(
      updated.body.data?.response.comment,
      'Terima kasih banyak! Ditunggu pemesanan berikutnya.'
    )
    assert.equal(updated.body.data?.response.isEdited, true)
  })

  it('TC-RES-09 & TC-RES-10: Penyedia dapat menghapus tanggapannya, dan 404 jika belum ada', async () => {
    const app = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })

    const notFound = await requestJson(
      app,
      'DELETE',
      `/api/reviews/${REVIEW_A_ID}/response`
    )
    assert.equal(notFound.status, 404)
    assert.equal(notFound.body.error?.code, 'REVIEW_RESPONSE_NOT_FOUND')

    await requestJson(app, 'POST', `/api/reviews/${REVIEW_A_ID}/response`, {
      comment: 'Tanggapan sementara yang akan dihapus.',
    })

    const deleted = await requestJson<{ deletedId: string; reviewId: string }>(
      app,
      'DELETE',
      `/api/reviews/${REVIEW_A_ID}/response`
    )
    assert.equal(deleted.status, 200)
    assert.equal(deleted.body.data?.reviewId, REVIEW_A_ID)

    const after = await requestJson<{ reviews: ReviewDto[] }>(
      app,
      'GET',
      `/api/reviews/provider/${PROVIDER_A_ID}`
    )
    assert.equal(after.body.data?.reviews[0].response, null)
  })

  it('TC-RES-11 s.d. TC-RES-13: Mencegah Penyedia B membuat, mengubah, atau menghapus tanggapan ulasan milik Penyedia A', async () => {
    const providerA = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })
    const providerB = buildTestApp({ id: PROVIDER_B_ID, role: 'provider' })

    const createForbidden = await requestJson(
      providerB,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Penyedia B mencoba menyusup menanggapi ulasan A.' }
    )
    assert.equal(createForbidden.status, 403)
    assert.equal(createForbidden.body.error?.code, 'REVIEW_RESPONSE_FORBIDDEN')

    await requestJson(
      providerA,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Tanggapan resmi dari Penyedia A.' }
    )

    const editForbidden = await requestJson(
      providerB,
      'PATCH',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Penyedia B mencoba mengubah tanggapan A.' }
    )
    assert.equal(editForbidden.status, 403)
    assert.equal(editForbidden.body.error?.code, 'REVIEW_RESPONSE_FORBIDDEN')

    const deleteForbidden = await requestJson(
      providerB,
      'DELETE',
      `/api/reviews/${REVIEW_A_ID}/response`
    )
    assert.equal(deleteForbidden.status, 403)
    assert.equal(deleteForbidden.body.error?.code, 'REVIEW_RESPONSE_FORBIDDEN')
  })

  it('TC-RES-14 & TC-RES-15: Menolak customer dan pengguna tanpa sesi autentikasi, serta 404 untuk review tidak ditemukan', async () => {
    const custApp = buildTestApp({ id: CUSTOMER_A_ID, role: 'customer' })
    const custRes = await requestJson(
      custApp,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Customer tidak boleh membalas sebagai provider.' }
    )
    assert.equal(custRes.status, 403)
    assert.equal(custRes.body.error?.code, 'FORBIDDEN')

    const anonApp = buildTestApp(null)
    const anonRes = await requestJson(
      anonApp,
      'POST',
      `/api/reviews/${REVIEW_A_ID}/response`,
      { comment: 'Anonim tidak boleh menanggapi.' }
    )
    assert.equal(anonRes.status, 401)
    assert.equal(anonRes.body.error?.code, 'NO_SESSION')

    const providerApp = buildTestApp({ id: PROVIDER_A_ID, role: 'provider' })
    const unknownRes = await requestJson(
      providerApp,
      'POST',
      `/api/reviews/${UNKNOWN_UUID}/response`,
      { comment: 'Ulasan tidak tersedia.' }
    )
    assert.equal(unknownRes.status, 404)
    assert.equal(unknownRes.body.error?.code, 'REVIEW_NOT_FOUND')
  })
})

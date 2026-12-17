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
import { createOpenRequestOfferRouter } from '../routes/open-request-offer.routes'
import {
  resetOpenRequestOfferStore,
  setOpenRequestOfferStoreForTesting,
  type OfferStatus,
  type OpenRequestOfferDto,
  type OpenRequestOfferRow,
  type OpenRequestOfferStore,
  type OpenRequestSummaryRow,
} from '../services/open-request-offer.service'

const CUSTOMER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const PROVIDER_A_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const PROVIDER_B_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const REQUEST_OPEN_ID = '11111111-1111-4111-8111-111111111111'
const BOOKING_ID = '22222222-2222-4222-8222-222222222222'

interface TestIdentity {
  id: string
  role: 'customer' | 'provider'
}

class MockSocket extends Duplex {
  public chunks: Buffer[] = []
  public remoteAddress = '127.0.0.1'
  _read(): void {}
  _write(chunk: Buffer | string, encoding: BufferEncoding, cb: (err?: Error | null) => void): void {
    this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding))
    cb(null)
  }
}

function buildApp(identity: TestIdentity | null): Express {
  const app = express()
  app.use(express.json())
  const mockAuth: RequestHandler = (req, _res, next) => {
    if (!identity) throw new AppError(401, 'NO_SESSION', 'Belum masuk.')
    req.auth = {
      accessToken: `tok-${identity.id}`,
      remember: false,
      profile: {
        id: identity.id,
        email: `${identity.role}@loka.test`,
        fullName: `User ${identity.id.slice(0, 4)}`,
        role: identity.role,
        providerVerificationStatus: identity.role === 'provider' ? 'verified' : null,
        providerRejectionReason: null,
      },
    }
    next()
  }
  app.use('/api', createOpenRequestOfferRouter(mockAuth))
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      sendError(res, err.status, err.code, err.message, err.fields)
      return
    }
    sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error')
  })
  return app
}

async function reqJson<T>(app: Express, method: string, url: string, body?: unknown) {
  return new Promise<{ status: number; body: { success: boolean; data?: T; error?: { code: string } } }>((resolve, reject) => {
    const socket = new MockSocket()
    const req = new http.IncomingMessage(socket as unknown as import('node:net').Socket)
    req.method = method
    req.url = url
    req.headers = { host: 'localhost', 'content-type': 'application/json' }
    ;(req as unknown as Request).body = body ?? {}
    const res = new http.ServerResponse(req)
    res.assignSocket(socket as unknown as import('node:net').Socket)
    res.on('finish', () => {
      const raw = Buffer.concat(socket.chunks).toString('utf8')
      const idx = raw.indexOf('\r\n\r\n')
      const json = idx >= 0 ? raw.slice(idx + 4) : raw
      try {
        resolve({ status: res.statusCode, body: JSON.parse(json) })
      } catch (e) {
        reject(e)
      }
    })
    app(req as unknown as Request, res as unknown as Response)
  })
}

class InMemoryOfferStore implements OpenRequestOfferStore {
  requests = new Map<string, OpenRequestSummaryRow>()
  offers = new Map<string, OpenRequestOfferRow>()
  seq = 1

  constructor() {
    this.requests.set(REQUEST_OPEN_ID, {
      id: REQUEST_OPEN_ID,
      customer_id: CUSTOMER_ID,
      requirements: 'Perbaikan kebocoran atap rumah 2 lantai.',
      location: 'Bandung',
      budget: 500000,
      status: 'open',
      booking_id: null,
      created_at: new Date().toISOString(),
    })
  }

  async listOpenRequests() {
    return { data: [...this.requests.values()].filter((r) => r.status === 'open'), error: null }
  }
  async findRequestById(id: string) {
    return { data: this.requests.get(id) ?? null, error: null }
  }
  async findOfferById(id: string) {
    return { data: this.offers.get(id) ?? null, error: null }
  }
  async findActiveOfferByRequestAndProvider(requestId: string, providerId: string) {
    const found = [...this.offers.values()].find(
      (o) => o.request_id === requestId && o.provider_id === providerId && (o.status === 'pending' || o.status === 'accepted')
    )
    return { data: found ?? null, error: null }
  }
  async listOffersByProvider(providerId: string) {
    return { data: [...this.offers.values()].filter((o) => o.provider_id === providerId), error: null }
  }
  async listOffersByRequest(requestId: string) {
    return { data: [...this.offers.values()].filter((o) => o.request_id === requestId && o.status !== 'withdrawn'), error: null }
  }
  async insertOffer(payload: { request_id: string; provider_id: string; service_id: string | null; price: number; message: string }) {
    const now = new Date().toISOString()
    const id = `77777777-7777-4777-8777-${String(this.seq++).padStart(12, '0')}`
    const row: OpenRequestOfferRow = {
      id,
      ...payload,
      status: 'pending',
      booking_id: null,
      created_at: now,
      updated_at: now,
      provider: { full_name: 'Penyedia Uji' },
    }
    this.offers.set(id, row)
    return { data: row, error: null }
  }
  async updateOffer(id: string, payload: { price?: number; message?: string; status?: OfferStatus; booking_id?: string | null }) {
    const existing = this.offers.get(id)
    if (!existing) return { data: null, error: null }
    const updated = { ...existing, ...payload, updated_at: new Date().toISOString() }
    this.offers.set(id, updated)
    return { data: updated, error: null }
  }
}

describe('TPR-92: Pengujian Alur Penawaran Permintaan Terbuka (TPR-17)', () => {
  let store: InMemoryOfferStore

  beforeEach(() => {
    store = new InMemoryOfferStore()
    setOpenRequestOfferStoreForTesting(store)
  })

  afterEach(() => {
    resetOpenRequestOfferStore()
  })

  it('TC-OFR-01 s.d. TC-OFR-03: Penyedia mengajukan penawaran valid, validasi harga/pesan, dan cegah duplikasi', async () => {
    const app = buildApp({ id: PROVIDER_A_ID, role: 'provider' })

    const invalid = await reqJson(app, 'POST', `/api/open-requests/${REQUEST_OPEN_ID}/offers`, {
      price: 500,
      message: 'Singkat',
    })
    assert.equal(invalid.status, 400)
    assert.equal(invalid.body.error?.code, 'VALIDATION_ERROR')

    const created = await reqJson<{ offer: OpenRequestOfferDto }>(
      app,
      'POST',
      `/api/open-requests/${REQUEST_OPEN_ID}/offers`,
      { price: 450000, message: 'Kami siap mengerjakan perbaikan atap dalam 1 hari kerja.' }
    )
    assert.equal(created.status, 201)
    assert.equal(created.body.data?.offer.status, 'pending')
    assert.equal(created.body.data?.offer.price, 450000)

    const dup = await reqJson(app, 'POST', `/api/open-requests/${REQUEST_OPEN_ID}/offers`, {
      price: 420000,
      message: 'Penawaran kedua seharusnya ditolak karena masih ada penawaran aktif.',
    })
    assert.equal(dup.status, 409)
    assert.equal(dup.body.error?.code, 'OFFER_ALREADY_EXISTS')
  })

  it('TC-OFR-04 s.d. TC-OFR-06: Pelanggan melihat penawaran masuk, penyedia ubah & tarik penawaran pending', async () => {
    const provApp = buildApp({ id: PROVIDER_A_ID, role: 'provider' })
    const custApp = buildApp({ id: CUSTOMER_ID, role: 'customer' })

    const created = await reqJson<{ offer: OpenRequestOfferDto }>(
      provApp,
      'POST',
      `/api/open-requests/${REQUEST_OPEN_ID}/offers`,
      { price: 450000, message: 'Penawaran awal perbaikan atap.' }
    )
    const offerId = created.body.data!.offer.id

    const incoming = await reqJson<{ offers: OpenRequestOfferDto[] }>(
      custApp,
      'GET',
      `/api/open-requests/${REQUEST_OPEN_ID}/offers`
    )
    assert.equal(incoming.status, 200)
    assert.equal(incoming.body.data?.offers.length, 1)
    assert.equal(incoming.body.data?.offers[0].price, 450000)

    const updated = await reqJson<{ offer: OpenRequestOfferDto }>(
      provApp,
      'PATCH',
      `/api/offers/${offerId}`,
      { price: 400000, message: 'Penawaran harga revisi termasuk garansi 1 bulan.' }
    )
    assert.equal(updated.status, 200)
    assert.equal(updated.body.data?.offer.price, 400000)

    const withdrawn = await reqJson<{ offer: OpenRequestOfferDto }>(
      provApp,
      'POST',
      `/api/offers/${offerId}/withdraw`
    )
    assert.equal(withdrawn.status, 200)
    assert.equal(withdrawn.body.data?.offer.status, 'withdrawn')
  })

  it('TC-OFR-07 s.d. TC-OFR-09: Cegah ubah/tarik penawaran yang sudah dipilih & isolasi lintas penyedia', async () => {
    const provA = buildApp({ id: PROVIDER_A_ID, role: 'provider' })
    const provB = buildApp({ id: PROVIDER_B_ID, role: 'provider' })
    const custApp = buildApp({ id: CUSTOMER_ID, role: 'customer' })

    const created = await reqJson<{ offer: OpenRequestOfferDto }>(
      provA,
      'POST',
      `/api/open-requests/${REQUEST_OPEN_ID}/offers`,
      { price: 450000, message: 'Penawaran resmi Penyedia A.' }
    )
    const offerId = created.body.data!.offer.id

    const forbidden = await reqJson(provB, 'PATCH', `/api/offers/${offerId}`, {
      price: 300000,
    })
    assert.equal(forbidden.status, 403)
    assert.equal(forbidden.body.error?.code, 'OFFER_FORBIDDEN')

    await reqJson(custApp, 'POST', `/api/offers/${offerId}/accept`)
    const row = store.offers.get(offerId)!
    row.booking_id = BOOKING_ID

    const editAccepted = await reqJson(provA, 'PATCH', `/api/offers/${offerId}`, {
      price: 999000,
    })
    assert.equal(editAccepted.status, 409)
    assert.equal(editAccepted.body.error?.code, 'OFFER_ALREADY_ACCEPTED')

    const withdrawAccepted = await reqJson(provA, 'POST', `/api/offers/${offerId}/withdraw`)
    assert.equal(withdrawAccepted.status, 409)
    assert.equal(withdrawAccepted.body.error?.code, 'OFFER_ALREADY_ACCEPTED')
  })
})

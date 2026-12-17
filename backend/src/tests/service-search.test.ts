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
import { createServiceRouter } from '../routes/service.routes'
import {
  setServiceListingStoreForTesting,
  type ProviderLocationRow,
  type ServiceListingRow,
  type ServiceListingStore,
} from '../services/service-listing.service'

const PROVIDER_COBLONG_ID = '11111111-1111-4111-8111-111111111111'
const PROVIDER_SUKAJADI_ID = '22222222-2222-4222-8222-222222222222'
const CATEGORY_RUMAH_ID = '550e8400-e29b-41d4-a716-446655440001'
const CATEGORY_AC_ID = '550e8400-e29b-41d4-a716-446655440002'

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

interface SearchServiceDto {
  id: string
  providerId: string
  businessName?: string
  serviceArea?: string
  serviceAreas?: Array<{ id: string; areaName: string; radiusKm: number }>
  categoryId: string
  categoryName: string
  name: string
  description: string
  price: number
  isActive: boolean
}

interface SearchSuccessBody {
  success: true
  data: {
    services: SearchServiceDto[]
    total: number
    filters: Record<string, unknown>
  }
}

interface ApiErrorBody {
  success: false
  error: { code: string; message: string }
}

function buildPublicApp(): Express {
  const app = express()
  const passthroughAuth: RequestHandler = (_req, _res, next) => next()

  app.use('/api', createServiceRouter(passthroughAuth))
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      sendError(res, err.status, err.code, err.message, err.fields)
      return
    }
    sendError(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server.')
  })

  return app
}

async function sendGet<T>(
  app: Express,
  path: string
): Promise<SimulatedResponse<T>> {
  return new Promise((resolve, reject) => {
    const socket = new MockSocket()
    const req = new http.IncomingMessage(
      socket as unknown as import('node:net').Socket
    )
    req.method = 'GET'
    req.url = path
    req.headers = { host: 'localhost' }

    const res = new http.ServerResponse(req)
    res.assignSocket(socket as unknown as import('node:net').Socket)

    res.on('finish', () => {
      try {
        const rawOutput = Buffer.concat(socket.chunks).toString('utf8')
        const splitIndex = rawOutput.indexOf('\r\n\r\n')
        const rawBody =
          splitIndex >= 0 ? rawOutput.slice(splitIndex + 4).trim() : ''
        const parsed = rawBody ? (JSON.parse(rawBody) as T) : ({} as T)
        resolve({ status: res.statusCode, body: parsed })
      } catch (err) {
        reject(err)
      }
    })

    app(req as unknown as Request, res as unknown as Response)
  })
}

const CATEGORY_NAMES: Record<string, string> = {
  [CATEGORY_RUMAH_ID]: 'Perbaikan & Pertukangan Rumah',
  [CATEGORY_AC_ID]: 'Servis Elektronik & AC',
}

const SEED_SERVICES: ServiceListingRow[] = [
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    provider_id: PROVIDER_COBLONG_ID,
    provider_name: 'Pak Rahmat',
    category_id: CATEGORY_RUMAH_ID,
    name: 'Perbaikan Kebocoran Atap & Talang Air',
    description: 'Penggantian genteng pecah dan pelapisan waterproofing.',
    price: 150000,
    is_active: true,
    created_at: '2026-11-05T08:00:00.000Z',
    updated_at: '2026-11-05T08:00:00.000Z',
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    provider_id: PROVIDER_SUKAJADI_ID,
    provider_name: 'Bu Sari',
    category_id: CATEGORY_AC_ID,
    name: 'Cuci AC Split & Pengecekan Tekanan Freon',
    description: 'Pembersihan unit indoor/outdoor AC split 0.5 hingga 2 PK.',
    price: 85000,
    is_active: true,
    created_at: '2026-11-06T08:00:00.000Z',
    updated_at: '2026-11-06T08:00:00.000Z',
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
    provider_id: PROVIDER_COBLONG_ID,
    provider_name: 'Pak Rahmat',
    category_id: CATEGORY_AC_ID,
    name: 'Servis AC Standing Floor',
    description: 'Perawatan AC kapasitas besar untuk kantor atau aula.',
    price: 200000,
    is_active: false,
    created_at: '2026-11-07T08:00:00.000Z',
    updated_at: '2026-11-07T08:00:00.000Z',
  },
]

const SEED_PROVIDER_LOCATIONS: ProviderLocationRow[] = [
  {
    profile_id: PROVIDER_COBLONG_ID,
    business_name: 'Bengkel Bangunan Pak Rahmat',
    service_area: 'Kecamatan Coblong, Bandung',
    service_areas: [
      { id: 'area-1', areaName: 'Kecamatan Coblong', radiusKm: 10 },
      { id: 'area-2', areaName: 'Kecamatan Dago', radiusKm: 15 },
    ],
  },
  {
    profile_id: PROVIDER_SUKAJADI_ID,
    business_name: 'Teknik Dingin Mandiri',
    service_area: 'Kecamatan Sukajadi, Bandung',
    service_areas: [
      { id: 'area-3', areaName: 'Kecamatan Sukajadi', radiusKm: 5 },
      { id: 'area-4', areaName: 'Kecamatan Cicendo', radiusKm: 8 },
    ],
  },
]

function createSearchMemoryStore(): ServiceListingStore {
  return {
    async categoryExists(categoryId) {
      return { exists: Boolean(CATEGORY_NAMES[categoryId]), error: null }
    },
    async findPublic(filter) {
      const data = SEED_SERVICES.filter((row) => row.is_active)
        .filter((row) =>
          filter?.categoryId ? row.category_id === filter.categoryId : true
        )
        .map((row) => ({
          ...row,
          category_name: CATEGORY_NAMES[row.category_id] ?? null,
        }))
      return { data, error: null }
    },
    async findPublicProviderLocations(providerIds) {
      return {
        data: SEED_PROVIDER_LOCATIONS.filter((loc) =>
          providerIds.includes(loc.profile_id)
        ),
        error: null,
      }
    },
    async findByProviderId() {
      return { data: [], error: null }
    },
    async findById() {
      return { data: null, error: null }
    },
    async insert() {
      return { data: null, error: null }
    },
    async updateById() {
      return { data: null, error: null }
    },
    async deleteById() {
      return { data: null, error: null }
    },
  }
}

describe('TPR-3 / TPR-36: Pengujian Hasil Pencarian & Kondisi Kosong (TC-SRC-01 s.d. TC-SRC-15)', () => {
  let app: Express

  beforeEach(() => {
    setServiceListingStoreForTesting(createSearchMemoryStore())
    app = buildPublicApp()
  })

  afterEach(() => {
    setServiceListingStoreForTesting(null)
  })

  it('TC-SRC-01: Mencari jasa berdasarkan kata kunci nama layanan (q=AC) hanya menampilkan layanan aktif yang cocok', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?q=AC'
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 1)
    assert.equal(
      res.body.data.services[0].name,
      'Cuci AC Split & Pengecekan Tekanan Freon'
    )
    assert.equal(res.body.data.services[0].isActive, true)
  })

  it('TC-SRC-02: Mencari jasa berdasarkan nama usaha penyedia secara case-insensitive', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?q=teknik%20dingin'
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 1)
    assert.equal(
      res.body.data.services[0].businessName,
      'Teknik Dingin Mandiri'
    )
  })

  it('TC-SRC-03: Mengambil seluruh layanan publik aktif saat tanpa kata kunci', async () => {
    const res = await sendGet<SearchSuccessBody>(app, '/api/services/search')

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 2)
    assert.ok(res.body.data.services.every((item) => item.isActive))
  })

  it('TC-SRC-04: Memfilter layanan berdasarkan kategori (categoryId)', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      `/api/services/search?categoryId=${CATEGORY_RUMAH_ID}`
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 1)
    assert.equal(res.body.data.services[0].categoryId, CATEGORY_RUMAH_ID)
  })

  it('TC-SRC-05: Memfilter layanan berdasarkan lokasi/kecamatan (location=coblong)', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?location=coblong'
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 1)
    assert.equal(
      res.body.data.services[0].serviceArea,
      'Kecamatan Coblong, Bandung'
    )
  })

  it('TC-SRC-06: Memfilter layanan berdasarkan radius jangkauan maksimal (radiusKm=5)', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?radiusKm=5'
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 1)
    assert.equal(res.body.data.services[0].providerId, PROVIDER_SUKAJADI_ID)
  })

  it('TC-SRC-07: Memfilter layanan dengan kombinasi kategori, lokasi, dan radius bersamaan', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      `/api/services/search?categoryId=${CATEGORY_AC_ID}&location=Sukajadi&radiusKm=10`
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 1)
    assert.equal(res.body.data.services[0].categoryId, CATEGORY_AC_ID)
    assert.equal(
      res.body.data.services[0].serviceArea,
      'Kecamatan Sukajadi, Bandung'
    )
  })

  it('TC-SRC-08: Mengembalikan hasil kosong (total = 0) saat kata kunci tidak cocok', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?q=jasa-tidak-ada-xyz'
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 0)
    assert.deepEqual(res.body.data.services, [])
  })

  it('TC-SRC-09: Mengembalikan hasil kosong saat kombinasi lokasi dan radius tidak terpenuhi', async () => {
    const res = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?location=Coblong&radiusKm=5'
    )

    assert.equal(res.status, 200)
    assert.equal(res.body.data.total, 0)
    assert.deepEqual(res.body.data.services, [])
  })

  it('TC-SRC-10: Menolak format categoryId yang bukan UUID valid (400 INVALID_CATEGORY_ID)', async () => {
    const res = await sendGet<ApiErrorBody>(
      app,
      '/api/services/search?categoryId=bukan-uuid'
    )

    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'INVALID_CATEGORY_ID')
  })

  it('TC-SRC-11: Menolak parameter radiusKm tidak valid (400 INVALID_RADIUS)', async () => {
    const zeroRes = await sendGet<ApiErrorBody>(
      app,
      '/api/services/search?radiusKm=0'
    )
    assert.equal(zeroRes.status, 400)
    assert.equal(zeroRes.body.error.code, 'INVALID_RADIUS')

    const textRes = await sendGet<ApiErrorBody>(
      app,
      '/api/services/search?radiusKm=abc'
    )
    assert.equal(textRes.status, 400)
    assert.equal(textRes.body.error.code, 'INVALID_RADIUS')
  })

  it('TC-SRC-12: Mengubah kata kunci sambil mempertahankan filter kategori dan lokasi aktif', async () => {
    const initialRes = await sendGet<SearchSuccessBody>(
      app,
      `/api/services/search?q=Atap&categoryId=${CATEGORY_RUMAH_ID}&location=Coblong`
    )
    assert.equal(initialRes.body.data.total, 1)

    const updatedKeywordRes = await sendGet<SearchSuccessBody>(
      app,
      `/api/services/search?q=Talang&categoryId=${CATEGORY_RUMAH_ID}&location=Coblong`
    )
    assert.equal(updatedKeywordRes.status, 200)
    assert.equal(updatedKeywordRes.body.data.total, 1)
    assert.equal(updatedKeywordRes.body.data.filters.categoryId, CATEGORY_RUMAH_ID)
    assert.equal(updatedKeywordRes.body.data.filters.location, 'Coblong')
  })

  it('TC-SRC-13: Memperluas radius dari 5 km ke 15 km saat lokasi Coblong tetap aktif', async () => {
    const narrowRes = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?location=Coblong&radiusKm=5'
    )
    assert.equal(narrowRes.body.data.total, 0)

    const widerRes = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?location=Coblong&radiusKm=15'
    )
    assert.equal(widerRes.status, 200)
    assert.equal(widerRes.body.data.total, 1)
    assert.equal(widerRes.body.data.services[0].providerId, PROVIDER_COBLONG_ID)
  })

  it('TC-SRC-14: Menghapus satu filter (location) sambil menjaga filter lain tetap aktif', async () => {
    const bothRes = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?q=AC&location=Coblong'
    )
    assert.equal(bothRes.body.data.total, 0)

    const withoutLocationRes = await sendGet<SearchSuccessBody>(
      app,
      '/api/services/search?q=AC'
    )
    assert.equal(withoutLocationRes.status, 200)
    assert.equal(withoutLocationRes.body.data.total, 1)
    assert.equal(withoutLocationRes.body.data.services[0].providerId, PROVIDER_SUKAJADI_ID)
  })

  it('TC-SRC-15: Mereset seluruh kriteria pencarian mengembalikan semua layanan aktif', async () => {
    const resetRes = await sendGet<SearchSuccessBody>(app, '/api/services')

    assert.equal(resetRes.status, 200)
    assert.equal(resetRes.body.data.total, 2)
    assert.deepEqual(resetRes.body.data.filters, {})
  })
})

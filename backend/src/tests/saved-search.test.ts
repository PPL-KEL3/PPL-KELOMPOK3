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
import { createSavedSearchRouter } from '../routes/saved-search.routes'
import {
  setSavedSearchStoreForTesting,
  type CreateSavedSearchInput,
  type SavedSearchRow,
  type SavedSearchStore,
  type UpdateSavedSearchInput,
} from '../services/saved-search.service'

const CUSTOMER_A_ID = '11111111-1111-4111-8111-111111111111'
const CUSTOMER_B_ID = '22222222-2222-4222-8222-222222222222'
const CUSTOMER_C_ID = '33333333-3333-4333-8333-333333333333'
const PROVIDER_ID = '44444444-4444-4444-8444-444444444444'
const ADMIN_ID = '55555555-5555-4555-8555-555555555555'

const CATEGORY_AC_ID = '550e8400-e29b-41d4-a716-446655440001'
const CATEGORY_RUMAH_ID = '550e8400-e29b-41d4-a716-446655440002'
const UNKNOWN_CATEGORY_ID = '88888888-8888-4888-8888-888888888888'
const UNKNOWN_SAVED_ID = '99999999-9999-4999-8999-999999999999'

const SAVED_A1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const SAVED_A2_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
const SAVED_B1_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'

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

interface ApiErrorBody {
  success: false
  error: { code: string; message: string; fields?: Record<string, string> }
}

interface SavedSearchDtoBody {
  id: string
  customerId: string
  name: string
  keyword: string
  categoryId: string
  categoryName?: string
  location: string
  radiusKm: number | null
}

function buildTestApp(identity: TestIdentity | null): Express {
  const app = express()

  const mockAuthMiddleware: RequestHandler = (
    req: Request,
    _res: Response,
    next: NextFunction
  ) => {
    if (!identity) {
      throw new AppError(
        401,
        'NO_SESSION',
        'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.'
      )
    }

    req.auth = {
      accessToken: `test-token-${identity.id}`,
      remember: false,
      profile: {
        id: identity.id,
        email: `${identity.role}@loka.test`,
        fullName: `Pengguna ${identity.role}`,
        role: identity.role,
        providerVerificationStatus: null,
        providerRejectionReason: null,
      },
    }
    next()
  }

  app.use('/api', createSavedSearchRouter(mockAuthMiddleware))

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
  options: {
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
    path: string
    body?: unknown
  }
): Promise<SimulatedResponse<T>> {
  return new Promise((resolve, reject) => {
    const socket = new MockSocket()
    const req = new http.IncomingMessage(
      socket as unknown as import('node:net').Socket
    )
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
  [CATEGORY_AC_ID]: 'Servis Elektronik & AC',
  [CATEGORY_RUMAH_ID]: 'Perbaikan & Pertukangan Rumah',
}

function createInMemorySavedSearchStore(initialRows: SavedSearchRow[]): {
  store: SavedSearchStore
  rows: SavedSearchRow[]
} {
  const rows: SavedSearchRow[] = initialRows.map((row) => ({ ...row }))
  let sequence = 1

  const withCategoryName = (row: SavedSearchRow): SavedSearchRow => ({
    ...row,
    category_name: row.category_id
      ? CATEGORY_NAMES[row.category_id] ?? null
      : null,
  })

  const store: SavedSearchStore = {
    async categoryExists(categoryId) {
      return { exists: Boolean(CATEGORY_NAMES[categoryId]), error: null }
    },
    async findByCustomerId(customerId) {
      return {
        data: rows
          .filter((row) => row.customer_id === customerId)
          .map(withCategoryName),
        error: null,
      }
    },
    async findById(id) {
      const found = rows.find((row) => row.id === id)
      return { data: found ? withCategoryName(found) : null, error: null }
    },
    async insert(customerId, input: CreateSavedSearchInput) {
      const now = '2026-12-06T12:00:00.000Z'
      const newRow: SavedSearchRow = {
        id: `cccccccc-cccc-4ccc-8ccc-ccccccccccc${sequence++}`,
        customer_id: customerId,
        name: input.name,
        keyword: input.keyword,
        category_id: input.categoryId,
        location: input.location,
        radius_km: input.radiusKm,
        created_at: now,
        updated_at: now,
      }
      rows.push(newRow)
      return { data: withCategoryName(newRow), error: null }
    },
    async updateById(id, input: UpdateSavedSearchInput) {
      const index = rows.findIndex((row) => row.id === id)
      if (index === -1) return { data: null, error: null }

      const current = rows[index]
      const updated: SavedSearchRow = {
        ...current,
        name: input.name !== undefined ? input.name : current.name,
        keyword: input.keyword !== undefined ? input.keyword : current.keyword,
        category_id:
          input.categoryId !== undefined ? input.categoryId : current.category_id,
        location:
          input.location !== undefined ? input.location : current.location,
        radius_km:
          input.radiusKm !== undefined ? input.radiusKm : current.radius_km,
        updated_at: '2026-12-06T13:00:00.000Z',
      }
      rows[index] = updated
      return { data: withCategoryName(updated), error: null }
    },
    async deleteById(id) {
      const index = rows.findIndex((row) => row.id === id)
      if (index === -1) return { data: null, error: null }

      const [deleted] = rows.splice(index, 1)
      return { data: withCategoryName(deleted), error: null }
    },
  }

  return { store, rows }
}

const SEED_SAVED_SEARCHES: SavedSearchRow[] = [
  {
    id: SAVED_A1_ID,
    customer_id: CUSTOMER_A_ID,
    name: 'Servis AC Rutin Sukajadi',
    keyword: 'AC',
    category_id: CATEGORY_AC_ID,
    location: 'Sukajadi',
    radius_km: 10,
    created_at: '2026-12-01T08:00:00.000Z',
    updated_at: '2026-12-01T08:00:00.000Z',
  },
  {
    id: SAVED_A2_ID,
    customer_id: CUSTOMER_A_ID,
    name: 'Tukang Atap Area Coblong',
    keyword: 'Atap',
    category_id: CATEGORY_RUMAH_ID,
    location: 'Coblong',
    radius_km: 15,
    created_at: '2026-12-02T08:00:00.000Z',
    updated_at: '2026-12-02T08:00:00.000Z',
  },
  {
    id: SAVED_B1_ID,
    customer_id: CUSTOMER_B_ID,
    name: 'Pengecatan Dinding Dago',
    keyword: 'Cat',
    category_id: CATEGORY_RUMAH_ID,
    location: 'Dago',
    radius_km: 5,
    created_at: '2026-12-03T08:00:00.000Z',
    updated_at: '2026-12-03T08:00:00.000Z',
  },
]

const customerA: TestIdentity = { id: CUSTOMER_A_ID, role: 'customer' }
const customerB: TestIdentity = { id: CUSTOMER_B_ID, role: 'customer' }
const customerC: TestIdentity = { id: CUSTOMER_C_ID, role: 'customer' }

describe('TPR-4 / TPR-40: Pengujian Saved Search & Kepemilikan Data (TC-SAV-01 s.d. TC-SAV-15)', () => {
  let memory: ReturnType<typeof createInMemorySavedSearchStore>

  beforeEach(() => {
    memory = createInMemorySavedSearchStore(SEED_SAVED_SEARCHES)
    setSavedSearchStoreForTesting(memory.store)
  })

  afterEach(() => {
    setSavedSearchStoreForTesting(null)
  })

  it('TC-SAV-01: Pelanggan dapat menyimpan pencarian baru dengan nama dan kriteria lengkap (201 Created)', async () => {
    const res = await sendRequest<{
      success: boolean
      data: { savedSearch: SavedSearchDtoBody }
    }>(buildTestApp(customerA), {
      method: 'POST',
      path: '/api/saved-searches',
      body: {
        name: '  Servis   Kulkas   Dago ',
        keyword: 'Kulkas',
        categoryId: CATEGORY_AC_ID,
        location: 'Dago',
        radiusKm: 10,
      },
    })

    assert.equal(res.status, 201)
    assert.equal(res.body.data.savedSearch.name, 'Servis Kulkas Dago')
    assert.equal(res.body.data.savedSearch.customerId, CUSTOMER_A_ID)
    assert.equal(res.body.data.savedSearch.radiusKm, 10)
    assert.equal(memory.rows.length, 4)
  })

  it('TC-SAV-02: Menolak penyimpanan dengan nama kosong atau kurang dari 2 karakter (400 VALIDATION_ERROR)', async () => {
    const app = buildTestApp(customerA)

    const emptyRes = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/saved-searches',
      body: { name: '   ', keyword: 'AC' },
    })
    assert.equal(emptyRes.status, 400)
    assert.equal(emptyRes.body.error.code, 'VALIDATION_ERROR')
    assert.equal(
      emptyRes.body.error.fields?.name,
      'Nama pencarian tersimpan wajib diisi.'
    )

    const shortRes = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/saved-searches',
      body: { name: 'A', keyword: 'AC' },
    })
    assert.equal(shortRes.status, 400)
    assert.equal(
      shortRes.body.error.fields?.name,
      'Nama pencarian minimal 2 karakter.'
    )
  })

  it('TC-SAV-03: Menolak penyimpanan jika seluruh kriteria pencarian kosong (400 VALIDATION_ERROR)', async () => {
    const res = await sendRequest<ApiErrorBody>(buildTestApp(customerA), {
      method: 'POST',
      path: '/api/saved-searches',
      body: {
        name: 'Pencarian Tanpa Kriteria',
        keyword: '',
        categoryId: '',
        location: '',
        radiusKm: '',
      },
    })

    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.ok(res.body.error.fields?.criteria)
    assert.equal(memory.rows.length, 3)
  })

  it('TC-SAV-04: Menolak radius tidak valid dan referensi kategori yang tidak terdaftar (400)', async () => {
    const app = buildTestApp(customerA)

    const badRadiusRes = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/saved-searches',
      body: { name: 'Radius Nol', keyword: 'AC', radiusKm: 0 },
    })
    assert.equal(badRadiusRes.status, 400)
    assert.equal(badRadiusRes.body.error.code, 'VALIDATION_ERROR')
    assert.ok(badRadiusRes.body.error.fields?.radiusKm)

    const badCategoryRes = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/saved-searches',
      body: { name: 'Kategori Asing', categoryId: UNKNOWN_CATEGORY_ID },
    })
    assert.equal(badCategoryRes.status, 400)
    assert.equal(badCategoryRes.body.error.code, 'INVALID_CATEGORY_REFERENCE')
  })

  it('TC-SAV-05: Pelanggan hanya melihat daftar pencarian tersimpan miliknya sendiri (200 OK)', async () => {
    const res = await sendRequest<{
      success: boolean
      data: { savedSearches: SavedSearchDtoBody[] }
    }>(buildTestApp(customerA), {
      method: 'GET',
      path: '/api/saved-searches',
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.savedSearches.length, 2)
    assert.ok(
      res.body.data.savedSearches.every(
        (item) => item.customerId === CUSTOMER_A_ID
      )
    )
    assert.ok(
      !res.body.data.savedSearches.some((item) => item.id === SAVED_B1_ID)
    )
  })

  it('TC-SAV-06: Menampilkan array kosong bagi pelanggan yang belum memiliki pencarian tersimpan (200 OK)', async () => {
    const res = await sendRequest<{
      success: boolean
      data: { savedSearches: SavedSearchDtoBody[] }
    }>(buildTestApp(customerC), {
      method: 'GET',
      path: '/api/saved-searches',
    })

    assert.equal(res.status, 200)
    assert.deepEqual(res.body.data.savedSearches, [])
  })

  it('TC-SAV-07: Pelanggan dapat mengubah nama dan kriteria pencarian tersimpan miliknya (200 OK)', async () => {
    const res = await sendRequest<{
      success: boolean
      data: { savedSearch: SavedSearchDtoBody }
    }>(buildTestApp(customerA), {
      method: 'PATCH',
      path: `/api/saved-searches/${SAVED_A1_ID}`,
      body: {
        name: 'Servis AC & Kulkas Dago',
        location: 'Dago',
        radiusKm: 15,
      },
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.savedSearch.name, 'Servis AC & Kulkas Dago')
    assert.equal(res.body.data.savedSearch.location, 'Dago')
    assert.equal(res.body.data.savedSearch.radiusKm, 15)
  })

  it('TC-SAV-08: Menolak pembaruan jika ID tidak terdaftar (404) atau jika semua kriteria dikosongkan (400)', async () => {
    const app = buildTestApp(customerA)

    const notFoundRes = await sendRequest<ApiErrorBody>(app, {
      method: 'PATCH',
      path: `/api/saved-searches/${UNKNOWN_SAVED_ID}`,
      body: { name: 'Nama Baru' },
    })
    assert.equal(notFoundRes.status, 404)
    assert.equal(notFoundRes.body.error.code, 'SAVED_SEARCH_NOT_FOUND')

    const emptyCriteriaRes = await sendRequest<ApiErrorBody>(app, {
      method: 'PATCH',
      path: `/api/saved-searches/${SAVED_A1_ID}`,
      body: { keyword: '', categoryId: '', location: '', radiusKm: '' },
    })
    assert.equal(emptyCriteriaRes.status, 400)
    assert.equal(emptyCriteriaRes.body.error.code, 'VALIDATION_ERROR')
  })

  it('TC-SAV-09: Pelanggan dapat menghapus pencarian tersimpan miliknya sendiri (200 OK)', async () => {
    const res = await sendRequest<{
      success: boolean
      data: { deletedId: string }
    }>(buildTestApp(customerA), {
      method: 'DELETE',
      path: `/api/saved-searches/${SAVED_A2_ID}`,
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.deletedId, SAVED_A2_ID)
    assert.equal(memory.rows.length, 2)
  })

  it('TC-SAV-10: Menolak penghapusan jika ID tidak terdaftar (404 SAVED_SEARCH_NOT_FOUND)', async () => {
    const res = await sendRequest<ApiErrorBody>(buildTestApp(customerA), {
      method: 'DELETE',
      path: `/api/saved-searches/${UNKNOWN_SAVED_ID}`,
    })

    assert.equal(res.status, 404)
    assert.equal(res.body.error.code, 'SAVED_SEARCH_NOT_FOUND')
    assert.equal(memory.rows.length, 3)
  })

  it('TC-SAV-11: Mencegah Pelanggan B membaca detail pencarian tersimpan milik Pelanggan A (403 SAVED_SEARCH_OWNERSHIP_FORBIDDEN)', async () => {
    const res = await sendRequest<ApiErrorBody>(buildTestApp(customerB), {
      method: 'GET',
      path: `/api/saved-searches/${SAVED_A1_ID}`,
    })

    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'SAVED_SEARCH_OWNERSHIP_FORBIDDEN')
  })

  it('TC-SAV-12: Mencegah Pelanggan B mengubah pencarian tersimpan milik Pelanggan A (403 SAVED_SEARCH_OWNERSHIP_FORBIDDEN)', async () => {
    const res = await sendRequest<ApiErrorBody>(buildTestApp(customerB), {
      method: 'PATCH',
      path: `/api/saved-searches/${SAVED_A1_ID}`,
      body: { name: 'Diambil Alih Pelanggan B' },
    })

    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'SAVED_SEARCH_OWNERSHIP_FORBIDDEN')

    const original = memory.rows.find((row) => row.id === SAVED_A1_ID)
    assert.equal(original?.name, 'Servis AC Rutin Sukajadi')
  })

  it('TC-SAV-13: Mencegah Pelanggan B menghapus pencarian tersimpan milik Pelanggan A (403 SAVED_SEARCH_OWNERSHIP_FORBIDDEN)', async () => {
    const res = await sendRequest<ApiErrorBody>(buildTestApp(customerB), {
      method: 'DELETE',
      path: `/api/saved-searches/${SAVED_A1_ID}`,
    })

    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'SAVED_SEARCH_OWNERSHIP_FORBIDDEN')
    assert.equal(memory.rows.length, 3)
  })

  it('TC-SAV-14: Menolak akses tanpa sesi login (401 NO_SESSION)', async () => {
    const res = await sendRequest<ApiErrorBody>(buildTestApp(null), {
      method: 'GET',
      path: '/api/saved-searches',
    })

    assert.equal(res.status, 401)
    assert.equal(res.body.error.code, 'NO_SESSION')
  })

  it('TC-SAV-15: Menolak akses oleh role non-pelanggan (provider & admin -> 403 FORBIDDEN)', async () => {
    const providerRes = await sendRequest<ApiErrorBody>(
      buildTestApp({ id: PROVIDER_ID, role: 'provider' }),
      { method: 'GET', path: '/api/saved-searches' }
    )
    assert.equal(providerRes.status, 403)
    assert.equal(providerRes.body.error.code, 'FORBIDDEN')

    const adminRes = await sendRequest<ApiErrorBody>(
      buildTestApp({ id: ADMIN_ID, role: 'admin' }),
      {
        method: 'POST',
        path: '/api/saved-searches',
        body: { name: 'Admin Test', keyword: 'AC' },
      }
    )
    assert.equal(adminRes.status, 403)
    assert.equal(adminRes.body.error.code, 'FORBIDDEN')
  })
})

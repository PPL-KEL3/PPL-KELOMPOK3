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
import { createAddOnRouter } from '../routes/addon.routes'
import {
  setAddOnStoreForTesting,
  type AddOnRow,
  type AddOnStore,
  type CreateAddOnInput,
  type UpdateAddOnInput,
} from '../services/addon.service'
import { mapServiceListingDatabaseError } from '../services/service-listing.service'

const PROVIDER_A_ID = '11111111-1111-4111-8111-111111111111'
const PROVIDER_B_ID = '22222222-2222-4222-8222-222222222222'
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333'
const SERVICE_A_ACTIVE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
const SERVICE_A_INACTIVE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
const SERVICE_A_EMPTY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'
const SERVICE_B_ACTIVE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999'

const AO_TALANG_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
const AO_JAMUR_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'
const AO_SURVEI_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'
const AO_DELETED_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc4'
const AO_INACTIVE_SVC_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc5'

type TestRole = 'admin' | 'customer' | 'provider'

interface TestIdentity {
  id: string
  role: TestRole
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

interface AddOnDtoBody {
  id: string
  serviceId: string
  name: string
  description: string | null
  price: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

type ListBody = { success: boolean; data: { addOns: AddOnDtoBody[] } }
type ItemBody = {
  success: boolean
  data: { addOn: AddOnDtoBody; message: string }
}
type DeleteBody = {
  success: boolean
  data: { deletedId: string; addOn: AddOnDtoBody; message: string }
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
        'Kamu belum masuk. Silakan login terlebih dahulu.'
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
        providerVerificationStatus:
          identity.role === 'provider' ? 'verified' : null,
        providerRejectionReason: null,
      },
    }
    next()
  }

  app.use('/api', createAddOnRouter(mockAuthMiddleware))

  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      if (err instanceof AppError) {
        sendError(res, err.status, err.code, err.message, err.fields)
        return
      }
      sendError(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server.')
    }
  )

  return app
}

async function sendRequest<T>(
  app: Express,
  options: {
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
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
        resolve({
          status: res.statusCode,
          body: rawBody ? (JSON.parse(rawBody) as T) : ({} as T),
        })
      } catch (err) {
        reject(err)
      }
    })

    app(req as unknown as Request, res as unknown as Response)
  })
}

interface ServiceSeed {
  id: string
  provider_id: string
  is_active: boolean
}

const SEED_SERVICES: ServiceSeed[] = [
  { id: SERVICE_A_ACTIVE_ID, provider_id: PROVIDER_A_ID, is_active: true },
  { id: SERVICE_A_INACTIVE_ID, provider_id: PROVIDER_A_ID, is_active: false },
  { id: SERVICE_A_EMPTY_ID, provider_id: PROVIDER_A_ID, is_active: true },
  { id: SERVICE_B_ACTIVE_ID, provider_id: PROVIDER_B_ID, is_active: true },
]

function addOn(
  id: string,
  serviceId: string,
  name: string,
  price: number,
  isActive: boolean,
  createdAt: string,
  deletedAt: string | null = null
): AddOnRow {
  return {
    id,
    service_id: serviceId,
    name,
    description: `Deskripsi ${name}.`,
    price,
    is_active: isActive,
    deleted_at: deletedAt,
    created_at: createdAt,
    updated_at: createdAt,
  }
}

const SEED_ADDONS: AddOnRow[] = [
  addOn(
    AO_TALANG_ID,
    SERVICE_A_ACTIVE_ID,
    'Pembersihan Talang',
    120000,
    true,
    '2026-12-01T08:00:00.000Z'
  ),
  addOn(
    AO_JAMUR_ID,
    SERVICE_A_ACTIVE_ID,
    'Lapisan Anti Jamur',
    45000,
    true,
    '2026-12-01T09:00:00.000Z'
  ),
  addOn(
    AO_SURVEI_ID,
    SERVICE_A_ACTIVE_ID,
    'Uji Siram Bertekanan',
    150000,
    false,
    '2026-12-01T10:00:00.000Z'
  ),
  addOn(
    AO_DELETED_ID,
    SERVICE_A_ACTIVE_ID,
    'Layanan Lama',
    35000,
    true,
    '2026-11-30T08:00:00.000Z',
    '2026-11-30T12:00:00.000Z'
  ),
  addOn(
    AO_INACTIVE_SVC_ID,
    SERVICE_A_INACTIVE_ID,
    'Tersembunyi',
    55000,
    true,
    '2026-12-01T08:00:00.000Z'
  ),
]

/**
 * Store in-memory yang meniru perilaku Supabase + RLS migrasi 20261201000000_service_add_ons:
 * - publik: add-on aktif, belum dihapus, dari jasa aktif;
 * - pemilik: semua add-on di jasanya (backend memfilter deleted_at);
 * - tulis hanya untuk pemilik jasa; nama unik parsial per jasa (where deleted_at is null -> 23505).
 */
function createInMemoryAddOnStore(): { store: AddOnStore; rows: AddOnRow[] } {
  const services = SEED_SERVICES.map((row) => ({ ...row }))
  const rows: AddOnRow[] = SEED_ADDONS.map((row) => ({ ...row }))
  let sequence = 1
  let clock = 0

  const userOf = (token: string) => token.replace('test-token-', '')
  const serviceOf = (id: string) => services.find((s) => s.id === id)
  const isOwner = (serviceId: string, token: string) =>
    serviceOf(serviceId)?.provider_id === userOf(token)
  const publicVisible = (row: AddOnRow) =>
    row.is_active &&
    !row.deleted_at &&
    Boolean(serviceOf(row.service_id)?.is_active)
  const canSee = (row: AddOnRow, token: string) =>
    isOwner(row.service_id, token) || publicVisible(row)
  const sortRows = (list: AddOnRow[]) =>
    [...list].sort(
      (a, b) => a.price - b.price || a.created_at.localeCompare(b.created_at)
    )
  const nameTaken = (serviceId: string, name: string, exceptId?: string) =>
    rows.some(
      (r) =>
        r.service_id === serviceId &&
        !r.deleted_at &&
        r.id !== exceptId &&
        r.name.trim().toLowerCase() === name.trim().toLowerCase()
    )
  const nextTimestamp = () =>
    `2026-12-02T00:00:${String(clock++).padStart(2, '0')}.000Z`

  const store: AddOnStore = {
    async isServicePubliclyVisible(serviceId) {
      return { data: Boolean(serviceOf(serviceId)?.is_active), error: null }
    },

    async findServiceOwner(serviceId, accessToken) {
      const service = serviceOf(serviceId)
      const visible =
        service &&
        (service.is_active || service.provider_id === userOf(accessToken))
      return {
        data: visible
          ? { id: service.id, provider_id: service.provider_id }
          : null,
        error: null,
      }
    },

    async findPublicByServiceId(serviceId) {
      return {
        data: sortRows(
          rows.filter((r) => r.service_id === serviceId && publicVisible(r))
        ),
        error: null,
      }
    },

    async findByServiceId(serviceId, accessToken) {
      return {
        data: sortRows(
          rows.filter(
            (r) =>
              r.service_id === serviceId &&
              !r.deleted_at &&
              canSee(r, accessToken)
          )
        ),
        error: null,
      }
    },

    async findById(id, accessToken) {
      const found = rows.find(
        (r) => r.id === id && !r.deleted_at && canSee(r, accessToken)
      )
      return { data: found ? { ...found } : null, error: null }
    },

    async insert(input: CreateAddOnInput, accessToken) {
      if (!isOwner(input.serviceId, accessToken)) {
        return { data: null, error: { code: '42501' } }
      }
      if (nameTaken(input.serviceId, input.name)) {
        return { data: null, error: { code: '23505' } }
      }
      const now = nextTimestamp()
      const row: AddOnRow = {
        id: `ffffffff-ffff-4fff-8fff-${String(sequence++).padStart(12, '0')}`,
        service_id: input.serviceId,
        name: input.name,
        description: input.description,
        price: input.price,
        is_active: input.isActive,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      }
      rows.push(row)
      return { data: { ...row }, error: null }
    },

    async updateById(id, input: UpdateAddOnInput, accessToken) {
      const row = rows.find((r) => r.id === id && !r.deleted_at)
      if (!row || !isOwner(row.service_id, accessToken)) {
        return { data: null, error: null }
      }
      if (input.name !== undefined && nameTaken(row.service_id, input.name, id)) {
        return { data: null, error: { code: '23505' } }
      }
      if (input.name !== undefined) row.name = input.name
      if (input.description !== undefined) row.description = input.description
      if (input.price !== undefined) row.price = input.price
      if (input.isActive !== undefined) row.is_active = input.isActive
      row.updated_at = nextTimestamp()
      return { data: { ...row }, error: null }
    },

    async softDeleteById(id, accessToken) {
      const row = rows.find((r) => r.id === id && !r.deleted_at)
      if (!row || !isOwner(row.service_id, accessToken)) {
        return { data: null, error: null }
      }
      row.deleted_at = nextTimestamp()
      row.updated_at = row.deleted_at
      return { data: { ...row }, error: null }
    },
  }

  return { store, rows }
}

const providerA: TestIdentity = { id: PROVIDER_A_ID, role: 'provider' }
const providerB: TestIdentity = { id: PROVIDER_B_ID, role: 'provider' }
const customer: TestIdentity = { id: CUSTOMER_ID, role: 'customer' }

const validPayload = (overrides: Record<string, unknown> = {}) => ({
  serviceId: SERVICE_A_ACTIVE_ID,
  name: 'Disinfektan Ekstra',
  description: 'Penyemprotan cairan disinfektan khusus.',
  price: 65000,
  isActive: true,
  ...overrides,
})

describe('TPR-7 / TPR-52: Pengujian Alur Pengelolaan Layanan Tambahan (TC-ADD-01 s.d. TC-ADD-25)', () => {
  let memory: ReturnType<typeof createInMemoryAddOnStore>

  beforeEach(() => {
    memory = createInMemoryAddOnStore()
    setAddOnStoreForTesting(memory.store)
  })

  afterEach(() => {
    setAddOnStoreForTesting(null)
  })

  it('TC-ADD-01: Penyedia menambah add-on aktif dengan normalisasi spasi nama (201 Created)', async () => {
    const app = buildTestApp(providerA)
    const res = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({
        name: '  Penggantian   Pipa PVC  ',
        price: 95000,
      }),
    })

    assert.equal(res.status, 201)
    assert.equal(res.body.success, true)
    assert.equal(res.body.data.addOn.name, 'Penggantian Pipa PVC')
    assert.equal(res.body.data.addOn.price, 95000)
    assert.equal(res.body.data.addOn.isActive, true)
    assert.equal(res.body.data.addOn.serviceId, SERVICE_A_ACTIVE_ID)
    assert.equal(
      res.body.data.message,
      'Layanan tambahan "Penggantian Pipa PVC" ditambahkan.'
    )
  })

  it('TC-ADD-02: Penyedia menambah add-on nonaktif dengan deskripsi kosong (201 Created)', async () => {
    const app = buildTestApp(providerA)
    const res = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({
        name: 'Kapasitor Cadangan',
        description: '   ',
        price: 175000,
        isActive: false,
      }),
    })

    assert.equal(res.status, 201)
    assert.equal(res.body.data.addOn.isActive, false)
    assert.equal(res.body.data.addOn.description, null)
  })

  it('TC-ADD-03: Penyedia melihat seluruh add-on jasanya (>10 item, aktif + nonaktif, tanpa soft-delete) urut termurah', async () => {
    const app = buildTestApp(providerA)
    for (let i = 1; i <= 10; i += 1) {
      const created = await sendRequest<ItemBody>(app, {
        method: 'POST',
        path: '/api/add-ons',
        body: validPayload({
          name: `Ekstra Ke-${i}`,
          price: 10000 + i * 1000,
        }),
      })
      assert.equal(created.status, 201)
    }

    const res = await sendRequest<ListBody>(app, {
      method: 'GET',
      path: `/api/add-ons/mine?serviceId=${SERVICE_A_ACTIVE_ID}`,
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.addOns.length, 13)
    assert.ok(res.body.data.addOns.every((item) => item.id !== AO_DELETED_ID))
    for (let i = 1; i < res.body.data.addOns.length; i += 1) {
      assert.ok(
        res.body.data.addOns[i - 1].price <= res.body.data.addOns[i].price
      )
    }
  })

  it('TC-ADD-04: Pengunjung tanpa login hanya melihat add-on aktif dari jasa aktif, urut harga termurah', async () => {
    const app = buildTestApp(null)
    const res = await sendRequest<ListBody>(app, {
      method: 'GET',
      path: `/api/services/${SERVICE_A_ACTIVE_ID}/add-ons`,
    })

    assert.equal(res.status, 200)
    assert.deepEqual(
      res.body.data.addOns.map((item) => ({
        name: item.name,
        price: item.price,
      })),
      [
        { name: 'Lapisan Anti Jamur', price: 45000 },
        { name: 'Pembersihan Talang', price: 120000 },
      ]
    )
  })

  it('TC-ADD-05: Jasa aktif tanpa add-on aktif mengembalikan array kosong (200 OK)', async () => {
    const app = buildTestApp(null)
    const res = await sendRequest<ListBody>(app, {
      method: 'GET',
      path: `/api/services/${SERVICE_A_EMPTY_ID}/add-ons`,
    })

    assert.equal(res.status, 200)
    assert.deepEqual(res.body.data.addOns, [])
  })

  it('TC-ADD-06: Jasa nonaktif atau tidak terdaftar ditolak di endpoint publik (404 SERVICE_NOT_FOUND)', async () => {
    const app = buildTestApp(null)
    const inactive = await sendRequest<ApiErrorBody>(app, {
      method: 'GET',
      path: `/api/services/${SERVICE_A_INACTIVE_ID}/add-ons`,
    })
    const missing = await sendRequest<ApiErrorBody>(app, {
      method: 'GET',
      path: `/api/services/${UNKNOWN_ID}/add-ons`,
    })

    assert.equal(inactive.status, 404)
    assert.equal(inactive.body.error.code, 'SERVICE_NOT_FOUND')
    assert.equal(missing.status, 404)
    assert.equal(missing.body.error.code, 'SERVICE_NOT_FOUND')
  })

  it('TC-ADD-07: Menolak ID jasa bukan UUID pada endpoint publik (400 INVALID_SERVICE_ID)', async () => {
    const app = buildTestApp(null)
    const res = await sendRequest<ApiErrorBody>(app, {
      method: 'GET',
      path: '/api/services/bukan-uuid/add-ons',
    })

    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'INVALID_SERVICE_ID')
  })

  it('TC-ADD-08: Penyedia mengubah nama, deskripsi, dan harga add-on miliknya; updatedAt diperbarui', async () => {
    const app = buildTestApp(providerA)
    const before = memory.rows.find((row) => row.id === AO_TALANG_ID)!.updated_at

    const res = await sendRequest<ItemBody>(app, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_TALANG_ID}`,
      body: {
        name: 'Pembersihan Talang Plus',
        description: 'Angkat daun, lumpur, dan cek sambungan.',
        price: 85000,
      },
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.addOn.name, 'Pembersihan Talang Plus')
    assert.equal(
      res.body.data.addOn.description,
      'Angkat daun, lumpur, dan cek sambungan.'
    )
    assert.equal(res.body.data.addOn.price, 85000)
    assert.notEqual(res.body.data.addOn.updatedAt, before)
    assert.equal(res.body.data.message, 'Perubahan layanan tambahan disimpan.')
  })

  it('TC-ADD-09: Menolak update add-on tidak terdaftar (404), ID invalid (400), atau body kosong (400)', async () => {
    const app = buildTestApp(providerA)

    const notFound = await sendRequest<ApiErrorBody>(app, {
      method: 'PATCH',
      path: `/api/add-ons/${UNKNOWN_ID}`,
      body: { price: 50000 },
    })
    const invalidId = await sendRequest<ApiErrorBody>(app, {
      method: 'PATCH',
      path: '/api/add-ons/abc',
      body: { price: 50000 },
    })
    const emptyBody = await sendRequest<ApiErrorBody>(app, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_TALANG_ID}`,
      body: {},
    })

    assert.equal(notFound.status, 404)
    assert.equal(notFound.body.error.code, 'ADDON_NOT_FOUND')
    assert.equal(invalidId.status, 400)
    assert.equal(invalidId.body.error.code, 'INVALID_ADDON_ID')
    assert.equal(emptyBody.status, 400)
    assert.equal(emptyBody.body.error.code, 'VALIDATION_ERROR')
  })

  it('TC-ADD-10: Menolak pemindahan serviceId saat PATCH (400 VALIDATION_ERROR)', async () => {
    const app = buildTestApp(providerA)
    const res = await sendRequest<ApiErrorBody>(app, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_TALANG_ID}`,
      body: { serviceId: SERVICE_A_EMPTY_ID, price: 60000 },
    })

    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.equal(
      res.body.error.fields?.serviceId,
      'Layanan tambahan tidak bisa dipindahkan ke jasa lain.'
    )
  })

  it('TC-ADD-12: Penyedia menonaktifkan add-on dan add-on hilang dari endpoint publik', async () => {
    const app = buildTestApp(providerA)
    const res = await sendRequest<ItemBody>(app, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_JAMUR_ID}`,
      body: { isActive: false },
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.addOn.isActive, false)

    const pub = await sendRequest<ListBody>(buildTestApp(null), {
      method: 'GET',
      path: `/api/services/${SERVICE_A_ACTIVE_ID}/add-ons`,
    })
    assert.deepEqual(
      pub.body.data.addOns.map((item) => item.id),
      [AO_TALANG_ID]
    )
  })

  it('TC-ADD-13: Penyedia mengaktifkan lagi add-on nonaktif dan kembali tampil di publik', async () => {
    const app = buildTestApp(providerA)
    const res = await sendRequest<ItemBody>(app, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_SURVEI_ID}`,
      body: { isActive: true },
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.addOn.isActive, true)

    const pub = await sendRequest<ListBody>(buildTestApp(null), {
      method: 'GET',
      path: `/api/services/${SERVICE_A_ACTIVE_ID}/add-ons`,
    })
    assert.ok(pub.body.data.addOns.some((item) => item.id === AO_SURVEI_ID))
  })

  it('TC-ADD-14: Soft delete menghilangkan add-on dari daftar penyedia & publik, baris tetap ada dengan deleted_at', async () => {
    const app = buildTestApp(providerA)
    const res = await sendRequest<DeleteBody>(app, {
      method: 'DELETE',
      path: `/api/add-ons/${AO_JAMUR_ID}`,
    })

    assert.equal(res.status, 200)
    assert.equal(res.body.data.deletedId, AO_JAMUR_ID)
    assert.equal(
      res.body.data.message,
      'Layanan tambahan "Lapisan Anti Jamur" dihapus.'
    )

    const stored = memory.rows.find((row) => row.id === AO_JAMUR_ID)
    assert.ok(stored && stored.deleted_at)

    const mine = await sendRequest<ListBody>(app, {
      method: 'GET',
      path: `/api/add-ons/mine?serviceId=${SERVICE_A_ACTIVE_ID}`,
    })
    assert.ok(mine.body.data.addOns.every((item) => item.id !== AO_JAMUR_ID))

    const pub = await sendRequest<ListBody>(buildTestApp(null), {
      method: 'GET',
      path: `/api/services/${SERVICE_A_ACTIVE_ID}/add-ons`,
    })
    assert.ok(pub.body.data.addOns.every((item) => item.id !== AO_JAMUR_ID))
  })

  it('TC-ADD-15: Nama add-on yang sudah di-soft-delete dapat dipakai kembali di jasa yang sama (201)', async () => {
    const app = buildTestApp(providerA)
    const deleted = await sendRequest<DeleteBody>(app, {
      method: 'DELETE',
      path: `/api/add-ons/${AO_TALANG_ID}`,
    })
    assert.equal(deleted.status, 200)

    const recreated = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({
        name: 'Pembersihan Talang',
        price: 80000,
      }),
    })

    assert.equal(recreated.status, 201)
    assert.notEqual(recreated.body.data.addOn.id, AO_TALANG_ID)
    assert.equal(recreated.body.data.addOn.name, 'Pembersihan Talang')
  })

  it('TC-ADD-16: Menolak penghapusan add-on yang sudah dihapus atau tidak terdaftar (404 ADDON_NOT_FOUND)', async () => {
    const app = buildTestApp(providerA)
    const alreadyDeleted = await sendRequest<ApiErrorBody>(app, {
      method: 'DELETE',
      path: `/api/add-ons/${AO_DELETED_ID}`,
    })
    const unknown = await sendRequest<ApiErrorBody>(app, {
      method: 'DELETE',
      path: `/api/add-ons/${UNKNOWN_ID}`,
    })

    assert.equal(alreadyDeleted.status, 404)
    assert.equal(alreadyDeleted.body.error.code, 'ADDON_NOT_FOUND')
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.error.code, 'ADDON_NOT_FOUND')
  })

  it('TC-ADD-17: Memetakan FK 23503 service_add_ons ke 409 SERVICE_HAS_ADDONS tanpa merusak regresi SERVICE_HAS_PACKAGES', () => {
    const addOnErr = mapServiceListingDatabaseError('delete', {
      code: '23503',
      details:
        'Key (id)=(...) is still referenced from table "service_add_ons".',
    })
    assert.equal(addOnErr.status, 409)
    assert.equal(addOnErr.code, 'SERVICE_HAS_ADDONS')
    assert.equal(
      addOnErr.message,
      'Jasa ini masih punya layanan tambahan, nonaktifkan saja.'
    )

    const pkgFallback = mapServiceListingDatabaseError('delete', {
      code: '23503',
    })
    assert.equal(pkgFallback.status, 409)
    assert.equal(pkgFallback.code, 'SERVICE_HAS_PACKAGES')

    const bookingErr = mapServiceListingDatabaseError('delete', {
      code: '23503',
      details: 'Key (id)=(...) is still referenced from table "bookings".',
    })
    assert.equal(bookingErr.status, 409)
    assert.equal(bookingErr.code, 'SERVICE_IN_USE')
  })

  it('TC-ADD-18: Menolak serviceId kosong atau bukan UUID pada POST /add-ons dan GET /add-ons/mine', async () => {
    const app = buildTestApp(providerA)

    const emptyCreate = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ serviceId: '' }),
    })
    const invalidCreate = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ serviceId: 'not-a-uuid' }),
    })
    const invalidMine = await sendRequest<ApiErrorBody>(app, {
      method: 'GET',
      path: '/api/add-ons/mine?serviceId=abc',
    })

    assert.equal(emptyCreate.status, 400)
    assert.equal(emptyCreate.body.error.code, 'VALIDATION_ERROR')
    assert.ok(emptyCreate.body.error.fields?.serviceId)

    assert.equal(invalidCreate.status, 400)
    assert.equal(invalidCreate.body.error.code, 'VALIDATION_ERROR')
    assert.ok(invalidCreate.body.error.fields?.serviceId)

    assert.equal(invalidMine.status, 400)
    assert.equal(invalidMine.body.error.code, 'INVALID_SERVICE_ID')
  })

  it('TC-ADD-19: Validasi panjang nama add-on (BVA 2 nilai teks: kosong, 2, 3, 100, 101 karakter)', async () => {
    const app = buildTestApp(providerA)

    for (const invalidName of ['   ', 'AB', 'A'.repeat(101)]) {
      const res = await sendRequest<ApiErrorBody>(app, {
        method: 'POST',
        path: '/api/add-ons',
        body: validPayload({ name: invalidName }),
      })
      assert.equal(res.status, 400)
      assert.equal(res.body.error.code, 'VALIDATION_ERROR')
      assert.ok(res.body.error.fields?.name)
    }

    const minOk = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ name: 'ABC' }),
    })
    const maxOk = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ name: 'B'.repeat(100) }),
    })

    assert.equal(minOk.status, 201)
    assert.equal(maxOk.status, 201)
  })

  it('TC-ADD-20: Validasi nominal harga add-on (BVA 3 nilai: Rp 1.000 - Rp 100.000.000, tolak Rp 0/negatif/desimal)', async () => {
    const app = buildTestApp(providerA)

    for (const invalidPrice of [
      '',
      0,
      999,
      -5000,
      100000001,
      1500.5,
      '1500.5',
      '100.50',
      '1..000',
      'abc',
    ]) {
      const res = await sendRequest<ApiErrorBody>(app, {
        method: 'POST',
        path: '/api/add-ons',
        body: validPayload({ price: invalidPrice }),
      })
      assert.equal(res.status, 400)
      assert.equal(res.body.error.code, 'VALIDATION_ERROR')
      assert.ok(res.body.error.fields?.price)
    }

    const minOk = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ name: 'Harga Minimum', price: 1000 }),
    })
    const maxOk = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ name: 'Harga Maksimum', price: 100000000 }),
    })

    assert.equal(minOk.status, 201)
    assert.equal(maxOk.status, 201)
  })

  it('TC-ADD-21: Validasi deskripsi add-on (maks 500 karakter & tipe string)', async () => {
    const app = buildTestApp(providerA)

    const tooLong = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ description: 'D'.repeat(501) }),
    })
    const nonString = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ description: 12345 }),
    })
    const exact500 = await sendRequest<ItemBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({
        name: 'Deskripsi Pas 500',
        description: 'D'.repeat(500),
      }),
    })

    assert.equal(tooLong.status, 400)
    assert.equal(tooLong.body.error.code, 'VALIDATION_ERROR')
    assert.equal(
      tooLong.body.error.fields?.description,
      'Deskripsi layanan tambahan maksimal 500 karakter.'
    )
    assert.equal(nonString.status, 400)
    assert.equal(nonString.body.error.code, 'VALIDATION_ERROR')
    assert.equal(exact500.status, 201)
  })

  it('TC-ADD-22: Menolak nama add-on duplikat (case-insensitive + spasi) pada POST & PATCH', async () => {
    const app = buildTestApp(providerA)

    const dupCreate = await sendRequest<ApiErrorBody>(app, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ name: 'pembersihan   talang' }),
    })
    const dupUpdate = await sendRequest<ApiErrorBody>(app, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_JAMUR_ID}`,
      body: { name: 'PEMBERSIHAN TALANG' },
    })

    assert.equal(dupCreate.status, 409)
    assert.equal(dupCreate.body.error.code, 'DUPLICATE_ADDON_NAME')
    assert.equal(
      dupCreate.body.error.fields?.name,
      'Nama layanan tambahan sudah dipakai di jasa ini.'
    )

    assert.equal(dupUpdate.status, 409)
    assert.equal(dupUpdate.body.error.code, 'DUPLICATE_ADDON_NAME')
  })

  it('TC-ADD-23: Menolak akses privat & tulis tanpa sesi (401 NO_SESSION) dan oleh customer (403 FORBIDDEN)', async () => {
    const anonApp = buildTestApp(null)
    const custApp = buildTestApp(customer)

    const anonMine = await sendRequest<ApiErrorBody>(anonApp, {
      method: 'GET',
      path: `/api/add-ons/mine?serviceId=${SERVICE_A_ACTIVE_ID}`,
    })
    const anonPost = await sendRequest<ApiErrorBody>(anonApp, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload(),
    })
    const custMine = await sendRequest<ApiErrorBody>(custApp, {
      method: 'GET',
      path: `/api/add-ons/mine?serviceId=${SERVICE_A_ACTIVE_ID}`,
    })
    const custPost = await sendRequest<ApiErrorBody>(custApp, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload(),
    })

    assert.equal(anonMine.status, 401)
    assert.equal(anonMine.body.error.code, 'NO_SESSION')
    assert.equal(anonPost.status, 401)
    assert.equal(anonPost.body.error.code, 'NO_SESSION')
    assert.equal(custMine.status, 403)
    assert.equal(custMine.body.error.code, 'FORBIDDEN')
    assert.equal(custPost.status, 403)
    assert.equal(custPost.body.error.code, 'FORBIDDEN')
  })

  it('TC-ADD-24: Penyedia B tidak dapat melihat daftar mine atau menambah add-on ke jasa milik Penyedia A', async () => {
    const appB = buildTestApp(providerB)

    const mineRes = await sendRequest<ApiErrorBody>(appB, {
      method: 'GET',
      path: `/api/add-ons/mine?serviceId=${SERVICE_A_ACTIVE_ID}`,
    })
    const createRes = await sendRequest<ApiErrorBody>(appB, {
      method: 'POST',
      path: '/api/add-ons',
      body: validPayload({ serviceId: SERVICE_A_ACTIVE_ID }),
    })

    assert.equal(mineRes.status, 403)
    assert.equal(mineRes.body.error.code, 'ADDON_OWNERSHIP_FORBIDDEN')
    assert.equal(createRes.status, 403)
    assert.equal(createRes.body.error.code, 'ADDON_OWNERSHIP_FORBIDDEN')
  })

  it('TC-ADD-25: Penyedia B tidak dapat mengubah, menonaktifkan, atau menghapus add-on milik Penyedia A', async () => {
    const appB = buildTestApp(providerB)

    const patchPrice = await sendRequest<ApiErrorBody>(appB, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_JAMUR_ID}`,
      body: { price: 1000 },
    })
    const patchToggle = await sendRequest<ApiErrorBody>(appB, {
      method: 'PATCH',
      path: `/api/add-ons/${AO_JAMUR_ID}`,
      body: { isActive: false },
    })
    const delRes = await sendRequest<ApiErrorBody>(appB, {
      method: 'DELETE',
      path: `/api/add-ons/${AO_JAMUR_ID}`,
    })

    assert.equal(patchPrice.status, 403)
    assert.equal(patchPrice.body.error.code, 'ADDON_OWNERSHIP_FORBIDDEN')
    assert.equal(patchToggle.status, 403)
    assert.equal(patchToggle.body.error.code, 'ADDON_OWNERSHIP_FORBIDDEN')
    assert.equal(delRes.status, 403)
    assert.equal(delRes.body.error.code, 'ADDON_OWNERSHIP_FORBIDDEN')

    const intact = memory.rows.find((row) => row.id === AO_JAMUR_ID)!
    assert.equal(intact.price, 45000)
    assert.equal(intact.is_active, true)
    assert.equal(intact.deleted_at, null)
  })
})

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { AppError } from '../lib/errors'
import { sendError } from '../lib/http'
import { createOpenRequestRouter } from '../routes/open-request.routes'
import {
  createOpenRequestService, mapOpenRequestDatabaseError, type OpenRequestRow, type OpenRequestStore,
} from '../services/open-request.service'
import {
  assertOpenRequestEditable, canEditOpenRequest, isRepeatedOpenRequestCancellation,
  parseCreateOpenRequest, validateOpenRequestUpdate, type OpenRequestInput,
} from '../services/open-request-validation'

const CUSTOMER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const BOOKING = '33333333-3333-4333-8333-333333333333'
const input = { requirements: ' Perbaiki keran dapur bocor. ', location: ' Coblong, Bandung ', budget: 250000 }
const ok = <T>(data: T | null) => ({ data, error: null })

function fixture() {
  const rows = new Map<string, OpenRequestRow>()
  const writes: Record<string, unknown>[] = []
  let fail = false
  let linkDuringWrite = false
  let changeDuringWrite = false
  let cancelDuringWrite = false
  const store: OpenRequestStore = {
    async list(customerId) {
      return fail ? { data: null, error: { code: '42P01' } }
        : ok([...rows.values()].filter((row) => row.customer_id === customerId).map((row) => ({ ...row })))
    },
    async find(id, customerId) {
      const row = rows.get(id)
      return ok(row?.customer_id === customerId ? { ...row } : null)
    },
    async insert(payload) {
      if (fail) return { data: null, error: { code: '08006', message: 'private database detail' } }
      const row: OpenRequestRow = {
        ...payload, id: randomUUID(), status: 'open', booking_id: null, version: 1,
        created_at: '2026-12-13T00:00:00Z', updated_at: '2026-12-13T00:00:00Z',
      }
      rows.set(row.id, row)
      writes.push({ ...payload })
      return ok({ ...row })
    },
    async update(id, customerId, version, payload) {
      if (fail) return { data: null, error: { code: '08006' } }
      const row = rows.get(id)
      // Simulate another transaction committing between read and conditional write.
      if (row && linkDuringWrite) {
        row.booking_id = BOOKING
        row.status = 'booked'
        row.version += 1
      }
      if (row && changeDuringWrite) row.version += 1
      if (row && cancelDuringWrite) {
        row.status = 'cancelled'
        row.version += 1
      }
      if (!row || row.customer_id !== customerId || row.status !== 'open' || row.booking_id || row.version !== version) return ok(null)
      const updated = { ...row, ...payload, version: version + 1 }
      rows.set(id, updated)
      writes.push({ ...payload })
      return ok({ ...updated })
    },
  }
  const service = createOpenRequestService(store)
  const auth: RequestHandler = (req, _res, next) => {
    const identity = req.header('test-identity')
    if (!identity) return next(new AppError(401, 'NO_SESSION', 'Silakan masuk.'))
    req.auth = {
      accessToken: 'test-token', remember: false,
      profile: {
        id: identity === 'other' ? OTHER : CUSTOMER,
        role: identity === 'provider' ? 'provider' : identity === 'admin' ? 'admin' : 'customer',
        email: 'test@example.test', fullName: 'Test', providerVerificationStatus: null, providerRejectionReason: null,
      },
    }
    next()
  }
  const app = express()
  app.use(express.json())
  app.use('/api', createOpenRequestRouter(auth, service))
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) sendError(res, error.status, error.code, error.message, error.fields)
    else if ((error as { type?: string })?.type === 'entity.parse.failed') sendError(res, 400, 'INVALID_JSON', 'Payload tidak valid.')
    else sendError(res, 500, 'INTERNAL_ERROR', 'Error')
  })
  async function request(method: string, path = '', body?: unknown, identity: string | null = 'customer') {
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/open-requests${path}`, {
        method, headers: { 'Content-Type': 'application/json', ...(identity ? { 'test-identity': identity } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })
      const json = await response.json() as {
        success: boolean; data: { request: ReturnType<typeof import('../services/open-request.service').mapOpenRequest>; requests: Array<{ id: string }> };
        error: { code: string; message: string; fields?: Record<string, string> };
      }
      return { status: response.status, ...json }
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    }
  }
  return {
    request, rows, writes, store, service,
    fail: () => { fail = true },
    linkDuringWrite: () => { linkDuringWrite = true },
    changeDuringWrite: () => { changeDuringWrite = true },
    cancelDuringWrite: () => { cancelDuringWrite = true },
  }
}

test('TPR-86: create, read-back, list and full DTO for TPR-85', async () => {
  const f = fixture()
  const result = await f.request('POST', '', input)
  assert.equal(result.status, 201)
  const saved = result.data.request
  assert.equal(saved.customerId, CUSTOMER)
  assert.equal(saved.requirements, input.requirements.trim())
  assert.equal(saved.location, input.location.trim())
  assert.equal(saved.budget, 250000)
  assert.equal(saved.status, 'open')
  assert.equal(saved.statusLabel, 'Terbuka')
  assert.equal(saved.bookingId, null)
  assert.equal(saved.version, 1)
  assert.equal(saved.actions.canEdit, true)
  assert.equal(saved.actions.finish?.label, 'Batalkan permintaan')
  assert.deepEqual((await f.request('GET', `/${saved.id}`)).data.request, saved)
  assert.deepEqual((await f.request('GET')).data.requests, [saved])
  assert.deepEqual(Object.keys(f.writes[0]).sort(), ['budget', 'customer_id', 'location', 'requirements'])
})

test('TPR-86: anonymous, Provider and Admin denied for every Customer operation', async () => {
  const f = fixture()
  for (const actor of [null, 'provider', 'admin']) {
    for (const [method, path, body] of [
      ['GET', '', undefined], ['POST', '', input], ['GET', `/${BOOKING}`, undefined],
      ['PATCH', `/${BOOKING}`, { budget: 1 }], ['POST', `/${BOOKING}/cancel`, {}],
    ] as const) {
      assert.equal((await f.request(method, path, body, actor)).status, actor ? 403 : 401)
    }
  }
  assert.equal(f.writes.length, 0)
})

test('TPR-86: foreign Customer cannot list/detail/update/cancel another owner; absent IDs give same 404', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  assert.deepEqual((await f.request('GET', '', undefined, 'other')).data.requests, [])
  for (const id of [saved.id, BOOKING]) {
    for (const [method, suffix, body] of [
      ['GET', '', undefined], ['PATCH', '', { budget: 1 }], ['POST', '/cancel', {}],
    ] as const) {
      const result = await f.request(method, `/${id}${suffix}`, body, 'other')
      assert.equal(result.status, 404)
      assert.equal(result.error.code, 'OPEN_REQUEST_NOT_FOUND')
    }
  }
  assert.equal(f.writes.length, 1)
})

test('TPR-86: strict required/types/bounds and field feedback; no coercion or partial writes', async () => {
  const f = fixture()
  for (const [field, value] of [
    ['requirements', '  \n\t'], ['requirements', 123], ['requirements', 'a'.repeat(3001)],
    ['location', ''], ['location', null], ['location', 'a'.repeat(256)],
    ['budget', '250000'], ['budget', null], ['budget', -1], ['budget', 1.5], ['budget', Number.MAX_SAFE_INTEGER + 1],
  ] as const) {
    const result = await f.request('POST', '', { ...input, [field]: value })
    assert.equal(result.status, 400)
    assert.ok(result.error.fields?.[field])
  }
  for (const body of [null, [], 'bad', {}, { requirements: 'only' }]) {
    assert.equal((await f.request('POST', '', body)).status, 400)
  }
  assert.equal((await f.request('GET', '/not-a-uuid')).error.code, 'INVALID_OPEN_REQUEST_ID')
  assert.equal(f.writes.length, 0)
})

test('TPR-86: boundaries, Unicode and nonfinite numeric checks', () => {
  assert.equal(parseCreateOpenRequest({ ...input, budget: 0 }).budget, 0)
  assert.equal(parseCreateOpenRequest({ ...input, budget: Number.MAX_SAFE_INTEGER }).budget, Number.MAX_SAFE_INTEGER)
  assert.equal(parseCreateOpenRequest({ ...input, requirements: '😀'.repeat(3000) }).requirements, '😀'.repeat(3000))
  for (const budget of [NaN, Infinity, -Infinity]) assert.throws(() => parseCreateOpenRequest({ ...input, budget }), AppError)
})

test('TPR-86: reject forged identity/status/booking/version and unknown fields on create/update/cancel', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  for (const field of ['id', 'customerId', 'customer_id', 'status', 'bookingId', 'booking_id', 'createdAt', 'actions', 'anything']) {
    assert.equal((await f.request('POST', '', { ...input, [field]: OTHER })).error.code, 'OPEN_REQUEST_FIELD_FORBIDDEN')
    assert.equal((await f.request('PATCH', `/${saved.id}`, { budget: 1, [field]: OTHER })).status, 400)
    assert.equal((await f.request('POST', `/${saved.id}/cancel`, { [field]: OTHER })).status, 400)
  }
  assert.equal((await f.request('POST', '', { ...input, version: 1 })).status, 400)
  assert.equal(f.writes.length, 1)
})

test('TPR-86: partial update validates merged data and preserves omitted fields', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  const changed = await f.request('PATCH', `/${saved.id}`, { budget: 0, version: 1 })
  assert.equal(changed.status, 200)
  assert.equal(changed.data.request.requirements, saved.requirements)
  assert.equal(changed.data.request.location, saved.location)
  assert.equal(changed.data.request.budget, 0)
  assert.equal(changed.data.request.version, 2)
  for (const body of [{}, { version: 2 }, { requirements: null }, { location: '  ' }, { budget: null }, { budget: -1 }]) {
    assert.equal((await f.request('PATCH', `/${saved.id}`, body)).status, 400)
  }
  assert.deepEqual((await f.request('GET', `/${saved.id}`)).data.request, changed.data.request)
  assert.equal(f.writes.length, 2)
})

test('TPR-86: cancellation is retained/idempotent, locks edit and returns capabilities', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  const result = await f.request('POST', `/${saved.id}/cancel`, { version: 1 })
  assert.equal(result.status, 200)
  assert.equal(result.data.request.status, 'cancelled')
  assert.equal(result.data.request.actions.canEdit, false)
  assert.equal(result.data.request.actions.finish, null)
  assert.equal(result.data.request.requirements, saved.requirements)
  assert.equal((await f.request('GET')).data.requests.length, 1)
  assert.deepEqual((await f.request('POST', `/${saved.id}/cancel`, { version: 1 })).data.request, result.data.request)
  assert.equal((await f.request('PATCH', `/${saved.id}`, { budget: 5 })).error.code, 'OPEN_REQUEST_LOCKED')
  assert.equal(f.writes.length, 2)
  assert.deepEqual(f.writes[1], { status: 'cancelled' })
})

test('TPR-86: linked booking blocks ordinary update and cancel regardless of stale status', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  const row = f.rows.get(saved.id)!
  row.booking_id = BOOKING
  for (const status of ['booked', 'open'] as const) {
    row.status = status
    assert.equal((await f.request('PATCH', `/${saved.id}`, { budget: 5 })).error.code, 'OPEN_REQUEST_LOCKED')
    assert.equal((await f.request('POST', `/${saved.id}/cancel`)).error.code, 'OPEN_REQUEST_LOCKED')
    const dto = (await f.request('GET', `/${saved.id}`)).data.request
    assert.equal(dto.actions.canEdit, false)
    assert.equal(dto.actions.finish, null)
    assert.equal(dto.bookingId, BOOKING)
  }
  assert.equal(row.budget, saved.budget)
  assert.equal(f.writes.length, 1)
})

test('TPR-86: stale UI version and invalid versions cannot overwrite data', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  await f.request('PATCH', `/${saved.id}`, { budget: 500000, version: 1 })
  for (const [method, suffix, body] of [
    ['PATCH', '', { budget: 1, version: 1 }], ['POST', '/cancel', { version: 1 }],
  ] as const) {
    assert.equal((await f.request(method, `/${saved.id}${suffix}`, body)).error.code, 'OPEN_REQUEST_UPDATE_CONFLICT')
  }
  for (const version of [null, '2', 0, -1, 1.5]) {
    assert.equal((await f.request('PATCH', `/${saved.id}`, { budget: 1, version })).status, 400)
    assert.equal((await f.request('POST', `/${saved.id}/cancel`, { version })).status, 400)
  }
  assert.equal(f.rows.get(saved.id)!.budget, 500000)
  assert.equal(f.rows.get(saved.id)!.status, 'open')
  assert.equal(f.writes.length, 2)
})

test('TPR-86: booking link committed between read/write prevents both updates and cancellation', async () => {
  for (const cancel of [false, true]) {
    const f = fixture()
    const saved = (await f.request('POST', '', input)).data.request
    f.linkDuringWrite()
    const result = cancel
      ? await f.request('POST', `/${saved.id}/cancel`, {})
      : await f.request('PATCH', `/${saved.id}`, { budget: 1 })
    assert.equal(result.status, 409)
    assert.equal(result.error.code, 'OPEN_REQUEST_UPDATE_CONFLICT')
    assert.equal(f.rows.get(saved.id)!.booking_id, BOOKING)
    assert.equal(f.rows.get(saved.id)!.budget, saved.budget)
    assert.equal(f.writes.length, 1)
  }
})

test('TPR-86: another version change between read/write also fails without writes', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  f.changeDuringWrite()
  assert.equal((await f.request('PATCH', `/${saved.id}`, { location: 'Dago' })).status, 409)
  assert.equal(f.rows.get(saved.id)!.location, saved.location)
  assert.equal(f.writes.length, 1)
})

test('TPR-86: failed persistence is not success and never leaks database messages', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  f.fail()
  const failedCreate = await f.request('POST', '', input)
  assert.equal(failedCreate.status, 502)
  assert.ok(!JSON.stringify(failedCreate).includes('private database detail'))
  assert.equal((await f.request('PATCH', `/${saved.id}`, { budget: 1 })).status, 502)
  assert.equal((await f.request('POST', `/${saved.id}/cancel`)).status, 502)
  assert.equal((await f.request('GET')).error.code, 'OPEN_REQUEST_SCHEMA_UNAVAILABLE')
  assert.equal(f.rows.get(saved.id)!.status, 'open')
  assert.equal(f.rows.get(saved.id)!.budget, saved.budget)
  assert.equal(f.writes.length, 1)
})

test('TPR-86: defense in depth rejects foreign records even if a store returns one', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  f.store.find = async () => ok({ ...f.rows.get(saved.id)!, customer_id: OTHER })
  f.store.list = async () => ok([{ ...f.rows.get(saved.id)!, customer_id: OTHER }])
  assert.equal((await f.request('GET', `/${saved.id}`)).status, 404)
  assert.equal((await f.request('PATCH', `/${saved.id}`, { budget: 1 })).status, 404)
  assert.equal((await f.request('POST', `/${saved.id}/cancel`)).status, 404)
  assert.deepEqual((await f.request('GET')).data.requests, [])
  assert.equal(f.writes.length, 1)
})

test('TPR-86: database errors use safe HTTP/schema/lifecycle mappings', () => {
  for (const code of ['42P01', '42703', 'PGRST204', 'PGRST205']) {
    assert.equal(mapOpenRequestDatabaseError({ code }).status, 503)
  }
  assert.equal(mapOpenRequestDatabaseError({ code: '42501' }).status, 403)
  assert.equal(mapOpenRequestDatabaseError({ code: '23514', message: 'OPEN_REQUEST_LOCKED' }).status, 409)
  assert.equal(mapOpenRequestDatabaseError({ code: '23514', message: 'OPEN_REQUEST_IDENTITY_IMMUTABLE' }).status, 400)
  assert.equal(mapOpenRequestDatabaseError({ code: '23503' }).status, 400)
  assert.equal(mapOpenRequestDatabaseError({ code: '23505' }).status, 409)
})

test('TPR-87: reject PostgreSQL-incompatible text with field errors before any insert/update', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  const before = { ...f.rows.get(saved.id)! }
  for (const field of ['requirements', 'location']) {
    for (const value of ['teks\u0000akhir', '\uD800', '\uDC00', 'teks\uD800akhir', '\uDC00\uD800']) {
      const created = await f.request('POST', '', { ...input, [field]: value })
      assert.equal(created.status, 400)
      assert.equal(created.error.code, 'VALIDATION_ERROR')
      assert.ok(created.error.fields?.[field])
      const updated = await f.request('PATCH', `/${saved.id}`, { [field]: value })
      assert.equal(updated.status, 400)
      assert.ok(updated.error.fields?.[field])
      assert.deepEqual(f.rows.get(saved.id), before)
    }
  }
  assert.equal(f.rows.size, 1)
  assert.equal(f.writes.length, 1)
})

test('TPR-87: preserve valid Unicode, line breaks and replacement characters; normalize only outer whitespace', async () => {
  const f = fixture()
  const requirements = 'Perbaiki keran 😀\nJangan ganti unit.\nTeks \uFFFD tetap sah.'
  const location = 'Coblong — Bandung'
  const result = await f.request('POST', '', {
    requirements: '\uFEFF\u00A0\t' + requirements + '\n\u3000',
    location: '\u2000' + location + '\u202F', budget: 0,
  })
  assert.equal(result.status, 201)
  assert.equal(result.data.request.requirements, requirements)
  assert.equal(result.data.request.location, location)
  assert.equal(result.data.request.budget, 0)
  for (const field of ['requirements', 'location']) {
    const empty = await f.request('POST', '', { ...input, [field]: '\uFEFF\u00A0\u2000\u2028\u3000' })
    assert.equal(empty.status, 400)
    assert.ok(empty.error.fields?.[field])
  }
  assert.equal(f.writes.length, 1)
})

test('TPR-87: partial update distinguishes omission, null, undefined, empty and whitespace at service boundary', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  const changed = await f.service.update(saved.id, { location: '  Dago  ' }, CUSTOMER, 'token', 1)
  assert.equal(changed.location, 'Dago')
  assert.equal(changed.requirements, saved.requirements)
  assert.equal(changed.budget, saved.budget)
  const before = { ...f.rows.get(saved.id)! }
  for (const field of ['requirements', 'location', 'budget']) {
    for (const value of [null, undefined, '', '  ']) {
      await assert.rejects(() => f.service.update(saved.id, { [field]: value } as Partial<OpenRequestInput>, CUSTOMER, 'token'),
        (error: unknown) => error instanceof AppError && error.code === 'VALIDATION_ERROR' && Boolean(error.fields?.[field]))
      assert.deepEqual(f.rows.get(saved.id), before)
    }
  }
  await assert.rejects(() => f.service.update(saved.id, {}, CUSTOMER, 'token'), AppError)
  assert.equal(f.writes.length, 2)
})

test('TPR-87: merged final state is validated, including invalid omitted stored fields', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  // A corrupt/legacy fixture cannot be silently written back by a partial edit.
  f.rows.get(saved.id)!.requirements = '\u0000'
  const before = { ...f.rows.get(saved.id)! }
  const result = await f.request('PATCH', `/${saved.id}`, { budget: 1 })
  assert.equal(result.status, 400)
  assert.ok(result.error.fields?.requirements)
  assert.deepEqual(f.rows.get(saved.id), before)
  assert.equal(f.writes.length, 1)
})

test('TPR-87: server-owned fields are rejected even for direct service callers', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  const before = { ...f.rows.get(saved.id)! }
  for (const field of ['customerId', 'customer_id', 'status', 'bookingId', 'booking_id', 'version']) {
    await assert.rejects(() => f.service.create({ ...input, [field]: OTHER } as OpenRequestInput, CUSTOMER, 'token'),
      (error: unknown) => error instanceof AppError && error.code === 'OPEN_REQUEST_FIELD_FORBIDDEN')
    await assert.rejects(() => f.service.update(saved.id, { budget: 1, [field]: OTHER } as Partial<OpenRequestInput>, CUSTOMER, 'token'),
      (error: unknown) => error instanceof AppError && error.code === 'OPEN_REQUEST_FIELD_FORBIDDEN')
  }
  assert.throws(() => validateOpenRequestUpdate(input, { unknown: true }), AppError)
  assert.deepEqual(f.rows.get(saved.id), before)
  assert.equal(f.writes.length, 1)
})

test('TPR-87: capabilities and write guards agree for every existing status/booking combination', async () => {
  for (const status of ['open', 'cancelled', 'booked'] as const) {
    for (const bookingId of [null, BOOKING]) {
      const f = fixture()
      const saved = (await f.request('POST', '', input)).data.request
      const row = f.rows.get(saved.id)!
      Object.assign(row, { status, booking_id: bookingId })
      const before = { ...row }
      const dto = (await f.request('GET', `/${saved.id}`)).data.request
      const editable = status === 'open' && bookingId === null
      assert.equal(canEditOpenRequest(status, bookingId), editable)
      assert.equal(dto.actions.canEdit, editable)
      assert.equal(Boolean(dto.actions.finish), editable)
      assert.equal(isRepeatedOpenRequestCancellation(status, bookingId), status === 'cancelled' && bookingId === null)
      if (editable) {
        assert.doesNotThrow(() => assertOpenRequestEditable(status, bookingId))
        continue
      }
      assert.throws(() => assertOpenRequestEditable(status, bookingId), AppError)
      assert.equal((await f.request('PATCH', `/${saved.id}`, { budget: 1 })).error.code, 'OPEN_REQUEST_LOCKED')
      const cancel = await f.request('POST', `/${saved.id}/cancel`, {})
      assert.equal(cancel.status, status === 'cancelled' && bookingId === null ? 200 : 409)
      if (status === 'booked' || bookingId) assert.ok(dto.actions.reason?.includes('booking'))
      assert.deepEqual(f.rows.get(saved.id), before)
      assert.equal(f.writes.length, 1)
    }
  }
})

test('TPR-87: cancellation committed between read/write blocks a later edit without changing contents', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  f.cancelDuringWrite()
  const result = await f.request('PATCH', `/${saved.id}`, { requirements: 'jangan tersimpan', budget: 1 })
  assert.equal(result.status, 409)
  assert.equal(result.error.code, 'OPEN_REQUEST_UPDATE_CONFLICT')
  const row = f.rows.get(saved.id)!
  assert.equal(row.requirements, saved.requirements)
  assert.equal(row.budget, saved.budget)
  assert.equal(row.status, 'cancelled')
  assert.equal(row.booking_id, null)
  assert.equal(f.writes.length, 1)
})

test('TPR-87: serialization/deadlock conflicts and encoding errors retain safe API format without writes', async () => {
  for (const [code, http, errorCode] of [
    ['40001', 409, 'OPEN_REQUEST_UPDATE_CONFLICT'], ['40P01', 409, 'OPEN_REQUEST_UPDATE_CONFLICT'],
    ['22P05', 400, 'VALIDATION_ERROR'], ['22021', 400, 'VALIDATION_ERROR'], ['23502', 400, 'VALIDATION_ERROR'],
  ] as const) {
    const f = fixture()
    const saved = (await f.request('POST', '', input)).data.request
    const before = { ...f.rows.get(saved.id)! }
    f.store.update = async () => ({ data: null, error: { code, message: 'private database payload' } })
    for (const [method, suffix, body] of [
      ['PATCH', '', { budget: 1 }], ['POST', '/cancel', {}],
    ] as const) {
      const result = await f.request(method, `/${saved.id}${suffix}`, body)
      assert.equal(result.status, http)
      assert.equal(result.success, false)
      assert.equal(result.error.code, errorCode)
      assert.ok(!JSON.stringify(result).includes('private database payload'))
      assert.deepEqual(f.rows.get(saved.id), before)
    }
    assert.equal(f.writes.length, 1)
  }
})

test('TPR-87: service validates version types, including repeated cancellation, without changing records', async () => {
  const f = fixture()
  const saved = (await f.request('POST', '', input)).data.request
  for (const version of [null, '1', 0, -1, 1.5, Infinity, NaN]) {
    await assert.rejects(() => f.service.update(saved.id, { budget: 1 }, CUSTOMER, 'token', version as number),
      (error: unknown) => error instanceof AppError && error.status === 400 && Boolean(error.fields?.version))
  }
  const cancelled = await f.service.cancel(saved.id, CUSTOMER, 'token', 1)
  const before = { ...f.rows.get(saved.id)! }
  for (const version of [null, '1', 0]) {
    await assert.rejects(() => f.service.cancel(saved.id, CUSTOMER, 'token', version as number),
      (error: unknown) => error instanceof AppError && error.status === 400 && Boolean(error.fields?.version))
    assert.deepEqual(f.rows.get(saved.id), before)
  }
  assert.deepEqual(await f.service.cancel(saved.id, CUSTOMER, 'token', 1), cancelled)
  assert.equal(f.writes.length, 2)
})

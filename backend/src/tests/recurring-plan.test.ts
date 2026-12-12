import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { AppError } from '../lib/errors'
import { sendError } from '../lib/http'
import { createRecurringPlanRouter } from '../routes/recurring-plan.routes'
import { createRecurringPlanService, mapPlanDatabaseError, type RecurringPlanRow, type RecurringPlanStore } from '../services/recurring-plan.service'
import { assertFuturePlanDates, parseCreatePlan, validatePlanUpdate } from '../services/recurring-plan-validation'
import { mapServiceListingDatabaseError } from '../services/service-listing.service'
import { buildDayAvailability, type DailyAvailability } from '../services/provider-availability.service'
import type { OperatingHours } from '../services/provider-profile.service'

const CUSTOMER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const SERVICE = '33333333-3333-4333-8333-333333333333'
const PROVIDER = '44444444-4444-4444-8444-444444444444'
const PACKAGE = '55555555-5555-4555-8555-555555555555'
const PLAN = '66666666-6666-4666-8666-666666666666'
const input = { serviceId: SERVICE, packageId: null, frequency: 'weekly', startDate: '2099-01-05', endDate: null, workTime: '09:00' }
const ok = <T>(data: T | null) => ({ data, error: null })
const HOURS: OperatingHours = Object.fromEntries(
  ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    .map((day) => [day, { isOpen: true, open: '08:00', close: '18:00' }]),
) as OperatingHours
const defaultDay = async (_providerId: string, date: string) => buildDayAvailability(date, HOURS, [{
  id: 'custom', workDate: date, kind: 'open', startTime: '10:30', endTime: '11:30',
  reason: null, createdAt: '', updatedAt: '',
}], [])

function fixture(loadDay: (providerId: string, date: string) => Promise<DailyAvailability> = defaultDay) {
  const rows = new Map<string, RecurringPlanRow>()
  const writes: Record<string, unknown>[] = []
  let fail = false
  let conflict = false
  let unavailable = false
  let packageUnavailable = false
  let providerChanged = false
  let providerHidden = false
  const store: RecurringPlanStore = {
    async findService(id) { return ok(!unavailable && id === SERVICE ? { id, provider_id: providerChanged ? OTHER : PROVIDER, is_active: true } : null) },
    async findProvider(profile_id) { return ok({ profile_id, is_public: !providerHidden }) },
    async findPackage(id, serviceId) { return ok(id === PACKAGE && serviceId === SERVICE ? { id, is_active: !packageUnavailable, deleted_at: null } : null) },
    async list(customerId) { return fail ? { data: null, error: { code: '42P01' } } : ok([...rows.values()].filter((row) => row.customer_id === customerId).map((row) => ({ ...row }))) },
    async find(id, customerId) {
      const row = rows.get(id)
      return ok(row?.customer_id === customerId ? { ...row } : null)
    },
    async insert(payload) {
      if (fail) return { data: null, error: { code: '42P01' } }
      writes.push(payload)
      const row: RecurringPlanRow = {
        ...payload, id: PLAN, service_name: 'Jasa Uji', provider_name: 'Penyedia Uji',
        package_name: payload.package_id ? 'Paket Uji' : null,
        status: 'active', version: 1, created_at: '2026-12-11T00:00:00Z', updated_at: '2026-12-11T00:00:00Z',
      } as RecurringPlanRow
      rows.set(row.id, row)
      return ok({ ...row })
    },
    async update(id, customerId, version, payload) {
      if (fail) return { data: null, error: { code: '08006' } }
      const row = rows.get(id)
      if (conflict || !row || row.customer_id !== customerId || row.status !== 'active' || row.version !== version) return ok(null)
      writes.push(payload)
      const updated = { ...row, ...payload, version: version + 1 } as RecurringPlanRow
      rows.set(id, updated)
      return ok({ ...updated })
    },
  }
  const auth: RequestHandler = (req, _res, next) => {
    const identity = req.header('test-identity')
    if (!identity) return next(new AppError(401, 'NO_SESSION', 'Silakan masuk.'))
    const role = identity === 'provider' ? 'provider' : identity === 'admin' ? 'admin' : 'customer'
    req.auth = {
      accessToken: 'test-token', remember: false,
      profile: { id: identity === 'other' ? OTHER : CUSTOMER, role, email: 'test@example.test', fullName: 'Test', providerVerificationStatus: null, providerRejectionReason: null },
    }
    next()
  }
  const app = express()
  app.use(express.json())
  app.use('/api', createRecurringPlanRouter(auth, createRecurringPlanService(store, loadDay)))
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) sendError(res, error.status, error.code, error.message, error.fields)
    else if (typeof error === 'object' && error !== null && (error as { type?: string }).type === 'entity.parse.failed') sendError(res, 400, 'INVALID_JSON', 'Format permintaan tidak valid.')
    else sendError(res, 500, 'INTERNAL_ERROR', 'Error')
  })
  async function request(method: string, path = '', body?: unknown, identity: string | null = 'customer') {
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/recurring-plans${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(identity ? { 'test-identity': identity } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })
      const json = await response.json() as {
        success: boolean
        data: { plan: Record<string, unknown>; plans: Array<Record<string, unknown>> }
        error: { code: string; fields?: Record<string, string> }
      }
      return { status: response.status, ...json }
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    }
  }
  return {
    request, rows, writes, store,
    setFail: () => { fail = true }, setConflict: () => { conflict = true }, setUnavailable: () => { unavailable = true },
    setPackageUnavailable: () => { packageUnavailable = true }, setProviderChanged: () => { providerChanged = true },
    setProviderHidden: () => { providerHidden = true },
  }
}

test('TPR-82: create/list/detail, DTO and session-owned identity', async () => {
  const f = fixture()
  const created = await f.request('POST', '', input)
  assert.equal(created.status, 201)
  assert.equal(created.data.plan.customerId, CUSTOMER)
  assert.equal(created.data.plan.providerId, PROVIDER)
  assert.equal(created.data.plan.workTime, '09:00')
  assert.equal(created.data.plan.serviceName, 'Jasa Uji')
  assert.equal(created.data.plan.status, 'active')
  assert.equal((await f.request('GET')).data.plans.length, 1)
  assert.equal((await f.request('GET', `/${PLAN}`)).data.plan.id, PLAN)
  assert.equal(f.writes[0].customer_id, CUSTOMER)
})

test('TPR-82: each supported frequency and optional package', () => {
  for (const frequency of ['weekly', 'fortnightly', 'monthly']) {
    assert.equal(parseCreatePlan({ ...input, frequency, packageId: PACKAGE }).frequency, frequency)
  }
  assert.equal(parseCreatePlan({ ...input, packageId: undefined, endDate: undefined }).packageId, null)
})

test('TPR-82: anonymous/provider/admin denied for all operations', async () => {
  const f = fixture()
  for (const identity of [null, 'provider', 'admin']) {
    for (const [method, path, body] of [
      ['GET', '', undefined], ['POST', '', input], ['GET', `/${PLAN}`, undefined],
      ['PATCH', `/${PLAN}`, { frequency: 'monthly' }], ['POST', `/${PLAN}/cancel`, undefined],
    ] as const) {
      assert.equal((await f.request(method, path, body, identity)).status, identity ? 403 : 401)
    }
  }
  assert.equal(f.writes.length, 0)
})

test('TPR-82: foreign Customer cannot list/read/update/cancel', async () => {
  const f = fixture()
  await f.request('POST', '', input)
  assert.deepEqual((await f.request('GET', '', undefined, 'other')).data.plans, [])
  for (const [method, path, body] of [
    ['GET', `/${PLAN}`, undefined], ['PATCH', `/${PLAN}`, { frequency: 'monthly' }],
    ['POST', `/${PLAN}/cancel`, undefined],
  ] as const) {
    const result = await f.request(method, path, body, 'other')
    assert.equal(result.status, 404)
    assert.equal(result.error.code, 'PLAN_NOT_FOUND')
  }
  assert.equal(f.writes.length, 1)
})

test('TPR-82: validation rejects bad UUID/calendar/time/frequency/date order and identity', async () => {
  const f = fixture()
  for (const patch of [
    { serviceId: 'bad-id' }, { packageId: 123 }, { startDate: '2099-02-30' },
    { startDate: '2000-01-01' }, { endDate: '2099-01-01' }, { workTime: '24:00' },
    { workTime: '09.00–10.00' }, { frequency: 'daily' }, { customerId: OTHER },
    { providerId: PROVIDER }, { status: 'cancelled' },
  ]) {
    assert.equal((await f.request('POST', '', { ...input, ...patch })).status, 400)
  }
  for (const body of [null, [], 'bad', {}]) assert.equal((await f.request('POST', '', body)).status, 400)
  assert.equal((await f.request('GET', '/bad-id')).error.code, 'INVALID_PLAN_ID')
  assert.equal(f.writes.length, 0)
})

test('TPR-82: invalid/unavailable service or mismatched package is rejected', async () => {
  const f = fixture()
  assert.equal((await f.request('POST', '', { ...input, serviceId: OTHER })).error.code, 'SERVICE_NOT_FOUND')
  assert.equal((await f.request('POST', '', { ...input, packageId: OTHER })).error.code, 'PACKAGE_NOT_FOUND')
  assert.equal((await f.request('POST', '', { ...input, packageId: PACKAGE })).status, 201)
  f.setUnavailable()
  assert.equal((await f.request('POST', '', input)).status, 404)
})

test('TPR-82: partial update merges/validates dates, immutable fields and null required values', async () => {
  const f = fixture()
  await f.request('POST', '', input)
  const result = await f.request('PATCH', `/${PLAN}`, { frequency: 'monthly', startDate: '2099-02-01', workTime: '10:30', endDate: '2099-03-01' })
  assert.equal(result.status, 200)
  assert.equal(result.data.plan.frequency, 'monthly')
  assert.equal(result.data.plan.workTime, '10:30')
  assert.equal(result.data.plan.version, 2)
  assert.equal((await f.request('PATCH', `/${PLAN}`, { endDate: null })).data.plan.endDate, null)
  for (const body of [{ endDate: '2099-01-01' }, { startDate: null }, { workTime: null }, { frequency: null }, {}, { serviceId: OTHER }, { packageId: PACKAGE }, { version: 1 }, { startDate: '2000-01-01' }]) {
    assert.equal((await f.request('PATCH', `/${PLAN}`, body)).status, 400)
  }
})

test('TPR-82: cancellation is idempotent, locks edit, and writes only plan fields', async () => {
  const f = fixture()
  await f.request('POST', '', input)
  await f.request('PATCH', `/${PLAN}`, { frequency: 'fortnightly' })
  assert.equal((await f.request('POST', `/${PLAN}/cancel`)).data.plan.status, 'cancelled')
  assert.equal((await f.request('POST', `/${PLAN}/cancel`)).status, 200)
  assert.equal((await f.request('PATCH', `/${PLAN}`, { frequency: 'monthly' })).error.code, 'PLAN_LOCKED')
  assert.equal(f.writes.length, 3)
  assert.deepEqual(f.writes[2], { status: 'cancelled' })
  assert.equal((await f.request('GET', `/${PLAN}`)).status, 200)
})

test('TPR-82: completed records cannot update/cancel, unknown records return 404', async () => {
  const f = fixture()
  assert.equal((await f.request('GET', `/${PLAN}`)).status, 404)
  await f.request('POST', '', input)
  f.rows.get(PLAN)!.status = 'completed'
  assert.equal((await f.request('PATCH', `/${PLAN}`, { frequency: 'monthly' })).status, 409)
  assert.equal((await f.request('POST', `/${PLAN}/cancel`)).status, 409)
})

test('TPR-82: failed writes and optimistic conflict do not partially update plans', async () => {
  const f = fixture()
  await f.request('POST', '', input)
  const before = { ...f.rows.get(PLAN)! }
  f.setConflict()
  const result = await f.request('PATCH', `/${PLAN}`, { frequency: 'monthly' })
  assert.equal(result.status, 409)
  assert.equal(result.error.code, 'PLAN_UPDATE_CONFLICT')
  assert.deepEqual(f.rows.get(PLAN), before)
  f.setFail()
  assert.equal((await f.request('POST', `/${PLAN}/cancel`)).status, 502)
  assert.equal((await f.request('GET')).status, 503)
  assert.equal((await f.request('POST', '', input)).status, 503)
  assert.deepEqual(f.rows.get(PLAN), before)
})

test('TPR-82: ownership is rechecked beyond the database store filter', async () => {
  const f = fixture()
  await f.request('POST', '', input)
  const service = createRecurringPlanService({
    ...f.store,
    async find() { return ok({ ...f.rows.get(PLAN)! }) },
  })
  for (const action of [
    () => service.get(PLAN, OTHER, 'other-token'),
    () => service.update(PLAN, { frequency: 'monthly' }, OTHER, 'other-token'),
    () => service.cancel(PLAN, OTHER, 'other-token'),
  ]) {
    await assert.rejects(action, (error: unknown) => error instanceof AppError && error.status === 404)
  }
  assert.equal(f.writes.length, 1)
})

test('TPR-82: protected service deletion reports the new FK without changing other mappings', () => {
  assert.equal(mapServiceListingDatabaseError('delete', { code: '23503', message: 'recurring_service_plans_service_id_fkey' }).code, 'SERVICE_HAS_RECURRING_PLANS')
  assert.equal(mapServiceListingDatabaseError('delete', { code: '23503', message: 'bookings_service_fkey' }).code, 'SERVICE_IN_USE')
  assert.equal(mapServiceListingDatabaseError('delete', { code: '23503', message: 'service_packages_service_id_fkey' }).code, 'SERVICE_HAS_PACKAGES')
})

test('TPR-83: rejects unavailable day, closed/booked/off-grid slot before any insert', async () => {
  for (const kind of ['day_off', 'closed', 'booked', 'off-grid'] as const) {
    const f = fixture(async (_providerId, date) => buildDayAvailability(date, HOURS,
      kind === 'day_off' || kind === 'closed' ? [{
        id: 'override', workDate: date, kind, startTime: kind === 'closed' ? '09:00' : null,
        endTime: kind === 'closed' ? '10:00' : null, reason: null, createdAt: '', updatedAt: '',
      }] : [],
      kind === 'booked' ? ['09.00–10.00'] : [],
    ))
    const result = await f.request('POST', '', { ...input, workTime: kind === 'off-grid' ? '09:15' : '09:00' })
    assert.equal(result.status, 409, kind)
    assert.ok(result.error.fields?.[kind === 'day_off' ? 'startDate' : 'workTime'])
    assert.equal(f.writes.length, 0)
    assert.equal(f.rows.size, 0)
  }
})

test('TPR-83: availability failure fails closed and leaves no writes', async () => {
  const f = fixture(async () => { throw new Error('availability offline') })
  const result = await f.request('POST', '', input)
  assert.equal(result.status, 503)
  assert.equal(result.error.code, 'PLAN_AVAILABILITY_UNAVAILABLE')
  assert.ok(result.error.fields?.workTime)
  assert.equal(f.writes.length, 0)
})

test('TPR-83: update revalidates final end date, preserves omitted fields and explicit null', () => {
  const current = { ...parseCreatePlan(input), startDate: '2000-01-01', endDate: '2001-01-01' }
  assert.throws(
    () => validatePlanUpdate(current, { frequency: 'monthly' }, '2026-12-11'),
    (error: unknown) => error instanceof AppError && Boolean(error.fields?.endDate),
  )
  const saved = validatePlanUpdate(current, { endDate: null, frequency: 'monthly' }, '2026-12-11')
  assert.equal(saved.startDate, current.startDate)
  assert.equal(saved.workTime, current.workTime)
  assert.equal(saved.endDate, null)
  assert.throws(() => validatePlanUpdate(saved, { startDate: '2025-01-01' }, '2026-12-11'))
  assert.throws(() => validatePlanUpdate(saved, { endDate: '' } as unknown as Parameters<typeof validatePlanUpdate>[1]))
  assert.throws(() => validatePlanUpdate(saved, { workTime: undefined }))
  assert.throws(() => validatePlanUpdate(saved, { workTime: '09:00\n' }))
})

test('TPR-83: invalid partial update never mutates the persisted record', async () => {
  const f = fixture()
  await f.request('POST', '', { ...input, endDate: '2099-03-01' })
  const before = { ...f.rows.get(PLAN)! }
  for (const patch of [{ startDate: '2099-04-01' }, { frequency: 'daily' }, { endDate: '' }, { workTime: '09:15' }]) {
    const result = await f.request('PATCH', `/${PLAN}`, patch)
    assert.ok([400, 409].includes(result.status))
    assert.deepEqual(f.rows.get(PLAN), before)
  }
  assert.equal(f.writes.length, 1)
})

test('TPR-83: update rechecks inactive service/package/provider, cancellation remains possible', async () => {
  for (const scenario of ['service', 'package', 'provider', 'hidden-profile']) {
    const f = fixture()
    await f.request('POST', '', { ...input, packageId: PACKAGE })
    const before = { ...f.rows.get(PLAN)! }
    if (scenario === 'service') f.setUnavailable()
    else if (scenario === 'package') f.setPackageUnavailable()
    else if (scenario === 'provider') f.setProviderChanged()
    else f.setProviderHidden()
    const result = await f.request('PATCH', `/${PLAN}`, { frequency: 'monthly' })
    assert.ok([404, 409].includes(result.status), scenario)
    assert.deepEqual(f.rows.get(PLAN), before)
    assert.equal((await f.request('POST', `/${PLAN}/cancel`)).status, 200)
    assert.deepEqual(f.writes[1], { status: 'cancelled' })
  }
})

test('TPR-83: unchanged anchor is not rebooked/revalidated and old anchors are preserved', async () => {
  let blocked = false
  let reads = 0
  const f = fixture(async (providerId, date) => {
    reads++
    if (blocked) throw new Error('schedule changed after creation')
    return defaultDay(providerId, date)
  })
  await f.request('POST', '', input)
  blocked = true
  assert.equal((await f.request('PATCH', `/${PLAN}`, { frequency: 'monthly' })).status, 200)
  assert.equal(reads, 1)
  const row = f.rows.get(PLAN)!
  row.start_date = '2000-01-01'
  assert.equal((await f.request('PATCH', `/${PLAN}`, { workTime: '10:00' })).status, 200)
  assert.equal(f.rows.get(PLAN)!.start_date, '2000-01-01')
  assert.equal(reads, 1)
  assert.equal((await f.request('POST', `/${PLAN}/cancel`)).status, 200)
})

test('TPR-83: conditional version/status guard catches cancellation during availability validation', async () => {
  let racing = false
  const f = fixture(async (providerId, date) => {
    if (racing) {
      const row = f.rows.get(PLAN)!
      row.status = 'cancelled'
      row.version++
    }
    return defaultDay(providerId, date)
  })
  await f.request('POST', '', input)
  racing = true
  const result = await f.request('PATCH', `/${PLAN}`, { workTime: '10:00' })
  assert.equal(result.status, 409)
  assert.equal(result.error.code, 'PLAN_UPDATE_CONFLICT')
  assert.equal(f.rows.get(PLAN)!.status, 'cancelled')
  assert.equal(f.rows.get(PLAN)!.work_time, '09:00')
  assert.equal(f.writes.length, 1)
})

test('TPR-83: valid leap date and UTC day boundary follow existing date-only booking convention', () => {
  assert.equal(parseCreatePlan({ ...input, startDate: '2096-02-29' }).startDate, '2096-02-29')
  assert.throws(() => parseCreatePlan({ ...input, startDate: '2099-02-29' }))
  assert.doesNotThrow(() => assertFuturePlanDates({ startDate: '2026-12-11', workTime: '00:00' }, '2026-12-11'))
  assert.throws(
    () => assertFuturePlanDates({ startDate: '2026-12-10' }, '2026-12-11'),
    (error: unknown) => error instanceof AppError && Boolean(error.fields?.startDate),
  )
})

test('TPR-83: missing/wrong-date availability is not treated as an available schedule', async () => {
  const f = fixture(async (providerId) => defaultDay(providerId, '2099-02-01'))
  const result = await f.request('POST', '', input)
  assert.equal(result.status, 503)
  assert.equal(result.error.code, 'PLAN_AVAILABILITY_UNAVAILABLE')
  assert.equal(f.writes.length, 0)
})

test('TPR-83: DB guard errors retain safe field feedback and lifecycle response', () => {
  const date = mapPlanDatabaseError({ code: '23514', message: 'PLAN_DATE_IN_PAST' })
  assert.equal(date.status, 400)
  assert.ok(date.fields?.startDate)
  const locked = mapPlanDatabaseError({ code: '23514', message: 'PLAN_LOCKED' })
  assert.equal(locked.status, 409)
  assert.ok(locked.fields?.status)
  assert.equal(mapPlanDatabaseError({ code: '23514', message: 'PLAN_IDENTITY_IMMUTABLE' }).code, 'PLAN_FIELD_FORBIDDEN')
})

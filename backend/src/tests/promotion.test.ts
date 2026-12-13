import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { AppError } from '../lib/errors'
import { sendError } from '../lib/http'
import { createPromotionRouter } from '../routes/promotion.routes'
import { createServiceRouter } from '../routes/service.routes'
import {
  getPromotionStatus, getPromotionSummary, listPublicPromotions, parsePromotionDate,
  setPromotionStoreForTesting, type PromotionRow, type PromotionStore,
} from '../services/promotion.service'
import {
  mapServiceListingDatabaseError, setServiceListingStoreForTesting,
  type PublicServiceListingDto,
} from '../services/service-listing.service'

const owner = randomUUID()
const service: string = randomUUID()
const secondService: string = randomUUID()
const missingId = randomUUID()
const promotions = new Map<string, PromotionRow>()
const ok = <T>(data: T | null) => ({ data, error: null })
const day = (offset = 0) => new Date(Date.now() + 25_200_000 + offset * 86_400_000).toISOString().slice(0, 10)
const payload = (changes: Record<string, unknown> = {}) => ({
  serviceId: service, name: 'Promo Hemat', discountType: 'percentage', discountValue: 20,
  startDate: day(), endDate: day(2), ...changes,
})

describe('TPR-56: API dan aturan promosi', () => {
  let price: number
  let visible: boolean
  let writeError: { code: string; message: string } | null
  let base: string
  const auth: RequestHandler = (req, _res, next) => {
    const identity = req.header('test-identity')
    if (!identity) return next(new AppError(401, 'NO_SESSION', 'Kamu belum masuk. Silakan login terlebih dahulu.'))
    const role = identity === 'customer' || identity === 'admin' ? identity : 'provider'
    req.auth = {
      accessToken: identity, remember: false,
      profile: {
        id: identity === 'other' ? 'other' : owner, role,
        email: 'test@example.test', fullName: 'Test',
        providerVerificationStatus: identity === 'unverified' ? 'pending' : null,
        providerRejectionReason: null,
      },
    }
    next()
  }
  const app = express()
  app.use(express.json())
  app.use('/api', createPromotionRouter(auth))
  app.use('/api', createServiceRouter(auth))
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (!(error instanceof AppError)) {
      sendError(res, 500, 'UNEXPECTED', String(error))
      return
    }
    sendError(res, error.status, error.code, error.message, error.fields)
  })
  let server: Server

  before(async () => {
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  })
  after(async () => {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  })
  const store: PromotionStore = {
    async findService(id) { return ok([service, secondService].includes(id) ? { id, price, provider_id: owner } : null) },
    async isServicePubliclyVisible(id) { return ok(visible && [service, secondService].includes(id)) },
    async findPublicService(id) {
      return ok({ price, service_promotions: [...promotions.values()].filter(row => row.service_id === id) })
    },
    async findByServiceId(id) { return ok([...promotions.values()].filter(row => row.service_id === id && !row.deleted_at)) },
    async findById(id, token) {
      const row = promotions.get(id)
      const canRead = row && !row.deleted_at && (token !== 'other' || (visible && getPromotionStatus(row) === 'active'))
      return ok(canRead ? row : null)
    },
    async findOverlap(id, candidate, now, _token, excluded) {
      return ok([...promotions.values()].find(row => row.service_id === id && row.id !== excluded &&
        row.is_active && !row.deleted_at && Date.parse(row.ends_at) > now.getTime() &&
        row.starts_at < candidate.ends_at && candidate.starts_at < row.ends_at) ?? null)
    },
    async insert(input) {
      if (writeError) return { data: null, error: writeError }
      const stamp = new Date().toISOString()
      const row = { ...input, id: randomUUID(), deleted_at: null, created_at: stamp, updated_at: stamp }
      promotions.set(row.id, row)
      return ok(row)
    },
    async updateById(id, changes) {
      if (writeError) return { data: null, error: writeError }
      const row = promotions.get(id)
      if (!row || row.deleted_at) return ok<PromotionRow>(null)
      const updated = { ...row, ...changes, updated_at: new Date(Date.parse(row.updated_at) + 1).toISOString() }
      promotions.set(id, updated)
      return ok(updated)
    },
  }
  beforeEach(() => {
    promotions.clear()
    price = 100_000
    visible = true
    writeError = null
    setPromotionStoreForTesting(store)
  })
  afterEach(() => {
    setPromotionStoreForTesting(null)
    setServiceListingStoreForTesting(null)
  })

  type OwnerPromotion = Awaited<ReturnType<typeof import('../services/promotion.service').createPromotion>>
  type PublicPromotion = Awaited<ReturnType<typeof listPublicPromotions>>[number]
  async function request(method: string, path: string, data?: unknown, identity: string | null = 'owner') {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(identity ? { 'test-identity': identity } : {}) },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    const body = await response.json() as {
      data: {
        promotion: OwnerPromotion; promotions: OwnerPromotion[]; deletedId: string; message: string
        services: PublicServiceListingDto[]
      }
      error: { code: string; message: string; fields?: Record<string, string> }
    }
    return { status: response.status, ...body }
  }
  const post = (changes?: Record<string, unknown>) => request('POST', '/promotions', payload(changes))
  const patch = (id: string, changes: Record<string, unknown>) => request('PATCH', `/promotions/${id}`, changes)
  const remove = (id: string) => request('DELETE', `/promotions/${id}`)
  const mine = (id = service) => request('GET', `/promotions/mine?serviceId=${id}`)
  const publicList = (id = service, identity: string | null = null) =>
    request('GET', `/services/${id}/promotions`, undefined, identity)

  async function create(changes?: Record<string, unknown>) {
    const result = await post(changes)
    assert.equal(result.status, 201, JSON.stringify(result.error))
    return result.data.promotion
  }

  function expectError(result: Awaited<ReturnType<typeof request>>, status: number, code: string, fields?: Record<string, string>) {
    assert.equal(result.status, status)
    assert.equal(result.error.code, code)
    if (fields) assert.deepEqual(result.error.fields, fields)
  }

  it('TC-PRM-01/02: membuat promo aktif default dan promo nonaktif nominal', async () => {
    const active = await create({ serviceId: secondService })
    const inactive = await create({ description: '   ', discountType: 'fixed', discountValue: 25_000, isActive: false })
    assert.equal(active.isActive, true)
    assert.equal(active.status, 'active')
    assert.equal(active.discountedPrice, 80_000)
    assert.equal(inactive.status, 'inactive')
    assert.equal(inactive.description, null)
    assert.equal(inactive.discountedPrice, 75_000)
    assert.deepEqual((await mine(secondService)).data.promotions.map(row => row.id), [active.id])
    assert.deepEqual((await publicList()).data.promotions, [])
  })

  it('TC-PRM-03–05: batas teks, tipe diskon, nilai, dan toggle', async () => {
    for (const name of ['  ABC  ', 'A'.repeat(100)]) {
      const item = await create({ name, description: 'D'.repeat(500), isActive: false })
      assert.equal(item.name, name.trim())
      assert.equal(item.description?.length, 500)
    }
    const invalid = [
      [{ name: '  ' }, 'name', 'Masukkan nama promosi.'],
      [{ name: 'AB' }, 'name', 'Nama promosi harus 3–100 karakter.'],
      [{ name: 'A'.repeat(101) }, 'name', 'Nama promosi harus 3–100 karakter.'],
      [{ description: 'D'.repeat(501) }, 'description', 'Deskripsi maksimal 500 karakter.'],
      [{ description: 42 }, 'description', 'Deskripsi promosi harus berupa teks.'],
      [{ discountType: 'voucher' }, 'discountType', 'Pilih tipe diskon persentase atau nominal.'],
      ...[undefined, '', '20', 'abc', 12.5].map(value =>
        [{ discountValue: value }, 'discountValue', 'Nilai diskon harus berupa bilangan bulat.'] as const),
      [{ isActive: 'true' }, 'isActive', 'Status promosi harus berupa nilai boolean.'],
    ] as const
    for (const [change, field, message] of invalid) {
      expectError(await post(change), 400, 'VALIDATION_ERROR', { [field]: message })
    }
    assert.equal(promotions.size, 2)
  })

  it('TC-PRM-06–12: batas persentase, nominal, pembulatan, dan harga minimum', async () => {
    for (const [discountValue, estimate] of [[1, 99_000], [2, 98_000], [89, 11_000], [90, 10_000]]) {
      assert.equal((await create({ discountValue, isActive: false })).discountedPrice, estimate)
    }
    for (const discountValue of [0, 91]) {
      expectError(await post({ discountValue }), 400, 'VALIDATION_ERROR',
        { discountValue: 'Masukkan persentase bulat antara 1% dan 90%.' })
    }
    for (const [discountValue, estimate] of [[1000, 99_000], [1001, 98_999], [98_999, 1001], [99_000, 1000]]) {
      assert.equal((await create({ discountType: 'fixed', discountValue, isActive: false })).discountedPrice, estimate)
    }
    expectError(await post({ discountType: 'fixed', discountValue: 999 }), 400, 'VALIDATION_ERROR',
      { discountValue: 'Diskon nominal minimal Rp1.000.' })
    expectError(await post({ discountType: 'fixed', discountValue: 99_001 }), 400, 'PROMOTION_DISCOUNT_EXCEEDS_PRICE')
    price = 100_001_001
    assert.equal((await create({ discountType: 'fixed', discountValue: 100_000_001, isActive: false })).discountedPrice, 1000)
    price = 9995
    assert.equal((await create({ discountValue: 90 })).discountedPrice, 1000)
    assert.equal((await publicList()).data.promotions[0].discountedPrice, 1000)
    price = 9994
    expectError(await post({ discountValue: 90 }), 400, 'PROMOTION_DISCOUNT_EXCEEDS_PRICE')
  })

  it('TC-PRM-13–16: tanggal kalender dan durasi inklusif WIB', async () => {
    expectError(await post({ startDate: '31/12/2026' }), 400, 'VALIDATION_ERROR',
      { startDate: 'Tanggal mulai harus valid dan berformat YYYY-MM-DD.' })
    expectError(await post({ endDate: '2026-02-30' }), 400, 'VALIDATION_ERROR',
      { endDate: 'Tanggal akhir harus valid dan berformat YYYY-MM-DD.' })
    expectError(await post({ startDate: day(2), endDate: day(1) }), 400, 'VALIDATION_ERROR',
      { endDate: 'Tanggal berakhir tidak boleh sebelum tanggal mulai.' })
    expectError(await post({ startDate: day(-1) }), 400, 'VALIDATION_ERROR',
      { startDate: 'Tanggal mulai paling awal adalah hari ini (WIB).' })
    for (const lastDay of [0, 363, 364]) {
      const row = await create({ endDate: day(lastDay), isActive: false })
      assert.equal(row.endDate, day(lastDay))
      assert.equal(promotions.get(row.id)?.ends_at, parsePromotionDate(day(lastDay), true))
    }
    expectError(await post({ endDate: day(365) }), 400, 'VALIDATION_ERROR',
      { endDate: 'Masa berlaku maksimal 365 hari kalender.' })
  })

  it('TC-PRM-16: status, publik, dan ringkasan di empat titik waktu WIB', async () => {
    const item = await create({ endDate: day() })
    const row = promotions.get(item.id)!
    const start = Date.parse(row.starts_at)
    const end = Date.parse(row.ends_at)
    assert.equal(end - start, 86_400_000)
    assert.equal(row.starts_at.slice(11), '17:00:00.000Z')
    for (const [time, status] of [[start - 1, 'scheduled'], [start, 'active'], [end - 1, 'active'], [end, 'expired']] as const) {
      const now = new Date(time)
      const expected: PublicPromotion[] = await listPublicPromotions(service, now)
      assert.equal(getPromotionStatus(row, now), status)
      assert.equal(expected.length, status === 'active' ? 1 : 0)
      assert.deepEqual(getPromotionSummary([row], price, now),
        status === 'active' ? { discountType: 'percentage', discountValue: 20 } : null)
      assert.equal(getPromotionStatus({ ...row, is_active: false }, now), 'inactive')
    }
    assert.ok(parsePromotionDate('2028-02-29'))
    assert.equal(parsePromotionDate('2027-02-29'), null)
  })

  it('TC-PRM-17–19/21/22: edit, perpanjangan, jadwal ulang, dan penolakan perubahan tidak sah', async () => {
    const item = await create()
    const edited = await patch(item.id, { name: 'Promo baru', discountType: 'fixed', discountValue: 20_000 })
    assert.equal(edited.status, 200)
    assert.equal(edited.data.promotion.name, 'Promo baru')
    assert.equal(edited.data.promotion.serviceId, service)
    assert.ok(edited.data.promotion.updatedAt > item.updatedAt)
    const row = promotions.get(item.id)!
    row.starts_at = parsePromotionDate(day(-4))!
    for (const previousEnd of [day(), day(-1)]) {
      row.ends_at = parsePromotionDate(previousEnd, true)!
      promotions.set(item.id, row)
      const updated = await patch(item.id, { endDate: day(2) })
      assert.equal(updated.status, 200)
      assert.equal(updated.data.promotion.startDate, day(-4))
      assert.equal(updated.data.promotion.status, 'active')
    }
    expectError(await patch(item.id, { endDate: day(361) }), 400, 'VALIDATION_ERROR')
    expectError(await patch(item.id, { startDate: day(-3) }), 400, 'VALIDATION_ERROR')
    expectError(await patch(item.id, { serviceId: secondService }), 400, 'VALIDATION_ERROR',
      { serviceId: 'Promosi tidak bisa dipindahkan ke jasa lain.' })
    expectError(await patch(item.id, {}), 400, 'VALIDATION_ERROR')
    expectError(await patch('abc', { name: 'Updated' }), 400, 'INVALID_PROMOTION_ID')
    expectError(await patch(missingId, { name: 'Updated' }), 404, 'PROMOTION_NOT_FOUND')
    const scheduled = await patch(item.id, { startDate: day(1), endDate: day(3) })
    assert.equal(scheduled.status, 200)
    assert.equal(scheduled.data.promotion.status, 'scheduled')
    assert.deepEqual((await publicList()).data.promotions, [])
  })

  it('TC-PRM-23–27: toggle, validasi reaktivasi, dan soft delete', async () => {
    const item = await create({ discountType: 'fixed', discountValue: 90_000 })
    expectError(await remove(item.id), 409, 'PROMOTION_ACTIVE_CANNOT_DELETE')
    assert.equal((await patch(item.id, { isActive: false })).data.promotion.status, 'inactive')
    assert.deepEqual((await publicList()).data.promotions, [])
    assert.equal((await patch(item.id, { isActive: true })).data.promotion.status, 'active')
    price = 90_999
    expectError(await remove(item.id), 409, 'PROMOTION_ACTIVE_CANNOT_DELETE')
    assert.equal((await patch(item.id, { isActive: false })).status, 200)
    expectError(await patch(item.id, { isActive: true }), 400, 'PROMOTION_DISCOUNT_EXCEEDS_PRICE')
    price = 100_000
    const replacement = await create()
    expectError(await patch(item.id, { isActive: true }), 409, 'PROMOTION_PERIOD_OVERLAP')
    assert.equal((await remove(item.id)).data.deletedId, item.id)
    assert.ok(promotions.get(item.id)?.deleted_at)
    assert.deepEqual((await mine()).data.promotions.map(row => row.id), [replacement.id])
    expectError(await remove(item.id), 404, 'PROMOTION_NOT_FOUND')
    const row = promotions.get(replacement.id)!
    row.starts_at = parsePromotionDate(day(-3))!
    row.ends_at = parsePromotionDate(day(-1), true)!
    expectError(await patch(row.id, { isActive: true }), 400, 'VALIDATION_ERROR',
      { endDate: 'Tanggal berakhir paling awal adalah hari ini (WIB).' })
    await patch(row.id, { isActive: false })
    expectError(await patch(row.id, { isActive: true }), 400, 'VALIDATION_ERROR',
      { endDate: 'Perpanjang periode sebelum mengaktifkan promosi.' })
  })

  it('TC-PRM-28: FK riwayat promo dipisahkan dari paket dan add-on', () => {
    for (const [table, code] of [
      ['service_promotions', 'SERVICE_HAS_PROMOTIONS'],
      ['service_packages', 'SERVICE_HAS_PACKAGES'],
      ['service_add_ons', 'SERVICE_HAS_ADDONS'],
    ]) {
      const error = mapServiceListingDatabaseError('delete', { code: '23503', details: `foreign key in table "${table}"` })
      assert.equal(error.status, 409)
      assert.equal(error.code, code)
    }
  })

  it('TC-PRM-29–32: overlap satu hari, antarjasa, promo terhapus/berakhir/nonaktif/tersembunyi', async () => {
    const first = await create({ startDate: day(2), endDate: day(4) })
    const next = await create({ startDate: day(5), endDate: day(6) })
    await create({ serviceId: secondService, startDate: day(2), endDate: day(4) })
    expectError(await post({ endDate: day(2) }), 409, 'PROMOTION_PERIOD_OVERLAP',
      { endDate: 'Periode bertumpuk dengan promosi aktif atau terjadwal di jasa ini.' })
    expectError(await patch(next.id, { startDate: day(4) }), 409, 'PROMOTION_PERIOD_OVERLAP')
    assert.equal((await patch(first.id, { name: 'Nama baru' })).status, 200)
    visible = false
    expectError(await post({ startDate: day(2), endDate: day(3) }), 409, 'PROMOTION_PERIOD_OVERLAP')
    await patch(first.id, { isActive: false })
    const third = await create({ startDate: day(2), endDate: day(4) })
    assert.equal((await remove(third.id)).status, 200)
    await create({ startDate: day(2), endDate: day(4) })
    const expired = promotions.get(next.id)!
    expired.starts_at = parsePromotionDate(day(-4))!
    expired.ends_at = parsePromotionDate(day(-2), true)!
    const historical = promotions.get(first.id)!
    historical.starts_at = parsePromotionDate(day(-3))!
    assert.equal((await patch(first.id, { isActive: true, endDate: day(1) })).status, 200)
  })

  it('TC-PRM-33/34: memetakan penolakan trigger yang terjadi setelah validasi aplikasi', async () => {
    const inactive = await create({ isActive: false })
    writeError = { code: '23P01', message: 'promotion_period_overlap' }
    expectError(await post(), 409, 'PROMOTION_PERIOD_OVERLAP')
    expectError(await patch(inactive.id, { isActive: true }), 409, 'PROMOTION_PERIOD_OVERLAP')
    writeError = { code: 'P5501', message: 'promotion_active_cannot_delete' }
    expectError(await remove(inactive.id), 409, 'PROMOTION_ACTIVE_CANNOT_DELETE')
    assert.equal(promotions.get(inactive.id)?.deleted_at, null)
    assert.equal(promotions.get(inactive.id)?.is_active, false)
  })

  it('TC-PRM-35–38: validasi ID, role, ownership, dan provider belum terverifikasi', async () => {
    const item = await create()
    const hidden = await create({ isActive: false })
    for (const serviceId of [undefined, '', 'abc']) {
      expectError(await post({ serviceId }), 400, 'INVALID_SERVICE_ID')
      expectError(await mine(serviceId ?? ''), 400, 'INVALID_SERVICE_ID')
    }
    expectError(await post({ serviceId: missingId }), 404, 'SERVICE_NOT_FOUND')
    expectError(await mine(missingId), 404, 'SERVICE_NOT_FOUND')
    for (const identity of [null, 'customer', 'admin']) {
      for (const [method, path, body] of [
        ['GET', `/promotions/mine?serviceId=${service}`, undefined],
        ['POST', '/promotions', payload()],
        ['PATCH', `/promotions/${item.id}`, { isActive: false }],
        ['DELETE', `/promotions/${hidden.id}`, undefined],
      ] as const) {
        expectError(await request(method, path, body, identity), identity ? 403 : 401, identity ? 'FORBIDDEN' : 'NO_SESSION')
      }
    }
    expectError(await request('GET', `/promotions/mine?serviceId=${service}`, undefined, 'other'), 403, 'PROMOTION_OWNERSHIP_FORBIDDEN')
    expectError(await request('POST', '/promotions', payload(), 'other'), 403, 'PROMOTION_OWNERSHIP_FORBIDDEN')
    for (const method of ['PATCH', 'DELETE']) {
      const body = method === 'PATCH' ? { isActive: false } : undefined
      expectError(await request(method, `/promotions/${item.id}`, body, 'other'), 403, 'PROMOTION_OWNERSHIP_FORBIDDEN')
      expectError(await request(method, `/promotions/${hidden.id}`, body, 'other'), 404, 'PROMOTION_NOT_FOUND')
    }
    visible = false
    assert.equal((await request('POST', '/promotions', payload({ serviceId: secondService }), 'unverified')).status, 201)
    expectError(await publicList(secondService), 404, 'SERVICE_NOT_FOUND')
  })

  it('TC-PRM-40–43/45: kelayakan publik, harga terkini, dan urutan status', async () => {
    const active = await create({ discountType: 'fixed', discountValue: 90_000 })
    const far = await create({ startDate: day(8), endDate: day(9) })
    const near = await create({ startDate: day(4), endDate: day(5) })
    const inactive = await create({ isActive: false, discountType: 'fixed', discountValue: 90_000 })
    const expired = await create({ isActive: false })
    const expiredRow = promotions.get(expired.id)!
    expiredRow.starts_at = parsePromotionDate(day(-3))!
    expiredRow.ends_at = parsePromotionDate(day(-1), true)!
    expiredRow.is_active = true
    assert.deepEqual((await mine()).data.promotions.map(row => row.id), [active.id, near.id, far.id, inactive.id, expired.id])
    assert.deepEqual((await publicList()).data.promotions.map(row => row.id), [active.id])
    assert.deepEqual(getPromotionSummary([...promotions.values()], price), { discountType: 'fixed', discountValue: 90_000 })
    price = 90_999
    const ownerItem = (await mine()).data.promotions[0]
    assert.equal(ownerItem.status, 'active')
    assert.equal(ownerItem.isDiscountValid, false)
    assert.equal(ownerItem.discountedPrice, null)
    assert.deepEqual((await publicList()).data.promotions, [])
    assert.equal(getPromotionSummary([...promotions.values()], price), null)
    expectError(await patch(inactive.id, { name: 'Promo baru' }), 400, 'PROMOTION_DISCOUNT_EXCEEDS_PRICE')
    price = 91_000
    assert.equal((await publicList()).data.promotions[0].discountedPrice, 1000)
    visible = false
    for (const identity of [null, 'owner', 'admin']) expectError(await publicList(service, identity), 404, 'SERVICE_NOT_FOUND')
    expectError(await publicList(missingId), 404, 'SERVICE_NOT_FOUND')
    expectError(await publicList('abc'), 400, 'INVALID_SERVICE_ID')
  })

  it('TC-PRM-40/41/42/44: hasil pencarian berfilter hanya menambahkan ringkasan yang layak', async () => {
    const categoryId = randomUUID()
    const item = await create({ discountType: 'fixed', discountValue: 90_000 })
    setServiceListingStoreForTesting({
      async findPublic(filter) {
        assert.equal(filter?.categoryId, categoryId)
        assert.equal(filter?.includePromotions, true)
        return ok([{
          id: service, provider_id: owner, category_id: categoryId,
          name: 'Jasa Uji', description: 'Fixture promo', is_active: true, price,
          created_at: item.createdAt, updated_at: item.updatedAt,
          service_promotions: [...promotions.values()].filter(row => row.service_id === service),
        }])
      },
      async categoryExists() { throw new Error('unexpected category lookup') },
      async findByProviderId() { throw new Error('unexpected owner lookup') },
      async findById() { throw new Error('unexpected service lookup') },
      async insert() { throw new Error('unexpected service insert') },
      async updateById() { throw new Error('unexpected service update') },
      async deleteById() { throw new Error('unexpected service delete') },
    })
    const search = (keyword: string) =>
      request('GET', `/services/search?q=${encodeURIComponent(keyword)}&categoryId=${categoryId}`)
    assert.deepEqual((await search('tidak cocok')).data.services, [])
    const initial = (await search('Jasa Uji')).data.services[0]
    assert.deepEqual(initial.promotion, { discountType: 'fixed', discountValue: 90_000 })
    assert.equal(initial.price, 100_000)
    price = 90_999
    assert.equal((await search('Jasa Uji')).data.services[0].promotion, null)
    price = 91_000
    assert.deepEqual((await search('Jasa Uji')).data.services[0].promotion, initial.promotion)
    const disabled = await patch(item.id, { isActive: false })
    assert.equal(disabled.status, 200)
    assert.equal(disabled.data.promotion.isActive, false)
    assert.equal((await search('Jasa Uji')).data.services[0].promotion, null)
  })
})

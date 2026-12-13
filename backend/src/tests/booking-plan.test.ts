import assert from 'node:assert/strict'
import test from 'node:test'
import { assertBookingPlanMatches } from '../services/booking-plan-validation'
import { AppError } from '../lib/errors'
import {
  acceptBooking, cancelBooking, getBooking, listCustomerBookings,
  setBookingStoreForTesting, updateCustomerBooking, type BookingStore,
} from '../services/booking.service'

const plan = { status: 'active', serviceId: 'service', providerId: 'provider', packageId: null, startDate: '2099-01-01', endDate: '2099-02-01' }
const input = { serviceId: 'service', workDate: '2099-01-01' }
test('linked booking accepts matching identity and inclusive date bounds', () => {
  assert.doesNotThrow(() => assertBookingPlanMatches(plan, input, 'provider'))
  assert.doesNotThrow(() => assertBookingPlanMatches(plan, { ...input, workDate: plan.endDate }, 'provider'))
  assert.doesNotThrow(() => assertBookingPlanMatches({ ...plan, endDate: null }, { ...input, workDate: '2099-03-01' }, 'provider'))
  assert.doesNotThrow(() => assertBookingPlanMatches({ ...plan, packageId: 'package' }, { ...input, packageId: 'package' }, 'provider'))
})
for (const [name, changedPlan, changedInput, provider] of [
  ['cancelled', { ...plan, status: 'cancelled' }, input, 'provider'],
  ['completed', { ...plan, status: 'completed' }, input, 'provider'],
  ['wrong service', plan, { ...input, serviceId: 'other' }, 'provider'],
  ['wrong provider', plan, input, 'other'],
  ['wrong package', plan, { ...input, packageId: 'other' }, 'provider'],
  ['missing package', { ...plan, packageId: 'package' }, input, 'provider'],
  ['before start', plan, { ...input, workDate: '2098-12-31' }, 'provider'],
  ['after end', plan, { ...input, workDate: '2099-02-02' }, 'provider'],
] as const) {
  test(`linked booking rejects ${name}`, () => {
    assert.throws(() => assertBookingPlanMatches(changedPlan, changedInput, provider),
      (error: unknown) => error instanceof AppError && error.code === 'BOOKING_PLAN_UNAVAILABLE')
  })
}

test('booking DTO/history retains origin after acceptance; confirmed booking cannot be edited/cancelled', async () => {
  const row = {
    id: 'booking', recurring_plan_id: 'plan', customer_id: 'customer',
    provider_id: 'provider', service_id: 'service', package_id: null,
    work_date: '2099-01-01', work_time: '08.00–09.00', price: 100000,
    status: 'pending_provider_confirmation' as 'pending_provider_confirmation' | 'accepted',
    cancellation_reason: null, created_at: '2098-12-01', updated_at: '2098-12-01',
  }
  const writes: Record<string, unknown>[] = []
  const unavailable = async () => ({ data: null, error: null })
  const store: BookingStore = {
    findService: unavailable, findPackage: unavailable, findProviderOperatingHours: unavailable,
    insert: unavailable,
    async findById() { return { data: { ...row }, error: null } },
    async findByCustomer() { return { data: [{ ...row }], error: null } },
    async findByProvider() { return { data: [{ ...row }], error: null } },
    async update(_id, input) {
      writes.push(input)
      Object.assign(row, input)
      return { data: { ...row }, error: null }
    },
  }
  setBookingStoreForTesting(store)
  try {
    const accepted = await acceptBooking('booking', 'provider', 'token')
    assert.equal(accepted.recurringPlanId, 'plan')
    assert.equal(accepted.status, 'accepted')
    assert.deepEqual(writes, [{ status: 'accepted' }])
    assert.deepEqual(await getBooking('booking', 'token'), accepted)
    assert.deepEqual(await listCustomerBookings('customer', 'token'), [accepted])
    await assert.rejects(() => updateCustomerBooking('booking', { workDate: '2099-01-02' }, 'customer', 'token'),
      (error: unknown) => error instanceof AppError && error.code === 'BOOKING_LOCKED')
    await assert.rejects(() => cancelBooking('booking', 'customer', 'token'), AppError)
    assert.deepEqual(await getBooking('booking', 'token'), accepted)
    assert.equal(writes.length, 1)
  } finally {
    setBookingStoreForTesting(null)
  }
})

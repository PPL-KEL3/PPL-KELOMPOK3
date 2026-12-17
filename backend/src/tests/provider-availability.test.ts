import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../lib/errors'
import {
  buildDayAvailability,
  createTimeOff,
  findBookingScheduleConflicts,
  setProviderAvailabilityStoreForTesting,
  updateMyOperatingHours,
  updateSlotAvailability,
  type ProviderAvailabilityStore,
  type ScheduleOverride,
} from '../services/provider-availability.service'
import type { OperatingHours } from '../services/provider-profile.service'

const HOURS: OperatingHours = {
  monday: { isOpen: true, open: '08:00', close: '17:00' },
  tuesday: { isOpen: true, open: '08:00', close: '17:00' },
  wednesday: { isOpen: true, open: '08:00', close: '17:00' },
  thursday: { isOpen: true, open: '08:00', close: '17:00' },
  friday: { isOpen: true, open: '08:00', close: '17:00' },
  saturday: { isOpen: false },
  sunday: { isOpen: false },
}

const PROVIDER_ID = '11111111-1111-4111-8111-111111111111'

function override(
  partial: Partial<ScheduleOverride> & Pick<ScheduleOverride, 'kind'>
): ScheduleOverride {
  return {
    id: partial.id ?? 'override-1',
    workDate: partial.workDate ?? '2099-01-05',
    kind: partial.kind,
    startTime: partial.startTime ?? null,
    endTime: partial.endTime ?? null,
    reason: partial.reason ?? null,
    createdAt: '2099-01-01T00:00:00.000Z',
    updatedAt: '2099-01-01T00:00:00.000Z',
  }
}

function codeOf(action: () => Promise<unknown>): Promise<string> {
  return action().then(
    () => '',
    (error) => {
      assert.ok(error instanceof AppError)
      return error.code
    }
  )
}

function createMockStore(
  overrides: Partial<ProviderAvailabilityStore> = {}
): ProviderAvailabilityStore {
  return {
    async findProfile() {
      return {
        data: { operating_hours: HOURS, is_public: true },
        error: null,
      }
    },
    async listOverrides() {
      return { data: [], error: null }
    },
    async listBookedSlots() {
      return { data: [], error: null }
    },
    async updateOperatingHours() {
      return {
        data: { operating_hours: HOURS, is_public: true },
        error: null,
      }
    },
    async insertOverrides() {
      return { error: null }
    },
    async deleteDayOffRange() {
      return { error: null }
    },
    async deleteDayOff() {
      return { error: null }
    },
    async deleteOverridesInSlot() {
      return { error: null }
    },
    ...overrides,
  }
}

test('TPR-12: slot mingguan tersedia dan booking aktif ditandai terisi', () => {
  const day = buildDayAvailability(
    '2099-01-05',
    HOURS,
    [],
    ['09.00–10.00']
  )

  assert.equal(day.isOpen, true)
  assert.equal(day.isDayOff, false)
  assert.equal(day.slots.length, 9)
  assert.equal(day.availableCount, 8)
  assert.equal(day.bookedCount, 1)
  assert.equal(
    day.slots.find((slot) => slot.time === '09.00–10.00')?.status,
    'booked'
  )
})

test('TPR-12: slot yang ditutup penyedia tidak tampil sebagai tersedia', () => {
  const day = buildDayAvailability(
    '2099-01-05',
    HOURS,
    [
      override({
        kind: 'closed',
        startTime: '10:00',
        endTime: '11:00',
      }),
    ],
    []
  )

  assert.equal(
    day.slots.find((slot) => slot.time === '10.00–11.00')?.status,
    'closed'
  )
  assert.equal(day.availableCount, 8)
})

test('TPR-12: waktu libur mengalahkan jam operasional dan slot tambahan', () => {
  const day = buildDayAvailability(
    '2099-01-05',
    HOURS,
    [
      override({
        kind: 'open',
        startTime: '18:00',
        endTime: '19:00',
      }),
      override({
        kind: 'day_off',
        reason: 'Acara keluarga',
      }),
    ],
    ['09.00–10.00'],
    { includeReason: true }
  )

  assert.equal(day.isOpen, false)
  assert.equal(day.isDayOff, true)
  assert.equal(day.dayOffReason, 'Acara keluarga')
  assert.equal(day.slots.length, 0)
})

test('TPR-12: penyedia dapat menambah slot di hari yang biasanya tutup', () => {
  const day = buildDayAvailability(
    '2099-01-04',
    HOURS,
    [
      override({
        workDate: '2099-01-04',
        kind: 'open',
        startTime: '09:00',
        endTime: '11:00',
      }),
    ],
    []
  )

  assert.equal(day.isOpen, true)
  assert.deepEqual(
    day.slots.map((slot) => slot.time),
    ['09.00–10.00', '10.00–11.00']
  )
  assert.equal(day.slots.every((slot) => slot.isCustom), true)
})

test('TPR-12: perubahan jam mingguan ditolak bila bertentangan dengan booking aktif', () => {
  const conflicts = findBookingScheduleConflicts(
    [
      { id: 'a', workDate: '2099-01-05', workTime: '07.00–08.00' },
      { id: 'b', workDate: '2099-01-04', workTime: '09.00–10.00' },
    ],
    HOURS
  )

  assert.equal(conflicts.length, 2)
})

test('TPR-12: service menolak perubahan jadwal yang menabrak booking sebelum menyimpan', async () => {
  let updateCalled = false
  setProviderAvailabilityStoreForTesting(
    createMockStore({
      async listBookedSlots() {
        return {
          data: [{ work_date: '2099-01-05', work_time: '18.00–19.00' }],
          error: null,
        }
      },
      async updateOperatingHours() {
        updateCalled = true
        return {
          data: { operating_hours: HOURS, is_public: true },
          error: null,
        }
      },
    })
  )

  const code = await codeOf(() =>
    updateMyOperatingHours(PROVIDER_ID, HOURS, 'token')
  )
  assert.equal(code, 'SCHEDULE_CONFLICT_WITH_BOOKINGS')
  assert.equal(updateCalled, false)
  setProviderAvailabilityStoreForTesting(null)
})

test('TPR-12: waktu libur ditolak bila masih ada booking aktif', async () => {
  let insertCalled = false
  setProviderAvailabilityStoreForTesting(
    createMockStore({
      async listBookedSlots() {
        return {
          data: [{ work_date: '2099-01-05', work_time: '09.00–10.00' }],
          error: null,
        }
      },
      async insertOverrides() {
        insertCalled = true
        return { error: null }
      },
    })
  )

  const code = await codeOf(() =>
    createTimeOff(
      PROVIDER_ID,
      {
        startDate: '2099-01-05',
        endDate: '2099-01-05',
        reason: 'Libur',
      },
      'token'
    )
  )
  assert.equal(code, 'TIME_OFF_CONFLICT_WITH_BOOKINGS')
  assert.equal(insertCalled, false)
  setProviderAvailabilityStoreForTesting(null)
})

test('TPR-12: slot tambahan yang bertabrakan dengan slot lain ditolak', async () => {
  setProviderAvailabilityStoreForTesting(createMockStore())

  const code = await codeOf(() =>
    updateSlotAvailability(
      PROVIDER_ID,
      {
        workDate: '2099-01-05',
        startTime: '09:30',
        endTime: '10:30',
        isAvailable: true,
      },
      'token'
    )
  )
  assert.equal(code, 'SLOT_OVERLAPS_EXISTING')
  setProviderAvailabilityStoreForTesting(null)
})

test('TPR-12: slot dengan booking aktif tidak dapat ditutup', async () => {
  let insertCalled = false
  setProviderAvailabilityStoreForTesting(
    createMockStore({
      async listBookedSlots() {
        return {
          data: [{ work_date: '2099-01-05', work_time: '09.00–10.00' }],
          error: null,
        }
      },
      async insertOverrides() {
        insertCalled = true
        return { error: null }
      },
    })
  )

  const code = await codeOf(() =>
    updateSlotAvailability(
      PROVIDER_ID,
      {
        workDate: '2099-01-05',
        startTime: '09:00',
        endTime: '10:00',
        isAvailable: false,
      },
      'token'
    )
  )
  assert.equal(code, 'SLOT_PROTECTED_BY_BOOKING')
  assert.equal(insertCalled, false)
  setProviderAvailabilityStoreForTesting(null)
})

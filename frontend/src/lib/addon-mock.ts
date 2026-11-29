// TODO(TPR-50): hapus mock sementara ini dan sambungkan ke addOnApi saat endpoint CRUD siap.
// File ini khusus untuk subtask TPR-49 agar halaman /provider/dashboard/add-ons dan
// /preview/services/[id]/add-ons dapat diuji dan didemokan penuh sebelum endpoint backend TPR-50 tersedia.

import { ApiError, type AddOnMutationPayload } from '@/lib/api'
import { normalizeAddOnName, sortAddOns } from '@/lib/addon-utils'
import type { AddOnItem } from '@/types/addon'

const STORAGE_KEY = 'loka_tpr49_mock_addons_v1'
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type MockDb = Record<string, AddOnItem[]>

const memoryFallback: MockDb = {}

function buildSeedForService(serviceId: string): AddOnItem[] {
  const baseTime = '2026-11-30T08:00:00.000Z'
  return [
    {
      id: `mock-${serviceId}-1`,
      serviceId,
      name: 'Lapisan Anti Jamur Tambahan',
      description:
        'Aplikasi cairan anti lumut dan jamur sebelum pelapisan waterproofing.',
      price: 45000,
      isActive: true,
      createdAt: '2026-11-30T08:00:01.000Z',
      updatedAt: baseTime,
    },
    {
      id: `mock-${serviceId}-2`,
      serviceId,
      name: 'Pembersihan Talang Menyeluruh',
      description:
        'Angkat daun kering, endapan lumpur, dan uji kelancaran aliran air hujan.',
      price: 75000,
      isActive: true,
      createdAt: '2026-11-30T08:00:02.000Z',
      updatedAt: baseTime,
    },
    {
      id: `mock-${serviceId}-3`,
      serviceId,
      name: 'Penggantian Pipa Pembuangan PVC',
      description:
        'Termasuk pipa PVC 3 inch sepanjang 2 meter beserta sambungan dan lem.',
      price: 120000,
      isActive: true,
      createdAt: '2026-11-30T08:00:03.000Z',
      updatedAt: baseTime,
    },
    {
      id: `mock-${serviceId}-4`,
      serviceId,
      name: 'Survei & Uji Siram Bertekanan',
      description:
        'Simulasi hujan deras selama 20 menit pasca penambalan untuk cek rembesan.',
      price: 150000,
      isActive: false,
      createdAt: '2026-11-30T08:00:04.000Z',
      updatedAt: baseTime,
    },
  ]
}

function readDb(): MockDb {
  if (typeof window === 'undefined') return memoryFallback
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return memoryFallback
    const parsed = JSON.parse(raw) as MockDb
    return parsed && typeof parsed === 'object' ? parsed : memoryFallback
  } catch {
    return memoryFallback
  }
}

function writeDb(db: MockDb): void {
  Object.assign(memoryFallback, db)
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch {
    // Abaikan jika sessionStorage tidak tersedia (mis. mode privat)
  }
}

function ensureServiceItems(serviceId: string): AddOnItem[] {
  const db = readDb()
  if (!db[serviceId]) {
    db[serviceId] = buildSeedForService(serviceId)
    writeDb(db)
  }
  return db[serviceId]
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `mock-ao-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export const mockAddOnStore = {
  async listMine(serviceId: string): Promise<{ addOns: AddOnItem[] }> {
    const items = ensureServiceItems(serviceId)
    return { addOns: sortAddOns(items) }
  },

  async listByService(serviceId: string): Promise<{ addOns: AddOnItem[] }> {
    if (serviceId === 'demo-empty') {
      return { addOns: [] }
    }
    if (serviceId === 'demo-error') {
      throw new ApiError(
        503,
        'NETWORK_ERROR',
        'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.'
      )
    }
    if (!UUID_RE.test(serviceId) && serviceId !== 'demo') {
      throw new ApiError(404, 'SERVICE_NOT_FOUND', 'Jasa tidak ditemukan.')
    }

    const items = ensureServiceItems(serviceId)
    return {
      addOns: sortAddOns(items.filter((item) => item.isActive)),
    }
  },

  async create(
    input: AddOnMutationPayload
  ): Promise<{ addOn: AddOnItem; message: string }> {
    const db = readDb()
    const list = db[input.serviceId] ?? buildSeedForService(input.serviceId)
    const normalized = normalizeAddOnName(input.name)

    if (
      list.some(
        (existing) =>
          normalizeAddOnName(existing.name).toLowerCase() ===
          normalized.toLowerCase()
      )
    ) {
      throw new ApiError(
        409,
        'DUPLICATE_ADDON_NAME',
        'Nama layanan tambahan sudah dipakai di jasa ini.',
        { name: 'Nama layanan tambahan sudah dipakai di jasa ini.' }
      )
    }

    const now = new Date().toISOString()
    const created: AddOnItem = {
      id: makeId(),
      serviceId: input.serviceId,
      name: normalized,
      description: input.description ? input.description.trim() : null,
      price: input.price,
      isActive: input.isActive,
      createdAt: now,
      updatedAt: now,
    }

    db[input.serviceId] = sortAddOns([...list, created])
    writeDb(db)

    return {
      addOn: created,
      message: `Layanan tambahan "${created.name}" ditambahkan.`,
    }
  },

  async update(
    id: string,
    input: Partial<Omit<AddOnMutationPayload, 'serviceId'>>
  ): Promise<{ addOn: AddOnItem; message: string }> {
    const db = readDb()
    let targetServiceId: string | null = null
    let targetIndex = -1

    for (const [serviceId, items] of Object.entries(db)) {
      const idx = items.findIndex((item) => item.id === id)
      if (idx !== -1) {
        targetServiceId = serviceId
        targetIndex = idx
        break
      }
    }

    if (!targetServiceId || targetIndex === -1) {
      throw new ApiError(
        404,
        'ADDON_NOT_FOUND',
        'Layanan tambahan tidak ditemukan.'
      )
    }

    const list = db[targetServiceId]
    const current = list[targetIndex]
    const nextName =
      input.name !== undefined ? normalizeAddOnName(input.name) : current.name

    if (
      input.name !== undefined &&
      list.some(
        (existing) =>
          existing.id !== id &&
          normalizeAddOnName(existing.name).toLowerCase() ===
            nextName.toLowerCase()
      )
    ) {
      throw new ApiError(
        409,
        'DUPLICATE_ADDON_NAME',
        'Nama layanan tambahan sudah dipakai di jasa ini.',
        { name: 'Nama layanan tambahan sudah dipakai di jasa ini.' }
      )
    }

    const updated: AddOnItem = {
      ...current,
      name: nextName,
      description:
        input.description !== undefined
          ? input.description?.trim() || null
          : current.description,
      price: input.price !== undefined ? input.price : current.price,
      isActive:
        input.isActive !== undefined ? input.isActive : current.isActive,
      updatedAt: new Date().toISOString(),
    }

    db[targetServiceId] = sortAddOns(
      list.map((item) => (item.id === id ? updated : item))
    )
    writeDb(db)

    return {
      addOn: updated,
      message: 'Perubahan layanan tambahan disimpan.',
    }
  },

  async remove(
    id: string
  ): Promise<{ addOn: AddOnItem; deletedId: string; message: string }> {
    const db = readDb()
    for (const [serviceId, items] of Object.entries(db)) {
      const target = items.find((item) => item.id === id)
      if (target) {
        db[serviceId] = items.filter((item) => item.id !== id)
        writeDb(db)
        return {
          addOn: target,
          deletedId: id,
          message: `Layanan tambahan "${target.name}" dihapus.`,
        }
      }
    }

    throw new ApiError(
      404,
      'ADDON_NOT_FOUND',
      'Layanan tambahan tidak ditemukan.'
    )
  },
}

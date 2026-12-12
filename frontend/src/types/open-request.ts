/** TPR-85/86 Customer DTO. Lifecycle and capability decisions come from backend. */
export interface OpenRequestInput {
  requirements: string
  location: string
  budget: number
}

export interface OpenRequestItem extends OpenRequestInput {
  id: string
  customerId: string
  status: 'open' | 'cancelled' | 'booked'
  statusLabel: string
  bookingId: string | null
  version: number
  createdAt: string
  updatedAt: string
  actions: {
    canEdit: boolean
    // The single finish operation maps to cancellation; records are retained.
    finish: { label: string; confirmation: string } | null
    reason?: string
  }
}

export interface OpenRequestRepository {
  integrationNotice?: string
  listMine(): Promise<OpenRequestItem[]>
  get(id: string): Promise<OpenRequestItem>
  create(input: OpenRequestInput): Promise<OpenRequestItem>
  update(id: string, input: OpenRequestInput, version?: number): Promise<OpenRequestItem>
  finish(id: string, version?: number): Promise<OpenRequestItem>
}

export function requestActions(item: OpenRequestItem) {
  if (item.bookingId) return {
    canEdit: false,
    finish: null,
    reason: 'Permintaan sudah terikat dengan booking. Perubahan melalui halaman ini tidak tersedia.',
  }
  return item.actions
}

export function validateOpenRequest(input: { requirements: string; location: string; budget: string }) {
  const errors: Record<string, string> = {}
  if (!input.requirements.trim()) errors.requirements = 'Jelaskan kebutuhan jasa Anda.'
  else if ([...input.requirements.trim()].length > 3000) errors.requirements = 'Kebutuhan jasa maksimal 3000 karakter.'
  if (!input.location.trim()) errors.location = 'Isi lokasi atau area pengerjaan.'
  else if ([...input.location.trim()].length > 255) errors.location = 'Lokasi maksimal 255 karakter.'
  if (!input.budget.trim()) errors.budget = 'Isi anggaran dalam Rupiah.'
  else if (!Number.isSafeInteger(Number(input.budget)) || Number(input.budget) < 0) {
    errors.budget = 'Gunakan nominal Rupiah bulat, tidak negatif, dan dalam batas angka yang didukung.'
  }
  return errors
}

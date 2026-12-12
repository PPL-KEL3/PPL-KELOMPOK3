/**
 * Frontend view model for TPR-85, NOT a verified TPR-86 wire/schema contract.
 * The eventual API adapter must map actual fields, statuses and permissions.
 */
export interface OpenRequestInput {
  requirements: string
  location: string
  budget: number
}

export interface OpenRequestItem extends OpenRequestInput {
  id: string
  customerId: string
  status: string
  statusLabel: string
  bookingId: string | null
  actions: {
    canEdit: boolean
    // One server-authorized operation; do not invent separate cancel/close APIs.
    finish: { label: string; confirmation: string } | null
    reason?: string
  }
}

export interface OpenRequestRepository {
  integrationNotice?: string
  listMine(): Promise<OpenRequestItem[]>
  create(input: OpenRequestInput): Promise<OpenRequestItem>
  update(id: string, input: OpenRequestInput): Promise<OpenRequestItem>
  finish(id: string): Promise<OpenRequestItem>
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
  if (!input.location.trim()) errors.location = 'Isi lokasi atau area pengerjaan.'
  if (!input.budget.trim()) errors.budget = 'Isi anggaran dalam Rupiah.'
  else if (!Number.isSafeInteger(Number(input.budget)) || Number(input.budget) < 0) {
    errors.budget = 'Gunakan nominal Rupiah bulat, tidak negatif, dan dalam batas angka yang didukung.'
  }
  return errors
}

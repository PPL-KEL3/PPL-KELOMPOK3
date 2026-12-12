import { AppError } from '../lib/errors'

export interface OpenRequestInput {
  requirements: string
  location: string
  budget: number
}
export type OpenRequestStatus = 'open' | 'cancelled' | 'booked'
export const REQUEST_REQUIREMENTS_MAX = 3000
export const REQUEST_LOCATION_MAX = 255
export const REQUEST_BUDGET_MAX = Number.MAX_SAFE_INTEGER
const FIELDS = ['requirements', 'location', 'budget']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function parseOpenRequestId(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new AppError(400, 'INVALID_OPEN_REQUEST_ID', 'Format ID permintaan tidak valid.')
  }
  return value
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Payload harus berupa objek.')
  }
  return value as Record<string, unknown>
}
function allowed(input: Record<string, unknown>, fields: string[]) {
  if (Object.keys(input).some((key) => !fields.includes(key))) {
    throw new AppError(400, 'OPEN_REQUEST_FIELD_FORBIDDEN', 'Identitas, status, relasi booking, dan field di luar kontrak tidak dapat dikirim.')
  }
}
export function parseOpenRequestVersion(value: unknown): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Versi permintaan tidak valid.', { version: 'Gunakan versi terbaru dari daftar atau detail.' })
  }
  return value
}

/** PostgreSQL UTF-8 text cannot store NUL or unpaired UTF-16 surrogates. */
export function isOpenRequestTextRepresentable(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0)!
    if (code === 0 || (code >= 0xD800 && code <= 0xDFFF)) return false
  }
  return true
}

/** Validate the merged state as well as create payloads. No string coercion. */
export function validateOpenRequest(input: OpenRequestInput): OpenRequestInput {
  const errors: Record<string, string> = {}
  for (const [key, max, label] of [
    ['requirements', REQUEST_REQUIREMENTS_MAX, 'Kebutuhan jasa'],
    ['location', REQUEST_LOCATION_MAX, 'Lokasi'],
  ] as const) {
    const value = input[key]
    if (typeof value !== 'string' || !value.trim()) errors[key] = `${label} wajib diisi.`
    else if (!isOpenRequestTextRepresentable(value)) errors[key] = `${label} mengandung karakter yang tidak dapat disimpan. Hapus karakter NUL atau Unicode yang tidak lengkap.`
    else if ([...value.trim()].length > max) errors[key] = `${label} maksimal ${max} karakter.`
  }
  if (typeof input.budget !== 'number' || !Number.isSafeInteger(input.budget) || input.budget < 0 || input.budget > REQUEST_BUDGET_MAX) {
    errors.budget = 'Anggaran harus berupa nominal Rupiah bulat nonnegatif hingga 9007199254740991.'
  }
  if (Object.keys(errors).length) throw new AppError(400, 'VALIDATION_ERROR', Object.values(errors)[0], errors)
  return { requirements: input.requirements.trim(), location: input.location.trim(), budget: input.budget }
}

export function parseCreateOpenRequest(value: unknown): OpenRequestInput {
  const input = object(value)
  allowed(input, FIELDS)
  return validateOpenRequest(input as unknown as OpenRequestInput)
}
export function parseUpdateOpenRequest(value: unknown) {
  const input = object(value)
  allowed(input, [...FIELDS, 'version'])
  const changes = Object.fromEntries(Object.entries(input).filter(([key]) => FIELDS.includes(key))) as Partial<OpenRequestInput>
  if (!Object.keys(changes).length) throw new AppError(400, 'VALIDATION_ERROR', 'Minimal satu field permintaan harus diubah.')
  return { changes, version: parseOpenRequestVersion(input.version) }
}
export function parseCancelOpenRequest(value: unknown) {
  const input = value === undefined ? {} : object(value)
  allowed(input, ['version'])
  return parseOpenRequestVersion(input.version)
}

/** Missing fields are retained; explicit null/undefined/blank fields are invalid. */
export function validateOpenRequestUpdate(current: OpenRequestInput, value: unknown): OpenRequestInput {
  const changes = object(value)
  allowed(changes, FIELDS)
  if (!Object.keys(changes).length) throw new AppError(400, 'VALIDATION_ERROR', 'Minimal satu field permintaan harus diubah.')
  return validateOpenRequest({ ...current, ...changes } as OpenRequestInput)
}

export function canEditOpenRequest(status: OpenRequestStatus, bookingId: string | null): boolean {
  // The same fail-closed decision is used by writes and the TPR-85 capabilities.
  return status === 'open' && bookingId === null
}

export function isRepeatedOpenRequestCancellation(status: OpenRequestStatus, bookingId: string | null): boolean {
  return status === 'cancelled' && bookingId === null
}

export function openRequestLockReason(status: OpenRequestStatus, bookingId: string | null): string {
  if (bookingId !== null || status === 'booked') return 'Permintaan sudah terikat dengan booking dan tidak dapat diubah atau dibatalkan melalui alur biasa.'
  if (status === 'cancelled') return 'Permintaan sudah dibatalkan dan tidak dapat diubah lagi.'
  return 'Status permintaan tidak mengizinkan perubahan atau pembatalan.'
}

export function assertOpenRequestEditable(status: OpenRequestStatus, bookingId: string | null) {
  if (!canEditOpenRequest(status, bookingId)) {
    throw new AppError(409, 'OPEN_REQUEST_LOCKED', openRequestLockReason(status, bookingId))
  }
}

import {
  ADDON_DESCRIPTION_MAX,
  ADDON_NAME_MAX,
  ADDON_NAME_MIN,
  ADDON_PRICE_MAX,
  ADDON_PRICE_MIN,
  type AddOnFormErrors,
  type AddOnFormInput,
  type AddOnItem,
} from '@/types/addon'

function formatRupiahAmount(value: number): string {
  return `Rp ${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

export function formatAddOnPrice(value: number): string {
  return `+${formatRupiahAmount(value)}`
}

export function normalizeAddOnName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

export function parseAddOnPrice(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed) && !/^\d{1,3}(?:\.\d{3})+$/.test(trimmed)) {
    return null
  }
  const parsed = Number.parseInt(trimmed.replace(/\./g, ''), 10)
  return Number.isSafeInteger(parsed) ? parsed : null
}

export function sortAddOns(items: AddOnItem[]): AddOnItem[] {
  return [...items].sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price
    return (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
  })
}

export function validateAddOnInput(
  input: AddOnFormInput,
  existing: AddOnItem[],
  editingId?: string
): AddOnFormErrors {
  const errors: AddOnFormErrors = {}
  const name = normalizeAddOnName(input.name)
  const description = input.description.trim()

  if (!name || name.length < ADDON_NAME_MIN) {
    errors.name = `Nama layanan tambahan wajib diisi (minimal ${ADDON_NAME_MIN} karakter).`
  } else if (name.length > ADDON_NAME_MAX) {
    errors.name = `Nama layanan tambahan maksimal ${ADDON_NAME_MAX} karakter.`
  } else if (
    existing.some(
      (item) =>
        item.id !== editingId &&
        normalizeAddOnName(item.name).toLowerCase() === name.toLowerCase()
    )
  ) {
    errors.name = 'Nama layanan tambahan sudah dipakai di jasa ini.'
  }

  if (description.length > ADDON_DESCRIPTION_MAX) {
    errors.description = `Deskripsi layanan tambahan maksimal ${ADDON_DESCRIPTION_MAX} karakter.`
  }

  if (!input.price.trim()) {
    errors.price = 'Harga layanan tambahan wajib diisi.'
  } else {
    const price = parseAddOnPrice(input.price)
    if (price === null) {
      errors.price = 'Harga harus berupa bilangan bulat Rupiah.'
    } else if (price < ADDON_PRICE_MIN) {
      errors.price = `Harga layanan tambahan minimal ${formatRupiahAmount(ADDON_PRICE_MIN)} (tidak boleh Rp 0).`
    } else if (price > ADDON_PRICE_MAX) {
      errors.price = `Harga maksimal ${formatRupiahAmount(ADDON_PRICE_MAX)} dan harus bilangan bulat Rupiah.`
    }
  }

  return errors
}

export function hasAddOnErrors(errors: AddOnFormErrors): boolean {
  return Boolean(errors.name || errors.description || errors.price)
}

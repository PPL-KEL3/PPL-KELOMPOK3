import { formatRupiah } from '@/lib/package-utils'
import type { PromotionItem, PromotionStatus, PromotionSummary } from '@/types/promotion'

export const PROMOTION_STATUS_LABELS: Record<PromotionStatus, string> = {
  active: 'Aktif',
  scheduled: 'Terjadwal',
  inactive: 'Nonaktif',
  expired: 'Berakhir',
}

const STATUS_ORDER: PromotionStatus[] = ['active', 'scheduled', 'inactive', 'expired']
const DAY_MS = 86_400_000
const MIN_PRICE = 1_000

const wibDate = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const displayDate = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

export function todayInWib(): string {
  const parts = wibDate.formatToParts(new Date())
  const value = (type: string) => parts.find((part) => part.type === type)?.value
  return `${value('year')}-${value('month')}-${value('day')}`
}

function dateTimestamp(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return NaN
  }
  return date.getTime()
}

export function formatPromotionDate(value: string): string {
  return displayDate.format(dateTimestamp(value))
}

export function formatPromotionPeriod(startDate: string, endDate: string): string {
  const start = dateTimestamp(startDate)
  const end = dateTimestamp(endDate)
  return `${displayDate.formatRange(start, end)} WIB`
}

export function formatPromotionDiscount({ discountType, discountValue }: PromotionSummary): string {
  return discountType === 'percentage' ? `${discountValue}%` : formatRupiah(discountValue)
}

export function promotionPrice(servicePrice: number, discount: PromotionSummary): number {
  return discount.discountType === 'percentage'
    ? Math.round(servicePrice * (100 - discount.discountValue) / 100)
    : servicePrice - discount.discountValue
}

export function promotionDiscountError(servicePrice: number, discount: PromotionSummary): string | undefined {
  const { discountType, discountValue } = discount
  if (discountType === 'percentage' && (!Number.isInteger(discountValue) || discountValue < 1 || discountValue > 90)) {
    return 'Masukkan persentase bulat antara 1% dan 90%.'
  }
  if (discountType === 'fixed') {
    const maxDiscount = servicePrice - MIN_PRICE
    if (maxDiscount < MIN_PRICE) return 'Harga dasar terlalu rendah untuk diskon nominal.'
    if (!Number.isInteger(discountValue) || discountValue < MIN_PRICE || discountValue > maxDiscount) {
      return `Masukkan nominal bulat antara ${formatRupiah(MIN_PRICE)} dan ${formatRupiah(maxDiscount)}.`
    }
  }
  if (promotionPrice(servicePrice, discount) < MIN_PRICE) {
    return 'Harga setelah diskon harus minimal Rp1.000.'
  }
}

export function promotionPeriodErrors(
  startDate: string,
  endDate: string,
  today: string,
  originalStartDate?: string,
): { startDate?: string; endDate?: string } {
  const start = dateTimestamp(startDate)
  const end = dateTimestamp(endDate)
  const errors: { startDate?: string; endDate?: string } = {}
  if (!Number.isFinite(start)) {
    errors.startDate = 'Masukkan tanggal mulai yang valid.'
  } else if (startDate < today && startDate !== originalStartDate) {
    errors.startDate = 'Tanggal mulai paling awal adalah hari ini (WIB).'
  }

  if (!Number.isFinite(end)) {
    errors.endDate = 'Masukkan tanggal berakhir yang valid.'
  } else if (end < start) {
    errors.endDate = 'Tanggal berakhir tidak boleh sebelum tanggal mulai.'
  } else if (endDate < today) {
    errors.endDate = 'Tanggal berakhir paling awal adalah hari ini (WIB).'
  } else if ((end - start) / DAY_MS + 1 > 365) {
    errors.endDate = 'Masa berlaku maksimal 365 hari kalender.'
  }
  return errors
}

export function overlappingPromotion(
  items: PromotionItem[],
  period: { startDate: string; endDate: string },
  today: string,
  excludedId?: string,
): PromotionItem | undefined {
  return items.find((item) =>
    item.id !== excludedId && item.isActive && item.endDate >= today &&
    item.startDate <= period.endDate && period.startDate <= item.endDate
  )
}

export function comparePromotions(first: PromotionItem, second: PromotionItem): number {
  const priority = STATUS_ORDER.indexOf(first.status) - STATUS_ORDER.indexOf(second.status)
  if (priority !== 0) return priority
  return first.status === 'scheduled'
    ? first.startDate.localeCompare(second.startDate)
    : second.startDate.localeCompare(first.startDate)
}

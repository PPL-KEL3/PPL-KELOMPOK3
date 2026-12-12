import { formatRupiah } from '@/lib/package-utils'
import { formatPromotionDate, formatPromotionDiscount } from '@/lib/promotion-utils'
import type { PublicPromotionItem } from '@/types/promotion'

export function PromotionBanner({ promotion }: { promotion: PublicPromotionItem }) {
  return (
    <article className="prm-preview-banner" data-testid={`prm-public-banner-${promotion.id}`}>
      <div>
        <span className="prm-preview-badge" data-testid="prm-public-discount">
          Hemat {formatPromotionDiscount(promotion)}
        </span>
        <h2>{promotion.name}</h2>
        {promotion.description && <p>{promotion.description}</p>}
        <p className="prm-preview-period" data-testid="prm-public-period">
          Berlaku sampai <time dateTime={promotion.endDate}>{formatPromotionDate(promotion.endDate)} WIB</time>
        </p>
      </div>
      <div className="prm-preview-prices">
        <span>Estimasi harga promo</span>
        <strong data-testid="prm-public-estimate">{formatRupiah(promotion.discountedPrice)}</strong>
        <span>Harga dasar <span data-testid="prm-public-base-price">{formatRupiah(promotion.servicePrice)}</span></span>
        <small>Diskon belum diterapkan saat pemesanan.</small>
      </div>
    </article>
  )
}

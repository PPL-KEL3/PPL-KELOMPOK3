import Link from 'next/link'
import { ArrowRightIcon } from '@/components/ui/AuthIcons'
import { formatAddOnPrice } from '@/lib/addon-utils'
import type { AddOnItem } from '@/types/addon'

interface AddOnListProps {
  addOns: AddOnItem[]
  loginHref?: string
  showLoginCta?: boolean
}

// Daftar layanan tambahan publik (baca-saja). Dipakai di /preview sekarang, dan di halaman detail jasa permanen nanti.
export function AddOnList({
  addOns,
  loginHref = '/login',
  showLoginCta = true,
}: AddOnListProps) {
  return (
    <div className="aopub-list-wrap" data-testid="aopub-list">
      <div className="aopub-list">
        {addOns.map((item) => (
          <article key={item.id} className="aopub-item" data-testid="aopub-item">
            <div className="aopub-item__copy">
              <h3 data-testid="aopub-name">{item.name}</h3>
              {item.description && (
                <p className="aopub-item__desc">{item.description}</p>
              )}
            </div>
            <span className="aopub-item__price" data-testid="aopub-price">
              {formatAddOnPrice(item.price)}
            </span>
          </article>
        ))}
      </div>

      {showLoginCta && (
        <div className="aopub-cta-bar">
          <p className="aopub-cta-bar__hint">
            Biaya layanan tambahan dapat dilihat tanpa login. Masuk dulu untuk
            melanjutkan pemesanan jasa.
          </p>
          <Link
            href={loginHref}
            className="aopub-cta-bar__btn"
            data-testid="aopub-login-cta"
          >
            <span>Masuk untuk Memesan</span>
            <ArrowRightIcon size={16} />
          </Link>
        </div>
      )}
    </div>
  )
}

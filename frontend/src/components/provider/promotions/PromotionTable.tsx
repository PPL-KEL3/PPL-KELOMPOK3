import { formatRupiah } from '@/lib/package-utils'
import { formatPromotionDiscount, formatPromotionPeriod, PROMOTION_STATUS_LABELS, todayInWib } from '@/lib/promotion-utils'
import { EditIcon, TrashIcon } from '@/components/provider/services/ServiceIcons'
import { PowerIcon } from '@/components/ui/AuthIcons'
import type { PromotionItem } from '@/types/promotion'

export function PromotionTable({
  items,
  busy,
  onEdit,
  onToggle,
  onDelete,
}: {
  items: PromotionItem[]
  busy: boolean
  onEdit: (item: PromotionItem) => void
  onToggle: (item: PromotionItem) => void
  onDelete: (item: PromotionItem) => void
}) {
  const today = todayInWib()

  return (
    <table className="prm-table" role="table" aria-label="Daftar promosi" data-testid="prm-table">
      <thead role="rowgroup" className="prm-table__head">
        <tr role="row">
          <th scope="col" role="columnheader">Nama &amp; deskripsi</th>
          <th scope="col" role="columnheader">Diskon</th>
          <th scope="col" role="columnheader">Periode (WIB)</th>
          <th scope="col" role="columnheader">Status</th>
          <th scope="col" role="columnheader">Aksi</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {items.map((item) => {
          const canToggle = item.status !== 'expired' && (item.isActive || item.endDate >= today)
          const isActive = item.status === 'active'

          return (
            <tr key={item.id} role="row" data-testid={`prm-row-${item.id}`}>
              <th scope="row" role="rowheader" className="prm-table__name">
                <strong>{item.name}</strong>
                {item.description && <small>{item.description}</small>}
              </th>
              <td role="cell" className="prm-table__discount">
                <strong>{formatPromotionDiscount(item)}</strong>
                {item.isDiscountValid && item.discountedPrice !== null && <small>{formatRupiah(item.discountedPrice)}</small>}
              </td>
              <td role="cell" className="prm-table__period">
                {formatPromotionPeriod(item.startDate, item.endDate)}
              </td>
              <td role="cell" className="prm-table__status">
                <span className={`prm-status prm-status--${item.status}`} data-testid={`prm-status-${item.status}`}>
                  {PROMOTION_STATUS_LABELS[item.status]}
                </span>
                {!item.isDiscountValid ? (
                  <small className="prm-visibility" data-testid="prm-discount-invalid">
                    Tidak tampil: diskon tidak valid untuk harga jasa saat ini.
                  </small>
                ) : item.status === 'active' && !item.isPubliclyVisible ? (
                  <small className="prm-visibility" data-testid="prm-not-public">Belum tampil ke pelanggan.</small>
                ) : null}
              </td>
              <td role="cell" className="prm-table__actions">
                <div>
                  {canToggle && (
                    <button type="button" className="prm-button prm-button--small prm-action-toggle" data-testid={`prm-toggle-${item.id}`}
                      disabled={busy} onClick={() => onToggle(item)}>
                      <PowerIcon size={15} />
                      {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  )}
                  <button type="button" className="prm-button prm-button--small prm-action-edit" data-testid={`prm-edit-${item.id}`}
                    disabled={busy} onClick={() => onEdit(item)}><EditIcon size={15} /> Edit</button>
                  <button type="button" className="prm-button prm-button--small prm-button--delete" data-testid={`prm-delete-${item.id}`}
                    disabled={busy || isActive} aria-label={isActive ? 'Hapus (promo masih aktif)' : undefined}
                    onClick={() => onDelete(item)}>
                    {!isActive && <TrashIcon size={15} />} Hapus
                  </button>
                </div>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

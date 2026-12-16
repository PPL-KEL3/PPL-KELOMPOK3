import {
  EditIcon,
  PowerIcon,
  TrashIcon,
} from '@/components/provider/services/ServiceIcons'
import { formatAddOnPrice } from '@/lib/addon-utils'
import type { AddOnItem } from '@/types/addon'

interface AddOnTableProps {
  items: AddOnItem[]
  disabled?: boolean
  onToggle: (item: AddOnItem) => void
  onEdit: (item: AddOnItem) => void
  onDelete: (item: AddOnItem) => void
}

export function AddOnTable({
  items,
  disabled = false,
  onToggle,
  onEdit,
  onDelete,
}: AddOnTableProps) {
  return (
    <>
      <div className="ao-table-wrap">
        <table className="ao-table" data-testid="ao-table">
          <thead>
            <tr>
              <th scope="col">Nama &amp; Deskripsi</th>
              <th scope="col">Biaya Tambahan</th>
              <th scope="col">Status</th>
              <th scope="col" className="ao-table__actions-col">
                Aksi
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                data-testid="ao-row"
                className={item.isActive ? undefined : 'ao-row--inactive'}
              >
                <td className="ao-cell-info">
                  <div className="ao-info">
                    <strong className="ao-info__name" data-testid="ao-name">
                      {item.name}
                    </strong>
                    {item.description && (
                      <p className="ao-info__desc" data-testid="ao-desc">
                        {item.description}
                      </p>
                    )}
                  </div>
                </td>
                <td className="ao-cell-price">
                  <span className="ao-price" data-testid="ao-price">
                    {formatAddOnPrice(item.price)}
                  </span>
                </td>
                <td className="ao-cell-status">
                  <span
                    data-testid="ao-status"
                    className={`ao-status ${item.isActive ? 'ao-status--active' : 'ao-status--inactive'}`}
                  >
                    {item.isActive ? 'Aktif' : 'Nonaktif'}
                  </span>
                </td>
                <td className="ao-cell-actions">
                  <div className="ao-actions">
                    <button
                      type="button"
                      className="ao-action ao-action--toggle"
                      data-testid="ao-toggle"
                      onClick={() => onToggle(item)}
                      disabled={disabled}
                    >
                      <PowerIcon size={14} />
                      <span>{item.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                    </button>
                    <button
                      type="button"
                      className="ao-action ao-action--edit"
                      data-testid="ao-edit"
                      onClick={() => onEdit(item)}
                      disabled={disabled}
                    >
                      <EditIcon size={14} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="ao-action ao-action--delete"
                      data-testid="ao-delete"
                      onClick={() => onDelete(item)}
                      disabled={disabled}
                    >
                      <TrashIcon size={14} />
                      <span>Hapus</span>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="ao-cards">
        {items.map((item) => (
          <article
            key={item.id}
            data-testid="ao-card"
            className={`ao-card${item.isActive ? '' : ' ao-card--inactive'}`}
          >
            <div className="ao-card__top">
              <h3 className="ao-card__name" data-testid="ao-name">
                {item.name}
              </h3>
              <span
                data-testid="ao-status"
                className={`ao-status ${item.isActive ? 'ao-status--active' : 'ao-status--inactive'}`}
              >
                {item.isActive ? 'Aktif' : 'Nonaktif'}
              </span>
            </div>

            {item.description && (
              <p className="ao-card__desc" data-testid="ao-desc">
                {item.description}
              </p>
            )}

            <p className="ao-card__price" data-testid="ao-price">
              {formatAddOnPrice(item.price)}
            </p>

            <div className="ao-card__actions">
              <button
                type="button"
                className="ao-action ao-action--toggle"
                data-testid="ao-toggle"
                onClick={() => onToggle(item)}
                disabled={disabled}
              >
                <PowerIcon size={14} />
                <span>{item.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
              </button>
              <button
                type="button"
                className="ao-action ao-action--edit"
                data-testid="ao-edit"
                onClick={() => onEdit(item)}
                disabled={disabled}
              >
                <EditIcon size={14} />
                <span>Edit</span>
              </button>
              <button
                type="button"
                className="ao-action ao-action--delete"
                data-testid="ao-delete"
                onClick={() => onDelete(item)}
                disabled={disabled}
              >
                <TrashIcon size={14} />
                <span>Hapus</span>
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  )
}

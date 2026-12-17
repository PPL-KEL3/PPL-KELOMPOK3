'use client'

import type { PromotionItem } from '@/types/promotion'
import { PromotionDialog } from './PromotionDialog'

export function DeletePromotionDialog({
  item,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  item: PromotionItem
  busy: boolean
  error: string | null
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <PromotionDialog title="Hapus promosi?" testId="prm-delete-dialog" busy={busy} onDismiss={onClose}>
      <p>Promosi <strong>{item.name}</strong> akan dihapus dari daftar. Tindakan ini tidak bisa dibatalkan.</p>
      {error && <p className="prm-error" role="alert" data-testid="prm-delete-error">{error}</p>}
      <footer className="prm-dialog__actions">
        <button type="button" className="prm-button" data-testid="prm-delete-cancel" disabled={busy} onClick={onClose}>Batal</button>
        <button type="button" className="prm-button prm-button--danger" data-testid="prm-delete-confirm" disabled={busy} onClick={onConfirm}>
          {busy ? 'Menghapus…' : error ? 'Coba lagi' : 'Hapus promosi'}
        </button>
      </footer>
    </PromotionDialog>
  )
}

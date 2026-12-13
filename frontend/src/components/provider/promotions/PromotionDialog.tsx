'use client'

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { CloseIcon, TagIcon } from '@/components/ui/AuthIcons'

export function PromotionDialog({
  title,
  testId,
  wide,
  busy,
  subtitle,
  onDismiss,
  children,
}: {
  title: string
  testId: string
  wide?: boolean
  busy?: boolean
  subtitle?: string
  onDismiss: () => void
  children: ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const trigger = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      // A discard confirmation and its parent form can close in the same commit.
      // Restore focus after both dialogs have left the top layer.
      queueMicrotask(() => {
        if (trigger instanceof HTMLElement && trigger.isConnected) {
          trigger.focus({ preventScroll: true })
        }
      })
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className={`prm-dialog${wide ? ' prm-dialog--wide' : ''}`}
      data-testid={testId}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onDismiss()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onDismiss()
      }}
    >
      <div className="prm-dialog__surface">
        <header className="prm-dialog__header">
          {wide && <span className="prm-dialog__icon" aria-hidden="true"><TagIcon size={20} /></span>}
          <div className="prm-dialog__title">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="prm-button prm-button--icon"
            aria-label="Tutup dialog"
            data-testid={`${testId}-close`}
            onClick={onDismiss}
            disabled={busy}
          >
            <CloseIcon size={18} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/** Native modal menyediakan focus trap, Escape, dan pengembalian fokus. */
export function PlanDialog({ title, busy = false, onClose, children }: {
  title: string
  busy?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    dialog?.showModal()
    return () => {
      dialog?.close()
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [])
  return (
    <dialog ref={ref} className="plan-dialog" aria-labelledby="plan-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
      <div className="plan-dialog__body">
        <h2 id="plan-dialog-title">{title}</h2>
        {children}
        <button type="button" className="booking-secondary" disabled={busy} onClick={onClose}>Kembali</button>
      </div>
    </dialog>
  )
}

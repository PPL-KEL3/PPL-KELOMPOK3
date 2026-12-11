'use client'

import { useEffect, useId, useState } from 'react'
import { AlertIcon, CalendarIcon, ClockIcon, CloseIcon } from '@/components/ui/AuthIcons'
import type { DailyAvailability } from '@/types/availability'
import { longDateLabel, todayInput } from './schedule-utils'

interface TimeOffDialogProps {
  open: boolean
  initialDate: string
  submitting: boolean
  errorMessage: string | null
  onCancel: () => void
  onSubmit: (input: {
    startDate: string
    endDate: string
    reason: string | null
  }) => void
}

function daysBetween(startDate: string, endDate: string): number {
  const start = new Date(`${startDate}T00:00:00`).getTime()
  const end = new Date(`${endDate}T00:00:00`).getTime()
  return Math.floor((end - start) / 86_400_000) + 1
}

export function TimeOffDialog({
  open,
  initialDate,
  submitting,
  errorMessage,
  onCancel,
  onSubmit,
}: TimeOffDialogProps) {
  const titleId = useId()
  const descId = useId()
  const [startDate, setStartDate] = useState(initialDate)
  const [endDate, setEndDate] = useState(initialDate)
  const [reason, setReason] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setStartDate(initialDate)
    setEndDate(initialDate)
    setReason('')
    setLocalError(null)
  }, [initialDate, open])

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault()
        onCancel()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel, open, submitting])

  if (!open) return null

  function submit() {
    if (!startDate || !endDate) {
      setLocalError('Tanggal mulai dan tanggal selesai wajib diisi.')
      return
    }
    if (startDate < todayInput()) {
      setLocalError('Waktu libur hanya dapat dimulai hari ini atau setelahnya.')
      return
    }
    if (endDate < startDate) {
      setLocalError('Tanggal selesai tidak boleh sebelum tanggal mulai.')
      return
    }
    if (daysBetween(startDate, endDate) > 31) {
      setLocalError('Waktu libur maksimal 31 hari dalam sekali pengaturan.')
      return
    }
    if (reason.trim().length > 200) {
      setLocalError('Alasan waktu libur maksimal 200 karakter.')
      return
    }

    setLocalError(null)
    onSubmit({
      startDate,
      endDate,
      reason: reason.trim() || null,
    })
  }

  return (
    <div
      className="sch-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onCancel()
      }}
    >
      <div
        className="sch-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="sch-modal__header">
          <span className="sch-modal__icon" aria-hidden="true">
            <CalendarIcon size={20} />
          </span>
          <div>
            <span className="dash-card__eyebrow">Ketersediaan</span>
            <h2 id={titleId}>Tandai Waktu Libur</h2>
          </div>
          <button
            type="button"
            className="sch-modal__close"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Tutup dialog waktu libur"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <p id={descId} className="sch-modal__description">
          Slot pada tanggal yang ditandai libur otomatis tidak dapat dipesan.
          Booking aktif pada tanggal tersebut harus diselesaikan terlebih dahulu.
        </p>

        <div className="sch-form-grid">
          <label className="sch-field">
            <span>Mulai tanggal</span>
            <input
              type="date"
              min={todayInput()}
              value={startDate}
              onChange={(event) => {
                const value = event.target.value
                setStartDate(value)
                if (endDate < value) setEndDate(value)
              }}
              disabled={submitting}
            />
          </label>
          <label className="sch-field">
            <span>Selesai tanggal</span>
            <input
              type="date"
              min={startDate || todayInput()}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              disabled={submitting}
            />
          </label>
        </div>

        <label className="sch-field">
          <span>Alasan (opsional)</span>
          <input
            type="text"
            maxLength={200}
            placeholder="Contoh: acara keluarga, hari besar, maintenance"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={submitting}
          />
          <small>{reason.length}/200 karakter</small>
        </label>

        <div className="sch-modal__preview">
          <ClockIcon size={15} />
          <span>
            {startDate === endDate
              ? longDateLabel(startDate)
              : `${longDateLabel(startDate)} – ${longDateLabel(endDate)}`}
          </span>
        </div>

        {(localError || errorMessage) && (
          <div className="sch-alert sch-alert--error" role="alert">
            <AlertIcon size={16} />
            <span>{localError ?? errorMessage}</span>
          </div>
        )}

        <div className="sch-modal__actions">
          <button
            type="button"
            className="sch-btn sch-btn--secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Batal
          </button>
          <button
            type="button"
            className="sch-btn sch-btn--primary"
            onClick={submit}
            disabled={submitting}
          >
            {submitting ? 'Menyimpan...' : 'Simpan Waktu Libur'}
          </button>
        </div>
      </div>
    </div>
  )
}

interface AddSlotDialogProps {
  open: boolean
  day: DailyAvailability | null
  submitting: boolean
  errorMessage: string | null
  onCancel: () => void
  onSubmit: (input: { startTime: string; endTime: string }) => void
}

export function AddSlotDialog({
  open,
  day,
  submitting,
  errorMessage,
  onCancel,
  onSubmit,
}: AddSlotDialogProps) {
  const titleId = useId()
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setStartTime('09:00')
    setEndTime('10:00')
    setLocalError(null)
  }, [open])

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault()
        onCancel()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel, open, submitting])

  if (!open) return null

  function submit() {
    const startMinutes = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5))
    const endMinutes = Number(endTime.slice(0, 2)) * 60 + Number(endTime.slice(3, 5))

    if (endMinutes - startMinutes !== 60) {
      setLocalError('Satu slot harus berdurasi tepat 60 menit.')
      return
    }

    setLocalError(null)
    onSubmit({ startTime, endTime })
  }

  return (
    <div
      className="sch-modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onCancel()
      }}
    >
      <div
        className="sch-modal sch-modal--compact"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="sch-modal__header">
          <span className="sch-modal__icon" aria-hidden="true">
            <ClockIcon size={20} />
          </span>
          <div>
            <span className="dash-card__eyebrow">Slot tambahan</span>
            <h2 id={titleId}>Buka Slot Baru</h2>
          </div>
          <button
            type="button"
            className="sch-modal__close"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Tutup dialog slot tambahan"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <p className="sch-modal__description">
          Tambahkan slot 60 menit di luar jam operasional mingguan. Slot ini
          hanya berlaku pada {day ? longDateLabel(day.date) : 'tanggal terpilih'}.
        </p>

        <div className="sch-form-grid">
          <label className="sch-field">
            <span>Jam mulai</span>
            <input
              type="time"
              step={1800}
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              disabled={submitting}
            />
          </label>
          <label className="sch-field">
            <span>Jam selesai</span>
            <input
              type="time"
              step={1800}
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              disabled={submitting}
            />
          </label>
        </div>

        {(localError || errorMessage) && (
          <div className="sch-alert sch-alert--error" role="alert">
            <AlertIcon size={16} />
            <span>{localError ?? errorMessage}</span>
          </div>
        )}

        <div className="sch-modal__actions">
          <button
            type="button"
            className="sch-btn sch-btn--secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Batal
          </button>
          <button
            type="button"
            className="sch-btn sch-btn--primary"
            onClick={submit}
            disabled={submitting}
          >
            {submitting ? 'Menyimpan...' : 'Buka Slot'}
          </button>
        </div>
      </div>
    </div>
  )
}

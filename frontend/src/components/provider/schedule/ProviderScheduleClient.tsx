'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { DashboardShell } from '@/components/dashboard/DashboardShell'
import { OperatingHoursEditor } from '@/components/provider/profile/OperatingHoursEditor'
import { useToast } from '@/components/ui/ToastProvider'
import {
  AlertIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  InfoIcon,
  LockIcon,
  RefreshIcon,
} from '@/components/ui/AuthIcons'
import { ApiError, availabilityApi } from '@/lib/api'
import type {
  AvailabilitySlot,
  DailyAvailability,
  ProviderAvailabilityRange,
} from '@/types/availability'
import type { OperatingHours } from '@/types/provider'
import { AddSlotDialog, TimeOffDialog } from './ScheduleDialogs'
import {
  addMonths,
  buildMonthCells,
  endOfMonth,
  longDateLabel,
  monthLabel,
  startOfMonth,
  toDateInput,
  todayInput,
} from './schedule-utils'

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Jadwal tidak dapat diproses. Silakan coba lagi.'
}

function slotBusyKey(slot: AvailabilitySlot): string {
  return `${slot.status}:${slot.time}`
}

export function ProviderScheduleClient() {
  const toast = useToast()
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [range, setRange] = useState<ProviderAvailabilityRange | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [selectedDate, setSelectedDate] = useState(() => todayInput())
  const [weeklyDraft, setWeeklyDraft] = useState<OperatingHours | null>(null)
  const [weeklySaving, setWeeklySaving] = useState(false)
  const [weeklyError, setWeeklyError] = useState<string | null>(null)

  const [panelBusy, setPanelBusy] = useState<string | null>(null)
  const [panelError, setPanelError] = useState<string | null>(null)
  const [timeOffOpen, setTimeOffOpen] = useState(false)
  const [timeOffSubmitting, setTimeOffSubmitting] = useState(false)
  const [timeOffError, setTimeOffError] = useState<string | null>(null)
  const [addSlotOpen, setAddSlotOpen] = useState(false)
  const [addSlotSubmitting, setAddSlotSubmitting] = useState(false)
  const [addSlotError, setAddSlotError] = useState<string | null>(null)

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    const from = toDateInput(startOfMonth(month))
    const to = toDateInput(endOfMonth(month))

    setLoading(true)
    setError(null)
    setPanelError(null)

    availabilityApi
      .getMine(from, to)
      .then((result) => {
        if (cancelled) return
        const nextRange = result.availability
        setRange(nextRange)
        setWeeklyDraft(nextRange.operatingHours)
        const dates = new Set(nextRange.days.map((day) => day.date))
        setSelectedDate((current) => {
          if (dates.has(current)) return current
          const today = todayInput()
          if (dates.has(today)) return today
          const firstOpen = nextRange.days.find(
            (day) => day.isOpen && !day.isDayOff
          )
          return firstOpen?.date ?? nextRange.days[0]?.date ?? from
        })
      })
      .catch((reason) => {
        if (cancelled) return
        setRange(null)
        setWeeklyDraft(null)
        setError(errorMessage(reason))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [month, reloadKey])

  const monthFrom = toDateInput(startOfMonth(month))
  const rangeMatchesMonth = range?.from === monthFrom
  const currentMonth = startOfMonth(new Date())
  const canGoPrevious = month > currentMonth
  const canGoNext = month < addMonths(currentMonth, 6)
  const cells = useMemo(() => buildMonthCells(month), [month])
  const daysByDate = useMemo(() => {
    const map = new Map<string, DailyAvailability>()
    for (const day of range?.days ?? []) map.set(day.date, day)
    return map
  }, [range])
  const selectedDay = daysByDate.get(selectedDate) ?? null
  const today = todayInput()
  const selectedIsPast = selectedDate < today

  const stats = useMemo(() => {
    const days = range?.days ?? []
    return {
      openDays: days.filter((day) => day.isOpen && !day.isDayOff).length,
      availableSlots: days.reduce((total, day) => total + day.availableCount, 0),
      bookedSlots: days.reduce((total, day) => total + day.bookedCount, 0),
      timeOffDays: days.filter(
        (day) => day.isDayOff && day.date >= today
      ).length,
    }
  }, [range, today])

  const weeklyValue = weeklyDraft ?? range?.operatingHours ?? null

  async function changeSlot(day: DailyAvailability, slot: AvailabilitySlot) {
    if (panelBusy || selectedIsPast) return
    const nextAvailable = slot.status !== 'available'
    if (
      !nextAvailable &&
      !window.confirm(
        `Tutup slot ${slot.time} pada ${longDateLabel(day.date)}? Slot yang masih memiliki booking aktif akan ditolak sistem.`
      )
    ) {
      return
    }

    setPanelBusy(slotBusyKey(slot))
    setPanelError(null)
    try {
      const result = await availabilityApi.updateSlot({
        date: day.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        isAvailable: nextAvailable,
      })
      toast.success(result.message)
      reload()
    } catch (reason) {
      const message = errorMessage(reason)
      setPanelError(message)
      toast.error(message)
    } finally {
      setPanelBusy(null)
    }
  }

  async function removeTimeOff(day: DailyAvailability) {
    if (panelBusy || selectedIsPast) return
    if (
      !window.confirm(
        `Buka kembali ${longDateLabel(day.date)}? Slot akan mengikuti jadwal mingguan dan slot tambahan yang tersimpan.`
      )
    ) {
      return
    }

    setPanelBusy('time-off:remove')
    setPanelError(null)
    try {
      const result = await availabilityApi.removeTimeOff(day.date)
      toast.success(result.message)
      reload()
    } catch (reason) {
      const message = errorMessage(reason)
      setPanelError(message)
      toast.error(message)
    } finally {
      setPanelBusy(null)
    }
  }

  async function saveWeekly() {
    if (!weeklyValue || weeklySaving) return
    setWeeklySaving(true)
    setWeeklyError(null)
    try {
      const result = await availabilityApi.updateSchedule(weeklyValue)
      toast.success(result.message)
      reload()
    } catch (reason) {
      const message = errorMessage(reason)
      setWeeklyError(message)
      toast.error(message)
    } finally {
      setWeeklySaving(false)
    }
  }

  async function submitTimeOff(input: {
    startDate: string
    endDate: string
    reason: string | null
  }) {
    if (timeOffSubmitting) return
    setTimeOffSubmitting(true)
    setTimeOffError(null)
    try {
      const result = await availabilityApi.createTimeOff(input)
      toast.success(result.message)
      setTimeOffOpen(false)
      if (
        selectedDate < input.startDate ||
        selectedDate > input.endDate
      ) {
        setSelectedDate(input.startDate)
      }
      reload()
    } catch (reason) {
      setTimeOffError(errorMessage(reason))
    } finally {
      setTimeOffSubmitting(false)
    }
  }

  async function submitAddSlot(input: {
    startTime: string
    endTime: string
  }) {
    if (!selectedDay || addSlotSubmitting) return
    setAddSlotSubmitting(true)
    setAddSlotError(null)
    try {
      const result = await availabilityApi.updateSlot({
        date: selectedDay.date,
        startTime: input.startTime,
        endTime: input.endTime,
        isAvailable: true,
      })
      toast.success(result.message)
      setAddSlotOpen(false)
      reload()
    } catch (reason) {
      setAddSlotError(errorMessage(reason))
    } finally {
      setAddSlotSubmitting(false)
    }
  }

  function openTimeOffDialog() {
    setTimeOffError(null)
    setTimeOffOpen(true)
  }

  function openAddSlotDialog() {
    setAddSlotError(null)
    setAddSlotOpen(true)
  }

  return (
    <DashboardShell
      eyebrow="Jadwal & Ketersediaan"
      title="Atur kapan kamu siap menerima pesanan."
      description="Kelola jam kerja mingguan, slot harian, dan waktu libur. Pelanggan hanya dapat memesan slot yang benar-benar tersedia, sementara booking aktif selalu dilindungi."
    >
      <div className="sch-workspace">
        {loading && !rangeMatchesMonth && (
          <section className="sch-state" role="status" aria-live="polite">
            <span className="auth-spinner auth-spinner--large" aria-hidden="true" />
            <div>
              <h2>Memuat kalender jadwal...</h2>
              <p>Mohon tunggu sebentar sementara ketersediaan disiapkan.</p>
            </div>
          </section>
        )}

        {!loading && error && (
          <section className="sch-state sch-state--error" role="alert">
            <AlertIcon size={28} />
            <div>
              <h2>Jadwal belum dapat dimuat</h2>
              <p>{error}</p>
              <div className="sch-state__actions">
                <button type="button" className="sch-btn sch-btn--secondary" onClick={reload}>
                  <RefreshIcon size={16} />
                  <span>Coba Lagi</span>
                </button>
                <Link href="/provider/profile" className="sch-btn sch-btn--primary">
                  Lengkapi Profil Penyedia
                </Link>
              </div>
            </div>
          </section>
        )}

        {rangeMatchesMonth && (
          <>
            <section className="sch-stats" aria-label="Ringkasan ketersediaan bulan ini">
              <article className="sch-stat">
                <span className="sch-stat__icon"><CalendarIcon size={18} /></span>
                <div><strong>{stats.openDays}</strong><small>hari buka</small></div>
              </article>
              <article className="sch-stat">
                <span className="sch-stat__icon"><CheckCircleIcon size={18} /></span>
                <div><strong>{stats.availableSlots}</strong><small>slot tersedia</small></div>
              </article>
              <article className="sch-stat">
                <span className="sch-stat__icon"><LockIcon size={18} /></span>
                <div><strong>{stats.bookedSlots}</strong><small>slot terisi booking</small></div>
              </article>
              <article className="sch-stat">
                <span className="sch-stat__icon"><ClockIcon size={18} /></span>
                <div><strong>{stats.timeOffDays}</strong><small>tanggal libur</small></div>
              </article>
            </section>

            <div className="sch-layout">
              <section className="sch-card sch-calendar" aria-labelledby="sch-calendar-title">
                <div className="sch-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Kalender jadwal</span>
                    <h2 id="sch-calendar-title">{monthLabel(month)}</h2>
                  </div>
                  <div className="sch-calendar__nav">
                    <button
                      type="button"
                      onClick={() => setMonth((current) => addMonths(current, -1))}
                      disabled={!canGoPrevious || loading}
                      aria-label="Bulan sebelumnya"
                    >
                      <ArrowLeftIcon size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMonth((current) => addMonths(current, 1))}
                      disabled={!canGoNext || loading}
                      aria-label="Bulan berikutnya"
                    >
                      <ArrowRightIcon size={16} />
                    </button>
                  </div>
                </div>

                <div className="sch-calendar__weekdays" aria-hidden="true">
                  {WEEKDAY_LABELS.map((label) => <span key={label}>{label}</span>)}
                </div>

                <div className="sch-calendar__grid" role="group" aria-label={`Kalender ${monthLabel(month)}`}>
                  {cells.map((cell) => {
                    const day = daysByDate.get(cell.date)
                    const isSelected = selectedDate === cell.date
                    const isToday = cell.date === today
                    const classes = [
                      'sch-day-cell',
                      cell.outsideMonth ? 'sch-day-cell--outside' : '',
                      isSelected ? 'sch-day-cell--selected' : '',
                      isToday ? 'sch-day-cell--today' : '',
                      day?.isDayOff ? 'sch-day-cell--off' : '',
                      day?.bookedCount ? 'sch-day-cell--booked' : '',
                    ].filter(Boolean).join(' ')

                    return (
                      <button
                        type="button"
                        key={cell.date}
                        className={classes}
                        disabled={cell.outsideMonth}
                        aria-pressed={isSelected}
                        aria-label={`${longDateLabel(cell.date)}${day?.isDayOff ? ', waktu libur' : day ? `, ${day.availableCount} slot tersedia` : ''}`}
                        onClick={() => {
                          setSelectedDate(cell.date)
                          setPanelError(null)
                        }}
                      >
                        <span className="sch-day-cell__number">{cell.dayNumber}</span>
                        {!cell.outsideMonth && day && (
                          <span className="sch-day-cell__meta">
                            {day.isDayOff
                              ? 'Libur'
                              : day.isOpen
                                ? `${day.availableCount} slot`
                                : 'Tutup'}
                          </span>
                        )}
                        {!cell.outsideMonth && day?.bookedCount ? (
                          <span className="sch-day-cell__booked">{day.bookedCount} terisi</span>
                        ) : null}
                      </button>
                    )
                  })}
                </div>

                <div className="sch-calendar__legend">
                  <span><i className="sch-dot sch-dot--available" /> Tersedia</span>
                  <span><i className="sch-dot sch-dot--booked" /> Ada booking</span>
                  <span><i className="sch-dot sch-dot--off" /> Libur</span>
                </div>
              </section>

              <section className="sch-card sch-day-panel" aria-labelledby="sch-day-title">
                <div className="sch-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Detail tanggal</span>
                    <h2 id="sch-day-title">{longDateLabel(selectedDate)}</h2>
                  </div>
                  {selectedDay && (
                    <span className={`sch-pill ${selectedDay.isDayOff ? 'sch-pill--off' : selectedDay.isOpen ? 'sch-pill--open' : 'sch-pill--closed'}`}>
                      {selectedDay.isDayOff ? 'Waktu libur' : selectedDay.isOpen ? 'Buka' : 'Tutup'}
                    </span>
                  )}
                </div>

                {selectedIsPast && (
                  <div className="sch-alert sch-alert--info">
                    <InfoIcon size={16} />
                    <span>Tanggal ini sudah lewat. Kalender hanya dapat dilihat, tidak dapat diubah.</span>
                  </div>
                )}

                {panelError && (
                  <div className="sch-alert sch-alert--error" role="alert">
                    <AlertIcon size={16} />
                    <span>{panelError}</span>
                  </div>
                )}

                {!selectedDay ? (
                  <div className="sch-empty">
                    <CalendarIcon size={28} />
                    <h3>Tanggal tidak tersedia</h3>
                    <p>Pilih tanggal lain pada kalender.</p>
                  </div>
                ) : (
                  <>
                    <div className="sch-day-actions">
                      {selectedDay.isDayOff ? (
                        <button
                          type="button"
                          className="sch-btn sch-btn--secondary"
                          onClick={() => void removeTimeOff(selectedDay)}
                          disabled={selectedIsPast || panelBusy !== null}
                        >
                          <ClockIcon size={16} />
                          <span>{panelBusy === 'time-off:remove' ? 'Membuka...' : 'Buka Kembali Tanggal Ini'}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="sch-btn sch-btn--primary"
                            onClick={openAddSlotDialog}
                            disabled={selectedIsPast || panelBusy !== null}
                          >
                            <ClockIcon size={16} />
                            <span>Tambah Slot</span>
                          </button>
                          <button
                            type="button"
                            className="sch-btn sch-btn--secondary"
                            onClick={openTimeOffDialog}
                            disabled={selectedIsPast || panelBusy !== null}
                          >
                            <CalendarIcon size={16} />
                            <span>Tandai Libur</span>
                          </button>
                        </>
                      )}
                    </div>

                    {selectedDay.isDayOff ? (
                      <div className="sch-day-off">
                        <span className="sch-day-off__icon"><CalendarIcon size={22} /></span>
                        <div>
                          <strong>Penyedia libur pada tanggal ini</strong>
                          <p>
                            {selectedDay.dayOffReason
                              ? `Alasan: ${selectedDay.dayOffReason}`
                              : 'Slot tidak ditampilkan kepada pelanggan pada tanggal ini.'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="sch-day-summary">
                          <span>{selectedDay.availableCount} tersedia</span>
                          <span>{selectedDay.bookedCount} terisi</span>
                          <span>{selectedDay.closedCount} ditutup</span>
                        </div>

                        {selectedDay.slots.length === 0 ? (
                          <div className="sch-empty">
                            <InfoIcon size={24} />
                            <h3>Belum ada slot</h3>
                            <p>Tambahkan slot baru atau periksa kembali jam operasional mingguan.</p>
                          </div>
                        ) : (
                          <div className="sch-slots">
                            {selectedDay.slots.map((slot) => {
                              const busy = panelBusy === slotBusyKey(slot)
                              const disabled = selectedIsPast || panelBusy !== null
                              if (slot.status === 'booked') {
                                return (
                                  <div className="sch-slot sch-slot--booked" key={slot.time}>
                                    <span className="sch-slot__time">{slot.time}</span>
                                    <span className="sch-slot__meta"><LockIcon size={12} /> Booking aktif</span>
                                  </div>
                                )
                              }

                              const isClosed = slot.status === 'closed'
                              return (
                                <button
                                  type="button"
                                  key={slot.time}
                                  className={`sch-slot sch-slot--${slot.status}`}
                                  disabled={disabled}
                                  onClick={() => void changeSlot(selectedDay, slot)}
                                  title={isClosed ? 'Buka kembali slot ini' : 'Tutup slot ini'}
                                >
                                  <span className="sch-slot__time">{slot.time}</span>
                                  <span className="sch-slot__meta">
                                    {busy
                                      ? 'Memproses...'
                                      : isClosed
                                        ? 'Ditutup · klik untuk buka'
                                        : slot.isCustom
                                          ? 'Slot tambahan · klik untuk tutup'
                                          : 'Tersedia · klik untuk tutup'}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </section>
            </div>

            {weeklyValue && (
              <section className="sch-card sch-weekly" aria-labelledby="sch-weekly-title">
                <div className="sch-card__header">
                  <div>
                    <span className="dash-card__eyebrow">Jadwal kerja mingguan</span>
                    <h2 id="sch-weekly-title">Jam Operasional Rutin</h2>
                    <p className="sch-card__description">
                      Jadwal ini menjadi dasar slot setiap minggu. Perubahan akan
                      berlaku untuk tanggal mendatang dan ditolak bila bertentangan
                      dengan booking aktif.
                    </p>
                  </div>
                  <span className="sch-pill sch-pill--neutral">
                    {Object.values(weeklyValue).filter((day) => day.isOpen).length} hari aktif
                  </span>
                </div>

                {weeklyError && (
                  <div className="sch-alert sch-alert--error" role="alert">
                    <AlertIcon size={16} />
                    <span>{weeklyError}</span>
                  </div>
                )}

                <div className="sch-weekly__body">
                  <OperatingHoursEditor
                    value={weeklyValue}
                    onChange={setWeeklyDraft}
                    disabled={weeklySaving}
                  />
                  <aside className="sch-weekly__aside">
                    <div className="sch-note">
                      <InfoIcon size={17} />
                      <div>
                        <strong>Booking aktif selalu dilindungi</strong>
                        <p>
                          Sistem menolak penutupan slot atau perubahan jam yang
                          membuat booking yang sudah masuk menjadi tidak valid.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="sch-btn sch-btn--primary sch-btn--wide"
                      onClick={() => void saveWeekly()}
                      disabled={weeklySaving}
                    >
                      {weeklySaving ? 'Menyimpan...' : 'Simpan Jadwal Mingguan'}
                    </button>
                    <Link href="/provider/profile" className="sch-link">
                      Ubah detail profil penyedia
                      <ArrowRightIcon size={14} />
                    </Link>
                  </aside>
                </div>
              </section>
            )}
          </>
        )}
      </div>

      <TimeOffDialog
        open={timeOffOpen}
        initialDate={selectedDate}
        submitting={timeOffSubmitting}
        errorMessage={timeOffError}
        onCancel={() => {
          if (!timeOffSubmitting) setTimeOffOpen(false)
        }}
        onSubmit={(input) => void submitTimeOff(input)}
      />

      <AddSlotDialog
        open={addSlotOpen}
        day={selectedDay}
        submitting={addSlotSubmitting}
        errorMessage={addSlotError}
        onCancel={() => {
          if (!addSlotSubmitting) setAddSlotOpen(false)
        }}
        onSubmit={(input) => void submitAddSlot(input)}
      />
    </DashboardShell>
  )
}

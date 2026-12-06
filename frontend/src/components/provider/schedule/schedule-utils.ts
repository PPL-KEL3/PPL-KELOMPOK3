export function toDateInput(date: Date): string {
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 10)
}

export function todayInput(): string {
  return toDateInput(new Date())
}

export function parseDateInput(value: string): Date {
  return new Date(`${value}T00:00:00`)
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

export function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1)
}

export function monthLabel(date: Date): string {
  return date.toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  })
}

export function longDateLabel(value: string): string {
  if (!value) return ''
  return parseDateInput(value).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

export function shortDateLabel(value: string): string {
  if (!value) return ''
  return parseDateInput(value).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export interface CalendarCell {
  date: string
  dayNumber: number
  outsideMonth: boolean
}

/** Kalender dimulai hari Senin, mengikuti urutan hari pada profil penyedia. */
export function buildMonthCells(month: Date): CalendarCell[] {
  const first = startOfMonth(month)
  const daysInMonth = endOfMonth(month).getDate()
  const mondayOffset = (first.getDay() + 6) % 7
  const totalCells = Math.ceil((mondayOffset + daysInMonth) / 7) * 7
  const cells: CalendarCell[] = []

  for (let index = 0; index < totalCells; index += 1) {
    const date = new Date(
      first.getFullYear(),
      first.getMonth(),
      index - mondayOffset + 1
    )
    cells.push({
      date: toDateInput(date),
      dayNumber: date.getDate(),
      outsideMonth: date.getMonth() !== first.getMonth(),
    })
  }

  return cells
}

export function isDateBefore(first: string, second: string): boolean {
  return first < second
}

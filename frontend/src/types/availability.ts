import type { OperatingHours } from '@/types/provider'

export type AvailabilitySlotStatus = 'available' | 'booked' | 'closed'

export interface AvailabilitySlot {
  time: string
  startTime: string
  endTime: string
  status: AvailabilitySlotStatus
  isCustom: boolean
}

export interface DailyAvailability {
  date: string
  dayKey: string
  isOpen: boolean
  isDayOff: boolean
  dayOffReason: string | null
  open: string | null
  close: string | null
  slots: AvailabilitySlot[]
  availableCount: number
  bookedCount: number
  closedCount: number
}

export interface ProviderAvailabilityRange {
  from: string
  to: string
  operatingHours: OperatingHours
  days: DailyAvailability[]
}

export interface TimeOffPayload {
  startDate: string
  endDate: string
  reason?: string | null
}

export interface SlotAvailabilityPayload {
  date: string
  startTime: string
  endTime: string
  isAvailable: boolean
}

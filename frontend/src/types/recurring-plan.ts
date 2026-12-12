/** Kontrak API TPR-82 (DTO camelCase; database memakai snake_case). */
export const PLAN_FREQUENCIES = {
  weekly: 'Setiap minggu',
  fortnightly: 'Setiap dua minggu',
  monthly: 'Setiap bulan',
} as const

export const PLAN_STATUSES = {
  active: 'Aktif',
  cancelled: 'Dibatalkan',
  completed: 'Selesai',
} as const

export interface PlanSchedule {
  frequency: keyof typeof PLAN_FREQUENCIES
  startDate: string
  endDate: string | null
  workTime: string
}

export interface CreatePlanInput extends PlanSchedule {
  serviceId: string
  packageId: string | null
}

export interface RecurringPlan extends CreatePlanInput {
  id: string
  customerId: string
  providerId: string
  serviceName: string
  providerName: string
  packageName: string | null
  status: keyof typeof PLAN_STATUSES
  version: number
  createdAt: string
  updatedAt: string
  /** Hanya diisi adapter backend; UI tidak menghitung recurrence. */
  upcoming?: Array<{ date: string; time: string }>
}

export interface RecurringPlanRepository {
  list(): Promise<RecurringPlan[]>
  create(input: CreatePlanInput): Promise<RecurringPlan>
  update(id: string, input: PlanSchedule): Promise<RecurringPlan>
  cancel(id: string): Promise<RecurringPlan>
}

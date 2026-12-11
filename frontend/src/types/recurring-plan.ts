/** Kontrak frontend sementara TPR-81; bukan nama kolom/enum database. */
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
  providerId: string
  serviceName: string
  providerName: string
  packageName: string | null
  status: keyof typeof PLAN_STATUSES
  /** Hanya diisi adapter backend; UI tidak menghitung recurrence. */
  upcoming?: Array<{ date: string; time: string }>
}

export interface RecurringPlanRepository {
  list(): Promise<RecurringPlan[]>
  create(input: CreatePlanInput): Promise<RecurringPlan>
  update(id: string, input: PlanSchedule): Promise<RecurringPlan>
  cancel(id: string): Promise<RecurringPlan>
}

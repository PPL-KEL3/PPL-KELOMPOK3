import type { AuthUser } from './auth-types'
import type {
  CreateOfferPayload,
  OpenRequestOfferItem,
  ProviderOpenRequestItem,
  UpdateOfferPayload,
} from '@/types/open-request-offer'
import type { Category } from '@/types/category'
import type {
  OperatingHours,
  ProviderProfile,
  ServiceArea,
} from '@/types/provider'
import type { AddOnItem } from '@/types/addon'
import type { PackageItem } from '@/types/package'
import type { PortfolioContentType, PortfolioItem } from '@/types/portfolio'
import type {
  PromotionDiscountType,
  PromotionItem,
  PublicPromotionItem,
} from '@/types/promotion'
import type {
  ServiceItem,
  ServiceSearchFilters,
  ServiceSearchItem,
} from '@/types/service'
import type { SavedSearchItem } from '@/types/saved-search'
import type { BookingDetailData, BookingDraft } from '@/types/booking'
import type {
  ProviderAvailabilityRange,
  SlotAvailabilityPayload,
  TimeOffPayload,
} from '@/types/availability'
import type {
  MyVerificationResult,
  VerificationListResult,
  VerificationListStatus,
  VerificationMutationResult,
  VerificationSubmitPayload,
  VerificationUploadUrlPayload,
  VerificationUploadUrlResult,
} from '@/types/provider-verification'
import type { BookingRequirementsValue } from '@/types/booking-requirements'
import type { CreatePlanInput, PlanSchedule, RecurringPlan, RecurringPlanRepository } from '@/types/recurring-plan'
import type { OpenRequestItem, OpenRequestRepository } from '@/types/open-request'
import type {
  FavoriteItem,
  FavoriteItemType,
  CreateFavoritePayload,
  UpdateFavoritePayload,
} from '@/types/favorite'
import type {
  ReviewItem,
  ReviewResponseItem,
  ReviewResponsePayload,
  ProviderReviewStats,
  CreateReviewPayload,
  UpdateReviewPayload,
} from '@/types/review'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string>

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

interface ApiSuccess<T> {
  success: true
  data: T
}

interface ApiFailure {
  success: false
  error: {
    code?: string
    message?: string
    fields?: Record<string, string>
  }
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '')

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const hasBody = options.body !== undefined

  let response: Response

  try {
    response = await fetch(`${API_BASE}/api${path}`, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers ?? {}),
      },
    })
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Tidak dapat terhubung ke server. Coba lagi.'
    )
  }

  const text = await response.text()
  let payload: ApiSuccess<T> | ApiFailure | null = null

  if (text) {
    try {
      payload = JSON.parse(text) as ApiSuccess<T> | ApiFailure
    } catch {
      payload = null
    }
  }

  if (!response.ok || !payload || payload.success === false) {
    const failure = payload && payload.success === false ? payload : null
    throw new ApiError(
      response.status,
      failure?.error.code ?? 'REQUEST_FAILED',
      failure?.error.message ?? 'Terjadi kesalahan. Silakan coba lagi.',
      failure?.error.fields
    )
  }

  return payload.data
}

export interface LoginInput {
  email: string
  password: string
  remember: boolean
}

export interface LoginResult {
  user: AuthUser
  redirectTo: string
}

export interface RegisterInput {
  fullName: string
  email: string
  password: string
  role: 'customer' | 'provider'
}

export interface RegisterResult {
  user: AuthUser | null
  redirectTo: string | null
  requiresEmailConfirmation: boolean
  message: string
}

export interface MeResult {
  user: AuthUser
  redirectTo: string
}

export interface MessageResult {
  message: string
}

export interface ResetPasswordInput {
  password: string
  tokenHash?: string
  accessToken?: string
  refreshToken?: string
  code?: string
}

export interface VerificationResult {
  user: AuthUser
  redirectTo: string
  message: string
}

export const authApi = {
  login(input: LoginInput) {
    return request<LoginResult>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  register(input: RegisterInput) {
    return request<RegisterResult>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  me() {
    return request<MeResult>('/auth/me')
  },

  logout() {
    return request<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
    })
  },

  forgotPassword(email: string) {
    return request<MessageResult>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    })
  },

  resetPassword(input: ResetPasswordInput) {
    return request<MessageResult>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },
}

export const recurringPlanApi: RecurringPlanRepository & { get(id: string): Promise<RecurringPlan> } = {
  async list() {
    return (await request<{ plans: RecurringPlan[] }>('/recurring-plans')).plans
  },
  async get(id: string) {
    return (await request<{ plan: RecurringPlan }>(`/recurring-plans/${encodeURIComponent(id)}`)).plan
  },
  async create(input: CreatePlanInput) {
    return (await request<{ plan: RecurringPlan }>('/recurring-plans', { method: 'POST', body: JSON.stringify(input) })).plan
  },
  async update(id: string, input: PlanSchedule) {
    return (await request<{ plan: RecurringPlan }>(`/recurring-plans/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) })).plan
  },
  async cancel(id: string) {
    return (await request<{ plan: RecurringPlan }>(`/recurring-plans/${encodeURIComponent(id)}/cancel`, { method: 'POST' })).plan
  },
}

export const openRequestApi: OpenRequestRepository = {
  async listMine() {
    return (await request<{ requests: OpenRequestItem[] }>('/open-requests')).requests
  },
  async get(id) {
    return (await request<{ request: OpenRequestItem }>(`/open-requests/${encodeURIComponent(id)}`)).request
  },
  async create(input) {
    return (await request<{ request: OpenRequestItem }>('/open-requests', { method: 'POST', body: JSON.stringify(input) })).request
  },
  async update(id, input, version) {
    return (await request<{ request: OpenRequestItem }>(`/open-requests/${encodeURIComponent(id)}`, {
      method: 'PATCH', body: JSON.stringify({ ...input, version }),
    })).request
  },
  async finish(id, version) {
    return (await request<{ request: OpenRequestItem }>(`/open-requests/${encodeURIComponent(id)}/cancel`, {
      method: 'POST', body: JSON.stringify({ version }),
    })).request
  },
}

export interface CategoryListResult {
  categories: Category[]
}

export interface CategoryItemResult {
  category: Category
  message?: string
}

export interface CategoryDeleteApiResult {
  category: Category
  deletedId: string
  message: string
}

export interface CategoryMutationPayload {
  name: string
  description: string | null
}

export const categoryApi = {
  list() {
    return request<CategoryListResult>('/categories')
  },

  getById(id: string) {
    return request<{ category: Category }>(
      `/categories/${encodeURIComponent(id)}`
    )
  },

  create(input: CategoryMutationPayload) {
    return request<CategoryItemResult>('/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  update(id: string, input: Partial<CategoryMutationPayload>) {
    return request<CategoryItemResult>(
      `/categories/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },

  remove(id: string) {
    return request<CategoryDeleteApiResult>(
      `/categories/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    )
  },
}

export interface ServiceListResult {
  services: ServiceItem[]
  total?: number
}

export interface ServiceSearchResult extends ServiceListResult {
  services: ServiceSearchItem[]
}

interface ServiceSearchWireResult extends ServiceListResult {
  // Older search responses may omit promotion.
  services: Array<ServiceItem & { promotion?: ServiceSearchItem['promotion'] }>
}

export interface ServiceItemResult {
  service: ServiceItem
  message?: string
}

export interface ServiceDeleteApiResult {
  service: ServiceItem
  deletedId: string
  message: string
}

export interface ServiceMutationPayload {
  categoryId: string
  name: string
  description: string
  price: number
  isActive: boolean
}

export const serviceApi = {
  listPublic(categoryId?: string) {
    const query = categoryId
      ? `?categoryId=${encodeURIComponent(categoryId)}`
      : ''
    return request<ServiceListResult>(`/services${query}`)
  },

  async search(
    filters: Partial<ServiceSearchFilters>
  ): Promise<ServiceSearchResult> {
    const params = new URLSearchParams()
    if (filters.q?.trim()) params.set('q', filters.q.trim())
    if (filters.categoryId?.trim()) {
      params.set('categoryId', filters.categoryId.trim())
    }
    if (filters.location?.trim()) {
      params.set('location', filters.location.trim())
    }
    if (filters.radiusKm?.trim()) {
      params.set('radiusKm', filters.radiusKm.trim())
    }
    const qs = params.toString()
    const result = await request<ServiceSearchWireResult>(
      `/services/search${qs ? `?${qs}` : ''}`
    )
    return {
      ...result,
      services: result.services.map((service) => ({
        ...service,
        promotion: service.promotion ?? null,
      })),
    }
  },

  listMine() {
    return request<ServiceListResult>('/services/mine')
  },

  getById(id: string) {
    return request<{ service: ServiceItem }>(
      `/services/${encodeURIComponent(id)}`
    )
  },

  create(input: ServiceMutationPayload) {
    return request<ServiceItemResult>('/services', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  update(id: string, input: Partial<ServiceMutationPayload>) {
    return request<ServiceItemResult>(
      `/services/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },

  remove(id: string) {
    return request<ServiceDeleteApiResult>(
      `/services/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    )
  },
}

export interface BookingListResult {
  bookings: BookingDetailData[]
}

export interface BookingResult {
  booking: BookingDetailData
}

export interface BookingRequirementAttachmentResult {
  id: string
  fileName: string
  storagePath: string
  contentType: string
  fileSize: number
  createdAt: string
  url: string
}

export interface BookingRequirementsResult {
  requirements: {
    id: string
    bookingId: string
    notes: string | null
    createdAt: string
    updatedAt: string
    attachments: BookingRequirementAttachmentResult[]
  } | null
}

export interface PaymentData {
  id: string
  bookingId: string
  customerId: string
  amount: number
  paymentMethod: 'qris'
  status: 'unpaid' | 'paid'
  sessionStatus: 'active' | 'expired' | 'cancelled' | 'completed'
  expiresAt: string
  cancelledAt: string | null
  sessionVersion: number
  paidAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminPaymentData extends PaymentData {
  booking: {
    workDate: string
    workTime: string
    status: string
    serviceName: string
    customerName: string
    customerEmail: string
    providerName: string
  } | null
}

export const bookingApi = {
  create(input: Omit<BookingDraft, 'providerId'>) {
    return request<BookingResult>('/bookings', {
      method: 'POST',
      body: JSON.stringify({
        serviceId: input.serviceId,
        recurringPlanId: input.recurringPlanId,
        packageId: input.packageId || null,
        workDate: input.workDate,
        workTime: input.workTime,
      }),
    })
  },

  listMine() {
    return request<BookingListResult>('/bookings/mine')
  },

  listIncoming() {
    return request<BookingListResult>('/bookings/incoming')
  },

  getById(id: string) {
    return request<BookingResult>(`/bookings/${encodeURIComponent(id)}`)
  },

  createPayment(id: string) {
    return request<{ payment: PaymentData }>(`/bookings/${encodeURIComponent(id)}/payment`, { method: 'POST' })
  },

  getPayment(id: string) {
    return request<{ payment: PaymentData }>(`/bookings/${encodeURIComponent(id)}/payment`)
  },

  refreshPayment(id: string) {
    return request<{ payment: PaymentData }>(`/bookings/${encodeURIComponent(id)}/payment/refresh`, { method: 'POST' })
  },

  regeneratePayment(id: string) {
    return request<{ payment: PaymentData }>(`/bookings/${encodeURIComponent(id)}/payment/regenerate`, { method: 'POST' })
  },

  cancelPayment(id: string) {
    return request<{ payment: PaymentData }>(`/bookings/${encodeURIComponent(id)}/payment/cancel`, { method: 'POST' })
  },

  confirmDemoPayment(id: string) {
    return request<{ payment: PaymentData }>(`/bookings/${encodeURIComponent(id)}/payment/confirm-demo`, { method: 'POST' })
  },

  update(id: string, input: Partial<Pick<BookingDraft, 'packageId' | 'workDate' | 'workTime'>>) {
    return request<BookingResult>(`/bookings/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  },

  accept(id: string) {
    return request<BookingResult>(`/bookings/${encodeURIComponent(id)}/accept`, { method: 'POST' })
  },

  reject(id: string, reason?: string) {
    return request<BookingResult>(`/bookings/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: JSON.stringify(reason ? { reason } : {}),
    })
  },

  cancel(id: string) {
    return request<BookingResult>(`/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
  },

  getRequirements(id: string) {
    return request<BookingRequirementsResult>(`/bookings/${encodeURIComponent(id)}/requirements`)
  },

  requestRequirementsUploadUrl(id: string, file: File) {
    return request<{ uploadUrl: string; storagePath: string }>(`/bookings/${encodeURIComponent(id)}/requirements/upload-url`, {
      method: 'POST',
      body: JSON.stringify({ fileName: file.name, contentType: file.type, size: file.size }),
    })
  },

  uploadRequirementFile(uploadUrl: string, file: File, onProgress?: (percent: number) => void) {
    return uploadToSignedUrl(uploadUrl, file, onProgress)
  },

  createRequirements(id: string, value: { notes: string; attachments: Array<{ fileName: string; storagePath: string; contentType: string; fileSize: number }> }) {
    return request<BookingRequirementsResult>(`/bookings/${encodeURIComponent(id)}/requirements`, {
      method: 'POST',
      body: JSON.stringify(value),
    })
  },

  updateRequirements(id: string, value: Partial<Pick<BookingRequirementsValue, 'notes'>> & { attachments?: Array<{ fileName: string; storagePath: string; contentType: string; fileSize: number }> }) {
    return request<BookingRequirementsResult>(`/bookings/${encodeURIComponent(id)}/requirements`, {
      method: 'PATCH',
      body: JSON.stringify(value),
    })
  },

  deleteRequirementAttachment(id: string, attachmentId: string) {
    return request<{ deletedId: string; fileCleanupFailed: boolean }>(`/bookings/${encodeURIComponent(id)}/requirements/attachments/${encodeURIComponent(attachmentId)}`, { method: 'DELETE' })

/* =====================================================
   PBI-23: TRANSACTION & PAYMENT HISTORY MANAGEMENT
   ===================================================== */

export interface TransactionHistoryFilters {
  status?: 'all' | 'paid' | 'unpaid'
  startDate?: string
  endDate?: string
  limit?: number
}

function buildTransactionQuery(
  filters: TransactionHistoryFilters = {},
): string {
  const params = new URLSearchParams()

  if (filters.status) params.set('status', filters.status)
  if (filters.startDate) params.set('startDate', filters.startDate)
  if (filters.endDate) params.set('endDate', filters.endDate)
  if (filters.limit) params.set('limit', String(filters.limit))

  const query = params.toString()
  return query ? `?${query}` : ''
}

/**
 * Riwayat transaksi customer dan provider.
 */
export const transactionApi = {
  customerHistory(filters?: TransactionHistoryFilters) {
    return request<{
      transactions: AdminPaymentData[]
      total: number
    }>(
      `/payments/history/customer${buildTransactionQuery(filters)}`
    )
  },

  providerHistory(filters?: TransactionHistoryFilters) {
    return request<{
      transactions: AdminPaymentData[]
      total: number
    }>(
      `/payments/history/provider${buildTransactionQuery(filters)}`
    )
  },
}

export const adminPaymentApi = {
  list() {
    return request<{ payments: AdminPaymentData[] }>('/admin/payments')
  },

  markPaid(paymentId: string) {
    return request<{ payment: PaymentData }>(`/payments/${encodeURIComponent(paymentId)}/mark-paid`, { method: 'PATCH' })
  },
}

export interface VerificationCaseData {
  id: string
  paymentId: string
  bookingId: string
  issueType: string
  description: string
  status: 'open' | 'in_progress' | 'resolved' | 'duplicate' | 'closed'
  assignedAdminId: string | null
  decisionNotes: string | null
  createdAt: string
  updatedAt: string
  payment: { amount: number; status: string; paymentMethod: string; paidAt: string | null } | null
}

export const verificationCaseApi = {
  list(params?: { page?: number; pageSize?: number; status?: string; issueType?: string; search?: string }) {
    const query = new URLSearchParams()
    if (params?.page) query.set('page', String(params.page))
    if (params?.pageSize) query.set('pageSize', String(params.pageSize))
    if (params?.status) query.set('status', params.status)
    if (params?.issueType) query.set('issueType', params.issueType)
    if (params?.search) query.set('search', params.search)
    return request<{ cases: VerificationCaseData[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>(`/admin/payment-verifications${query.toString() ? `?${query.toString()}` : ''}`)
  },

  create(input: { paymentId: string; issueType: string; description: string; assignedAdminId?: string | null }) {
    return request<{ case: VerificationCaseData }>('/admin/payment-verifications', { method: 'POST', body: JSON.stringify(input) })
  },

  update(id: string, input: { status?: VerificationCaseData['status']; decisionNotes?: string | null; assignedAdminId?: string | null }) {
    return request<{ case: VerificationCaseData }>(`/admin/payment-verifications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) })
  },

  remove(id: string) {
    return request<{ deleted: { id: string; deletedAt: string } }>(`/admin/payment-verifications/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
}

export interface PackageListResult {
  packages: PackageItem[]
}

export interface PackageItemResult {
  package: PackageItem
  message?: string
}

export interface PackageDeleteApiResult {
  package: PackageItem
  deletedId: string
  message: string
}

export interface PackageMutationPayload {
  serviceId: string
  name: string
  description: string | null
  price: number
  isActive: boolean
}

export const packageApi = {
  listByService(serviceId: string) {
    return request<PackageListResult>(
      `/services/${encodeURIComponent(serviceId)}/packages`
    )
  },

  listMine(serviceId: string) {
    return request<PackageListResult>(
      `/packages/mine?serviceId=${encodeURIComponent(serviceId)}`
    )
  },

  create(input: PackageMutationPayload) {
    return request<PackageItemResult>('/packages', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  update(id: string, input: Partial<Omit<PackageMutationPayload, 'serviceId'>>) {
    return request<PackageItemResult>(
      `/packages/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },

  remove(id: string) {
    return request<PackageDeleteApiResult>(
      `/packages/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    )
  },
}

export interface AddOnListResult {
  addOns: AddOnItem[]
}

export interface AddOnItemResult {
  addOn: AddOnItem
  message?: string
}

export interface AddOnDeleteApiResult {
  addOn: AddOnItem
  deletedId: string
  message: string
}

export interface AddOnMutationPayload {
  serviceId: string
  name: string
  description: string | null
  price: number
  isActive: boolean
}

export const addOnApi = {
  listByService(serviceId: string) {
    return request<AddOnListResult>(
      `/services/${encodeURIComponent(serviceId)}/add-ons`
    )
  },

  listMine(serviceId: string) {
    return request<AddOnListResult>(
      `/add-ons/mine?serviceId=${encodeURIComponent(serviceId)}`
    )
  },

  create(input: AddOnMutationPayload) {
    return request<AddOnItemResult>('/add-ons', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  update(id: string, input: Partial<Omit<AddOnMutationPayload, 'serviceId'>>) {
    return request<AddOnItemResult>(
      `/add-ons/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },

  remove(id: string) {
    return request<AddOnDeleteApiResult>(
      `/add-ons/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    )
  },
}

export interface PublicPromotionListResult {
  promotions: PublicPromotionItem[]
}

export interface PromotionListResult {
  promotions: PromotionItem[]
}

export interface PromotionItemResult {
  promotion: PromotionItem
  message: string
}

export interface PromotionDeleteApiResult extends PromotionItemResult {
  deletedId: string
}

export interface PromotionMutationPayload {
  serviceId: string
  name: string
  description?: string | null
  discountType: PromotionDiscountType
  discountValue: number
  /** Inclusive calendar dates in WIB (YYYY-MM-DD). */
  startDate: string
  endDate: string
  isActive?: boolean
}

export type PromotionUpdatePayload =
  Partial<Omit<PromotionMutationPayload, 'serviceId'>> & { serviceId?: never }

export const promotionApi = {
  listByService(serviceId: string) {
    return request<PublicPromotionListResult>(
      `/services/${encodeURIComponent(serviceId)}/promotions`
    )
  },

  listMine(serviceId: string) {
    return request<PromotionListResult>(
      `/promotions/mine?serviceId=${encodeURIComponent(serviceId)}`
    )
  },

  create(input: PromotionMutationPayload) {
    return request<PromotionItemResult>('/promotions', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  update(id: string, input: PromotionUpdatePayload) {
    return request<PromotionItemResult>(
      `/promotions/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },

  remove(id: string) {
    return request<PromotionDeleteApiResult>(
      `/promotions/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    )
  },
}

export interface ProviderProfilePayload {
  businessName: string
  bio: string | null
  whatsappNumber: string
  address: string
  serviceArea: string
  operatingHours: OperatingHours
  primaryCategoryId: string
  isPublic: boolean
}

export interface ProviderProfileResult {
  profile: ProviderProfile | null
  message?: string
}

export interface PublicProviderResult {
  provider: ProviderProfile
  services: ServiceItem[]
}

export const providerProfileApi = {
  getMine() {
    return request<ProviderProfileResult>('/providers/me')
  },

  upsertMine(input: ProviderProfilePayload) {
    return request<ProviderProfileResult>('/providers/me', {
      method: 'PUT',
      body: JSON.stringify(input),
    })
  },

  updateMine(input: Partial<ProviderProfilePayload>) {
    return request<ProviderProfileResult>('/providers/me', {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  },

  getPublic(providerId: string) {
    return request<PublicProviderResult>(
      `/providers/${encodeURIComponent(providerId)}`
    )
  },
}

export interface AvailabilityResult {
  availability: ProviderAvailabilityRange
}

export interface AvailabilityMutationResult {
  operatingHours?: OperatingHours
  timeOff?: { startDate: string; endDate: string; reason: string | null }
  slot?: { workDate: string; time: string; isAvailable: boolean }
  message: string
}

export const availabilityApi = {
  getMine(from: string, to: string) {
    return request<AvailabilityResult>(
      `/providers/me/availability?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    )
  },

  getPublic(providerId: string, from: string, to: string) {
    return request<AvailabilityResult>(
      `/providers/${encodeURIComponent(providerId)}/availability?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    )
  },

  updateSchedule(operatingHours: OperatingHours) {
    return request<AvailabilityMutationResult>(
      '/providers/me/availability/schedule',
      {
        method: 'PATCH',
        body: JSON.stringify({ operatingHours }),
      }
    )
  },

  createTimeOff(input: TimeOffPayload) {
    return request<AvailabilityMutationResult>(
      '/providers/me/availability/time-off',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    )
  },

  removeTimeOff(date: string) {
    return request<AvailabilityMutationResult>(
      `/providers/me/availability/time-off/${encodeURIComponent(date)}`,
      { method: 'DELETE' }
    )
  },

  updateSlot(input: SlotAvailabilityPayload) {
    return request<AvailabilityMutationResult>(
      '/providers/me/availability/slots',
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },
}

export const providerVerificationApi = {
  getMine() {
    return request<MyVerificationResult>('/provider/verification')
  },

  requestUploadUrl(input: VerificationUploadUrlPayload) {
    return request<VerificationUploadUrlResult>(
      '/provider/verification/upload-url',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    )
  },

  uploadFile(
    uploadUrl: string,
    file: File,
    onProgress?: (percent: number) => void
  ) {
    return uploadVerificationFile(uploadUrl, file, onProgress)
  },

  submit(input: VerificationSubmitPayload) {
    return request<VerificationMutationResult>('/provider/verification', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  withdraw() {
    return request<VerificationMutationResult>(
      '/provider/verification/withdraw',
      { method: 'POST' }
    )
  },

  adminList(params: {
    status?: VerificationListStatus
    search?: string
    page?: number
    pageSize?: number
  }) {
    const query = new URLSearchParams()
    if (params.status) query.set('status', params.status)
    if (params.search) query.set('search', params.search)
    if (params.page) query.set('page', String(params.page))
    if (params.pageSize) query.set('pageSize', String(params.pageSize))
    return request<VerificationListResult>(
      `/admin/provider-verifications${query.toString() ? `?${query.toString()}` : ''}`
    )
  },

  adminGet(id: string) {
    return request<{ verification: VerificationListResult['requests'][number] }>(
      `/admin/provider-verifications/${encodeURIComponent(id)}`
    )
  },

  adminApprove(id: string) {
    return request<VerificationMutationResult>(
      `/admin/provider-verifications/${encodeURIComponent(id)}/approve`,
      { method: 'POST' }
    )
  },

  adminReject(id: string, reason: string) {
    return request<VerificationMutationResult>(
      `/admin/provider-verifications/${encodeURIComponent(id)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    )
  },
}

export interface ServiceAreaListResult {
  serviceAreas: ServiceArea[]
}

export interface ServiceAreaMutationApiResult {
  serviceArea: ServiceArea
  serviceAreas: ServiceArea[]
  message: string
}

export interface ServiceAreaPayload {
  areaName: string
  radiusKm: number
}

export const serviceAreaApi = {
  listMine() {
    return request<ServiceAreaListResult>('/providers/me/service-areas')
  },

  create(input: ServiceAreaPayload) {
    return request<ServiceAreaMutationApiResult>(
      '/providers/me/service-areas',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    )
  },

  update(areaId: string, input: Partial<ServiceAreaPayload>) {
    return request<ServiceAreaMutationApiResult>(
      `/providers/me/service-areas/${encodeURIComponent(areaId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },

  remove(areaId: string) {
    return request<ServiceAreaMutationApiResult>(
      `/providers/me/service-areas/${encodeURIComponent(areaId)}`,
      {
        method: 'DELETE',
      }
    )
  },
}

export interface PortfolioListResult {
  items: PortfolioItem[]
}

export interface PortfolioMineResult {
  items: PortfolioItem[]
  total: number
  limit: number
  remainingSlots: number
}

export interface PortfolioUploadUrlPayload {
  fileName: string
  contentType: PortfolioContentType
  size: number
  /**
   * `replace` untuk ganti foto item yang sudah ada (tidak dicek batas 20 item).
   * Wajib disertai `portfolioId` item milik sendiri.
   */
  purpose?: 'create' | 'replace'
  portfolioId?: string
}

export interface PortfolioUploadUrlResult {
  uploadUrl: string
  imagePath: string
}

export interface PortfolioItemResult {
  item: PortfolioItem
  message?: string
}

export interface PortfolioDeleteApiResult {
  deletedId: string
  fileCleanupFailed: boolean
  message: string
}

export interface PortfolioCreatePayload {
  title: string
  description: string | null
  imagePath: string
}

export type PortfolioUpdatePayload = Partial<PortfolioCreatePayload>

function uploadError(status: number, text: string): ApiError {
  if (status === 0) {
    return new ApiError(
      0,
      'UPLOAD_FAILED',
      'Foto gagal diunggah. Periksa koneksi lalu coba lagi.'
    )
  }
  if (status === 413 || /413|too large|exceeded/i.test(text)) {
    return new ApiError(status, 'FILE_TOO_LARGE', 'Ukuran foto melebihi 5 MB.')
  }
  if (/mime|content.?type/i.test(text)) {
    return new ApiError(status, 'INVALID_FILE_TYPE', 'Format foto harus JPG atau PNG.')
  }
  return new ApiError(status, 'UPLOAD_FAILED', 'Foto gagal diunggah. Coba lagi.')
}

/**
 * Mengunggah file langsung ke signed upload URL Supabase (tidak lewat backend).
 * Memakai XMLHttpRequest karena `fetch` belum bisa melaporkan progres unggah.
 */
function uploadToSignedUrl(
  uploadUrl: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl)
    xhr.setRequestHeader('Content-Type', file.type)

    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100)
        resolve()
      } else {
        reject(uploadError(xhr.status, xhr.responseText ?? ''))
      }
    }
    xhr.onerror = () => reject(uploadError(0, ''))
    xhr.onabort = () => reject(uploadError(0, ''))
    xhr.send(file)
  })
}

function verificationUploadError(status: number, text: string): ApiError {
  if (status === 0) {
    return new ApiError(
      0,
      'UPLOAD_FAILED',
      'Dokumen gagal diunggah. Periksa koneksi lalu coba lagi.'
    )
  }
  if (status === 413 || /413|too large|exceeded/i.test(text)) {
    return new ApiError(status, 'FILE_TOO_LARGE', 'Ukuran dokumen melebihi 8 MB.')
  }
  if (/mime|content.?type/i.test(text)) {
    return new ApiError(
      status,
      'INVALID_FILE_TYPE',
      'Format dokumen harus JPG, PNG, atau PDF.'
    )
  }
  return new ApiError(status, 'UPLOAD_FAILED', 'Dokumen gagal diunggah. Coba lagi.')
}

function uploadVerificationFile(
  uploadUrl: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl)
    xhr.setRequestHeader('Content-Type', file.type)

    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100)
        resolve()
      } else {
        reject(verificationUploadError(xhr.status, xhr.responseText ?? ''))
      }
    }
    xhr.onerror = () => reject(verificationUploadError(0, ''))
    xhr.onabort = () => reject(verificationUploadError(0, ''))
    xhr.send(file)
  })
}

export const portfolioApi = {
  listMine() {
    return request<PortfolioMineResult>('/providers/me/portfolio')
  },

  listByProvider(providerId: string) {
    return request<PortfolioListResult>(
      `/providers/${encodeURIComponent(providerId)}/portfolio`
    )
  },

  requestUploadUrl(input: PortfolioUploadUrlPayload) {
    return request<PortfolioUploadUrlResult>(
      '/providers/me/portfolio/upload-url',
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    )
  },

  uploadFile(uploadUrl: string, file: File, onProgress?: (percent: number) => void) {
    return uploadToSignedUrl(uploadUrl, file, onProgress)
  },

  create(input: PortfolioCreatePayload) {
    return request<PortfolioItemResult>('/providers/me/portfolio', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  },

  update(id: string, input: PortfolioUpdatePayload) {
    return request<PortfolioItemResult>(
      `/providers/me/portfolio/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    )
  },

  remove(id: string) {
    return request<PortfolioDeleteApiResult>(
      `/providers/me/portfolio/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
      }
    )
  },
}

export const favoritesApi = {
  list(itemType?: FavoriteItemType) {
    const query = itemType ? `?itemType=${encodeURIComponent(itemType)}` : ''
    return request<{ favorites: FavoriteItem[]; count: number }>(`/favorites${query}`)
/* =====================================================
   PBI-24: PROVIDER EARNINGS MANAGEMENT
   ===================================================== */

export interface ProviderEarningsSummary {
  providerId: string
  totalEarnings: number
  totalTransactions: number
  periodStart: string | null
  periodEnd: string | null
}

export interface ProviderEarningsFilters {
  startDate?: string
  endDate?: string
  limit?: number
}

/**
 * API ringkasan pendapatan provider.
 * Hanya transaksi dengan status PAID yang dihitung.
 */
export const providerEarningsApi = {
  summary(filters?: ProviderEarningsFilters) {
    const params = new URLSearchParams()

    if (filters?.startDate) {
      params.set('startDate', filters.startDate)
    }

    if (filters?.endDate) {
      params.set('endDate', filters.endDate)
    }

    const query = params.toString()

    return request<{
      earnings: ProviderEarningsSummary
    }>(
      `/providers/me/earnings${query ? `?${query}` : ''}`
    )
  },

  /**
   * Daftar transaksi yang menghasilkan pendapatan.
   */
  history(filters?: ProviderEarningsFilters) {
    return request<{
      earnings: AdminPaymentData[]
      total: number
    }>(
      `/providers/me/earnings/history${buildTransactionQuery(filters)}`
    )
  },

  getMyProviderReviews() {
    return request<{ reviews: ReviewItem[]; stats: ProviderReviewStats }>(
      '/provider/reviews'
    )
  },

  createResponse(reviewId: string, payload: ReviewResponsePayload) {
    return request<{ response: ReviewResponseItem; message: string }>(
      `/reviews/${encodeURIComponent(reviewId)}/response`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    )
  },

  updateResponse(reviewId: string, payload: ReviewResponsePayload) {
    return request<{ response: ReviewResponseItem; message: string }>(
      `/reviews/${encodeURIComponent(reviewId)}/response`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    )
  },

  deleteResponse(reviewId: string) {
    return request<{ deletedId: string; reviewId: string; message: string }>(
      `/reviews/${encodeURIComponent(reviewId)}/response`,
      {
        method: 'DELETE',
      }
    )
  },
}

export interface SavedSearchMutationPayload {
  name: string
  keyword: string
  categoryId: string | null
  location: string
  radiusKm: number | null
}

export const savedSearchApi = {
  list() {
    return request<{ savedSearches: SavedSearchItem[] }>('/saved-searches')
  },

  getById(id: string) {
    return request<{ savedSearch: SavedSearchItem }>(
      `/saved-searches/${encodeURIComponent(id)}`
    )
  },

  create(payload: SavedSearchMutationPayload) {
    return request<{ savedSearch: SavedSearchItem; message: string }>(
      '/saved-searches',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    )
  },

  update(id: string, payload: Partial<SavedSearchMutationPayload>) {
    return request<{ savedSearch: SavedSearchItem; message: string }>(
      `/saved-searches/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    )
  },

  remove(id: string) {
    return request<{
      savedSearch: SavedSearchItem
      deletedId: string
      message: string
    }>(`/saved-searches/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
}

export const openRequestOfferApi = {
  listOpenRequests() {
    return request<{ requests: ProviderOpenRequestItem[] }>('/provider/open-requests')
  },

  listMyOffers() {
    return request<{ offers: OpenRequestOfferItem[] }>('/provider/offers')
  },

  createOffer(requestId: string, payload: CreateOfferPayload) {
    return request<{ offer: OpenRequestOfferItem; message: string }>(
      `/open-requests/${encodeURIComponent(requestId)}/offers`,
      { method: 'POST', body: JSON.stringify(payload) }
    )
  },

  updateOffer(offerId: string, payload: UpdateOfferPayload) {
    return request<{ offer: OpenRequestOfferItem; message: string }>(
      `/offers/${encodeURIComponent(offerId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    )
  },

  withdrawOffer(offerId: string) {
    return request<{ offer: OpenRequestOfferItem; message: string }>(
      `/offers/${encodeURIComponent(offerId)}/withdraw`,
      { method: 'POST' }
    )
  },

  listOffersForRequest(requestId: string) {
    return request<{ offers: OpenRequestOfferItem[] }>(
      `/open-requests/${encodeURIComponent(requestId)}/offers`
    )
  },

  acceptOffer(offerId: string) {
    return request<{ offer: OpenRequestOfferItem; message: string }>(
      `/offers/${encodeURIComponent(offerId)}/accept`,
      { method: 'POST' }
    )
  },
}



}
export type PromotionDiscountType = 'percentage' | 'fixed'

export type PromotionStatus = 'inactive' | 'scheduled' | 'active' | 'expired'

export interface PromotionSummary {
  discountType: PromotionDiscountType
  discountValue: number
}

export interface PublicPromotionItem extends PromotionSummary {
  id: string
  serviceId: string
  name: string
  description: string | null
  /** Inclusive calendar dates in WIB (YYYY-MM-DD). */
  startDate: string
  endDate: string
  servicePrice: number
  discountedPrice: number
}

export interface PromotionItem extends Omit<PublicPromotionItem, 'discountedPrice'> {
  isActive: boolean
  status: PromotionStatus
  isPubliclyVisible: boolean
  isDiscountValid: boolean
  discountedPrice: number | null
  createdAt?: string
  updatedAt?: string
}

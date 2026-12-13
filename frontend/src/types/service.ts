import type { PromotionSummary } from './promotion'

export interface ServiceAreaOption {
  id: string
  areaName: string
  radiusKm: number
}

export interface ServiceItem {
  id: string
  providerId: string
  providerName?: string
  businessName?: string
  serviceArea?: string
  serviceAreas?: ServiceAreaOption[]
  categoryId: string
  categoryName: string
  name: string
  description: string
  price: number
  isActive: boolean
  createdAt?: string
  updatedAt?: string
}

export interface ServiceSearchItem extends ServiceItem {
  promotion: PromotionSummary | null
}

export interface ServiceSearchFilters {
  q: string
  categoryId: string
  location: string
  radiusKm: string
}

export interface ServiceFormInput {
  name: string
  categoryId: string
  description: string
  price: string
  isActive: boolean
}

export interface ServiceFormErrors {
  name?: string
  categoryId?: string
  description?: string
  price?: string
  general?: string
}


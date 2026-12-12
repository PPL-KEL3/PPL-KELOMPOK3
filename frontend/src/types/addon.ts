export const ADDON_PRICE_MIN = 1000
export const ADDON_PRICE_MAX = 100000000
export const ADDON_NAME_MIN = 3
export const ADDON_NAME_MAX = 100
export const ADDON_DESCRIPTION_MAX = 500

export interface AddOnItem {
  id: string
  serviceId: string
  name: string
  description: string | null
  price: number
  isActive: boolean
  createdAt?: string
  updatedAt?: string
}

export interface AddOnFormInput {
  name: string
  description: string
  price: string
  isActive: boolean
}

export interface AddOnFormErrors {
  name?: string
  description?: string
  price?: string
  general?: string
}

export type AddOnFilter = 'all' | 'active' | 'inactive'

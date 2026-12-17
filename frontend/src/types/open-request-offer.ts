export type OfferStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn'

export interface OpenRequestOfferItem {
  id: string
  requestId: string
  providerId: string
  providerName: string
  serviceId: string | null
  price: number
  message: string
  status: OfferStatus
  bookingId: string | null
  canEdit: boolean
  canWithdraw: boolean
  createdAt: string
  updatedAt: string
}

export interface ProviderOpenRequestItem {
  id: string
  customerId: string
  customerName: string
  requirements: string
  location: string
  budget: number
  status: string
  createdAt: string
  myOffer: OpenRequestOfferItem | null
}

export interface CreateOfferPayload {
  price: number
  message: string
  serviceId?: string | null
}

export interface UpdateOfferPayload {
  price?: number
  message?: string
}

export interface ReviewResponseItem {
  id: string
  reviewId: string
  providerId: string
  comment: string
  isEdited: boolean
  createdAt: string
  updatedAt: string
}

export interface ReviewItem {
  id: string
  bookingId: string
  customerId: string
  customerName: string
  providerId: string
  serviceId: string
  serviceName: string
  rating: number
  comment: string
  editCount: number
  isEdited: boolean
  response: ReviewResponseItem | null
  createdAt: string
  updatedAt: string
}

export interface ReviewResponsePayload {
  comment: string
}

export interface ProviderReviewStats {
  averageRating: number
  totalReviews: number
  ratingDistribution: {
    1: number
    2: number
    3: number
    4: number
    5: number
  }
}

export interface CreateReviewPayload {
  bookingId: string
  rating: number
  comment: string
}

export interface UpdateReviewPayload {
  rating?: number
  comment?: string
}

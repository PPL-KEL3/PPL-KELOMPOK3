export type VerificationRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'withdrawn'

export type VerificationListStatus = VerificationRequestStatus | 'all'

export type ProviderVerificationStatus =
  | 'pending'
  | 'verified'
  | 'rejected'
  | null

export interface ProviderVerificationRequest {
  id: string
  providerId: string
  status: VerificationRequestStatus
  providerEmail: string
  providerFullName: string
  businessName: string
  legalName: string
  idNumber: string
  whatsappNumber: string
  address: string
  identityDocumentPath: string
  identityDocumentName: string
  businessDocumentPath: string | null
  businessDocumentName: string | null
  notes: string | null
  rejectionReason: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  withdrawnAt: string | null
  createdAt: string
  updatedAt: string
  identityDocumentUrl?: string | null
  businessDocumentUrl?: string | null
}

export interface MyVerificationResult {
  verification: ProviderVerificationRequest | null
  history: ProviderVerificationRequest[]
  profileStatus: ProviderVerificationStatus
  profileRejectionReason: string | null
}

export interface VerificationSubmitPayload {
  businessName: string
  legalName: string
  idNumber: string
  whatsappNumber: string
  address: string
  identityDocumentPath: string
  identityDocumentName: string
  businessDocumentPath: string | null
  businessDocumentName: string | null
  notes: string | null
}

export interface VerificationUploadUrlPayload {
  fileName: string
  contentType: string
  size: number
}

export interface VerificationUploadUrlResult {
  uploadUrl: string
  storagePath: string
  fileName: string
  contentType: string
  size: number
}

export interface VerificationListResult {
  requests: ProviderVerificationRequest[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
  counts: Record<VerificationRequestStatus | 'all', number>
}

export interface VerificationMutationResult {
  verification: ProviderVerificationRequest
  message: string
}

export interface VerificationFormErrors {
  businessName?: string
  legalName?: string
  idNumber?: string
  whatsappNumber?: string
  address?: string
  identityDocumentPath?: string
  businessDocumentPath?: string
  identityDocumentName?: string
  businessDocumentName?: string
  notes?: string
  general?: string
}

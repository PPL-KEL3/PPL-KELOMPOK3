export interface SavedSearchItem {
  id: string
  customerId: string
  name: string
  keyword: string
  categoryId: string
  categoryName?: string
  location: string
  radiusKm: number | null
  createdAt: string
  updatedAt: string
}

export interface SavedSearchFormInput {
  name: string
  keyword: string
  categoryId: string
  location: string
  radiusKm: string
}

export interface SavedSearchFormErrors {
  name?: string
  criteria?: string
  radiusKm?: string
  general?: string
}

export function buildSavedSearchQueryUrl(item: {
  keyword: string
  categoryId: string
  location: string
  radiusKm: number | null
}): string {
  const params = new URLSearchParams()
  if (item.keyword.trim()) params.set('q', item.keyword.trim())
  if (item.categoryId.trim()) params.set('categoryId', item.categoryId.trim())
  if (item.location.trim()) params.set('location', item.location.trim())
  if (item.radiusKm !== null && item.radiusKm > 0) {
    params.set('radiusKm', String(item.radiusKm))
  }

  const qs = params.toString()
  return qs ? `/customer/services?${qs}` : '/customer/services'
}

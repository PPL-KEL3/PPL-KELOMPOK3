import type { SavedSearchItem } from '@/types/saved-search'

export const DEFAULT_DEMO_CUSTOMER_ID = 'customer-demo-001'

export const INITIAL_MOCK_SAVED_SEARCHES: SavedSearchItem[] = [
  {
    id: 'sav-001',
    customerId: DEFAULT_DEMO_CUSTOMER_ID,
    name: 'Servis AC Rutin Sukajadi',
    keyword: 'AC',
    categoryId: 'cat-003',
    categoryName: 'Servis Elektronik & AC',
    location: 'Sukajadi',
    radiusKm: 10,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'sav-002',
    customerId: DEFAULT_DEMO_CUSTOMER_ID,
    name: 'Tukang Atap Area Coblong',
    keyword: 'Atap',
    categoryId: 'cat-001',
    categoryName: 'Perbaikan & Pertukangan Rumah',
    location: 'Coblong',
    radiusKm: 15,
    createdAt: '2026-12-02T09:30:00.000Z',
    updatedAt: '2026-12-02T09:30:00.000Z',
  },
]

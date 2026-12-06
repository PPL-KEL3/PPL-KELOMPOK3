'use client'

import { useCallback, useMemo, useState } from 'react'
import { INITIAL_MOCK_CATEGORIES } from '@/data/mock-categories'
import {
  DEFAULT_DEMO_CUSTOMER_ID,
  INITIAL_MOCK_SAVED_SEARCHES,
} from '@/data/mock-saved-searches'
import type { Category } from '@/types/category'
import type {
  SavedSearchFormErrors,
  SavedSearchFormInput,
  SavedSearchItem,
} from '@/types/saved-search'

export type SavedSearchDataSource = 'api' | 'local'

export type SavedSearchMutationResult =
  | { ok: true; savedSearch: SavedSearchItem; message: string }
  | { ok: false; errors: SavedSearchFormErrors }

export type SavedSearchDeleteResult =
  | { ok: true; deletedId: string; message: string }
  | { ok: false; message: string }

const MIN_NAME_LENGTH = 2
const MAX_NAME_LENGTH = 80
const MAX_RADIUS_KM = 200

export function useSavedSearches(
  currentCustomerId = DEFAULT_DEMO_CUSTOMER_ID
) {
  const [savedSearches, setSavedSearches] = useState<SavedSearchItem[]>(() => [
    ...INITIAL_MOCK_SAVED_SEARCHES,
  ])
  const [categories] = useState<Category[]>(() => [...INITIAL_MOCK_CATEGORIES])
  const [dataSource] = useState<SavedSearchDataSource>('local')
  const [loading] = useState<boolean>(false)
  const [mutating] = useState<boolean>(false)
  const [lastActionNotice, setLastActionNotice] = useState<string | null>(null)

  const customerSavedSearches = useMemo(
    () =>
      savedSearches.filter(
        (item) =>
          item.customerId === currentCustomerId ||
          item.customerId === DEFAULT_DEMO_CUSTOMER_ID
      ),
    [savedSearches, currentCustomerId]
  )

  const validateSavedSearchInput = useCallback(
    (input: SavedSearchFormInput): SavedSearchFormErrors => {
      const errors: SavedSearchFormErrors = {}
      const trimmedName = input.name.trim().replace(/\s+/g, ' ')
      const trimmedKeyword = input.keyword.trim()
      const trimmedCategoryId = input.categoryId.trim()
      const trimmedLocation = input.location.trim()
      const rawRadius = input.radiusKm.trim()

      if (!trimmedName) {
        errors.name = 'Nama pencarian tersimpan wajib diisi.'
      } else if (trimmedName.length < MIN_NAME_LENGTH) {
        errors.name = `Nama pencarian minimal ${MIN_NAME_LENGTH} karakter.`
      } else if (trimmedName.length > MAX_NAME_LENGTH) {
        errors.name = `Nama pencarian maksimal ${MAX_NAME_LENGTH} karakter.`
      }

      if (rawRadius) {
        const parsedRadius = Number(rawRadius)
        if (
          !Number.isFinite(parsedRadius) ||
          !Number.isInteger(parsedRadius) ||
          parsedRadius < 1 ||
          parsedRadius > MAX_RADIUS_KM
        ) {
          errors.radiusKm = `Radius harus berupa angka bulat 1 hingga ${MAX_RADIUS_KM} km.`
        }
      }

      if (
        !trimmedKeyword &&
        !trimmedCategoryId &&
        !trimmedLocation &&
        !rawRadius
      ) {
        errors.criteria =
          'Isi minimal satu kriteria pencarian (kata kunci, kategori, lokasi, atau radius).'
      }

      return errors
    },
    []
  )

  const createSavedSearch = useCallback(
    async (
      input: SavedSearchFormInput
    ): Promise<SavedSearchMutationResult> => {
      const errors = validateSavedSearchInput(input)
      if (errors.name || errors.criteria || errors.radiusKm) {
        return { ok: false, errors }
      }

      const selectedCategory = categories.find(
        (cat) => cat.id === input.categoryId.trim()
      )
      const radiusValue = input.radiusKm.trim()
        ? Number(input.radiusKm.trim())
        : null
      const now = new Date().toISOString()

      const created: SavedSearchItem = {
        id: `sav-local-${Date.now()}`,
        customerId: currentCustomerId,
        name: input.name.trim().replace(/\s+/g, ' '),
        keyword: input.keyword.trim(),
        categoryId: input.categoryId.trim(),
        categoryName: selectedCategory?.name,
        location: input.location.trim(),
        radiusKm: radiusValue,
        createdAt: now,
        updatedAt: now,
      }

      setSavedSearches((current) => [created, ...current])
      const notice = `Pencarian "${created.name}" berhasil disimpan.`
      setLastActionNotice(notice)

      return { ok: true, savedSearch: created, message: notice }
    },
    [categories, currentCustomerId, validateSavedSearchInput]
  )

  const updateSavedSearch = useCallback(
    async (
      id: string,
      input: SavedSearchFormInput
    ): Promise<SavedSearchMutationResult> => {
      const errors = validateSavedSearchInput(input)
      if (errors.name || errors.criteria || errors.radiusKm) {
        return { ok: false, errors }
      }

      const existing = savedSearches.find((item) => item.id === id)
      if (!existing) {
        return {
          ok: false,
          errors: { general: 'Pencarian tersimpan tidak ditemukan.' },
        }
      }

      if (
        existing.customerId !== currentCustomerId &&
        existing.customerId !== DEFAULT_DEMO_CUSTOMER_ID
      ) {
        return {
          ok: false,
          errors: {
            general:
              'Kamu tidak memiliki izin untuk mengubah pencarian tersimpan milik pengguna lain.',
          },
        }
      }

      const selectedCategory = categories.find(
        (cat) => cat.id === input.categoryId.trim()
      )
      const radiusValue = input.radiusKm.trim()
        ? Number(input.radiusKm.trim())
        : null

      const updated: SavedSearchItem = {
        ...existing,
        name: input.name.trim().replace(/\s+/g, ' '),
        keyword: input.keyword.trim(),
        categoryId: input.categoryId.trim(),
        categoryName: selectedCategory?.name,
        location: input.location.trim(),
        radiusKm: radiusValue,
        updatedAt: new Date().toISOString(),
      }

      setSavedSearches((current) =>
        current.map((item) => (item.id === id ? updated : item))
      )
      const notice = `Pencarian "${updated.name}" berhasil diperbarui.`
      setLastActionNotice(notice)

      return { ok: true, savedSearch: updated, message: notice }
    },
    [categories, currentCustomerId, savedSearches, validateSavedSearchInput]
  )

  const deleteSavedSearch = useCallback(
    async (id: string): Promise<SavedSearchDeleteResult> => {
      const target = savedSearches.find((item) => item.id === id)
      if (!target) {
        return {
          ok: false,
          message: 'Pencarian tersimpan yang akan dihapus tidak ditemukan.',
        }
      }

      if (
        target.customerId !== currentCustomerId &&
        target.customerId !== DEFAULT_DEMO_CUSTOMER_ID
      ) {
        return {
          ok: false,
          message:
            'Kamu tidak memiliki izin untuk menghapus pencarian tersimpan milik pengguna lain.',
        }
      }

      setSavedSearches((current) => current.filter((item) => item.id !== id))
      const notice = `Pencarian "${target.name}" berhasil dihapus.`
      setLastActionNotice(notice)

      return { ok: true, deletedId: id, message: notice }
    },
    [currentCustomerId, savedSearches]
  )

  return {
    savedSearches: customerSavedSearches,
    categories,
    dataSource,
    loading,
    mutating,
    lastActionNotice,
    validateSavedSearchInput,
    createSavedSearch,
    updateSavedSearch,
    deleteSavedSearch,
  }
}

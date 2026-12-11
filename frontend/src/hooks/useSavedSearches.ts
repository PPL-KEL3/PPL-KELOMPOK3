'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { INITIAL_MOCK_CATEGORIES } from '@/data/mock-categories'
import {
  DEFAULT_DEMO_CUSTOMER_ID,
  INITIAL_MOCK_SAVED_SEARCHES,
} from '@/data/mock-saved-searches'
import { ApiError, categoryApi, savedSearchApi } from '@/lib/api'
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
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isSavedSearchFallbackError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true

  return (
    err.status === 0 ||
    err.status === 401 ||
    err.status >= 500 ||
    err.code === 'NETWORK_ERROR' ||
    err.code === 'SAVED_SEARCH_UNAVAILABLE' ||
    err.code === 'SAVED_SEARCH_TABLE_UNAVAILABLE'
  )
}

function mapApiErrorToSavedSearchErrors(err: unknown): SavedSearchFormErrors {
  if (err instanceof ApiError) {
    const errors: SavedSearchFormErrors = {}
    if (err.fields?.name) errors.name = err.fields.name
    if (err.fields?.radiusKm) errors.radiusKm = err.fields.radiusKm
    if (err.fields?.criteria) errors.criteria = err.fields.criteria
    if (!errors.name && !errors.radiusKm && !errors.criteria) {
      errors.general = err.message
    }
    return errors
  }

  return { general: 'Gagal menyimpan kriteria pencarian.' }
}

export function useSavedSearches(
  currentCustomerId = DEFAULT_DEMO_CUSTOMER_ID
) {
  const [savedSearches, setSavedSearches] = useState<SavedSearchItem[]>(() => [
    ...INITIAL_MOCK_SAVED_SEARCHES,
  ])
  const [categories, setCategories] = useState<Category[]>(() => [
    ...INITIAL_MOCK_CATEGORIES,
  ])
  const [dataSource, setDataSource] = useState<SavedSearchDataSource>('local')
  const [loading, setLoading] = useState<boolean>(true)
  const [mutating, setMutating] = useState<boolean>(false)
  const [lastActionNotice, setLastActionNotice] = useState<string | null>(null)

  const loadSavedSearches = useCallback(async () => {
    setLoading(true)
    try {
      const [categoryRes, savedRes] = await Promise.all([
        categoryApi.list().catch(() => null),
        savedSearchApi.list(),
      ])

      if (categoryRes && categoryRes.categories.length > 0) {
        setCategories(categoryRes.categories)
      }

      setSavedSearches(savedRes.savedSearches)
      setDataSource('api')
    } catch {
      setDataSource('local')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSavedSearches()
  }, [loadSavedSearches])

  const customerSavedSearches = useMemo(() => {
    if (dataSource === 'api') return savedSearches

    return savedSearches.filter(
      (item) =>
        item.customerId === currentCustomerId ||
        item.customerId === DEFAULT_DEMO_CUSTOMER_ID
    )
  }, [savedSearches, currentCustomerId, dataSource])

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

      const trimmedCategoryId = input.categoryId.trim()
      const radiusValue = input.radiusKm.trim()
        ? Number(input.radiusKm.trim())
        : null
      const payload = {
        name: input.name.trim().replace(/\s+/g, ' '),
        keyword: input.keyword.trim(),
        categoryId:
          trimmedCategoryId && UUID_PATTERN.test(trimmedCategoryId)
            ? trimmedCategoryId
            : null,
        location: input.location.trim(),
        radiusKm: radiusValue,
      }

      if (dataSource === 'api') {
        setMutating(true)
        try {
          const result = await savedSearchApi.create(payload)
          setSavedSearches((current) => [result.savedSearch, ...current])
          const notice =
            result.message ??
            `Pencarian "${result.savedSearch.name}" berhasil disimpan.`
          setLastActionNotice(notice)
          return { ok: true, savedSearch: result.savedSearch, message: notice }
        } catch (err) {
          if (!isSavedSearchFallbackError(err)) {
            return { ok: false, errors: mapApiErrorToSavedSearchErrors(err) }
          }
          setDataSource('local')
        } finally {
          setMutating(false)
        }
      }

      const selectedCategory = categories.find(
        (cat) => cat.id === trimmedCategoryId
      )
      const now = new Date().toISOString()

      const created: SavedSearchItem = {
        id: `sav-local-${Date.now()}`,
        customerId: currentCustomerId,
        name: payload.name,
        keyword: payload.keyword,
        categoryId: trimmedCategoryId,
        categoryName: selectedCategory?.name,
        location: payload.location,
        radiusKm: radiusValue,
        createdAt: now,
        updatedAt: now,
      }

      setSavedSearches((current) => [created, ...current])
      const notice = `Pencarian "${created.name}" berhasil disimpan.`
      setLastActionNotice(notice)

      return { ok: true, savedSearch: created, message: notice }
    },
    [categories, currentCustomerId, dataSource, validateSavedSearchInput]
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
        dataSource === 'local' &&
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

      const trimmedCategoryId = input.categoryId.trim()
      const radiusValue = input.radiusKm.trim()
        ? Number(input.radiusKm.trim())
        : null
      const payload = {
        name: input.name.trim().replace(/\s+/g, ' '),
        keyword: input.keyword.trim(),
        categoryId:
          trimmedCategoryId && UUID_PATTERN.test(trimmedCategoryId)
            ? trimmedCategoryId
            : null,
        location: input.location.trim(),
        radiusKm: radiusValue,
      }

      if (dataSource === 'api') {
        setMutating(true)
        try {
          const result = await savedSearchApi.update(id, payload)
          setSavedSearches((current) =>
            current.map((item) => (item.id === id ? result.savedSearch : item))
          )
          const notice =
            result.message ??
            `Pencarian "${result.savedSearch.name}" berhasil diperbarui.`
          setLastActionNotice(notice)
          return { ok: true, savedSearch: result.savedSearch, message: notice }
        } catch (err) {
          if (!isSavedSearchFallbackError(err)) {
            return { ok: false, errors: mapApiErrorToSavedSearchErrors(err) }
          }
          setDataSource('local')
        } finally {
          setMutating(false)
        }
      }

      const selectedCategory = categories.find(
        (cat) => cat.id === trimmedCategoryId
      )

      const updated: SavedSearchItem = {
        ...existing,
        name: payload.name,
        keyword: payload.keyword,
        categoryId: trimmedCategoryId,
        categoryName: selectedCategory?.name,
        location: payload.location,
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
    [
      categories,
      currentCustomerId,
      dataSource,
      savedSearches,
      validateSavedSearchInput,
    ]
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
        dataSource === 'local' &&
        target.customerId !== currentCustomerId &&
        target.customerId !== DEFAULT_DEMO_CUSTOMER_ID
      ) {
        return {
          ok: false,
          message:
            'Kamu tidak memiliki izin untuk menghapus pencarian tersimpan milik pengguna lain.',
        }
      }

      if (dataSource === 'api') {
        setMutating(true)
        try {
          const result = await savedSearchApi.remove(id)
          setSavedSearches((current) => current.filter((item) => item.id !== id))
          const notice =
            result.message ?? `Pencarian "${target.name}" berhasil dihapus.`
          setLastActionNotice(notice)
          return { ok: true, deletedId: id, message: notice }
        } catch (err) {
          if (!isSavedSearchFallbackError(err) && err instanceof ApiError) {
            return { ok: false, message: err.message }
          }
          setDataSource('local')
        } finally {
          setMutating(false)
        }
      }

      setSavedSearches((current) => current.filter((item) => item.id !== id))
      const notice = `Pencarian "${target.name}" berhasil dihapus.`
      setLastActionNotice(notice)

      return { ok: true, deletedId: id, message: notice }
    },
    [currentCustomerId, dataSource, savedSearches]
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

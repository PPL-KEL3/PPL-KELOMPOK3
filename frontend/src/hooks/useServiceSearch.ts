'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { INITIAL_MOCK_CATEGORIES } from '@/data/mock-categories'
import { INITIAL_MOCK_SERVICES } from '@/data/mock-services'
import { ApiError, categoryApi, serviceApi } from '@/lib/api'
import type { Category } from '@/types/category'
import type { ServiceItem, ServiceSearchFilters } from '@/types/service'

export const EMPTY_SERVICE_FILTERS: ServiceSearchFilters = {
  q: '',
  categoryId: '',
  location: '',
  radiusKm: '',
}

export type ServiceSearchKey = keyof ServiceSearchFilters

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function filterServicesLocally(
  items: ServiceItem[],
  filters: ServiceSearchFilters
): ServiceItem[] {
  const keyword = filters.q.trim().toLowerCase()
  const normalizedLocation = filters.location.trim().toLowerCase()
  const maxRadius = filters.radiusKm ? Number(filters.radiusKm) : null

  return items.filter((service) => {
    if (!service.isActive) return false

    if (keyword) {
      const areaNames = (service.serviceAreas ?? [])
        .map((area) => area.areaName)
        .join(' ')
      const haystack = [
        service.name,
        service.description,
        service.categoryName,
        service.providerName ?? '',
        service.businessName ?? '',
        service.serviceArea ?? '',
        areaNames,
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(keyword)) return false
    }

    if (filters.categoryId && service.categoryId !== filters.categoryId) {
      return false
    }

    const areas = service.serviceAreas ?? []
    const primaryArea = (service.serviceArea ?? '').toLowerCase()

    if (normalizedLocation) {
      const matchesPrimary = primaryArea.includes(normalizedLocation)
      const matchesArea = areas.some((area) =>
        area.areaName.toLowerCase().includes(normalizedLocation)
      )
      if (!matchesPrimary && !matchesArea) return false
    }

    if (maxRadius !== null && Number.isFinite(maxRadius)) {
      if (areas.length === 0) return false
      const matchingAreas = normalizedLocation
        ? areas.filter((area) =>
            area.areaName.toLowerCase().includes(normalizedLocation)
          )
        : areas
      const candidates = matchingAreas.length > 0 ? matchingAreas : areas
      if (!candidates.some((area) => area.radiusKm <= maxRadius)) return false
    }

    return true
  })
}

export function useServiceSearch() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [filters, setFilters] = useState<ServiceSearchFilters>(() => ({
    q: searchParams.get('q') ?? '',
    categoryId: searchParams.get('categoryId') ?? '',
    location: searchParams.get('location') ?? '',
    radiusKm: searchParams.get('radiusKm') ?? '',
  }))

  const [services, setServices] = useState<ServiceItem[]>(() =>
    filterServicesLocally(INITIAL_MOCK_SERVICES, EMPTY_SERVICE_FILTERS)
  )
  const [totalAvailable, setTotalAvailable] = useState<number>(
    () => INITIAL_MOCK_SERVICES.filter((item) => item.isActive).length
  )
  const [categories, setCategories] = useState<Category[]>(() => [
    ...INITIAL_MOCK_CATEGORIES,
  ])
  const [dataSource, setDataSource] = useState<'api' | 'local'>('local')
  const [loading, setLoading] = useState<boolean>(true)
  const [searching, setSearching] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const initializedRef = useRef(false)

  const syncUrlParams = useCallback(
    (nextFilters: ServiceSearchFilters) => {
      const params = new URLSearchParams()
      if (nextFilters.q.trim()) params.set('q', nextFilters.q.trim())
      if (nextFilters.categoryId) {
        params.set('categoryId', nextFilters.categoryId)
      }
      if (nextFilters.location.trim()) {
        params.set('location', nextFilters.location.trim())
      }
      if (nextFilters.radiusKm) params.set('radiusKm', nextFilters.radiusKm)

      const qs = params.toString()
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [pathname, router]
  )

  const executeSearch = useCallback(
    async (activeFilters: ServiceSearchFilters, isInitial = false) => {
      if (isInitial) {
        setLoading(true)
      } else {
        setSearching(true)
      }
      setError(null)

      if (
        activeFilters.categoryId &&
        !UUID_PATTERN.test(activeFilters.categoryId)
      ) {
        setDataSource('local')
        setServices(filterServicesLocally(INITIAL_MOCK_SERVICES, activeFilters))
        setTotalAvailable(
          INITIAL_MOCK_SERVICES.filter((item) => item.isActive).length
        )
        setLoading(false)
        setSearching(false)
        return
      }

      try {
        const [categoryRes, searchRes, allRes] = await Promise.all([
          isInitial ? categoryApi.list().catch(() => null) : Promise.resolve(null),
          serviceApi.search(activeFilters),
          isInitial ? serviceApi.listPublic().catch(() => null) : Promise.resolve(null),
        ])

        if (categoryRes && categoryRes.categories.length > 0) {
          setCategories(categoryRes.categories)
        }

        setServices(searchRes.services)
        if (allRes) {
          setTotalAvailable(allRes.services.length)
        } else if (
          !activeFilters.q.trim() &&
          !activeFilters.categoryId &&
          !activeFilters.location.trim() &&
          !activeFilters.radiusKm
        ) {
          setTotalAvailable(searchRes.services.length)
        }
        setDataSource('api')
      } catch (err) {
        setDataSource('local')
        setServices(filterServicesLocally(INITIAL_MOCK_SERVICES, activeFilters))
        setTotalAvailable(
          INITIAL_MOCK_SERVICES.filter((item) => item.isActive).length
        )
        if (err instanceof ApiError && err.status === 400) {
          setError(err.message)
        }
      } finally {
        setLoading(false)
        setSearching(false)
      }
    },
    []
  )

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true
      void executeSearch(filters, true)
      return
    }

    const timer = setTimeout(() => {
      void executeSearch(filters, false)
    }, 220)

    return () => clearTimeout(timer)
  }, [filters, executeSearch])

  const updateFilter = useCallback(
    (key: ServiceSearchKey, value: string) => {
      setFilters((prev) => {
        const next = { ...prev, [key]: value }
        syncUrlParams(next)
        return next
      })
    },
    [syncUrlParams]
  )

  const removeFilter = useCallback(
    (key: ServiceSearchKey) => {
      setFilters((prev) => {
        const next = { ...prev, [key]: '' }
        syncUrlParams(next)
        return next
      })
    },
    [syncUrlParams]
  )

  const resetFilters = useCallback(() => {
    setFilters({ ...EMPTY_SERVICE_FILTERS })
    syncUrlParams(EMPTY_SERVICE_FILTERS)
  }, [syncUrlParams])

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        filters.q.trim() ||
          filters.categoryId ||
          filters.location.trim() ||
          filters.radiusKm
      ),
    [filters]
  )

  return {
    filters,
    services,
    totalAvailable,
    categories,
    dataSource,
    loading,
    searching,
    error,
    hasActiveFilters,
    updateFilter,
    removeFilter,
    resetFilters,
  }
}

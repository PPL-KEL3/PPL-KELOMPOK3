'use client'

import { useCallback, useEffect, useState } from 'react'
import { ApiError, serviceApi } from '@/lib/api'
// TODO(TPR-50): hapus mock sementara ini dan sambungkan ke addOnApi saat endpoint CRUD siap.
import { mockAddOnStore } from '@/lib/addon-mock'
import {
  hasAddOnErrors,
  normalizeAddOnName,
  parseAddOnPrice,
  sortAddOns,
  validateAddOnInput,
} from '@/lib/addon-utils'
import type {
  AddOnFormErrors,
  AddOnFormInput,
  AddOnItem,
} from '@/types/addon'
import type { ServiceItem } from '@/types/service'

export type AddOnMutationResult =
  | { ok: true; addOn: AddOnItem; message: string }
  | { ok: false; errors: AddOnFormErrors }

export type AddOnActionResult =
  | { ok: true; addOn: AddOnItem; message: string }
  | { ok: false; message: string }

interface AddOnsState {
  serviceId: string | null
  addOns: AddOnItem[]
  error: string | null
}

const LOAD_ERROR = 'Gagal memuat layanan tambahan.'
const SAVE_ERROR = 'Gagal menyimpan layanan tambahan. Coba lagi.'

function toLoadMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError && err.status !== 0 && err.message
    ? err.message
    : fallback
}

function toFormErrors(err: unknown): AddOnFormErrors {
  if (!(err instanceof ApiError)) return { general: SAVE_ERROR }

  const errors: AddOnFormErrors = {}
  if (err.fields?.name) errors.name = err.fields.name
  if (err.fields?.description) errors.description = err.fields.description
  if (err.fields?.price) errors.price = err.fields.price
  if (err.code === 'DUPLICATE_ADDON_NAME' && !errors.name) {
    errors.name = 'Nama layanan tambahan sudah dipakai di jasa ini.'
  }
  if (!hasAddOnErrors(errors)) errors.general = err.message || SAVE_ERROR
  return errors
}

export function useAddOns(serviceId: string | null) {
  const [services, setServices] = useState<ServiceItem[]>([])
  const [servicesLoading, setServicesLoading] = useState(true)
  const [servicesError, setServicesError] = useState<string | null>(null)
  const [servicesTick, setServicesTick] = useState(0)

  const [state, setState] = useState<AddOnsState>({
    serviceId: null,
    addOns: [],
    error: null,
  })
  const [addOnsTick, setAddOnsTick] = useState(0)
  const [mutating, setMutating] = useState(false)

  useEffect(() => {
    let cancelled = false
    setServicesLoading(true)
    setServicesError(null)

    serviceApi
      .listMine()
      .then((result) => {
        if (cancelled) return
        setServices(result.services)
      })
      .catch((err) => {
        if (cancelled) return
        setServices([])
        setServicesError(toLoadMessage(err, 'Gagal memuat daftar jasa.'))
      })
      .finally(() => {
        if (!cancelled) setServicesLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [servicesTick])

  useEffect(() => {
    if (!serviceId) return
    let cancelled = false

    // TODO(TPR-50): ganti mockAddOnStore.listMine dengan addOnApi.listMine saat endpoint CRUD siap.
    mockAddOnStore
      .listMine(serviceId)
      .then((result) => {
        if (cancelled) return
        setState({
          serviceId,
          addOns: sortAddOns(result.addOns),
          error: null,
        })
      })
      .catch((err) => {
        if (cancelled) return
        setState({
          serviceId,
          addOns: [],
          error: toLoadMessage(err, LOAD_ERROR),
        })
      })

    return () => {
      cancelled = true
    }
  }, [serviceId, addOnsTick])

  const addOnsReady = serviceId !== null && state.serviceId === serviceId
  const addOnsLoading = serviceId !== null && !addOnsReady
  const addOns = addOnsReady ? state.addOns : []
  const addOnsError = addOnsReady ? state.error : null

  const reloadServices = useCallback(() => {
    setServicesTick((tick) => tick + 1)
  }, [])

  const reloadAddOns = useCallback(() => {
    setState((current) => ({ ...current, serviceId: null }))
    setAddOnsTick((tick) => tick + 1)
  }, [])

  const replaceInState = useCallback((item: AddOnItem) => {
    setState((current) => ({
      ...current,
      addOns: sortAddOns(
        current.addOns.map((existing) =>
          existing.id === item.id ? item : existing
        )
      ),
    }))
  }, [])

  const createAddOn = useCallback(
    async (input: AddOnFormInput): Promise<AddOnMutationResult> => {
      if (!serviceId) {
        return { ok: false, errors: { general: 'Pilih jasa terlebih dahulu.' } }
      }

      const errors = validateAddOnInput(input, addOns)
      if (hasAddOnErrors(errors)) return { ok: false, errors }

      setMutating(true)
      try {
        // TODO(TPR-50): ganti mockAddOnStore.create dengan addOnApi.create saat endpoint CRUD siap.
        const result = await mockAddOnStore.create({
          serviceId,
          name: normalizeAddOnName(input.name),
          description: input.description.trim() || null,
          price: parseAddOnPrice(input.price)!,
          isActive: input.isActive,
        })
        setState((current) => ({
          ...current,
          addOns: sortAddOns([...current.addOns, result.addOn]),
        }))
        return {
          ok: true,
          addOn: result.addOn,
          message: `Layanan tambahan "${result.addOn.name}" ditambahkan.`,
        }
      } catch (err) {
        return { ok: false, errors: toFormErrors(err) }
      } finally {
        setMutating(false)
      }
    },
    [addOns, serviceId]
  )

  const updateAddOn = useCallback(
    async (
      id: string,
      input: AddOnFormInput
    ): Promise<AddOnMutationResult> => {
      const errors = validateAddOnInput(input, addOns, id)
      if (hasAddOnErrors(errors)) return { ok: false, errors }

      setMutating(true)
      try {
        // TODO(TPR-50): ganti mockAddOnStore.update dengan addOnApi.update saat endpoint CRUD siap.
        const result = await mockAddOnStore.update(id, {
          name: normalizeAddOnName(input.name),
          description: input.description.trim() || null,
          price: parseAddOnPrice(input.price)!,
          isActive: input.isActive,
        })
        replaceInState(result.addOn)
        return {
          ok: true,
          addOn: result.addOn,
          message: 'Perubahan layanan tambahan disimpan.',
        }
      } catch (err) {
        return { ok: false, errors: toFormErrors(err) }
      } finally {
        setMutating(false)
      }
    },
    [addOns, replaceInState]
  )

  const toggleAddOn = useCallback(
    async (item: AddOnItem): Promise<AddOnActionResult> => {
      setMutating(true)
      try {
        // TODO(TPR-50): ganti mockAddOnStore.update dengan addOnApi.update saat endpoint CRUD siap.
        const result = await mockAddOnStore.update(item.id, {
          isActive: !item.isActive,
        })
        replaceInState(result.addOn)
        return {
          ok: true,
          addOn: result.addOn,
          message: result.addOn.isActive
            ? `Layanan tambahan "${result.addOn.name}" diaktifkan lagi.`
            : `Layanan tambahan "${result.addOn.name}" dinonaktifkan.`,
        }
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof ApiError && err.status !== 0 && err.message
              ? err.message
              : SAVE_ERROR,
        }
      } finally {
        setMutating(false)
      }
    },
    [replaceInState]
  )

  const deleteAddOn = useCallback(
    async (item: AddOnItem): Promise<AddOnActionResult> => {
      setMutating(true)
      try {
        // TODO(TPR-50): ganti mockAddOnStore.remove dengan addOnApi.remove saat endpoint CRUD siap.
        await mockAddOnStore.remove(item.id)
        setState((current) => ({
          ...current,
          addOns: current.addOns.filter((existing) => existing.id !== item.id),
        }))
        return {
          ok: true,
          addOn: item,
          message: `Layanan tambahan "${item.name}" dihapus.`,
        }
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof ApiError && err.status !== 0 && err.message
              ? err.message
              : 'Gagal menghapus layanan tambahan. Periksa koneksi lalu coba lagi.',
        }
      } finally {
        setMutating(false)
      }
    },
    []
  )

  return {
    services,
    servicesLoading,
    servicesError,
    reloadServices,
    addOns,
    addOnsLoading,
    addOnsError,
    reloadAddOns,
    mutating,
    createAddOn,
    updateAddOn,
    toggleAddOn,
    deleteAddOn,
  }
}

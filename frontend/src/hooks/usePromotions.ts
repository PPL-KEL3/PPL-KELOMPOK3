'use client'

import { useEffect, useState } from 'react'
import { ApiError, promotionApi } from '@/lib/api'
import type { PromotionItem } from '@/types/promotion'

type PromotionListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: PromotionItem[] }

export function usePromotions(serviceId: string) {
  const [state, setState] = useState<PromotionListState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    promotionApi.listMine(serviceId).then(
      ({ promotions }) => {
        if (current) setState({ status: 'ready', items: promotions })
      },
      (error: unknown) => {
        if (!current) return
        setState({
          status: 'error',
          message: error instanceof ApiError && error.code !== 'REQUEST_FAILED'
            ? error.message
            : 'Daftar promosi belum bisa dimuat. Silakan coba lagi.',
        })
      }
    )
    return () => { current = false }
  }, [serviceId, attempt])

  function reload() {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  function save(item: PromotionItem) {
    if (item.serviceId !== serviceId) return
    setState((previous) => previous.status === 'ready'
      ? { status: 'ready', items: [...previous.items.filter(({ id }) => id !== item.id), item] }
      : previous)
  }

  function remove(id: string) {
    setState((previous) => previous.status === 'ready'
      ? { status: 'ready', items: previous.items.filter((item) => item.id !== id) }
      : previous)
  }

  return { state, reload, save, remove }
}

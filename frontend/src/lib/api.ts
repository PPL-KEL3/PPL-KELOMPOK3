
/* =====================================================
   PBI-23: TRANSACTION & PAYMENT HISTORY MANAGEMENT
   ===================================================== */

export interface TransactionHistoryFilters {
  status?: 'all' | 'paid' | 'unpaid'
  startDate?: string
  endDate?: string
  limit?: number
}

function buildTransactionQuery(
  filters: TransactionHistoryFilters = {},
): string {
  const params = new URLSearchParams()

  if (filters.status) params.set('status', filters.status)
  if (filters.startDate) params.set('startDate', filters.startDate)
  if (filters.endDate) params.set('endDate', filters.endDate)
  if (filters.limit) params.set('limit', String(filters.limit))

  const query = params.toString()
  return query ? `?${query}` : ''
}

/**
 * Riwayat transaksi customer dan provider.
 */
export const transactionApi = {
  customerHistory(filters?: TransactionHistoryFilters) {
    return request<{
      transactions: AdminPaymentData[]
      total: number
    }>(
      `/payments/history/customer${buildTransactionQuery(filters)}`
    )
  },

  providerHistory(filters?: TransactionHistoryFilters) {
    return request<{
      transactions: AdminPaymentData[]
      total: number
    }>(
      `/payments/history/provider${buildTransactionQuery(filters)}`
    )
  },
}

/* =====================================================
   PBI-24: PROVIDER EARNINGS MANAGEMENT
   ===================================================== */

export interface ProviderEarningsSummary {
  providerId: string
  totalEarnings: number
  totalTransactions: number
  periodStart: string | null
  periodEnd: string | null
}

export interface ProviderEarningsFilters {
  startDate?: string
  endDate?: string
  limit?: number
}

/**
 * API ringkasan pendapatan provider.
 * Hanya transaksi dengan status PAID yang dihitung.
 */
export const providerEarningsApi = {
  summary(filters?: ProviderEarningsFilters) {
    const params = new URLSearchParams()

    if (filters?.startDate) {
      params.set('startDate', filters.startDate)
    }

    if (filters?.endDate) {
      params.set('endDate', filters.endDate)
    }

    const query = params.toString()

    return request<{
      earnings: ProviderEarningsSummary
    }>(
      `/providers/me/earnings${query ? `?${query}` : ''}`
    )
  },

  /**
   * Daftar transaksi yang menghasilkan pendapatan.
   */
  history(filters?: ProviderEarningsFilters) {
    return request<{
      earnings: AdminPaymentData[]
      total: number
    }>(
      `/providers/me/earnings/history${buildTransactionQuery(filters)}`
    )
  },
}
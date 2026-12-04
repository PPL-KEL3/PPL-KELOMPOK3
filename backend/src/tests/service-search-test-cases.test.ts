import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

export interface ServiceSearchTestCaseSpec {
  id: string
  acceptanceCriteria: 'AC-01' | 'AC-02' | 'AC-03' | 'AC-04' | 'AC-05'
  type: 'positive' | 'negative'
  title: string
  endpoint: string
  expectedStatus: number
  expectedCode?: string
}

export const TPR_139_SERVICE_SEARCH_TEST_CASES: readonly ServiceSearchTestCaseSpec[] =
  [
    {
      id: 'TC-SRC-01',
      acceptanceCriteria: 'AC-01',
      type: 'positive',
      title: 'Mencari jasa berdasarkan kata kunci nama layanan (q=AC)',
      endpoint: 'GET /api/services/search?q=AC',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-02',
      acceptanceCriteria: 'AC-01',
      type: 'positive',
      title: 'Mencari jasa berdasarkan kata kunci nama usaha atau deskripsi secara case-insensitive',
      endpoint: 'GET /api/services/search?q=teknik+dingin',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-03',
      acceptanceCriteria: 'AC-01',
      type: 'positive',
      title: 'Mengambil seluruh layanan publik aktif saat kata kunci kosong',
      endpoint: 'GET /api/services/search',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-04',
      acceptanceCriteria: 'AC-02',
      type: 'positive',
      title: 'Memfilter layanan berdasarkan kategori (categoryId)',
      endpoint: 'GET /api/services/search?categoryId=:categoryId',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-05',
      acceptanceCriteria: 'AC-02',
      type: 'positive',
      title: 'Memfilter layanan berdasarkan lokasi/kecamatan penyedia (location)',
      endpoint: 'GET /api/services/search?location=Coblong',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-06',
      acceptanceCriteria: 'AC-02',
      type: 'positive',
      title: 'Memfilter layanan berdasarkan radius jangkauan maksimal (radiusKm)',
      endpoint: 'GET /api/services/search?radiusKm=5',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-07',
      acceptanceCriteria: 'AC-02',
      type: 'positive',
      title: 'Memfilter layanan dengan kombinasi kategori, lokasi, dan radius',
      endpoint: 'GET /api/services/search?categoryId=:id&location=Sukajadi&radiusKm=10',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-08',
      acceptanceCriteria: 'AC-03',
      type: 'positive',
      title: 'Mengembalikan hasil kosong (total = 0) saat kata kunci tidak cocok',
      endpoint: 'GET /api/services/search?q=jasa-tidak-ada-xyz',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-09',
      acceptanceCriteria: 'AC-03',
      type: 'positive',
      title: 'Mengembalikan hasil kosong saat kombinasi lokasi dan radius tidak terpenuhi',
      endpoint: 'GET /api/services/search?location=Coblong&radiusKm=5',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-10',
      acceptanceCriteria: 'AC-03',
      type: 'negative',
      title: 'Menolak format categoryId yang bukan UUID valid',
      endpoint: 'GET /api/services/search?categoryId=bukan-uuid',
      expectedStatus: 400,
      expectedCode: 'INVALID_CATEGORY_ID',
    },
    {
      id: 'TC-SRC-11',
      acceptanceCriteria: 'AC-03',
      type: 'negative',
      title: 'Menolak parameter radiusKm di luar rentang 1-200 km atau non-numerik',
      endpoint: 'GET /api/services/search?radiusKm=0',
      expectedStatus: 400,
      expectedCode: 'INVALID_RADIUS',
    },
    {
      id: 'TC-SRC-12',
      acceptanceCriteria: 'AC-04',
      type: 'positive',
      title: 'Mengubah kata kunci sambil mempertahankan filter kategori dan lokasi aktif',
      endpoint: 'GET /api/services/search?categoryId=:id&location=Coblong',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-13',
      acceptanceCriteria: 'AC-04',
      type: 'positive',
      title: 'Memperluas radius saat filter lokasi tetap aktif tanpa mengulang dari awal',
      endpoint: 'GET /api/services/search?location=Coblong&radiusKm=15',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-14',
      acceptanceCriteria: 'AC-05',
      type: 'positive',
      title: 'Menghapus satu filter tertentu sambil menjaga kriteria lain tetap aktif',
      endpoint: 'GET /api/services/search?q=AC',
      expectedStatus: 200,
    },
    {
      id: 'TC-SRC-15',
      acceptanceCriteria: 'AC-05',
      type: 'positive',
      title: 'Mereset seluruh kriteria pencarian kembali ke daftar lengkap layanan',
      endpoint: 'GET /api/services/search',
      expectedStatus: 200,
    },
  ]

describe('TPR-3 / TPR-139: Penyusunan Test Case Pencarian & Filter Jasa Berdasarkan Lokasi', () => {
  it('Memiliki 15 skenario test case terstruktur (TC-SRC-01 s.d. TC-SRC-15) dengan ID unik', () => {
    assert.equal(TPR_139_SERVICE_SEARCH_TEST_CASES.length, 15)

    const ids = TPR_139_SERVICE_SEARCH_TEST_CASES.map((tc) => tc.id)
    const uniqueIds = new Set(ids)
    assert.equal(uniqueIds.size, 15)
    assert.equal(ids[0], 'TC-SRC-01')
    assert.equal(ids[14], 'TC-SRC-15')
  })

  it('Mencakup seluruh 5 Acceptance Criteria TPR-3 (AC-01 s.d. AC-05)', () => {
    const coveredCriteria = new Set(
      TPR_139_SERVICE_SEARCH_TEST_CASES.map((tc) => tc.acceptanceCriteria)
    )

    assert.deepEqual(
      Array.from(coveredCriteria).sort(),
      ['AC-01', 'AC-02', 'AC-03', 'AC-04', 'AC-05']
    )
  })

  it('Mencakup kombinasi skenario positif (pencarian, filter lokasi/radius, reset) dan negatif (validasi query)', () => {
    const positiveCases = TPR_139_SERVICE_SEARCH_TEST_CASES.filter(
      (tc) => tc.type === 'positive'
    )
    const negativeCases = TPR_139_SERVICE_SEARCH_TEST_CASES.filter(
      (tc) => tc.type === 'negative'
    )

    assert.equal(positiveCases.length, 13)
    assert.equal(negativeCases.length, 2)
  })
})

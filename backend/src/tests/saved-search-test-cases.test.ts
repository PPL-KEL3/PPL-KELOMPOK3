import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normalizeSavedSearchName } from '../services/saved-search.service'

export interface SavedSearchTestCaseSpec {
  id: string
  acceptanceCriteria: 'AC-01' | 'AC-02' | 'AC-03' | 'AC-04' | 'AC-05'
  type: 'positive' | 'negative'
  title: string
  endpoint: string
  expectedStatus: number
  expectedCode?: string
}

export const TPR_140_SAVED_SEARCH_TEST_CASES: readonly SavedSearchTestCaseSpec[] =
  [
    {
      id: 'TC-SAV-01',
      acceptanceCriteria: 'AC-01',
      type: 'positive',
      title: 'Menyimpan pencarian baru dengan nama dan kriteria lengkap',
      endpoint: 'POST /api/saved-searches',
      expectedStatus: 201,
    },
    {
      id: 'TC-SAV-02',
      acceptanceCriteria: 'AC-01',
      type: 'negative',
      title: 'Menolak penyimpanan pencarian dengan nama kosong atau terlalu pendek',
      endpoint: 'POST /api/saved-searches',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
    },
    {
      id: 'TC-SAV-03',
      acceptanceCriteria: 'AC-01',
      type: 'negative',
      title: 'Menolak penyimpanan pencarian jika seluruh kriteria kosong',
      endpoint: 'POST /api/saved-searches',
      expectedStatus: 400,
      expectedCode: 'VALIDATION_ERROR',
    },
    {
      id: 'TC-SAV-04',
      acceptanceCriteria: 'AC-01',
      type: 'negative',
      title: 'Menolak radius tidak valid atau referensi kategori tidak terdaftar',
      endpoint: 'POST /api/saved-searches',
      expectedStatus: 400,
      expectedCode: 'INVALID_CATEGORY_REFERENCE',
    },
    {
      id: 'TC-SAV-05',
      acceptanceCriteria: 'AC-02',
      type: 'positive',
      title: 'Pelanggan melihat daftar pencarian tersimpan miliknya sendiri',
      endpoint: 'GET /api/saved-searches',
      expectedStatus: 200,
    },
    {
      id: 'TC-SAV-06',
      acceptanceCriteria: 'AC-02',
      type: 'positive',
      title: 'Menampilkan daftar kosong saat pelanggan belum menyimpan pencarian',
      endpoint: 'GET /api/saved-searches',
      expectedStatus: 200,
    },
    {
      id: 'TC-SAV-07',
      acceptanceCriteria: 'AC-03',
      type: 'positive',
      title: 'Pelanggan mengubah nama dan kriteria pencarian tersimpan miliknya',
      endpoint: 'PATCH /api/saved-searches/:id',
      expectedStatus: 200,
    },
    {
      id: 'TC-SAV-08',
      acceptanceCriteria: 'AC-03',
      type: 'negative',
      title: 'Menolak pembaruan jika ID tidak terdaftar atau seluruh kriteria dikosongkan',
      endpoint: 'PATCH /api/saved-searches/:id',
      expectedStatus: 404,
      expectedCode: 'SAVED_SEARCH_NOT_FOUND',
    },
    {
      id: 'TC-SAV-09',
      acceptanceCriteria: 'AC-04',
      type: 'positive',
      title: 'Pelanggan menghapus pencarian tersimpan miliknya sendiri',
      endpoint: 'DELETE /api/saved-searches/:id',
      expectedStatus: 200,
    },
    {
      id: 'TC-SAV-10',
      acceptanceCriteria: 'AC-04',
      type: 'negative',
      title: 'Menolak penghapusan jika ID pencarian tersimpan tidak terdaftar',
      endpoint: 'DELETE /api/saved-searches/:id',
      expectedStatus: 404,
      expectedCode: 'SAVED_SEARCH_NOT_FOUND',
    },
    {
      id: 'TC-SAV-11',
      acceptanceCriteria: 'AC-05',
      type: 'negative',
      title: 'Mencegah Pelanggan B membaca detail saved search milik Pelanggan A',
      endpoint: 'GET /api/saved-searches/:id',
      expectedStatus: 403,
      expectedCode: 'SAVED_SEARCH_OWNERSHIP_FORBIDDEN',
    },
    {
      id: 'TC-SAV-12',
      acceptanceCriteria: 'AC-05',
      type: 'negative',
      title: 'Mencegah Pelanggan B mengubah saved search milik Pelanggan A',
      endpoint: 'PATCH /api/saved-searches/:id',
      expectedStatus: 403,
      expectedCode: 'SAVED_SEARCH_OWNERSHIP_FORBIDDEN',
    },
    {
      id: 'TC-SAV-13',
      acceptanceCriteria: 'AC-05',
      type: 'negative',
      title: 'Mencegah Pelanggan B menghapus saved search milik Pelanggan A',
      endpoint: 'DELETE /api/saved-searches/:id',
      expectedStatus: 403,
      expectedCode: 'SAVED_SEARCH_OWNERSHIP_FORBIDDEN',
    },
    {
      id: 'TC-SAV-14',
      acceptanceCriteria: 'AC-05',
      type: 'negative',
      title: 'Menolak akses tanpa sesi login (401 NO_SESSION)',
      endpoint: 'GET /api/saved-searches',
      expectedStatus: 401,
      expectedCode: 'NO_SESSION',
    },
    {
      id: 'TC-SAV-15',
      acceptanceCriteria: 'AC-05',
      type: 'negative',
      title: 'Menolak akses oleh pengguna ber-role non-customer (403 FORBIDDEN)',
      endpoint: 'POST /api/saved-searches',
      expectedStatus: 403,
      expectedCode: 'FORBIDDEN',
    },
  ]

describe('TPR-4 / TPR-140: Penyusunan Test Case Pengelolaan Pencarian Tersimpan', () => {
  it('Memiliki 15 skenario test case terstruktur (TC-SAV-01 s.d. TC-SAV-15) dengan ID unik', () => {
    assert.equal(TPR_140_SAVED_SEARCH_TEST_CASES.length, 15)

    const ids = TPR_140_SAVED_SEARCH_TEST_CASES.map((tc) => tc.id)
    const uniqueIds = new Set(ids)
    assert.equal(uniqueIds.size, 15)
    assert.equal(ids[0], 'TC-SAV-01')
    assert.equal(ids[14], 'TC-SAV-15')
  })

  it('Mencakup seluruh 5 Acceptance Criteria TPR-4 (AC-01 s.d. AC-05)', () => {
    const coveredCriteria = new Set(
      TPR_140_SAVED_SEARCH_TEST_CASES.map((tc) => tc.acceptanceCriteria)
    )

    assert.deepEqual(
      Array.from(coveredCriteria).sort(),
      ['AC-01', 'AC-02', 'AC-03', 'AC-04', 'AC-05']
    )
  })

  it('Mencakup kombinasi skenario positif (5 CRUD utama) dan negatif (10 validasi, role, dan kepemilikan)', () => {
    const positiveCases = TPR_140_SAVED_SEARCH_TEST_CASES.filter(
      (tc) => tc.type === 'positive'
    )
    const negativeCases = TPR_140_SAVED_SEARCH_TEST_CASES.filter(
      (tc) => tc.type === 'negative'
    )

    assert.equal(positiveCases.length, 5)
    assert.equal(negativeCases.length, 10)
  })

  it('Memverifikasi normalisasi nama pencarian tersimpan pada data uji', () => {
    assert.equal(
      normalizeSavedSearchName('  Servis   AC   Sukajadi '),
      'Servis AC Sukajadi'
    )
  })
})

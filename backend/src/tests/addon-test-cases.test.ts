import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it } from 'node:test'

// Spesifikasi test case TPR-7 (TPR-141). Sumber: docs/test-cases/TPR-7-service-addon-management.md
export type AddOnTestMethod = 'automated' | 'manual-sql' | 'ui'

export interface AddOnTestCaseSpec {
  id: string
  acceptanceCriteria:
    | 'AC-01'
    | 'AC-02'
    | 'AC-03'
    | 'AC-04'
    | 'AC-05'
    | 'AC-06'
    | 'AC-07'
    | 'AC-08'
    | 'AC-09'
  type: 'positive' | 'negative'
  method: AddOnTestMethod
  title: string
  endpoint: string
  expectedStatus: number
  expectedCode?: string
}

/** Kode error yang dipakai PRD TPR-7 dan backend layanan tambahan (add-on). */
export const ADDON_ERROR_CODES = [
  'VALIDATION_ERROR',
  'INVALID_SERVICE_ID',
  'INVALID_ADDON_ID',
  'NO_SESSION',
  'FORBIDDEN',
  'SERVICE_NOT_FOUND',
  'ADDON_NOT_FOUND',
  'ADDON_OWNERSHIP_FORBIDDEN',
  'DUPLICATE_ADDON_NAME',
  'SERVICE_HAS_ADDONS',
] as const

const LIST_PUBLIC = 'GET /api/services/:serviceId/add-ons'
const LIST_MINE = 'GET /api/add-ons/mine?serviceId=:serviceId'
const CREATE = 'POST /api/add-ons'
const UPDATE = 'PATCH /api/add-ons/:id'
const REMOVE = 'DELETE /api/add-ons/:id'
const REMOVE_SERVICE = 'DELETE /api/services/:id'

export const TPR_141_ADDON_TEST_CASES: readonly AddOnTestCaseSpec[] = [
  { id: 'TC-ADD-01', acceptanceCriteria: 'AC-01', type: 'positive', method: 'automated', title: 'Penyedia menambah add-on aktif ke jasa miliknya (EP)', endpoint: CREATE, expectedStatus: 201 },
  { id: 'TC-ADD-02', acceptanceCriteria: 'AC-01', type: 'positive', method: 'automated', title: 'Penyedia menambah add-on nonaktif dengan deskripsi kosong (EP)', endpoint: CREATE, expectedStatus: 201 },
  { id: 'TC-ADD-03', acceptanceCriteria: 'AC-01', type: 'positive', method: 'automated', title: 'Penyedia melihat semua add-on jasanya (aktif + nonaktif, tanpa batas jumlah) urut termurah', endpoint: LIST_MINE, expectedStatus: 200 },
  { id: 'TC-ADD-04', acceptanceCriteria: 'AC-02', type: 'positive', method: 'automated', title: 'Pengunjung tanpa login melihat add-on aktif suatu jasa urut harga termurah', endpoint: LIST_PUBLIC, expectedStatus: 200 },
  { id: 'TC-ADD-05', acceptanceCriteria: 'AC-02', type: 'positive', method: 'automated', title: 'Jasa aktif tanpa add-on aktif mengembalikan daftar kosong', endpoint: LIST_PUBLIC, expectedStatus: 200 },
  { id: 'TC-ADD-06', acceptanceCriteria: 'AC-02', type: 'negative', method: 'automated', title: 'Jasa nonaktif atau tidak terdaftar ditolak di endpoint publik', endpoint: LIST_PUBLIC, expectedStatus: 404, expectedCode: 'SERVICE_NOT_FOUND' },
  { id: 'TC-ADD-07', acceptanceCriteria: 'AC-02', type: 'negative', method: 'automated', title: 'Menolak ID jasa bukan UUID pada endpoint publik', endpoint: LIST_PUBLIC, expectedStatus: 400, expectedCode: 'INVALID_SERVICE_ID' },
  { id: 'TC-ADD-08', acceptanceCriteria: 'AC-03', type: 'positive', method: 'automated', title: 'Penyedia mengubah nama, deskripsi, dan harga add-on miliknya', endpoint: UPDATE, expectedStatus: 200 },
  { id: 'TC-ADD-09', acceptanceCriteria: 'AC-03', type: 'negative', method: 'automated', title: 'Menolak update add-on tidak terdaftar, ID bukan UUID, atau body kosong', endpoint: UPDATE, expectedStatus: 404, expectedCode: 'ADDON_NOT_FOUND' },
  { id: 'TC-ADD-10', acceptanceCriteria: 'AC-03', type: 'negative', method: 'automated', title: 'Menolak upaya memindahkan serviceId saat mengubah add-on', endpoint: UPDATE, expectedStatus: 400, expectedCode: 'VALIDATION_ERROR' },
  { id: 'TC-ADD-11', acceptanceCriteria: 'AC-03', type: 'positive', method: 'ui', title: 'Modal Edit terisi data lama, Jasa terkunci, dan konfirmasi Buang perubahan saat dirty', endpoint: 'UI /provider/dashboard/add-ons', expectedStatus: 200 },
  { id: 'TC-ADD-12', acceptanceCriteria: 'AC-04', type: 'positive', method: 'automated', title: 'Penyedia menonaktifkan add-on tanpa dialog; add-on hilang dari publik', endpoint: UPDATE, expectedStatus: 200 },
  { id: 'TC-ADD-13', acceptanceCriteria: 'AC-04', type: 'positive', method: 'automated', title: 'Penyedia mengaktifkan kembali add-on nonaktif', endpoint: UPDATE, expectedStatus: 200 },
  { id: 'TC-ADD-14', acceptanceCriteria: 'AC-05', type: 'positive', method: 'automated', title: 'Penyedia menghapus add-on (soft delete) lewat dialog konfirmasi', endpoint: REMOVE, expectedStatus: 200 },
  { id: 'TC-ADD-15', acceptanceCriteria: 'AC-05', type: 'positive', method: 'automated', title: 'Nama add-on yang sudah di-soft-delete dapat dipakai kembali di jasa yang sama', endpoint: CREATE, expectedStatus: 201 },
  { id: 'TC-ADD-16', acceptanceCriteria: 'AC-05', type: 'negative', method: 'automated', title: 'Menolak penghapusan add-on yang sudah di-soft-delete atau tidak terdaftar', endpoint: REMOVE, expectedStatus: 404, expectedCode: 'ADDON_NOT_FOUND' },
  { id: 'TC-ADD-17', acceptanceCriteria: 'AC-05', type: 'negative', method: 'automated', title: 'Menolak hapus permanen jasa yang masih punya add-on (SERVICE_HAS_ADDONS)', endpoint: REMOVE_SERVICE, expectedStatus: 409, expectedCode: 'SERVICE_HAS_ADDONS' },
  { id: 'TC-ADD-18', acceptanceCriteria: 'AC-06', type: 'negative', method: 'automated', title: 'Menolak serviceId kosong atau bukan UUID', endpoint: CREATE, expectedStatus: 400, expectedCode: 'VALIDATION_ERROR' },
  { id: 'TC-ADD-19', acceptanceCriteria: 'AC-06', type: 'negative', method: 'automated', title: 'Validasi panjang nama add-on (BVA 2 nilai teks: 2, 3, 100, 101 & kosong)', endpoint: CREATE, expectedStatus: 400, expectedCode: 'VALIDATION_ERROR' },
  { id: 'TC-ADD-20', acceptanceCriteria: 'AC-06', type: 'negative', method: 'automated', title: 'Validasi nominal harga add-on (BVA 3 nilai: Rp 1.000 - Rp 100.000.000, tolak Rp 0 & non-bulat)', endpoint: CREATE, expectedStatus: 400, expectedCode: 'VALIDATION_ERROR' },
  { id: 'TC-ADD-21', acceptanceCriteria: 'AC-06', type: 'negative', method: 'automated', title: 'Validasi deskripsi add-on (maks 500 karakter & tipe string)', endpoint: CREATE, expectedStatus: 400, expectedCode: 'VALIDATION_ERROR' },
  { id: 'TC-ADD-22', acceptanceCriteria: 'AC-06', type: 'negative', method: 'automated', title: 'Menolak nama add-on duplikat (case-insensitive) dalam satu jasa', endpoint: CREATE, expectedStatus: 409, expectedCode: 'DUPLICATE_ADDON_NAME' },
  { id: 'TC-ADD-23', acceptanceCriteria: 'AC-07', type: 'negative', method: 'automated', title: 'Menolak akses privat & mutasi add-on tanpa sesi (401) atau oleh customer (403)', endpoint: CREATE, expectedStatus: 403, expectedCode: 'FORBIDDEN' },
  { id: 'TC-ADD-24', acceptanceCriteria: 'AC-07', type: 'negative', method: 'automated', title: 'Mencegah Penyedia B melihat daftar mine atau menambah add-on ke jasa milik Penyedia A', endpoint: CREATE, expectedStatus: 403, expectedCode: 'ADDON_OWNERSHIP_FORBIDDEN' },
  { id: 'TC-ADD-25', acceptanceCriteria: 'AC-07', type: 'negative', method: 'automated', title: 'Mencegah Penyedia B mengubah, menonaktifkan, atau menghapus add-on milik Penyedia A', endpoint: UPDATE, expectedStatus: 403, expectedCode: 'ADDON_OWNERSHIP_FORBIDDEN' },
  { id: 'TC-ADD-26', acceptanceCriteria: 'AC-07', type: 'negative', method: 'manual-sql', title: 'Dry-run RLS per peran pada public.service_add_ons', endpoint: 'SQL public.service_add_ons', expectedStatus: 403 },
  { id: 'TC-ADD-27', acceptanceCriteria: 'AC-08', type: 'positive', method: 'ui', title: 'Toolbar Variasi A (filter, search + clear, reset ganti jasa), tabel desktop & kartu mobile', endpoint: 'UI /provider/dashboard/add-ons', expectedStatus: 200 },
  { id: 'TC-ADD-28', acceptanceCriteria: 'AC-09', type: 'positive', method: 'ui', title: 'Menu Layanan Tambahan tampil setelah Paket & Harga dan aktif di rute add-on', endpoint: 'UI /provider/dashboard/add-ons', expectedStatus: 200 },
]

const TOTAL = 28
const DOC_PATH = resolve(
  __dirname,
  '../../../docs/test-cases/TPR-7-service-addon-management.md'
)

describe('TPR-7 / TPR-141: Penyusunan Test Case Pengelolaan Layanan Tambahan (Add-on)', () => {
  it('Memiliki 28 skenario test case terstruktur (TC-ADD-01 s.d. TC-ADD-28) dengan ID unik dan berurutan', () => {
    assert.equal(TPR_141_ADDON_TEST_CASES.length, TOTAL)
    const ids = TPR_141_ADDON_TEST_CASES.map((tc) => tc.id)
    assert.equal(new Set(ids).size, TOTAL)
    ids.forEach((id, index) => {
      assert.equal(id, `TC-ADD-${String(index + 1).padStart(2, '0')}`)
    })
  })

  it('Mencakup seluruh 9 Acceptance Criteria TPR-7 (AC-01 s.d. AC-09)', () => {
    const covered = new Set(
      TPR_141_ADDON_TEST_CASES.map((tc) => tc.acceptanceCriteria)
    )
    assert.deepEqual(Array.from(covered).sort(), [
      'AC-01',
      'AC-02',
      'AC-03',
      'AC-04',
      'AC-05',
      'AC-06',
      'AC-07',
      'AC-08',
      'AC-09',
    ])
  })

  it('Mencakup kombinasi skenario positif (13 alur utama) dan negatif (15 validasi, kepemilikan & relasi)', () => {
    const positive = TPR_141_ADDON_TEST_CASES.filter((tc) => tc.type === 'positive')
    const negative = TPR_141_ADDON_TEST_CASES.filter((tc) => tc.type === 'negative')
    assert.equal(positive.length, 13)
    assert.equal(negative.length, 15)
  })

  it('Membagi metode: 24 otomatis backend, 1 cek manual SQL RLS, dan 3 khusus UI/E2E', () => {
    const count = (method: AddOnTestMethod) =>
      TPR_141_ADDON_TEST_CASES.filter((tc) => tc.method === method).length
    assert.equal(count('automated'), 24)
    assert.equal(count('manual-sql'), 1)
    assert.equal(count('ui'), 3)
  })

  it('Setiap kode error yang diharapkan termasuk kode error PRD/backend TPR-7', () => {
    for (const tc of TPR_141_ADDON_TEST_CASES) {
      if (tc.expectedCode) {
        assert.ok(
          (ADDON_ERROR_CODES as readonly string[]).includes(tc.expectedCode),
          `${tc.id} memakai kode tidak dikenal: ${tc.expectedCode}`
        )
      }
    }
  })

  it('Dokumen test case memuat setiap ID dan AC yang sama dengan spesifikasi ini', () => {
    const doc = readFileSync(DOC_PATH, 'utf8')
    for (const tc of TPR_141_ADDON_TEST_CASES) {
      const row = new RegExp(
        `\\| \\*\\*${tc.id}\\*\\* \\| ${tc.acceptanceCriteria} \\|`
      )
      assert.match(
        doc,
        row,
        `${tc.id} (${tc.acceptanceCriteria}) tidak ada di tabel dokumen`
      )
    }
  })
})

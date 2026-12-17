import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

export interface ReviewResponseTestCaseSpec {
  id: string
  acceptanceCriteria: 'AC-01' | 'AC-02' | 'AC-03' | 'AC-04' | 'AC-05'
  type: 'positive' | 'negative'
  title: string
  endpoint: string
  expectedStatus: number
  expectedCode?: string
}

export const TPR_148_REVIEW_RESPONSE_TEST_CASES: readonly ReviewResponseTestCaseSpec[] = [
  {
    id: 'TC-RES-01',
    acceptanceCriteria: 'AC-01',
    type: 'positive',
    title: 'Penyedia membuat tanggapan valid pada ulasan layanan miliknya',
    endpoint: 'POST /api/reviews/:id/response',
    expectedStatus: 201,
  },
  {
    id: 'TC-RES-02',
    acceptanceCriteria: 'AC-01',
    type: 'negative',
    title: 'Menolak pembuatan tanggapan kedua pada ulasan yang sudah ditanggapi',
    endpoint: 'POST /api/reviews/:id/response',
    expectedStatus: 409,
    expectedCode: 'REVIEW_RESPONSE_ALREADY_EXISTS',
  },
  {
    id: 'TC-RES-03',
    acceptanceCriteria: 'AC-01',
    type: 'negative',
    title: 'Menolak tanggapan dengan komentar kurang dari 5 karakter',
    endpoint: 'POST /api/reviews/:id/response',
    expectedStatus: 400,
    expectedCode: 'VALIDATION_ERROR',
  },
  {
    id: 'TC-RES-04',
    acceptanceCriteria: 'AC-01',
    type: 'negative',
    title: 'Menolak tanggapan dengan komentar melebihi 1000 karakter',
    endpoint: 'POST /api/reviews/:id/response',
    expectedStatus: 400,
    expectedCode: 'VALIDATION_ERROR',
  },
  {
    id: 'TC-RES-05',
    acceptanceCriteria: 'AC-02',
    type: 'positive',
    title: 'Tanggapan tampil bersama ulasan pada profil publik dan inbox penyedia',
    endpoint: 'GET /api/reviews/provider/:providerId',
    expectedStatus: 200,
  },
  {
    id: 'TC-RES-06',
    acceptanceCriteria: 'AC-02',
    type: 'positive',
    title: 'Tanggapan tampil bersama ulasan di riwayat ulasan pelanggan',
    endpoint: 'GET /api/reviews/mine',
    expectedStatus: 200,
  },
  {
    id: 'TC-RES-07',
    acceptanceCriteria: 'AC-03',
    type: 'positive',
    title: 'Penyedia mengubah tanggapan miliknya yang sudah dibuat',
    endpoint: 'PATCH /api/reviews/:id/response',
    expectedStatus: 200,
  },
  {
    id: 'TC-RES-08',
    acceptanceCriteria: 'AC-03',
    type: 'negative',
    title: 'Menolak pengubahan tanggapan apabila tanggapan belum ada',
    endpoint: 'PATCH /api/reviews/:id/response',
    expectedStatus: 404,
    expectedCode: 'REVIEW_RESPONSE_NOT_FOUND',
  },
  {
    id: 'TC-RES-09',
    acceptanceCriteria: 'AC-04',
    type: 'positive',
    title: 'Penyedia menghapus tanggapan miliknya sesuai kebijakan',
    endpoint: 'DELETE /api/reviews/:id/response',
    expectedStatus: 200,
  },
  {
    id: 'TC-RES-10',
    acceptanceCriteria: 'AC-04',
    type: 'negative',
    title: 'Menolak penghapusan tanggapan apabila tanggapan belum ada',
    endpoint: 'DELETE /api/reviews/:id/response',
    expectedStatus: 404,
    expectedCode: 'REVIEW_RESPONSE_NOT_FOUND',
  },
  {
    id: 'TC-RES-11',
    acceptanceCriteria: 'AC-05',
    type: 'negative',
    title: 'Mencegah penyedia lain menanggapi ulasan milik layanan penyedia A',
    endpoint: 'POST /api/reviews/:id/response',
    expectedStatus: 403,
    expectedCode: 'REVIEW_RESPONSE_FORBIDDEN',
  },
  {
    id: 'TC-RES-12',
    acceptanceCriteria: 'AC-05',
    type: 'negative',
    title: 'Mencegah penyedia lain mengubah tanggapan ulasan milik penyedia A',
    endpoint: 'PATCH /api/reviews/:id/response',
    expectedStatus: 403,
    expectedCode: 'REVIEW_RESPONSE_FORBIDDEN',
  },
  {
    id: 'TC-RES-13',
    acceptanceCriteria: 'AC-05',
    type: 'negative',
    title: 'Mencegah penyedia lain menghapus tanggapan ulasan milik penyedia A',
    endpoint: 'DELETE /api/reviews/:id/response',
    expectedStatus: 403,
    expectedCode: 'REVIEW_RESPONSE_FORBIDDEN',
  },
  {
    id: 'TC-RES-14',
    acceptanceCriteria: 'AC-05',
    type: 'negative',
    title: 'Mencegah pengguna ber-role customer menanggapi ulasan',
    endpoint: 'POST /api/reviews/:id/response',
    expectedStatus: 403,
    expectedCode: 'FORBIDDEN',
  },
  {
    id: 'TC-RES-15',
    acceptanceCriteria: 'AC-05',
    type: 'negative',
    title: 'Menolak permintaan tanggapan ulasan tanpa sesi autentikasi',
    endpoint: 'POST /api/reviews/:id/response',
    expectedStatus: 401,
    expectedCode: 'NO_SESSION',
  },
]

describe('TPR-148: Spesifikasi Test Case Pengelolaan Tanggapan Ulasan (TPR-20)', () => {
  it('mencakup seluruh 5 acceptance criteria (AC-01 s.d. AC-05)', () => {
    const covered = new Set(
      TPR_148_REVIEW_RESPONSE_TEST_CASES.map((tc) => tc.acceptanceCriteria)
    )
    assert.deepEqual([...covered].sort(), [
      'AC-01',
      'AC-02',
      'AC-03',
      'AC-04',
      'AC-05',
    ])
  })

  it('memiliki ID test case unik dan kombinasi uji positif serta negatif', () => {
    const ids = TPR_148_REVIEW_RESPONSE_TEST_CASES.map((tc) => tc.id)
    assert.equal(new Set(ids).size, ids.length)
    assert.equal(
      TPR_148_REVIEW_RESPONSE_TEST_CASES.some((tc) => tc.type === 'positive'),
      true
    )
    assert.equal(
      TPR_148_REVIEW_RESPONSE_TEST_CASES.some((tc) => tc.type === 'negative'),
      true
    )
  })
})

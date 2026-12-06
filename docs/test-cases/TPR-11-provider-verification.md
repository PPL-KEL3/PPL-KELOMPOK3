# Dokumen Test Case Pengelolaan Verifikasi Penyedia (PBI-11 / TPR-11)

- **Kode PBI / Issue:** `PBI-11` / `TPR-11` (Subtask `TPR-65`, `TPR-66`, `TPR-67`, `TPR-68`, `TPR-143`)
- **Aktor Utama:** Penyedia Jasa (`role = 'provider'`) dan Administrator (`role = 'admin'`)
- **User Story:** *Sebagai admin, saya ingin mengelola pengajuan verifikasi penyedia jasa agar hanya penyedia dengan data valid yang dapat ditampilkan kepada pelanggan.*

---

## 1. Pemetaan Kriteria Penerimaan (Acceptance Criteria)

| Kode AC | Kriteria Penerimaan (Acceptance Criteria) | ID Test Case Terkait |
| :--- | :--- | :--- |
| **AC-01** | Penyedia dapat mengirim data dan dokumen verifikasi. | `TC-VER-01`, `TC-VER-02`, `TC-VER-03`, `TC-VER-04`, `TC-VER-05`, `TC-VER-07`, `TC-VER-08` |
| **AC-02** | Admin dapat melihat dokumen dan status pengajuan. | `TC-VER-11`, `TC-VER-12`, `TC-VER-17` |
| **AC-03** | Admin dapat menyetujui atau menolak pengajuan disertai alasan. | `TC-VER-13`, `TC-VER-14`, `TC-VER-15`, `TC-VER-16` |
| **AC-04** | Penyedia dapat memperbaiki dokumen yang ditolak dan mengajukan ulang. | `TC-VER-04`, `TC-VER-06`, `TC-VER-08` |
| **AC-05** | Pengajuan yang ditarik ditandai tidak aktif, tetapi riwayat keputusan tetap tersimpan. | `TC-VER-09`, `TC-VER-10` |
| **AC-06** | Hanya penyedia terverifikasi yang dapat tampil kepada pelanggan. | `TC-VER-13`, `TC-VER-17`, `TC-VER-18`, `TC-SVC-02` |

---

## 2. Daftar Skenario Test Case

| ID Test Case | Kategori Uji | Skenario Pengujian | Prasyarat (Precondition) | Langkah Pengujian & Data Uji | Hasil yang Diharapkan (Expected Result) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-VER-01** | Positif (Read) | Penyedia baru melihat status belum mengajukan | Provider login dan belum punya pengajuan. | 1. Buka `/provider/verification`.<br>2. Panggil `GET /api/provider/verification`. | Status `200 OK`, `verification: null`, riwayat kosong, status profil `null` (belum mengajukan). |
| **TC-VER-02** | Positif (Upload) | Meminta signed upload URL dokumen valid | Provider login. | Kirim `POST /api/provider/verification/upload-url` dengan file PNG 2 KB. | Status `200 OK`, `storagePath` berada di folder provider dan berekstensi sesuai tipe file. |
| **TC-VER-03** | Negatif (Validasi File) | Menolak tipe file yang tidak diizinkan | Provider login. | Kirim upload URL dengan `contentType: application/x-msdownload`. | Status `400 INVALID_FILE_TYPE`; hanya JPG, PNG, dan PDF yang diterima. |
| **TC-VER-04** | Positif (Submit) | Mengirim pengajuan lengkap | Profil penyedia sudah dibuat dan dokumen sudah diunggah. | Kirim `POST /api/provider/verification` dengan data usaha, NIK 16 digit, WhatsApp, alamat, dan path dokumen. | Status `201 Created`, pengajuan tersimpan berstatus `pending`, dan status profil berubah menjadi `pending`. |
| **TC-VER-05** | Negatif (Prasyarat) | Menolak pengajuan jika profil penyedia belum dibuat | Provider belum punya `provider_profiles`. | Kirim pengajuan verifikasi valid. | Status `409 VERIFICATION_PROFILE_REQUIRED`; tidak ada pengajuan yang dibuat. |
| **TC-VER-06** | Negatif (Duplikasi) | Menolak pengajuan kedua saat masih pending | Provider memiliki pengajuan `pending`. | Kirim pengajuan baru. | Status `409 VERIFICATION_ALREADY_PENDING`; pengajuan lama tetap aktif. |
| **TC-VER-07** | Negatif (Dokumen) | Menolak path dokumen yang belum diunggah | Provider mengirim path tetapi file tidak ada di storage. | Kirim pengajuan verifikasi. | Status `400 VERIFICATION_DOCUMENT_MISSING`; pengajuan tidak dibuat. |
| **TC-VER-08** | Negatif (Kepemilikan Dokumen) | Menolak path dokumen milik provider lain | Provider A mengirim path milik Provider B. | Kirim pengajuan dengan `identityDocumentPath` milik provider lain. | Status `400 INVALID_DOCUMENT_PATH`; tidak ada data yang tersimpan. |
| **TC-VER-09** | Positif (Withdraw) | Penyedia menarik pengajuan yang masih pending | Provider memiliki pengajuan `pending`. | Panggil `POST /api/provider/verification/withdraw`. | Status `200 OK`, pengajuan berubah menjadi `withdrawn`, `withdrawnAt` terisi, dan status profil kembali belum mengajukan. |
| **TC-VER-10** | Negatif (Withdraw) | Menolak penarikan jika tidak ada pengajuan pending | Provider tidak memiliki pengajuan pending. | Panggil `POST /api/provider/verification/withdraw`. | Status `404 VERIFICATION_NOT_FOUND`. |
| **TC-VER-11** | Positif (Admin Read) | Admin melihat antrean dan statistik status | Terdapat pengajuan pending dan approved. | Buka `/admin/providers/verification`; panggil `GET /api/admin/provider-verifications?status=pending`. | Status `200 OK`, daftar pending tampil, dan `counts` memuat jumlah pending/approved/rejected/withdrawn/all. |
| **TC-VER-12** | Positif (Admin Detail) | Admin membuka detail pengajuan beserta signed URL dokumen | Terdapat pengajuan pending dengan dokumen privat. | Panggil `GET /api/admin/provider-verifications/:id`. | Status `200 OK`, seluruh data pengajuan tampil, dan URL dokumen bertanda tangan dapat dibuka admin. |
| **TC-VER-13** | Positif (Approve) | Admin menyetujui pengajuan | Pengajuan berstatus pending. | Panggil `POST /api/admin/provider-verifications/:id/approve`. | Status `200 OK`, pengajuan menjadi `approved`, `reviewedBy`/`reviewedAt` terisi, dan profil penyedia menjadi `verified`. |
| **TC-VER-14** | Negatif (Reject Validation) | Menolak alasan penolakan kurang dari 10 karakter | Pengajuan pending. | Panggil endpoint reject dengan alasan `"salah"`. | Status `400 VALIDATION_ERROR`; status pengajuan tidak berubah. |
| **TC-VER-15** | Positif (Reject) | Admin menolak pengajuan dengan alasan valid | Pengajuan pending. | Panggil endpoint reject dengan alasan minimal 10 karakter. | Status `200 OK`, pengajuan menjadi `rejected`, alasan tersimpan dan tampil ke penyedia. |
| **TC-VER-16** | Negatif (Final State) | Pengajuan yang sudah final tidak dapat diproses ulang | Pengajuan sudah `approved`. | Panggil endpoint reject/approve kembali. | Status `409 VERIFICATION_ALREADY_REVIEWED`; riwayat keputusan lama tidak berubah. |
| **TC-VER-17** | Negatif (Otorisasi Admin) | Customer dan provider tidak dapat membuka antrean admin | Login sebagai customer/provider. | Panggil `GET /api/admin/provider-verifications`. | Status `403 FORBIDDEN`. |
| **TC-VER-18** | Negatif (Otorisasi Provider) | Admin dan customer tidak dapat memakai endpoint provider | Login sebagai admin/customer. | Panggil `GET /api/provider/verification`. | Status `403 FORBIDDEN`. |
| **TC-SVC-02** | Regresi (Visibilitas) | Penyedia belum terverifikasi tetap dapat mengelola layanan, tetapi layanan belum tampil ke publik | Provider berstatus `pending`. | Panggil `POST /api/services`, lalu cek `GET /api/services` sebagai publik. | `POST` berhasil `201 Created`; layanan tersimpan dan dapat dikelola provider, tetapi tidak muncul di katalog publik sampai status `verified`. |

---

## 3. Hasil Eksekusi Pengujian Otomatis

Pengujian otomatis diimplementasikan pada `backend/src/tests/provider-verification.test.ts` dan dijalankan dengan:

```bash
cd backend
npm run test:tpr11
```

| ID Test Case | Metode & Endpoint / Fungsi | Hasil Aktual (Actual Result) | Status |
| :--- | :--- | :--- | :---: |
| **TC-VER-01** | `GET /api/provider/verification` | `200 OK`, `verification: null`, history kosong. | **PASS** |
| **TC-VER-02** | `POST /api/provider/verification/upload-url` | `200 OK`, path dokumen sesuai folder provider. | **PASS** |
| **TC-VER-03** | Upload URL dengan MIME tidak valid | `400 INVALID_FILE_TYPE`. | **PASS** |
| **TC-VER-04** | `POST /api/provider/verification` | `201 Created`, status `pending`. | **PASS** |
| **TC-VER-05** | Submit tanpa profil penyedia | `409 VERIFICATION_PROFILE_REQUIRED`. | **PASS** |
| **TC-VER-06** | Submit saat sudah ada pengajuan pending | `409 VERIFICATION_ALREADY_PENDING`. | **PASS** |
| **TC-VER-07** | Submit dengan file yang tidak ada | `400 VERIFICATION_DOCUMENT_MISSING`. | **PASS** |
| **TC-VER-08** | Submit dengan path milik provider lain | `400 INVALID_DOCUMENT_PATH`. | **PASS** |
| **TC-VER-09** | `POST /api/provider/verification/withdraw` | `200 OK`, status `withdrawn`, timestamp terisi. | **PASS** |
| **TC-VER-10** | Withdraw tanpa pengajuan pending | `404 VERIFICATION_NOT_FOUND`. | **PASS** |
| **TC-VER-11** | `GET /api/admin/provider-verifications` | `200 OK`, daftar dan counts benar. | **PASS** |
| **TC-VER-12** | `GET /api/admin/provider-verifications/:id` | `200 OK`, signed URL dokumen tersedia. | **PASS** |
| **TC-VER-13** | `POST /api/admin/provider-verifications/:id/approve` | `200 OK`, status `approved`, reviewer tersimpan. | **PASS** |
| **TC-VER-14** | Reject dengan alasan < 10 karakter | `400 VALIDATION_ERROR`, data tidak berubah. | **PASS** |
| **TC-VER-15** | Reject dengan alasan valid | `200 OK`, status `rejected`, alasan tersimpan. | **PASS** |
| **TC-VER-16** | Review ulang pengajuan final | `409 VERIFICATION_ALREADY_REVIEWED`. | **PASS** |
| **TC-VER-17** | Customer/provider membuka endpoint admin | `403 FORBIDDEN`. | **PASS** |
| **TC-VER-18** | Admin/customer membuka endpoint provider | `403 FORBIDDEN`. | **PASS** |
| **TC-SVC-02** | Regresi layanan untuk provider pending | `201 Created`; data tersimpan, tetapi RLS publik hanya menampilkan layanan provider `verified`. | **PASS** |

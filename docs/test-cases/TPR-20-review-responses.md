# Dokumen Test Case: Pengelolaan Tanggapan Ulasan (`TPR-20` / `PBI-20`)

- **PBI Key**: `TPR-20` (PBI-20: Sebagai penyedia jasa, saya ingin mengelola tanggapan terhadap ulasan agar dapat menanggapi masukan pelanggan secara profesional)
- **Subtask Komponen UI**: `TPR-101` (Membuat komponen tanggapan ulasan)
- **Subtask Backend CRUD**: `TPR-102` (Membuat endpoint CRUD tanggapan ulasan)
- **Subtask Validasi & Otorisasi**: `TPR-103` (Membuat validasi dan otorisasi tanggapan)
- **Subtask Penyusunan Test Case**: `TPR-148` (Menyusun test case pengelolaan tanggapan ulasan penyedia jasa)
- **Subtask Pengujian Eksekusi**: `TPR-104` (Menguji fitur tanggapan ulasan)
- **PIC / Pengembang**: Rendy Putra Setiawan
- **Lingkup Modul**:
  - Frontend Penyedia Jasa: Halaman `/provider/dashboard/reviews` (`ProviderReviewsClient.tsx`), modal tambah/ubah tanggapan (`ReviewResponseModal.tsx`), dialog konfirmasi hapus (`DeleteReviewResponseDialog.tsx`), tautan sidebar (`ProviderSidebar.tsx`).
  - Frontend Pelanggan & Publik: Penampilan tanggapan resmi penyedia bersama ulasan pada `ReviewCard.tsx` (tampil di `/providers/:id`, `/customer/reviews`, dan `/provider/dashboard/reviews`).
  - Backend REST API:
    - `GET /api/provider/reviews` (Penyedia: Mengambil seluruh ulasan beserta tanggapan dan ringkasan statistik untuk layanannya sendiri)
    - `POST /api/reviews/:id/response` (Penyedia: Membuat tanggapan resmi pada ulasan layanan miliknya)
    - `PATCH /api/reviews/:id/response` (Penyedia: Mengubah tanggapan ulasan miliknya)
    - `DELETE /api/reviews/:id/response` (Penyedia: Menghapus tanggapan ulasan miliknya)
  - Database: Tabel `public.review_responses` (`20261211000000_review_responses.sql`) dengan Foreign Key ke `reviews` dan `profiles`, unique index `review_id`, serta Row Level Security (RLS).

---

## 1. Pemetaan Acceptance Criteria (`TPR-20`)

| Kode AC | Pernyataan Acceptance Criteria | Cakupan Test Case |
| :--- | :--- | :--- |
| **AC-01** | Penyedia dapat membuat tanggapan pada ulasan yang relevan. | `TC-RES-01`, `TC-RES-02`, `TC-RES-03`, `TC-RES-04` |
| **AC-02** | Tanggapan tampil bersama ulasan yang ditanggapi. | `TC-RES-05`, `TC-RES-06` |
| **AC-03** | Penyedia dapat mengubah tanggapan miliknya. | `TC-RES-07`, `TC-RES-08` |
| **AC-04** | Penyedia dapat menghapus tanggapan miliknya sesuai kebijakan. | `TC-RES-09`, `TC-RES-10` |
| **AC-05** | Sistem mencegah penyedia menanggapi ulasan milik layanan penyedia lain. | `TC-RES-11`, `TC-RES-12`, `TC-RES-13`, `TC-RES-14`, `TC-RES-15` |

---

## 2. Matriks Detail Test Case (`TC-RES-01` s.d. `TC-RES-15`)

| ID Test Case | Ref AC | Jenis Uji | Skenario Pengujian | Prasyarat (Precondition) | Langkah & Data Uji | Hasil yang Diharapkan (Expected Result) | Status Eksekusi (`TPR-104`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-RES-01** | AC-01 | Positif | Penyedia membuat tanggapan valid pada ulasan layanan miliknya | Login sebagai Penyedia A; ada ulasan pelanggan untuk layanan Penyedia A tanpa tanggapan | Kirim `POST /api/reviews/:id/response` dengan `{ "comment": "Terima kasih atas ulasan positifnya!" }` | HTTP `201 Created`, tanggapan tersimpan dengan `isEdited = false`, `reviewId` sesuai | `PASS` |
| **TC-RES-02** | AC-01 | Negatif | Menolak pembuatan tanggapan kedua (duplikasi) pada ulasan yang sudah ditanggapi | Ulasan sudah memiliki tanggapan dari Penyedia A | Kirim `POST /api/reviews/:id/response` lagi dengan komentar valid | HTTP `409 Conflict`, `error.code = "REVIEW_RESPONSE_ALREADY_EXISTS"` | `PASS` |
| **TC-RES-03** | AC-01 | Negatif | Menolak tanggapan dengan komentar kurang dari 5 karakter atau kosong | Login sebagai Penyedia A | Kirim `POST /api/reviews/:id/response` dengan `{ "comment": "Ok" }` | HTTP `400 Bad Request`, `error.code = "VALIDATION_ERROR"`, error pada field `comment` | `PASS` |
| **TC-RES-04** | AC-01 | Negatif | Menolak tanggapan dengan komentar melebihi 1000 karakter | Login sebagai Penyedia A | Kirim `POST /api/reviews/:id/response` dengan komentar sepanjang 1001 karakter | HTTP `400 Bad Request`, `error.code = "VALIDATION_ERROR"`, error pada field `comment` | `PASS` |
| **TC-RES-05** | AC-02 | Positif | Tanggapan tampil bersama ulasan pada profil publik penyedia dan daftar ulasan penyedia | Ulasan memiliki tanggapan dari Penyedia A | Panggil `GET /api/reviews/provider/:providerAId` atau `GET /api/provider/reviews` | HTTP `200 OK`, item ulasan memuat objek `response` beserta `comment` dan `isEdited` | `PASS` |
| **TC-RES-06** | AC-02 | Positif | Tanggapan tampil bersama ulasan di halaman riwayat ulasan pelanggan | Ulasan milik Pelanggan A telah ditanggapi Penyedia A | Panggil `GET /api/reviews/mine` sebagai Pelanggan A | HTTP `200 OK`, item ulasan memuat `response` dengan teks tanggapan Penyedia A | `PASS` |
| **TC-RES-07** | AC-03 | Positif | Penyedia mengubah tanggapan miliknya yang sudah dibuat | Ulasan layanan Penyedia A sudah memiliki tanggapan | Kirim `PATCH /api/reviews/:id/response` dengan `{ "comment": "Terima kasih kembali, kami siap melayani lagi." }` | HTTP `200 OK`, teks tanggapan diperbarui dan `isEdited = true` | `PASS` |
| **TC-RES-08** | AC-03 | Negatif | Menolak pengubahan tanggapan apabila tanggapan belum pernah dibuat | Ulasan milik Penyedia A belum memiliki tanggapan | Kirim `PATCH /api/reviews/:id/response` dengan komentar valid | HTTP `404 Not Found`, `error.code = "REVIEW_RESPONSE_NOT_FOUND"` | `PASS` |
| **TC-RES-09** | AC-04 | Positif | Penyedia menghapus tanggapan miliknya sesuai kebijakan | Ulasan layanan Penyedia A sudah memiliki tanggapan | Kirim `DELETE /api/reviews/:id/response` sebagai Penyedia A | HTTP `200 OK`, `data.deletedId` dan `data.reviewId` terkonfirmasi; tanggapan terhapus | `PASS` |
| **TC-RES-10** | AC-04 | Negatif | Menolak penghapusan tanggapan apabila tanggapan tidak ditemukan | Ulasan milik Penyedia A belum memiliki tanggapan | Kirim `DELETE /api/reviews/:id/response` sebagai Penyedia A | HTTP `404 Not Found`, `error.code = "REVIEW_RESPONSE_NOT_FOUND"` | `PASS` |
| **TC-RES-11** | AC-05 | Negatif | Mencegah Penyedia B membuat tanggapan pada ulasan layanan milik Penyedia A | Ulasan ditujukan untuk Penyedia A | Login sebagai Penyedia B, kirim `POST /api/reviews/:id_A/response` | HTTP `403 Forbidden`, `error.code = "REVIEW_RESPONSE_FORBIDDEN"` | `PASS` |
| **TC-RES-12** | AC-05 | Negatif | Mencegah Penyedia B mengubah tanggapan pada ulasan milik Penyedia A | Ulasan dan tanggapan milik Penyedia A | Login sebagai Penyedia B, kirim `PATCH /api/reviews/:id_A/response` | HTTP `403 Forbidden`, `error.code = "REVIEW_RESPONSE_FORBIDDEN"` | `PASS` |
| **TC-RES-13** | AC-05 | Negatif | Mencegah Penyedia B menghapus tanggapan pada ulasan milik Penyedia A | Ulasan dan tanggapan milik Penyedia A | Login sebagai Penyedia B, kirim `DELETE /api/reviews/:id_A/response` | HTTP `403 Forbidden`, `error.code = "REVIEW_RESPONSE_FORBIDDEN"` | `PASS` |
| **TC-RES-14** | AC-05 | Negatif | Mencegah pengguna ber-role Customer membuat tanggapan ulasan | Login sebagai Pelanggan (role `customer`) | Kirim `POST /api/reviews/:id/response` | HTTP `403 Forbidden`, `error.code = "FORBIDDEN"` | `PASS` |
| **TC-RES-15** | AC-05 | Negatif | Menolak akses endpoint tanggapan tanpa sesi autentikasi | Tidak login (tanpa token/cookie) | Kirim `POST /api/reviews/:id/response` | HTTP `401 Unauthorized`, `error.code = "NO_SESSION"` | `PASS` |

---

## 3. Hasil Pengujian Otomatis

Eksekusi suite pengujian backend:
```bash
npm run test:tpr148  # Spesifikasi dan pemetaan acceptance criteria test case TPR-20
npm run test:tpr104  # Eksekusi 15 skenario pengujian CRUD, validasi, dan otorisasi tanggapan ulasan
```
**Hasil**: 15 dari 15 test case berhasil lulus (**PASS**, 100%).

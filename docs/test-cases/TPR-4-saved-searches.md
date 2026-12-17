# Dokumen Test Case: Pengelolaan Pencarian Tersimpan (`TPR-4` / `KF-04`)

- **PBI Key**: `TPR-4` (PBI-04 / `KF-04`: Simpan & Kelola Pencarian Tersimpan)
- **Subtask Penyusunan Test Case**: `TPR-140` (Menyusun test case pengelolaan pencarian tersimpan)
- **Subtask Pengujian Eksekusi**: `TPR-40` (Menguji saved search dan kepemilikan data)
- **PIC / Penyusun**: Vivi Silfia (Fullstack Developer / System Analyst)
- **Lingkup Modul**:
  - Frontend Pelanggan: `/customer/saved-searches` (`SavedSearchesClient`, `SavedSearchFormModal`, `DeleteSavedSearchDialog`, `useSavedSearches`) dan tombol *"Simpan Pencarian Ini"* pada `/customer/services`
  - Backend REST API: `GET /api/saved-searches`, `GET /api/saved-searches/:id`, `POST /api/saved-searches`, `PATCH /api/saved-searches/:id`, `PUT /api/saved-searches/:id`, `DELETE /api/saved-searches/:id`
  - Database: Tabel `public.saved_searches` dengan RLS `auth.uid() = customer_id` dan `role = 'customer'`

---

## 1. Pemetaan Acceptance Criteria (`TPR-4`)

| Kode AC | Pernyataan Acceptance Criteria | Cakupan Test Case |
| :--- | :--- | :--- |
| **AC-01** | Pelanggan dapat menyimpan pencarian dengan nama dan kriteria yang jelas. | `TC-SAV-01`, `TC-SAV-02`, `TC-SAV-03`, `TC-SAV-04` |
| **AC-02** | Pelanggan dapat melihat daftar pencarian yang tersimpan. | `TC-SAV-05`, `TC-SAV-06` |
| **AC-03** | Pelanggan dapat mengubah nama atau kriteria pencarian tersimpan. | `TC-SAV-07`, `TC-SAV-08` |
| **AC-04** | Pelanggan dapat menghapus pencarian tersimpan. | `TC-SAV-09`, `TC-SAV-10` |
| **AC-05** | Pelanggan hanya dapat mengelola pencarian tersimpan miliknya. | `TC-SAV-11`, `TC-SAV-12`, `TC-SAV-13`, `TC-SAV-14`, `TC-SAV-15` |

---

## 2. Daftar Skenario & Data Uji (`TC-SAV-01` s.d. `TC-SAV-15`)

| ID Test Case | Ref AC | Jenis Uji | Skenario Pengujian | Prasyarat (Precondition) | Langkah Pengujian & Data Uji | Hasil yang Diharapkan (Expected Result) | Status Eksekusi (`TPR-40`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-SAV-01** | AC-01 | Positif | Menyimpan pencarian baru dengan nama dan kriteria lengkap (kata kunci, kategori, lokasi, radius) | Login sebagai Pelanggan A; kategori valid tersedia | Kirim `POST /api/saved-searches` dengan `{ "name": "  Servis   AC Sukajadi ", "keyword": "AC", "categoryId": "<uuid-ac>", "location": "Sukajadi", "radiusKm": 10 }` | Respons HTTP `201 Created`, nama dinormalisasi menjadi `"Servis AC Sukajadi"`, `customerId = Pelanggan A`, seluruh kriteria tersimpan | `PASS` |
| **TC-SAV-02** | AC-01 | Negatif | Menolak penyimpanan pencarian dengan nama kosong atau kurang dari 2 karakter | Login sebagai Pelanggan A | Kirim `POST /api/saved-searches` dengan `{ "name": " ", "keyword": "AC" }` | Respons HTTP `400 Bad Request`, `error.code = "VALIDATION_ERROR"`, `error.fields.name` berisi pesan nama wajib diisi | `PASS` |
| **TC-SAV-03** | AC-01 | Negatif | Menolak penyimpanan pencarian jika seluruh kriteria (kata kunci, kategori, lokasi, radius) kosong | Login sebagai Pelanggan A | Kirim `POST /api/saved-searches` dengan `{ "name": "Pencarian Kosong", "keyword": "", "categoryId": "", "location": "", "radiusKm": "" }` | Respons HTTP `400 Bad Request`, `error.code = "VALIDATION_ERROR"`, `error.fields.criteria` menolak karena kriteria kosong | `PASS` |
| **TC-SAV-04** | AC-01 | Negatif | Menolak penyimpanan pencarian jika `radiusKm` di luar rentang `1..200` atau `categoryId` tidak terdaftar | Login sebagai Pelanggan A | Kirim `POST /api/saved-searches` dengan `radiusKm: 0` dan request terpisah dengan `categoryId` tidak ada di tabel kategori | `radiusKm: 0` menghasilkan `400 VALIDATION_ERROR`; kategori tidak ada menghasilkan `400 INVALID_CATEGORY_REFERENCE` | `PASS` |
| **TC-SAV-05** | AC-02 | Positif | Pelanggan melihat seluruh daftar pencarian tersimpan miliknya sendiri | Tersedia 2 pencarian tersimpan milik Pelanggan A dan 1 milik Pelanggan B | Kirim `GET /api/saved-searches` sebagai Pelanggan A | Respons HTTP `200 OK`, hanya mengembalikan 2 pencarian milik Pelanggan A (data milik Pelanggan B tidak ikut tampil) | `PASS` |
| **TC-SAV-06** | AC-02 | Positif | Menampilkan daftar kosong (empty state) saat pelanggan belum menyimpan pencarian apa pun | Pelanggan C belum memiliki saved search | Kirim `GET /api/saved-searches` sebagai Pelanggan C | Respons HTTP `200 OK`, `savedSearches = []` | `PASS` |
| **TC-SAV-07** | AC-03 | Positif | Pelanggan mengubah nama dan kriteria pencarian tersimpan miliknya | Tersedia saved search milik Pelanggan A | Kirim `PATCH /api/saved-searches/:id` dengan `{ "name": "Servis AC & Kulkas Dago", "location": "Dago", "radiusKm": 15 }` | Respons HTTP `200 OK`, nama, lokasi, dan radius pada item tersebut berhasil diperbarui | `PASS` |
| **TC-SAV-08** | AC-03 | Negatif | Menolak pembaruan jika ID pencarian tersimpan tidak ditemukan atau jika semua kriteria dihapus menjadi kosong | Tersedia saved search milik Pelanggan A | Kirim `PATCH` ke ID tidak terdaftar dan kirim `PATCH` mengosongkan seluruh kriteria | ID tidak terdaftar menghasilkan `404 SAVED_SEARCH_NOT_FOUND`; mengosongkan semua kriteria menghasilkan `400 VALIDATION_ERROR` | `PASS` |
| **TC-SAV-09** | AC-04 | Positif | Pelanggan menghapus pencarian tersimpan miliknya sendiri | Tersedia saved search milik Pelanggan A | Kirim `DELETE /api/saved-searches/:id` sebagai Pelanggan A | Respons HTTP `200 OK`, `deletedId` sesuai dan data terhapus dari daftar Pelanggan A | `PASS` |
| **TC-SAV-10** | AC-04 | Negatif | Menolak penghapusan jika ID pencarian tersimpan tidak terdaftar | Login sebagai Pelanggan A | Kirim `DELETE /api/saved-searches/99999999-9999-4999-8999-999999999999` | Respons HTTP `404 Not Found`, `error.code = "SAVED_SEARCH_NOT_FOUND"` | `PASS` |
| **TC-SAV-11** | AC-05 | Negatif | Mencegah Pelanggan B melihat detail pencarian tersimpan milik Pelanggan A | Tersedia saved search milik Pelanggan A | Kirim `GET /api/saved-searches/<id-milik-A>` menggunakan sesi Pelanggan B | Respons HTTP `403 Forbidden`, `error.code = "SAVED_SEARCH_OWNERSHIP_FORBIDDEN"` | `PASS` |
| **TC-SAV-12** | AC-05 | Negatif | Mencegah Pelanggan B mengubah pencarian tersimpan milik Pelanggan A | Tersedia saved search milik Pelanggan A | Kirim `PATCH /api/saved-searches/<id-milik-A>` menggunakan sesi Pelanggan B | Respons HTTP `403 Forbidden`, `error.code = "SAVED_SEARCH_OWNERSHIP_FORBIDDEN"`, data milik Pelanggan A tetap utuh | `PASS` |
| **TC-SAV-13** | AC-05 | Negatif | Mencegah Pelanggan B menghapus pencarian tersimpan milik Pelanggan A | Tersedia saved search milik Pelanggan A | Kirim `DELETE /api/saved-searches/<id-milik-A>` menggunakan sesi Pelanggan B | Respons HTTP `403 Forbidden`, `error.code = "SAVED_SEARCH_OWNERSHIP_FORBIDDEN"`, data milik Pelanggan A tidak terhapus | `PASS` |
| **TC-SAV-14** | AC-05 | Negatif | Menolak akses endpoint saved search oleh pengguna tanpa sesi login (`401 NO_SESSION`) | Tidak mengirim sesi/cookie login | Kirim `GET /api/saved-searches` dan `POST /api/saved-searches` tanpa login | Respons HTTP `401 Unauthorized`, `error.code = "NO_SESSION"` | `PASS` |
| **TC-SAV-15** | AC-05 | Negatif | Menolak akses endpoint saved search oleh role non-pelanggan (`provider` / `admin`) | Login sebagai `provider` atau `admin` | Kirim `GET /api/saved-searches` dan `POST /api/saved-searches` sebagai `provider` dan `admin` | Respons HTTP `403 Forbidden`, `error.code = "FORBIDDEN"` | `PASS` |

---

## 3. Ringkasan Hasil Eksekusi Pengujian (`TPR-40`)

- **Tanggal Eksekusi**: 6 Desember 2026
- **File Pengujian Otomatis**: `backend/src/tests/saved-search.test.ts`
- **Perintah**: `cd backend && npm run test:tpr40` (khusus `TPR-40`) atau `npm run test:tpr140` (spesifikasi `TPR-140`)
- **Metode**: Pengujian integrasi router Express (`createSavedSearchRouter`) dengan middleware autentikasi tiruan (Pelanggan A, Pelanggan B, Pelanggan C, Provider, Admin, Tamu) dan penyimpanan data in-memory melalui `setSavedSearchStoreForTesting`.

| Ref AC | Test Case | Hasil |
| :--- | :--- | :--- |
| AC-01 | `TC-SAV-01`, `TC-SAV-02`, `TC-SAV-03`, `TC-SAV-04` | 4/4 PASS |
| AC-02 | `TC-SAV-05`, `TC-SAV-06` | 2/2 PASS |
| AC-03 | `TC-SAV-07`, `TC-SAV-08` | 2/2 PASS |
| AC-04 | `TC-SAV-09`, `TC-SAV-10` | 2/2 PASS |
| AC-05 | `TC-SAV-11` s.d. `TC-SAV-15` | 5/5 PASS |
| **Total** | **15 test case** | **15/15 PASS, 0 FAIL** |

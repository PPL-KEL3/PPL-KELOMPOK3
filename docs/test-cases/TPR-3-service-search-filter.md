# Dokumen Test Case: Pencarian & Filter Jasa Berdasarkan Lokasi (`TPR-3` / `KF-03`)

- **PBI Key**: `TPR-3` (PBI-03 / `KF-03`: Pencarian dan Filter Jasa)
- **Subtask Penyusunan Test Case**: `TPR-139` (Menyusun test case pencarian dan filter jasa berdasarkan lokasi)
- **Subtask Pengujian Eksekusi**: `TPR-36` (Menguji hasil pencarian dan kondisi kosong)
- **PIC / Penyusun**: Vivi Silfia (Fullstack Developer / System Analyst)
- **Lingkup Modul**:
  - Frontend Katalog Pelanggan: `/customer/services` (`PublishedServicesCatalog`, `useServiceSearch`, `services-search.css`)
  - Backend REST API: `GET /api/services` dan `GET /api/services/search` dengan query `q`, `categoryId`, `location`, `radiusKm`
  - Sumber Data: Tabel `public.services` dan `public.provider_profiles` (`service_area`, `service_areas`, `business_name`)

---

## 1. Pemetaan Acceptance Criteria (`TPR-3`)

| Kode AC | Pernyataan Acceptance Criteria | Cakupan Test Case |
| :--- | :--- | :--- |
| **AC-01** | Pelanggan dapat mencari jasa dengan kata kunci. | `TC-SRC-01`, `TC-SRC-02`, `TC-SRC-03` |
| **AC-02** | Pelanggan dapat memfilter hasil berdasarkan kategori dan lokasi/radius. | `TC-SRC-04`, `TC-SRC-05`, `TC-SRC-06`, `TC-SRC-07` |
| **AC-03** | Sistem menampilkan hasil yang cocok dan memberi pesan bila tidak ada hasil. | `TC-SRC-08`, `TC-SRC-09`, `TC-SRC-10`, `TC-SRC-11` |
| **AC-04** | Pelanggan dapat mengubah kriteria pencarian tanpa memulai dari awal. | `TC-SRC-12`, `TC-SRC-13` |
| **AC-05** | Pelanggan dapat menghapus filter atau mereset kriteria pencarian. | `TC-SRC-14`, `TC-SRC-15` |

---

## 2. Daftar Skenario & Data Uji (`TC-SRC-01` s.d. `TC-SRC-15`)

| ID Test Case | Ref AC | Jenis Uji | Skenario Pengujian | Prasyarat (Precondition) | Langkah Pengujian & Data Uji | Hasil yang Diharapkan (Expected Result) | Status Eksekusi (`TPR-36`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-SRC-01** | AC-01 | Positif | Mencari jasa berdasarkan kata kunci nama layanan (`q=AC`) | Tersedia layanan aktif dan nonaktif pada direktori | Kirim `GET /api/services/search?q=AC` | Respons HTTP `200 OK`, hanya mengembalikan layanan aktif yang mengandung `"AC"` (layanan nonaktif tetap tidak tampil) | `PASS` |
| **TC-SRC-02** | AC-01 | Positif | Mencari jasa berdasarkan kata kunci deskripsi atau nama usaha penyedia (case-insensitive) | Tersedia penyedia dengan `businessName = "Teknik Dingin Mandiri"` dan deskripsi layanan spesifik | Kirim `GET /api/services/search?q=  teknik dingin  ` | Respons HTTP `200 OK`, mengembalikan layanan milik penyedia `"Teknik Dingin Mandiri"` | `PASS` |
| **TC-SRC-03** | AC-01 | Positif | Mengambil seluruh daftar layanan publik saat kata kunci kosong | Tersedia beberapa layanan aktif dan nonaktif | Kirim `GET /api/services/search` tanpa parameter query | Respons HTTP `200 OK`, mengembalikan seluruh layanan dengan `isActive = true` dan nilai `total` sesuai | `PASS` |
| **TC-SRC-04** | AC-02 | Positif | Memfilter layanan berdasarkan kategori (`categoryId`) | Tersedia layanan pada kategori AC dan kategori Pertukangan | Kirim `GET /api/services/search?categoryId=<uuid-kategori-ac>` | Respons HTTP `200 OK`, seluruh item hasil memiliki `categoryId` yang sama dengan filter | `PASS` |
| **TC-SRC-05** | AC-02 | Positif | Memfilter layanan berdasarkan nama lokasi/kecamatan (`location=Coblong`) | Penyedia A memiliki `serviceArea = "Kecamatan Coblong, Bandung"` dan Penyedia B di `"Kecamatan Sukajadi"` | Kirim `GET /api/services/search?location=coblong` | Respons HTTP `200 OK`, hanya mengembalikan layanan dengan area penyedia yang cocok dengan `"Coblong"` | `PASS` |
| **TC-SRC-06** | AC-02 | Positif | Memfilter layanan berdasarkan radius jangkauan (`radiusKm=5`) | Penyedia A memiliki radius `10 km`, Penyedia B memiliki area `"Kecamatan Sukajadi"` dengan radius `5 km` | Kirim `GET /api/services/search?radiusKm=5` | Respons HTTP `200 OK`, hanya mengembalikan layanan dengan `serviceAreas` yang mendukung jangkauan `<= 5 km` | `PASS` |
| **TC-SRC-07** | AC-02 | Positif | Memfilter layanan dengan kombinasi kategori, lokasi, dan radius secara bersamaan | Tersedia layanan lintas kategori dan lokasi | Kirim `GET /api/services/search?categoryId=<uuid-ac>&location=Sukajadi&radiusKm=10` | Respons HTTP `200 OK`, hanya mengembalikan layanan yang memenuhi ketiga kriteria sekaligus | `PASS` |
| **TC-SRC-08** | AC-03 | Positif | Menampilkan pesan kondisi kosong saat kata kunci tidak cocok dengan layanan mana pun | Layanan aktif tersedia di direktori | Kirim `GET /api/services/search?q=jasa-tidak-ada-xyz` | Respons HTTP `200 OK`, `services = []`, `total = 0`; UI menampilkan pesan *"Tidak ada layanan jasa yang cocok"* | `PASS` |
| **TC-SRC-09** | AC-03 | Positif | Menampilkan kondisi kosong saat kombinasi lokasi dan radius tidak terpenuhi | Penyedia di `"Coblong"` hanya memiliki radius `10 km` | Kirim `GET /api/services/search?location=Coblong&radiusKm=5` | Respons HTTP `200 OK`, `services = []`, `total = 0`; layanan di luar radius `5 km` tidak ditampilkan | `PASS` |
| **TC-SRC-10** | AC-03 | Negatif | Menolak permintaan pencarian jika format `categoryId` bukan UUID valid | Endpoint pencarian aktif | Kirim `GET /api/services/search?categoryId=bukan-uuid` | Respons HTTP `400 Bad Request`, `error.code = "INVALID_CATEGORY_ID"` | `PASS` |
| **TC-SRC-11** | AC-03 | Negatif | Menolak permintaan pencarian jika `radiusKm` bernilai `0`, negatif, bukan angka, atau `> 200` | Endpoint pencarian aktif | Kirim `GET /api/services/search?radiusKm=0` dan `GET /api/services/search?radiusKm=abc` | Respons HTTP `400 Bad Request`, `error.code = "INVALID_RADIUS"` | `PASS` |
| **TC-SRC-12** | AC-04 | Positif | Mengubah kata kunci sambil mempertahankan filter kategori dan lokasi yang sudah aktif | Filter awal `q=Atap`, `categoryId=<uuid-rumah>`, `location=Coblong` | Ubah `q` menjadi `""` atau kata kunci lain tanpa menghapus `categoryId` dan `location` | Parameter `categoryId` dan `location` tetap aktif pada query dan hasil menyesuaikan tanpa mengulang dari awal | `PASS` |
| **TC-SRC-13** | AC-04 | Positif | Mengubah radius dari `5 km` ke `15 km` saat lokasi `"Coblong"` tetap aktif | Filter awal `location=Coblong&radiusKm=5` menghasilkan `0` layanan | Ubah `radiusKm` menjadi `15` dengan `location=Coblong` tetap dipertahankan | Respons HTTP `200 OK`, layanan di Coblong dengan radius `10 km` langsung muncul | `PASS` |
| **TC-SRC-14** | AC-05 | Positif | Menghapus satu filter tertentu (misal hapus `location`) sambil menjaga filter lain tetap aktif | Filter aktif `q=AC` dan `location=Coblong` | Hapus filter `location` (set `location=""`), kirim `GET /api/services/search?q=AC` | Layanan `"AC"` dari seluruh area (termasuk Sukajadi) kembali muncul | `PASS` |
| **TC-SRC-15** | AC-05 | Positif | Mereset seluruh kriteria pencarian ke kondisi awal katalog | Filter aktif kombinasi `q`, `categoryId`, `location`, `radiusKm` | Reset semua filter ke kosong, kirim `GET /api/services/search` | Respons HTTP `200 OK`, seluruh layanan publik aktif kembali ditampilkan dan `filters = {}` | `PASS` |

---

## 3. Ringkasan Hasil Eksekusi Pengujian (`TPR-36`)

- **Tanggal Eksekusi**: 5 Desember 2026
- **File Pengujian Otomatis**: `backend/src/tests/service-search.test.ts`
- **Perintah**: `cd backend && npm run test:tpr36` (khusus `TPR-36`) atau `npm run test:tpr139` (spesifikasi `TPR-139`)
- **Metode**: Pengujian integrasi router Express (`createServiceRouter`) dengan data layanan dan profil lokasi penyedia in-memory melalui `setServiceListingStoreForTesting`.

| Ref AC | Test Case | Hasil |
| :--- | :--- | :--- |
| AC-01 | `TC-SRC-01`, `TC-SRC-02`, `TC-SRC-03` | 3/3 PASS |
| AC-02 | `TC-SRC-04`, `TC-SRC-05`, `TC-SRC-06`, `TC-SRC-07` | 4/4 PASS |
| AC-03 | `TC-SRC-08`, `TC-SRC-09`, `TC-SRC-10`, `TC-SRC-11` | 4/4 PASS |
| AC-04 | `TC-SRC-12`, `TC-SRC-13` | 2/2 PASS |
| AC-05 | `TC-SRC-14`, `TC-SRC-15` | 2/2 PASS |
| **Total** | **15 test case** | **15/15 PASS, 0 FAIL** |

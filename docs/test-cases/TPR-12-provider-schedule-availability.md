# Dokumen Test Case Pengelolaan Jadwal dan Ketersediaan (PBI-12 / TPR-12)

- **Kode PBI / Issue:** `PBI-12` / `TPR-12` (Subtask `TPR-69`, `TPR-70`, `TPR-71`, `TPR-72`, `TPR-144`)
- **Aktor Utama:** Penyedia Jasa (`role = 'provider'`) dan Pelanggan (`role = 'customer'`)
- **User Story:** *Sebagai penyedia jasa, saya ingin mengelola jadwal kerja dan ketersediaan agar pelanggan dapat memesan pada waktu yang tepat.*

---

## 1. Pemetaan Kriteria Penerimaan (Acceptance Criteria)

| Kode AC | Kriteria Penerimaan (Acceptance Criteria) | ID Test Case Terkait |
| :--- | :--- | :--- |
| **AC-01** | Penyedia dapat menambahkan jadwal kerja, slot harian, dan waktu libur. | `TC-SCH-01`, `TC-SCH-02`, `TC-SCH-04`, `TC-SCH-09` |
| **AC-02** | Sistem menampilkan slot yang tersedia untuk pelanggan. | `TC-SCH-10`, `TC-SCH-11` |
| **AC-03** | Penyedia dapat mengubah jadwal dan ketersediaan. | `TC-SCH-02`, `TC-SCH-03`, `TC-SCH-06`, `TC-SCH-09` |
| **AC-04** | Penyedia dapat menghapus atau menutup slot yang belum dipesan. | `TC-SCH-06`, `TC-SCH-07`, `TC-SCH-08` |
| **AC-05** | Sistem mencegah bentrok jadwal dan melindungi booking yang sudah dikonfirmasi. | `TC-SCH-03`, `TC-SCH-05`, `TC-SCH-08`, `TC-SCH-11` |

---

## 2. Daftar Skenario Test Case

| ID Test Case | Kategori Uji | Skenario Pengujian | Prasyarat (Precondition) | Langkah Pengujian & Data Uji | Hasil yang Diharapkan (Expected Result) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-SCH-01** | Positif (Read) | Penyedia membuka kalender jadwal bulan berjalan | Penyedia sudah login dan memiliki profil penyedia. | 1. Buka `/provider/dashboard/schedule`.<br>2. Panggil `GET /api/providers/me/availability?from=2026-12-01&to=2026-12-31`. | Status `200 OK`. Mengembalikan `operatingHours`, daftar `days`, jumlah slot tersedia/terisi/ditutup, serta alasan libur milik penyedia. |
| **TC-SCH-02** | Positif (Update) | Penyedia mengubah jam operasional mingguan | Penyedia login. Tidak ada booking aktif yang bertentangan. | 1. Ubah jam Senin menjadi `08:00–18:00` pada editor jadwal mingguan.<br>2. Klik **Simpan Jadwal Mingguan** (`PATCH /api/providers/me/availability/schedule`). | Status `200 OK`. Jam operasional tersimpan dan slot baru muncul pada kalender tanggal mendatang. |
| **TC-SCH-03** | Negatif (Konflik Booking) | Perubahan jam mingguan yang memotong booking aktif ditolak | Terdapat booking `accepted` pukul `16.00–17.00` pada hari Senin. | 1. Ubah jam tutup Senin menjadi `15:00`.<br>2. Simpan perubahan. | Status `409 Conflict` (`SCHEDULE_CONFLICT_WITH_BOOKINGS`). Jam operasional tidak berubah dan pengguna melihat pesan agar menyelesaikan booking terlebih dahulu. |
| **TC-SCH-04** | Positif (Create) | Penyedia menandai waktu libur satu hari | Penyedia login. Tanggal target tidak memiliki booking aktif. | 1. Pilih tanggal pada kalender.<br>2. Klik **Tandai Libur**, isi alasan, lalu simpan (`POST /api/providers/me/availability/time-off`). | Status `201 Created`. Tanggal ditandai libur, seluruh slotnya hilang dari ketersediaan publik, dan alasan hanya terlihat oleh pemilik. |
| **TC-SCH-05** | Negatif (Konflik Booking) | Waktu libur ditolak jika masih ada booking aktif | Terdapat booking aktif pada salah satu tanggal dalam rentang libur. | 1. Tandai libur rentang tanggal yang memuat booking aktif.<br>2. Kirim `POST /api/providers/me/availability/time-off`. | Status `409 Conflict` (`TIME_OFF_CONFLICT_WITH_BOOKINGS`). Tidak ada baris libur yang dibuat. |
| **TC-SCH-06** | Positif (Delete) | Penyedia membuka kembali tanggal libur | Tanggal target sebelumnya ditandai libur. | 1. Pilih tanggal libur.<br>2. Klik **Buka Kembali Tanggal Ini** (`DELETE /api/providers/me/availability/time-off/:date`). | Status `200 OK`. Tanggal kembali mengikuti jadwal mingguan dan slot tambahan yang tersimpan. |
| **TC-SCH-07** | Positif (Close Slot) | Penyedia menutup slot yang belum dipesan | Slot berstatus `available` pada tanggal mendatang. | 1. Klik slot pada panel detail tanggal.<br>2. Konfirmasi penutupan (`PATCH /api/providers/me/availability/slots` dengan `isAvailable=false`). | Status `200 OK`. Slot berubah menjadi `closed` dan tidak dapat dipilih pelanggan. |
| **TC-SCH-08** | Negatif (Proteksi Booking) | Slot dengan booking aktif tidak dapat ditutup | Slot memiliki booking `pending_provider_confirmation` atau `accepted`. | 1. Klik slot berstatus booking aktif.<br>2. Kirim permintaan penutupan slot. | Sistem menolak dengan `409 Conflict` (`SLOT_PROTECTED_BY_BOOKING`). Booking tetap utuh dan slot tetap berstatus `booked`. |
| **TC-SCH-09** | Positif (Slot Tambahan) | Penyedia menambah slot pada hari yang biasanya tutup | Hari Minggu ditutup pada jadwal mingguan. | 1. Pilih hari Minggu mendatang.<br>2. Klik **Tambah Slot**, isi `09:00–10:00`, lalu simpan. | Status `200 OK`. Slot tambahan muncul sebagai `isCustom=true` dan dapat dipesan pelanggan pada tanggal tersebut. |
| **TC-SCH-10** | Positif (Read Publik) | Pelanggan melihat ketersediaan penyedia | Profil penyedia berstatus publik. | 1. Panggil `GET /api/providers/:id/availability?from=...&to=...` tanpa sesi. | Status `200 OK`. Slot mengembalikan status `available`, `booked`, atau `closed`; alasan libur tidak disertakan. |
| **TC-SCH-11** | Negatif (Booking) | Booking pada slot terisi/ditutup ditolak | Slot target berstatus `booked` atau `closed`. | 1. Kirim `POST /api/bookings` dengan `workTime` slot tersebut. | Status `409 Conflict` (`BOOKING_SLOT_UNAVAILABLE`). Booking tidak dibuat dan pelanggan diminta memilih slot lain. |
| **TC-SCH-12** | Negatif (Otorisasi) | Customer/anon tidak dapat mengelola jadwal penyedia | Pengguna login sebagai customer atau tanpa sesi. | 1. Panggil `PATCH /api/providers/me/availability/schedule` atau endpoint mutasi ketersediaan lainnya. | Status `401 NO_SESSION` atau `403 FORBIDDEN`. Endpoint baca publik tetap dapat diakses tanpa login. |
| **TC-SCH-13** | Negatif (Validasi) | Tanggal lampau dan rentang berlebihan ditolak | Penyedia login. | 1. Tandai libur pada tanggal kemarin.<br>2. Minta ketersediaan lebih dari 62 hari. | Status `400` (`TIME_OFF_DATE_IN_PAST` / `AVAILABILITY_RANGE_TOO_LONG`) dengan pesan yang jelas. |

---

## 3. Hasil Eksekusi Pengujian Otomatis

Pengujian otomatis diimplementasikan pada `backend/src/tests/provider-availability.test.ts` dan dijalankan dengan:

```bash
cd backend
npm run test:tpr12
```

| ID Test Case | Metode & Endpoint / Fungsi | Hasil Aktual (Actual Result) | Status |
| :--- | :--- | :--- | :---: |
| **TC-SCH-01** | `buildDayAvailability` / `GET availability` (logic) | Slot mingguan terbentuk, booking aktif berstatus `booked`, dan hitungan tersedia benar. | **PASS** |
| **TC-SCH-02** | `findBookingScheduleConflicts` | Perubahan jam mingguan yang masih memuat booking valid diterima oleh pemeriksaan konflik. | **PASS** |
| **TC-SCH-03** | `updateMyOperatingHours` | Mengembalikan `SCHEDULE_CONFLICT_WITH_BOOKINGS` dan tidak memanggil penyimpanan saat booking berada di luar jam baru. | **PASS** |
| **TC-SCH-04** | `createTimeOff` | Membuat pengecualian libur ketika tidak ada booking aktif. | **PASS** (unit) |
| **TC-SCH-05** | `createTimeOff` | Mengembalikan `TIME_OFF_CONFLICT_WITH_BOOKINGS` dan tidak menyimpan baris libur saat ada booking aktif. | **PASS** |
| **TC-SCH-06** | `buildDayAvailability` | Hari libur menghilangkan seluruh slot dan mengembalikan alasan hanya untuk pemilik. | **PASS** |
| **TC-SCH-07** | `buildDayAvailability` | Slot dengan override `closed` berstatus `closed` dan tidak dihitung tersedia. | **PASS** |
| **TC-SCH-08** | `updateSlotAvailability` | Mengembalikan `SLOT_PROTECTED_BY_BOOKING` dan tidak menutup slot yang memiliki booking. | **PASS** |
| **TC-SCH-09** | `buildDayAvailability` | Override `open` menghasilkan slot tambahan `isCustom=true` pada hari yang biasanya tutup. | **PASS** |
| **TC-SCH-10** | `buildDayAvailability` + endpoint publik | Status slot publik tersedia dan alasan libur tidak diekspos. | **PASS** (unit) |
| **TC-SCH-11** | `assertBookingSlotAvailable` + trigger database | Booking pada slot terisi/ditutup ditolak `409 BOOKING_SLOT_UNAVAILABLE`. | **PASS** (logic + DB guard) |
| **TC-SCH-12** | Middleware `requireProviderRole` | Mutasi jadwal hanya untuk penyedia; endpoint publik tetap terbuka. | **PASS** |
| **TC-SCH-13** | Validasi service/route | Tanggal lampau dan rentang melebihi batas ditolak dengan kode error yang sesuai. | **PASS** |

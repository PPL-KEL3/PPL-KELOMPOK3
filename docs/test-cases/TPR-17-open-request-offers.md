# Dokumen Test Case: Pengelolaan Penawaran atas Permintaan Terbuka (`TPR-17` / `PBI-17`)

- **PBI Key**: `TPR-17` (PBI-17: Sebagai penyedia jasa, saya ingin mengelola penawaran atas permintaan terbuka agar dapat menawarkan layanan sesuai kebutuhan pelanggan)
- **Subtask Halaman UI**: `TPR-89` (Membuat halaman penawaran pada permintaan terbuka)
- **Subtask Backend CRUD**: `TPR-90` (Membuat endpoint CRUD penawaran penyedia)
- **Subtask Validasi**: `TPR-91` (Membuat validasi harga dan status penawaran)
- **Subtask Test Case**: `TPR-147` (Menyusun test case pengajuan dan pengelolaan penawaran penyedia jasa)
- **Subtask Pengujian**: `TPR-92` (Menguji alur penawaran dan pemilihan)
- **PIC / Pengembang**: Rendy Putra Setiawan

---

## 1. Pemetaan Acceptance Criteria (`TPR-17`)

| Kode AC | Pernyataan Acceptance Criteria | Cakupan Test Case |
| :--- | :--- | :--- |
| **AC-01** | Penyedia dapat mengajukan penawaran pada permintaan jasa terbuka. | `TC-OFR-01`, `TC-OFR-02`, `TC-OFR-03` |
| **AC-02** | Pelanggan dapat melihat penawaran yang masuk dan rincian harganya. | `TC-OFR-04` |
| **AC-03** | Penyedia dapat mengubah penawaran sebelum dipilih pelanggan. | `TC-OFR-05` |
| **AC-04** | Penyedia dapat menarik penawaran yang belum dipilih. | `TC-OFR-06` |
| **AC-05** | Sistem mencegah perubahan pada penawaran yang sudah dipilih dan membentuk booking. | `TC-OFR-07`, `TC-OFR-08`, `TC-OFR-09` |

---

## 2. Matriks Detail Test Case (`TC-OFR-01` s.d. `TC-OFR-09`)

| ID Test Case | Ref AC | Jenis Uji | Skenario | Hasil yang Diharapkan | Status (`TPR-92`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TC-OFR-01** | AC-01 | Positif | Penyedia mengajukan penawaran valid pada permintaan terbuka | HTTP `201 Created`, status `pending`, harga & deskripsi tersimpan | `PASS` |
| **TC-OFR-02** | AC-01 | Negatif | Menolak harga penawaran di bawah Rp 1.000 atau deskripsi < 10 karakter | HTTP `400 Bad Request` (`VALIDATION_ERROR`) | `PASS` |
| **TC-OFR-03** | AC-01 | Negatif | Menolak duplikasi penawaran aktif oleh penyedia yang sama pada 1 permintaan | HTTP `409 Conflict` (`OFFER_ALREADY_EXISTS`) | `PASS` |
| **TC-OFR-04** | AC-02 | Positif | Pelanggan melihat daftar penawaran masuk beserta rincian harganya | HTTP `200 OK`, daftar memuat `providerName`, `price`, `message` | `PASS` |
| **TC-OFR-05** | AC-03 | Positif | Penyedia mengubah harga dan deskripsi penawaran berstatus `pending` | HTTP `200 OK`, data penawaran terbarui | `PASS` |
| **TC-OFR-06** | AC-04 | Positif | Penyedia menarik penawaran berstatus `pending` | HTTP `200 OK`, status berubah menjadi `withdrawn` | `PASS` |
| **TC-OFR-07** | AC-05 | Negatif | Sistem menolak perubahan (`PATCH`) pada penawaran yang sudah `accepted` / terikat booking | HTTP `409 Conflict` (`OFFER_ALREADY_ACCEPTED`) | `PASS` |
| **TC-OFR-08** | AC-05 | Negatif | Sistem menolak penarikan (`withdraw`) pada penawaran yang sudah `accepted` / terikat booking | HTTP `409 Conflict` (`OFFER_ALREADY_ACCEPTED`) | `PASS` |
| **TC-OFR-09** | AC-05 | Negatif | Mencegah penyedia lain mengubah/menarik penawaran milik penyedia A | HTTP `403 Forbidden` (`OFFER_FORBIDDEN`) | `PASS` |

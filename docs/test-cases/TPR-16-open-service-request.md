# Dokumen Test Case UI/UX: Pengelolaan Permintaan Jasa Terbuka (`TPR-16`)

- **PBI**: TPR-16 — Open Service Request Management.
- **Subtask**: TPR-146 — Menyusun test case pengelolaan permintaan jasa terbuka.
- **Pelaksanaan pengujian**: TPR-88.
- **Epic**: TPR-124 — Booking & Service Requests.
- **Sprint**: TPR Sprint 2.
- **PIC PBI**: Arsyanova Dewanto.
- **Priority subtask**: High.
- **Story Point PBI**: 8.
- **Role**: Customer; Provider untuk skenario keterlihatan permintaan.
- **Metode**: manual melalui tampilan aplikasi dan kontrol browser biasa.
- **Status**: belum dieksekusi.

> “Sebagai pelanggan, saya ingin mengelola permintaan jasa terbuka agar penyedia dapat mengajukan penawaran sesuai kebutuhan saya.”

## 1. Lingkup dan Format

**Seluruh langkah dilakukan melalui UI/UX:** login, klik menu/tombol, isi kolom, buka tab, muat ulang halaman, gunakan keyboard, dan amati informasi di layar. Dokumen ini tidak menggunakan panggilan API, SQL, DevTools, manipulasi data, pemeriksaan penyimpanan internal, atau penyisipan sesi.

Struktur isi mengikuti dokumen TPR-145 (`TPR-15-recurring-service-plan.md`). Format ID mengikuti template tim `TPR-9-TPR-10-Format-Test-Case.xlsx`:

- Scenario ID: `TS.OSR.011`–`TS.OSR.018`.
- Case ID: `TC.OSR.<scenario>.<nomor>`, misalnya `TC.OSR.011.001`.
- Prefix **OSR**: Open Service Request.
- Kolom **Issue** berisi referensi PBI dan PIC, bukan tiket defect yang dibuat-buat.
- Jenis uji: **Positif**, **Negatif**, atau **Hak Akses**.

**Revisi UI-only:** isi dan penomoran case pada dokumen ini menggantikan rancangan campuran sebelumnya. Jangan memakai pemetaan atau hasil versi lama sebagai bukti eksekusi versi ini.

Keberhasilan simpan dinilai dari pesan dan data yang tetap terlihat setelah halaman dibuka ulang, bukan dari pemeriksaan teknis di luar UI. Aksi yang disembunyikan hanya membuktikan pembatasan pada tampilan; dokumen ini tidak mengklaim pembuktian penolakan backend.

## 2. Tampilan yang Menjadi Acuan

| Bagian | Tampilan aktual |
|---|---|
| Halaman Customer | Menu **Permintaan Terbuka**, alamat `/customer/open-requests`, judul **Permintaan Jasa Terbuka** |
| Daftar | Kartu berisi nomor permintaan pendek, kebutuhan, lokasi/area, anggaran dan status |
| Daftar kosong | **Belum ada permintaan jasa terbuka.** dan **Buat Permintaan Pertama** |
| Pembuatan | **Buat Permintaan Terbuka**; form **Buat Permintaan Terbuka** |
| Field | **Kebutuhan jasa \***, **Lokasi / Area pengerjaan \***, **Anggaran (Rp) \*** |
| Tombol form | **Simpan Permintaan**, **Batal** |
| Pembaruan | **Ubah permintaan** pada kartu yang memenuhi syarat; form **Ubah Permintaan** |
| Pembatalan | **Batalkan permintaan**, **Konfirmasi Batalkan permintaan**, **Kembali** |
| Status | **Terbuka**, **Dibatalkan**, **Terikat booking** |
| Booking terkait | **Lihat booking terkait** jika hubungan booking tersedia |
| Pemuatan | **Muat ulang**, indikator **Memuat permintaan...** |
| Pesan berhasil | **Permintaan berhasil disimpan.**, **Permintaan berhasil diperbarui.**, **Status permintaan diperbarui: Dibatalkan.** |

Detail kebutuhan ditampilkan langsung pada kartu. Jangan mencari tombol detail permintaan yang tidak ada. Lokasi berupa teks area/kota; tidak ada pemilih koordinat atau daftar kota yang wajib dipakai.

Acuan inspeksi: halaman `frontend/src/app/customer/open-requests/page.tsx`, komponen `OpenRequestsClient.tsx` dan `OpenRequestForm.tsx` pada `frontend/src/components/customer/open-requests/`, serta `frontend/src/types/open-request.ts`. TPR-86/87 dijadikan acuan aturan isian dan kondisi aksi, **bukan** langkah pengujian di luar layar.

## 3. Persiapan dan Data Uji

| Data | Cara menyiapkan / isi |
|---|---|
| Customer A dan Customer B | Dua akun uji berbeda yang dapat login melalui halaman **Login**. Jangan mencantumkan password dalam bukti. |
| Customer kosong | Akun uji khusus yang belum pernah membuat permintaan, termasuk yang dibatalkan. Daftarkan akun baru lewat UI bila diperlukan; jangan menghapus histori pengguna. |
| Provider uji | Akun Provider yang dapat login. Kriteria relevansi dan halaman pembacaan permintaan belum tersedia, sehingga skenario tersebut BLOCKED. |
| Data valid | Kebutuhan: `[TPR88-<run>-<case>] Perbaiki keran dapur bocor.`; lokasi: `Coblong, Bandung`; anggaran: `250000`. Gunakan penanda berbeda untuk tiap case. |
| Data perubahan | Kebutuhan dengan penanda baru; lokasi `Dago, Bandung`; anggaran `300000`. |
| Permintaan terbuka | Buat melalui form memakai Customer A; pastikan kartu menampilkan **Terbuka**. Gunakan permintaan baru untuk tiap case yang mengubah status/data. |
| Permintaan dibatalkan | Buat permintaan uji baru, lalu batalkan melalui dialog konfirmasi pada UI. |
| Teks panjang | Siapkan teks sintetis yang panjangnya diketahui: kebutuhan 3001 karakter dan lokasi 256 karakter. Tempel sebagai isian biasa; bukan menjalankan script. |
| Permintaan terikat booking | Memerlukan data yang hubungan booking-nya benar-benar terlihat di aplikasi. Belum ada alur UI pengaitan permintaan dengan booking; case terkait BLOCKED sampai data/alur tersebut tersedia. |

### Aturan pelaksanaan

1. Login sebagai Customer yang sesuai dan buka menu **Permintaan Terbuka**.
2. Catat nomor pendek/penanda kartu, kebutuhan, lokasi, anggaran, dan status sebelum aksi. Ambil screenshot sebelum/sesudah jika diperlukan.
3. Gunakan permintaan terpisah untuk edit dan pembatalan. Jangan mengubah permintaan pengguna lain.
4. Setelah simpan, periksa pesan berhasil lalu muat ulang halaman dan cari kartu yang sama berdasarkan penanda.
5. Setelah validasi menolak isian, periksa feedback pada form dan pastikan tidak ada kartu baru/perubahan tampilan dari percobaan tersebut.
6. Nominal dimasukkan tanpa pemisah ribuan. Anggaran nol diizinkan; angka negatif dan pecahan tidak valid. Kebutuhan maksimal 3000 karakter dan lokasi maksimal 255 karakter.
7. Jika browser membatasi input tidak valid, catat pembatasan itu sebagai feedback UI. **Jangan melewatinya melalui alat lain.**
8. Jika lingkungan/akun belum tersedia, catat BLOCKED dengan alasan aktual. Jangan menyatakan PASS tanpa menjalankan langkah.
9. Akhiri hanya permintaan uji yang masih bisa dibatalkan melalui UI. Histori dibatalkan tetap tersimpan. Jangan menghapus histori atau mengubah booking demi membersihkan data.

## 4. Pemetaan Acceptance Criteria

| Kode AC | Pernyataan Acceptance Criteria | Case ID |
|---|---|---|
| AC-01 | Pelanggan dapat membuat permintaan terbuka dengan kebutuhan, lokasi, dan anggaran. | `TC.OSR.011.001`–`TC.OSR.011.004`; `TC.OSR.012.001`–`TC.OSR.012.011`; `TC.OSR.018.001`, `TC.OSR.018.003` |
| AC-02 | Permintaan tersimpan dan dapat dilihat oleh penyedia yang relevan. | Informasi/persistensi di UI Customer: `TC.OSR.013.001`–`TC.OSR.013.002`; keterlihatan Provider: `TC.OSR.013.003` BLOCKED |
| AC-03 | Pelanggan dapat memperbarui permintaan yang masih terbuka. | `TC.OSR.014.001`–`TC.OSR.014.005` |
| AC-04 | Pelanggan dapat membatalkan atau menutup permintaan yang belum diproses menjadi booking. | `TC.OSR.015.001`–`TC.OSR.015.004`; `TC.OSR.018.002` |
| AC-05 | Sistem menolak perubahan setelah permintaan terikat dengan booking, kecuali melalui alur yang diizinkan. | Pemeriksaan pembatasan/relasi pada UI: `TC.OSR.016.001`–`TC.OSR.016.002` BLOCKED; bukan bukti penolakan di luar UI |
| Pendukung akses UI | Login dan pemisahan tampilan antar-Customer; referensi TPR-85/86 | `TC.OSR.017.001`–`TC.OSR.017.002` |

AC-02 tidak terbukti penuh hanya karena permintaan terlihat oleh Customer. AC-05 tidak digantikan dengan permintaan berstatus Dibatalkan atau booking biasa yang tidak terkait permintaan.

## 5. Daftar Test Case UI/UX

### TS.OSR.011 — Membuka Halaman dan Form

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.011 | TC.OSR.011.001 | AC-01 | Positif | Membuka halaman permintaan | Customer A login | 1. Dari dashboard, klik **Permintaan Terbuka**.<br>2. Periksa judul dan menu. | Halaman **Permintaan Jasa Terbuka** terbuka; menu Permintaan Terbuka ditandai aktif. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.011 | TC.OSR.011.002 | AC-01 | Positif | Tampilan ketika belum memiliki permintaan | Customer kosong login | 1. Buka Permintaan Terbuka.<br>2. Baca pesan.<br>3. Klik **Buat Permintaan Pertama**. | Pesan **Belum ada permintaan jasa terbuka.** terlihat; tombol membuka form pembuatan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.011 | TC.OSR.011.003 | AC-01 | Positif | Membuka form dan memeriksa field | Halaman permintaan terbuka | 1. Klik **Buat Permintaan Terbuka**.<br>2. Periksa label, tanda wajib, petunjuk, dan tombol. | Form menampilkan Kebutuhan jasa, Lokasi / Area pengerjaan, Anggaran (Rp), Simpan Permintaan, dan Batal dengan jelas. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.011 | TC.OSR.011.004 | AC-01 | Positif | Membatalkan pengisian form | Form terbuka; penanda uji baru | 1. Isi data valid.<br>2. Klik **Batal**.<br>3. Muat ulang halaman dan cari penanda tadi. | Form tertutup; tidak ada kartu baru untuk data yang tidak disimpan. | NOT RUN | TPR-16 / Arsyanova Dewanto |

### TS.OSR.012 — Mengisi dan Menyimpan Permintaan

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.012 | TC.OSR.012.001 | AC-01 | Positif | Menyimpan data valid | Customer A; form terbuka; penanda baru | 1. Isi kebutuhan dengan data valid.<br>2. Isi lokasi **Coblong, Bandung**.<br>3. Isi anggaran **250000**.<br>4. Klik **Simpan Permintaan**. | Pesan **Permintaan berhasil disimpan.** terlihat; form tertutup; kartu menampilkan isian dan status **Terbuka**. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.002 | AC-01 | Negatif | Kebutuhan kosong | Form terbuka; lokasi/anggaran valid | 1. Biarkan Kebutuhan jasa kosong.<br>2. Klik Simpan Permintaan. | Feedback **Jelaskan kebutuhan jasa Anda.** tampil; tidak ada permintaan baru. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.003 | AC-01 | Negatif | Lokasi kosong | Form terbuka; kebutuhan/anggaran valid | 1. Biarkan Lokasi / Area pengerjaan kosong.<br>2. Klik Simpan Permintaan. | Feedback **Isi lokasi atau area pengerjaan.** tampil; tidak ada permintaan baru. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.004 | AC-01 | Negatif | Anggaran kosong | Form terbuka; kebutuhan/lokasi valid | 1. Biarkan Anggaran kosong.<br>2. Klik Simpan Permintaan. | Feedback **Isi anggaran dalam Rupiah.** tampil; tidak ada permintaan baru. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.005 | AC-01 | Negatif | Kebutuhan hanya spasi | Form terbuka; field lain valid | 1. Isi kebutuhan dengan beberapa spasi atau baris kosong.<br>2. Klik Simpan Permintaan. | Kebutuhan dianggap belum diisi; error terlihat dan permintaan tidak ditambahkan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.006 | AC-01 | Negatif | Lokasi hanya spasi | Form terbuka; field lain valid | 1. Isi lokasi dengan beberapa spasi.<br>2. Klik Simpan Permintaan. | Lokasi dianggap belum diisi; error terlihat dan permintaan tidak ditambahkan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.007 | AC-01 | Negatif | Anggaran negatif | Form terbuka; kebutuhan/lokasi valid | 1. Coba isi anggaran **-1**.<br>2. Klik simpan bila nilai dapat dimasukkan. | Input dibatasi atau feedback nominal tidak valid muncul; permintaan tidak berhasil ditambahkan. Jangan melewati pembatasan browser. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.008 | AC-01 | Negatif | Anggaran pecahan | Form terbuka; kebutuhan/lokasi valid | 1. Coba isi anggaran **250000.5** mengikuti cara input browser.<br>2. Klik simpan bila nilai diterima kolom. | Input dibatasi atau feedback bahwa anggaran harus bulat muncul; tidak ada kartu baru dari nilai pecahan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.009 | AC-01 | Negatif | Kebutuhan terlalu panjang | Teks sintetis 3001 karakter; field lain valid | 1. Tempel teks ke Kebutuhan jasa.<br>2. Klik Simpan Permintaan.<br>3. Periksa feedback. | Pengisian dibatasi atau pesan batas **3000 karakter** terlihat; isian berlebih tidak berhasil disimpan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.010 | AC-01 | Negatif | Lokasi terlalu panjang | Teks sintetis 256 karakter; field lain valid | 1. Tempel teks ke Lokasi / Area pengerjaan.<br>2. Klik Simpan Permintaan. | Pengisian dibatasi atau pesan batas **255 karakter** terlihat; isian berlebih tidak berhasil disimpan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.012 | TC.OSR.012.011 | AC-01 | Positif | Menyimpan anggaran nol | Form terbuka; penanda baru; kebutuhan/lokasi valid | 1. Isi Anggaran **0**.<br>2. Klik Simpan Permintaan.<br>3. Periksa kartu. | Permintaan berhasil ditambahkan dengan anggaran nol dalam tampilan Rupiah, bukan dianggap field kosong. | NOT RUN | TPR-16 / Arsyanova Dewanto |

### TS.OSR.013 — Membaca Permintaan dan Keterlihatan Provider

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.013 | TC.OSR.013.001 | AC-02 | Positif | Informasi kartu sesuai isian | Permintaan A sudah dibuat; isian dicatat | 1. Cari kartu berdasarkan penanda kebutuhan.<br>2. Baca kebutuhan, lokasi, anggaran, dan status pada kartu. | Informasi kartu sesuai isian yang disimpan dan status permintaan yang terakhir dikonfirmasi. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.013 | TC.OSR.013.002 | AC-02 | Positif | Permintaan tetap terlihat setelah dibuka ulang | Permintaan uji baru; nomor/penanda dan isian dicatat | 1. Muat ulang halaman dengan tombol browser.<br>2. Klik menu lain lalu kembali ke Permintaan Terbuka.<br>3. Cari kartu yang sama. | Kartu tetap tersedia dengan kebutuhan, lokasi, nominal, dan status yang sama; bukan hanya tampilan sementara setelah simpan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.013 | TC.OSR.013.003 | AC-02 | Positif | Provider relevan melihat permintaan | Belum tersedia halaman/alur baca Provider dan kriteria relevansi | Setelah fitur tersedia: 1. Customer membuat permintaan melalui form.<br>2. Logout lalu login sebagai Provider yang relevan menurut aturan resmi.<br>3. Buka menu permintaan yang disediakan.<br>4. Cari penanda permintaan tersebut. | Permintaan terlihat melalui tampilan Provider yang berhak dengan informasi kebutuhan yang sesuai. Tidak diganti dengan melihat daftar sebagai Customer. | BLOCKED | TPR-16 / Arsyanova Dewanto |

### TS.OSR.014 — Mengubah Permintaan Terbuka

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.014 | TC.OSR.014.001 | AC-03 | Positif | Form edit berisi data sebelumnya | Permintaan A berstatus Terbuka; data awal dicatat | 1. Klik **Ubah permintaan** pada kartu yang dipilih.<br>2. Periksa ketiga field. | Form **Ubah Permintaan** berisi kebutuhan, lokasi, dan nominal milik kartu yang dipilih. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.014 | TC.OSR.014.002 | AC-03 | Positif | Menyimpan perubahan valid | Permintaan terbuka terpisah; nomor/penanda awal dicatat | 1. Buka edit.<br>2. Ubah kebutuhan, lokasi menjadi **Dago, Bandung**, dan anggaran menjadi **300000**.<br>3. Klik simpan.<br>4. Muat ulang halaman. | Pesan **Permintaan berhasil diperbarui.** muncul; kartu permintaan yang sama menampilkan nilai terbaru dan tetap Terbuka. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.014 | TC.OSR.014.003 | AC-03 | Positif | Batal tidak menyimpan draft edit | Permintaan terbuka; data awal dicatat | 1. Buka edit.<br>2. Ubah isian.<br>3. Klik **Batal**.<br>4. Buka edit kembali. | Form menampilkan data awal; perubahan yang belum disimpan tidak tampil pada kartu. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.014 | TC.OSR.014.004 | AC-03 | Negatif | Edit dengan field wajib kosong | Permintaan terbuka; data awal dicatat | 1. Buka edit dan kosongkan satu field wajib.<br>2. Klik simpan.<br>3. Periksa error; klik Batal dan baca kartu.<br>4. Ulangi dengan field wajib lainnya memakai data awal. | Error field yang sesuai terlihat; isian tidak valid tidak menggantikan data sebelumnya. Catat hasil tiap field secara terpisah pada bukti case. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.014 | TC.OSR.014.005 | AC-03 | Negatif | Menyimpan dari form yang sudah tertinggal | Dua tab browser login sebagai A; permintaan terbuka yang sama | 1. Tab 1 buka edit dan isi draft, jangan simpan.<br>2. Tab 2 buka permintaan yang sama, ubah anggaran dan simpan.<br>3. Kembali Tab 1 dan klik simpan.<br>4. Baca feedback lalu kembali ke daftar. | Pesan konflik/perubahan data terlihat; draft Tab 1 tidak menimpa hasil Tab 2; pengguna diminta membuka ulang data terbaru. Pemeriksaan hanya melalui pesan dan kartu. | NOT RUN | TPR-16 / Arsyanova Dewanto |

### TS.OSR.015 — Membatalkan Permintaan Sebelum Booking

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.015 | TC.OSR.015.001 | AC-04 | Positif | Dialog mengacu ke permintaan yang dipilih | Permintaan terbuka tanpa booking | 1. Klik **Batalkan permintaan** pada kartu.<br>2. Baca kebutuhan, status terakhir, penjelasan dampak dan tombol. | Dialog menampilkan permintaan yang benar serta pilihan **Konfirmasi Batalkan permintaan** dan **Kembali**. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.015 | TC.OSR.015.002 | AC-04 | Positif | Kembali dari dialog tanpa membatalkan | Dialog pembatalan terbuka; informasi awal dicatat | 1. Klik **Kembali**.<br>2. Periksa kartu.<br>3. Muat ulang halaman. | Dialog tertutup dan permintaan tetap Terbuka; informasi awal tidak berubah. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.015 | TC.OSR.015.003 | AC-04 | Positif | Konfirmasi pembatalan | Permintaan uji terbuka yang boleh dibatalkan | 1. Klik Batalkan permintaan.<br>2. Klik **Konfirmasi Batalkan permintaan**.<br>3. Tunggu pesan hasil.<br>4. Muat ulang halaman. | Pesan **Status permintaan diperbarui: Dibatalkan.** terlihat; kartu tetap ada dengan status Dibatalkan dan informasi kebutuhan yang tidak berubah. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.015 | TC.OSR.015.004 | AC-04 | Positif | Permintaan dibatalkan tidak menyediakan mutasi | Permintaan uji berstatus Dibatalkan | 1. Buka ulang halaman.<br>2. Periksa status, alasan dan tombol pada kartu. | Status Dibatalkan serta alasan terlihat; Ubah permintaan dan Batalkan permintaan tidak ditampilkan untuk kartu tersebut. | NOT RUN | TPR-16 / Arsyanova Dewanto |

### TS.OSR.016 — Pembatasan pada Permintaan Terikat Booking

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.016 | TC.OSR.016.001 | AC-05 | Positif | Tampilan mengunci aksi setelah terkait booking | Belum tersedia alur UI pengaitan atau permintaan uji yang relasinya terlihat | Setelah tersedia: 1. Login sebagai Customer pemilik.<br>2. Buka kartu permintaan yang sudah terikat booking.<br>3. Baca status, alasan, dan periksa tombol yang ditawarkan. | Status **Terikat booking** dan alasan penguncian terlihat; Ubah permintaan dan Batalkan permintaan tidak tersedia. Ini bukti pembatasan UI saja. | BLOCKED | TPR-16 / Arsyanova Dewanto |
| TS.OSR.016 | TC.OSR.016.002 | AC-05 | Positif | Booking terkait tetap dapat dibuka | Permintaan linked dan booking terkait belum tersedia melalui alur/data UI uji | Setelah tersedia: 1. Catat informasi kartu permintaan.<br>2. Klik **Lihat booking terkait**.<br>3. Periksa identitas/status/jadwal booking.<br>4. Kembali ke Permintaan Terbuka dan muat ulang halaman. | Booking yang terkait dapat dilihat; kembali ke kartu tidak mengubah status Terikat booking atau menyediakan aksi edit/cancel biasa. Tidak memakai booking lain sebagai pengganti. | BLOCKED | TPR-16 / Arsyanova Dewanto |

### TS.OSR.017 — Login dan Pemisahan Daftar

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.017 | TC.OSR.017.001 | Pendukung akses UI | Hak Akses | Membuka halaman sebelum login | Browser privat atau sudah logout | 1. Buka alamat halaman Permintaan Terbuka melalui address bar.<br>2. Tunggu pengalihan.<br>3. Login sebagai Customer dan buka menu Permintaan Terbuka. | Sebelum login daftar tidak ditampilkan dan halaman Login terbuka; setelah login Customer dapat membuka halaman permintaan. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.017 | TC.OSR.017.002 | Pendukung akses UI | Hak Akses | Daftar mengikuti Customer yang login | A memiliki permintaan dengan penanda unik; B berbeda | 1. Login A dan catat kartu uji.<br>2. Klik **Keluar**.<br>3. Login B, buka Permintaan Terbuka dan cari penanda A.<br>4. Logout lalu login kembali A. | Kartu A tidak terlihat pada daftar B; saat kembali sebagai A, kartu yang sama tetap tersedia. Tidak menguji akses di luar tampilan. | NOT RUN | TPR-16 / Arsyanova Dewanto |

### TS.OSR.018 — Kemudahan Penggunaan

| Scenario ID | Case ID | Ref AC | Jenis Uji | Skenario | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status | Issue |
|---|---|---|---|---|---|---|---|---|---|
| TS.OSR.018 | TC.OSR.018.001 | AC-01 | Positif | Menu dan form pada layar ponsel | Customer login; ponsel atau jendela browser sekitar 390×844 | 1. Buka menu ponsel.<br>2. Pilih Permintaan Terbuka.<br>3. Buka form dan isi tiga field.<br>4. Periksa tombol Simpan/Batal dan kartu daftar. | Tulisan, field, dan tombol terbaca serta dapat digunakan tanpa terpotong atau memerlukan geser horizontal. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.018 | TC.OSR.018.002 | AC-04 | Positif | Dialog pembatalan dengan keyboard | Permintaan terbuka; browser desktop | 1. Buka dialog Batalkan permintaan.<br>2. Pindah antarkontrol dengan Tab.<br>3. Tekan Escape sebelum proses konfirmasi dimulai.<br>4. Periksa fokus dan status kartu. | Urutan fokus dapat diikuti; Escape menutup dialog tanpa membatalkan dan fokus kembali ke tombol pembuka yang masih tersedia. | NOT RUN | TPR-16 / Arsyanova Dewanto |
| TS.OSR.018 | TC.OSR.018.003 | AC-01 | Positif | Klik simpan berulang saat menunggu | Form berisi data valid dengan penanda baru | 1. Klik Simpan Permintaan dua kali cepat ketika proses masih berlangsung.<br>2. Amati tombol/pesan.<br>3. Setelah selesai muat ulang daftar dan cari penanda. | Tombol memberi indikasi proses dan mencegah pengiriman ulang selama menunggu; hanya satu kartu dengan penanda tersebut terlihat setelah reload. Tidak menghitung request melalui alat teknis. | NOT RUN | TPR-16 / Arsyanova Dewanto |

## 6. Ringkasan Hasil Eksekusi

Versi UI-only ini **belum dieksekusi**. Hasil pengujian pengembangan sebelumnya tidak otomatis menjadi PASS pada case revisi.

| Total Case | PASS | FAIL | BLOCKED | NOT RUN |
|---:|---:|---:|---:|---:|
| 34 | 0 | 0 | 3 | 31 |

| Scenario ID | Jumlah | NOT RUN | BLOCKED |
|---|---:|---:|---:|
| TS.OSR.011 | 4 | 4 | 0 |
| TS.OSR.012 | 11 | 11 | 0 |
| TS.OSR.013 | 3 | 2 | 1 |
| TS.OSR.014 | 5 | 5 | 0 |
| TS.OSR.015 | 4 | 4 | 0 |
| TS.OSR.016 | 2 | 0 | 2 |
| TS.OSR.017 | 2 | 2 | 0 |
| TS.OSR.018 | 3 | 3 | 0 |
| **Total** | **34** | **31** | **3** |

Satu case yang mendukung beberapa AC tetap dihitung sekali. Status PASS/FAIL hanya diisi setelah langkah versi ini dijalankan dan hasil yang terlihat dicatat. Jika prasyarat lain ternyata tidak tersedia, ubah status menjadi BLOCKED dengan alasan aktual dan hitung ulang rekap.

## 7. Dependensi dan Keterbatasan

| Case ID | Dependensi |
|---|---|
| TC.OSR.013.003 | Halaman/alur Provider untuk membaca permintaan dan aturan relevansi belum tersedia. Jangan menganggap profil Provider publik atau lokasi teks yang sama sudah membuktikan relevansi. |
| TC.OSR.016.001–TC.OSR.016.002 | Belum tersedia alur UI pengaitan permintaan dengan booking atau data uji linked yang dapat dikenali di layar. Tidak menyiapkannya melalui perubahan data di luar aplikasi dalam dokumen ini. |

- Skenario Provider tidak relevan ditambahkan hanya setelah aturan pengecualian resminya tersedia; tidak mengarang jarak/kategori.
- Tidak ditemukan alur khusus yang mengizinkan perubahan setelah terikat booking. Jangan membuat case keberhasilan untuk pengecualian yang belum ada.
- Pembatalan dan penutupan tidak dibuat sebagai dua aksi berbeda: UI saat ini menyediakan **Batalkan permintaan**.
- Bila kegagalan simpan muncul saat menjalankan langkah normal, catat pesan, apakah isian masih tersedia, dan apakah ada perubahan pada kartu. Jangan merekayasa kegagalan melalui alat di luar UI.
- Dokumen ini tidak membuktikan keamanan backend, konsistensi transaksi, atau kondisi internal penyimpanan. AC-05 pada rancangan ini terbatas pada perilaku layar sampai alur terkait tersedia.
- TPR-146 hanya mengubah dokumen ini. Eksekusi dan pencatatan hasil UI menjadi pekerjaan TPR-88.

## 8. Catatan Hasil dan Issue Temuan

Belum ada defect yang dibuktikan melalui eksekusi versi UI-only ini. Bagian yang BLOCKED merupakan dependensi, bukan FAIL.

| Case ID | Tanggal / perangkat / browser | Hasil yang terlihat | Screenshot / bukti UI | Issue temuan |
|---|---|---|---|---|
| — | Belum dieksekusi | — | — | — |

Jangan menyertakan credential atau data pribadi. Isi Issue temuan hanya bila tiket/bukti benar-benar tersedia.

# Dokumen Test Case: Pengelolaan Rencana Jasa Berulang (`TPR-15`)

- **Dokumen**: Test Case Pengelolaan Rencana Jasa Berulang.
- **PBI Key**: TPR-15.
- **PBI Name**: Recurring Service Plan Management.
- **Subtask**: TPR-145 — Menyusun test case pengelolaan rencana jasa berulang.
- **Sprint**: TPR Sprint 2.
- **Priority**: Medium.
- **Role utama**: Customer.
- **Metode**: pengujian manual melalui tampilan aplikasi (UI/UX).
- **Status**: belum dieksekusi.

## 1. Ringkasan dan Lingkup

Customer membuka halaman **Rencana Jasa Berulang**, memilih jasa, mengisi frekuensi dan jadwal, lalu menyimpan rencana. Customer dapat melihat detail, mengedit rencana aktif, dan membatalkannya melalui dialog konfirmasi.

**Semua langkah pengujian dilakukan melalui layar aplikasi:** klik tombol, pilih dropdown, isi kolom, muat ulang halaman, serta amati informasi atau pesan yang tampil. Dokumen ini tidak memuat pengujian teknis di luar antarmuka.

Pemeriksaan riwayat dilakukan melalui menu **Pesanan Saya** dan detail pesanan. Pemeriksaan ini hanya membandingkan informasi yang terlihat di layar, bukan membuktikan kondisi penyimpanan internal.

## 2. Persiapan dan Data Uji

| Data Uji | Keterangan |
|---|---|
| Customer A dan Customer B | Dua akun uji berbeda; jangan mencantumkan kata sandi dalam bukti pengujian |
| Jasa A dan Jasa B | Dua jasa yang muncul pada pilihan **Jasa** |
| Paket A dan Paket B | Paket yang ditampilkan untuk jasa masing-masing; gunakan jika tersedia |
| Tanggal 1 dan Tanggal 2 | Dua tanggal mendatang dengan jadwal penyedia tersedia; Tanggal 2 setelah Tanggal 1 |
| Waktu 1 dan Waktu 2 | Jam mulai yang sesuai dengan informasi slot tersedia pada form; contoh 09:00 hanya jika ditampilkan tersedia |
| Tanggal akhir | Tanggal yang sama dengan atau setelah tanggal mulai |
| Rencana aktif | Rencana Customer A yang masih menampilkan tombol **Edit rencana** dan **Batalkan rencana** |
| Rencana dibatalkan | Rencana uji yang sudah dibatalkan melalui tampilan aplikasi |
| Pesanan terkonfirmasi | Pesanan uji Customer A yang sudah diterima penyedia dan dapat dilihat melalui **Pesanan Saya** |

### Persiapan Pelaksanaan

1. Buka aplikasi pada lingkungan pengujian yang disepakati tim.
2. Login sebagai Customer A melalui halaman **Login**.
3. Klik menu **Rencana Berulang** pada Customer Dashboard.
4. Pilih tanggal relatif terhadap hari pelaksanaan, bukan tanggal contoh yang sudah lampau.
5. Gunakan rencana uji terpisah untuk skenario edit dan pembatalan agar tidak saling mengganggu.
6. Saat memilih waktu, ikuti jam mulai pada informasi ketersediaan yang tampil di form.
7. Catat hasil melalui screenshot, isian yang digunakan, dan pesan yang terlihat. Jangan menyertakan credential.

**Isian dasar yang valid:** pilih Jasa A, pilih salah satu frekuensi, isi Tanggal 1 dan Waktu 1. Paket serta tanggal akhir boleh dikosongkan.

## 3. Pemetaan Acceptance Criteria

| Kode AC | Pernyataan Acceptance Criteria | Cakupan Test Case |
|---|---|---|
| AC-01 | Customer dapat membuat rencana jasa berulang. | TC-RECUR-01–07, TC-RECUR-11–17, TC-RECUR-28 |
| AC-02 | Customer dapat menentukan frekuensi rencana. | TC-RECUR-08–10, TC-RECUR-19 |
| AC-03 | Customer dapat mengubah jadwal mendatang sesuai aturan booking. | TC-RECUR-18–21, TC-RECUR-25–26, TC-RECUR-29 |
| AC-04 | Customer dapat membatalkan rencana berulang. | TC-RECUR-22–25, TC-RECUR-27, TC-RECUR-30 |
| AC-05 | Riwayat booking yang sudah dikonfirmasi tetap tersimpan saat rencana diubah atau dibatalkan. | TC-RECUR-29–30; pemeriksaan tampilan riwayat pendukung pada TC-RECUR-26–27 |
| Pendukung akses UI | Akses halaman melalui login dan pemisahan daftar antar-Customer. | TC-RECUR-31–32 |

## 4. Daftar Skenario Test Case UI/UX

### A. Membuka Halaman dan Mengisi Form

| ID Test Case | Ref AC | Jenis Uji | Skenario Pengujian | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|---|---|---|---|
| TC-RECUR-01 | AC-01 | Positif | Membuka halaman Rencana Berulang | Customer A sudah login | 1. Dari dashboard, klik **Rencana Berulang**.<br>2. Perhatikan judul dan menu yang dipilih. | Halaman berjudul **Rencana Jasa Berulang** terbuka; menu Rencana Berulang ditandai aktif; tombol **Tambah Rencana Berulang** terlihat. | NOT RUN |
| TC-RECUR-02 | AC-01 | Positif | Melihat halaman ketika belum memiliki rencana | Akun uji belum mempunyai rencana | 1. Buka **Rencana Berulang**.<br>2. Baca pesan pada halaman.<br>3. Klik **Buat Rencana Pertama**. | Pesan **“Belum ada rencana jasa berulang.”** terlihat; tombol membuka form pembuatan. | NOT RUN |
| TC-RECUR-03 | AC-01 | Positif | Membuka dan menutup form pembuatan | Halaman rencana terbuka | 1. Klik **Tambah Rencana Berulang**.<br>2. Periksa kolom yang tersedia.<br>3. Klik **Batal**. | Form menampilkan Jasa, Frekuensi layanan, Tanggal mulai, Usulan waktu layanan, dan Tanggal akhir opsional; pilihan paket muncul jika tersedia. Batal kembali ke daftar tanpa menambahkan rencana. | NOT RUN |
| TC-RECUR-04 | AC-01 | Positif | Memilih jasa | Form pembuatan terbuka; Jasa A tersedia | 1. Klik pilihan **Jasa**.<br>2. Pilih Jasa A.<br>3. Perhatikan nama jasa dan penyedia pada pilihan tersebut. | Jasa A terpilih; nama jasa dan penyedia terbaca; pilihan paket mengikuti jasa yang dipilih jika memiliki paket. | NOT RUN |
| TC-RECUR-05 | AC-01 | Positif | Memilih paket layanan | Jasa A memiliki paket | 1. Pilih Jasa A.<br>2. Buka **Paket layanan (opsional)**.<br>3. Pilih Paket A. | Pilihan paket menampilkan nama dan harga; Paket A menjadi pilihan yang aktif. | NOT RUN |
| TC-RECUR-06 | AC-01 | Positif | Pilihan paket direset saat jasa diganti | Jasa A dan B mempunyai paket | 1. Pilih Jasa A dan Paket A.<br>2. Ganti pilihan jasa menjadi Jasa B.<br>3. Buka kembali pilihan paket. | Paket A tidak tetap terpilih; pilihan paket mengikuti Jasa B; Customer dapat memilih Paket B. | NOT RUN |
| TC-RECUR-07 | AC-01 | Positif | Membuat rencana tanpa paket dan tanpa tanggal akhir | Jasa A serta Tanggal 1/Waktu 1 tersedia | 1. Buka form tambah.<br>2. Pilih Jasa A dan **Tanpa paket** jika pilihan paket muncul.<br>3. Pilih **Setiap minggu**.<br>4. Isi Tanggal 1 dan Waktu 1; biarkan tanggal akhir kosong.<br>5. Klik **Simpan Rencana**. | Pesan **“Rencana berulang berhasil disimpan.”** terlihat; form tertutup; rencana muncul pada daftar dengan informasi jasa, frekuensi, jadwal, dan status **Aktif**. | NOT RUN |
| TC-RECUR-08 | AC-02 | Positif | Memilih frekuensi setiap minggu | Form tambah terbuka; isian lain valid | 1. Pilih **Setiap minggu** pada Frekuensi layanan.<br>2. Lengkapi jasa dan jadwal.<br>3. Klik **Simpan Rencana**.<br>4. Klik **Lihat detail** pada rencana tersebut. | Frekuensi **Setiap minggu** ditampilkan pada daftar dan detail sesuai pilihan. | NOT RUN |
| TC-RECUR-09 | AC-02 | Positif | Memilih frekuensi setiap dua minggu | Form tambah terbuka; isian lain valid | 1. Pilih **Setiap dua minggu**.<br>2. Lengkapi jasa dan jadwal.<br>3. Klik **Simpan Rencana**.<br>4. Buka **Lihat detail**. | Frekuensi **Setiap dua minggu** ditampilkan pada daftar dan detail. | NOT RUN |
| TC-RECUR-10 | AC-02 | Positif | Memilih frekuensi setiap bulan | Form tambah terbuka; isian lain valid | 1. Pilih **Setiap bulan**.<br>2. Lengkapi jasa dan jadwal.<br>3. Klik **Simpan Rencana**.<br>4. Buka **Lihat detail**. | Frekuensi **Setiap bulan** ditampilkan pada daftar dan detail; tidak menganggap jadwal mendatang sudah menjadi pesanan terkonfirmasi. | NOT RUN |
| TC-RECUR-11 | AC-01 | Negatif | Menyimpan ketika kolom wajib kosong | Form tambah terbuka | 1. Lengkapi isian dasar, tetapi biarkan **Jasa** belum dipilih.<br>2. Klik **Simpan Rencana**.<br>3. Ulangi dengan **Tanggal mulai** kosong, lalu **Usulan waktu layanan** kosong.<br>4. Perbaiki isian yang ditandai. | Customer mendapat feedback kolom yang perlu diisi; tidak muncul pesan berhasil atau rencana baru. Setelah diperbaiki, Customer dapat melanjutkan pengisian. | NOT RUN |
| TC-RECUR-12 | AC-01 | Positif | Mengisi tanggal akhir | Form tambah terbuka; isian dasar valid | 1. Isi tanggal mulai dengan Tanggal 1.<br>2. Isi **Tanggal akhir (opsional)** dengan tanggal setelah Tanggal 1.<br>3. Klik **Simpan Rencana**.<br>4. Buka detail rencana. | Rencana berhasil ditambahkan; tanggal akhir yang ditampilkan sesuai pilihan Customer. | NOT RUN |
| TC-RECUR-13 | AC-01 | Negatif | Tanggal akhir sebelum tanggal mulai | Form tambah terbuka; isian lain valid | 1. Isi tanggal mulai dengan Tanggal 2.<br>2. Coba isi tanggal akhir dengan Tanggal 1 yang lebih awal.<br>3. Klik **Simpan Rencana** jika pilihan tersebut bisa dimasukkan. | Pilihan tanggal dibatasi atau pesan validasi terlihat; rencana tidak berhasil ditambahkan sebelum tanggal diperbaiki. | NOT RUN |
| TC-RECUR-14 | AC-01 | Negatif | Memilih tanggal mulai yang sudah lewat | Form tambah terbuka | 1. Buka pemilih **Tanggal mulai**.<br>2. Coba pilih tanggal kemarin; jika kolom menerima pengetikan, coba isi tanggal tersebut.<br>3. Lengkapi isian lain dan klik **Simpan Rencana** jika memungkinkan. | Tanggal lampau tidak dapat dipilih atau Customer mendapat pesan penolakan; tidak muncul pesan simpan berhasil. | NOT RUN |
| TC-RECUR-15 | AC-01 | Negatif | Memilih jam yang tidak tersedia | Form menampilkan informasi slot; ada jam yang bukan jam mulai slot tersedia | 1. Pilih jasa dan tanggal.<br>2. Baca informasi slot pada form.<br>3. Isi jam yang tidak termasuk jam mulai slot tersedia.<br>4. Klik **Simpan Rencana**.<br>5. Ganti ke jam yang tersedia. | Pesan penolakan jadwal terlihat, termasuk feedback waktu; form tetap dapat diperbaiki; tidak ada rencana baru dari percobaan yang ditolak. | NOT RUN |
| TC-RECUR-16 | AC-01 | Positif | Membuka dan menutup detail rencana | Customer memiliki rencana | 1. Klik **Lihat detail**.<br>2. Periksa jasa, penyedia, paket, frekuensi, tanggal, jam, dan status.<br>3. Klik **Kembali**. | Detail sesuai informasi rencana yang dipilih; jika belum ada jadwal mendatang, pesan keterbatasan terlihat; Kembali menutup dialog. | NOT RUN |
| TC-RECUR-17 | AC-01 | Positif | Rencana tetap terlihat setelah halaman dimuat ulang | Rencana baru berhasil dibuat | 1. Catat informasi pada kartu rencana.<br>2. Muat ulang halaman menggunakan tombol browser.<br>3. Klik **Lihat detail** pada rencana yang sama. | Rencana tetap muncul; informasi daftar dan detail tetap sesuai isian sebelumnya. | NOT RUN |

### B. Mengedit dan Membatalkan Rencana

| ID Test Case | Ref AC | Jenis Uji | Skenario Pengujian | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|---|---|---|---|
| TC-RECUR-18 | AC-03 | Positif | Membuka form edit dengan data sebelumnya | Rencana berstatus Aktif | 1. Klik **Edit rencana**.<br>2. Perhatikan frekuensi, tanggal mulai, waktu, dan tanggal akhir.<br>3. Baca informasi jasa, penyedia, dan paket. | Form terisi data sebelumnya; jasa/penyedia/paket berupa informasi yang tidak dapat diganti; pesan bahwa booking terkonfirmasi tidak otomatis berubah terlihat. | NOT RUN |
| TC-RECUR-19 | AC-02, AC-03 | Positif | Mengubah frekuensi rencana | Form edit rencana aktif terbuka | 1. Ganti frekuensi, misalnya dari **Setiap minggu** menjadi **Setiap bulan**.<br>2. Biarkan jadwal lain tetap.<br>3. Klik **Simpan Rencana**.<br>4. Buka detail kembali. | Pesan berhasil terlihat; frekuensi baru tampil; tanggal dan jam yang tidak diganti tetap sesuai informasi sebelumnya. | NOT RUN |
| TC-RECUR-20 | AC-03 | Positif | Mengubah tanggal dan waktu layanan mendatang | Rencana aktif; Tanggal 2/Waktu 2 tersedia | 1. Klik **Edit rencana**.<br>2. Ganti tanggal menjadi Tanggal 2.<br>3. Baca informasi slot dan isi Waktu 2.<br>4. Sesuaikan tanggal akhir jika diperlukan.<br>5. Klik **Simpan Rencana**, lalu buka detail. | Pesan berhasil terlihat; tanggal dan waktu baru tampil pada daftar/detail; informasi jasa dan penyedia tetap. | NOT RUN |
| TC-RECUR-21 | AC-03 | Positif | Membatalkan pengisian form edit | Rencana aktif; informasi awal telah dicatat | 1. Klik **Edit rencana**.<br>2. Ubah frekuensi atau jadwal.<br>3. Klik **Batal**.<br>4. Buka kembali detail dan form edit. | Form tertutup; perubahan yang belum disimpan tidak tampil; data awal tetap ditampilkan. | NOT RUN |
| TC-RECUR-22 | AC-04 | Positif | Membuka dialog pembatalan | Rencana aktif | 1. Klik **Batalkan rencana** pada kartu.<br>2. Baca judul, nama jasa/penyedia, serta penjelasan dampak pembatalan. | Dialog **“Batalkan Rencana Berulang?”** tampil untuk rencana yang benar; pesan **“Booking yang sudah dikonfirmasi tidak otomatis dibatalkan.”** terlihat; tombol Kembali dan Konfirmasi Pembatalan tersedia. | NOT RUN |
| TC-RECUR-23 | AC-04 | Positif | Kembali dari dialog tanpa membatalkan | Dialog pembatalan terbuka | 1. Klik **Kembali**.<br>2. Periksa kartu dan detail rencana. | Dialog tertutup; status tetap **Aktif**; tombol Edit rencana dan Batalkan rencana tetap tersedia. | NOT RUN |
| TC-RECUR-24 | AC-04 | Positif | Mengonfirmasi pembatalan rencana | Rencana uji aktif yang boleh dibatalkan | 1. Klik **Batalkan rencana**.<br>2. Klik **Konfirmasi Pembatalan**.<br>3. Tunggu hingga proses selesai.<br>4. Muat ulang halaman. | Pesan **“Rencana dibatalkan. Booking yang sudah ada tetap tersimpan.”** terlihat; status menjadi **Dibatalkan** dan tetap demikian setelah halaman dimuat ulang. | NOT RUN |
| TC-RECUR-25 | AC-03, AC-04 | Positif | Rencana dibatalkan hanya menyediakan aksi yang sesuai | Rencana berstatus Dibatalkan | 1. Periksa tombol pada kartu rencana.<br>2. Klik **Lihat detail**. | Tombol Edit rencana dan Batalkan rencana tidak ditampilkan; Lihat detail tetap dapat digunakan; status pada detail **Dibatalkan**. | NOT RUN |

### C. Riwayat, Kemudahan Penggunaan, dan Akses Halaman

| ID Test Case | Ref AC | Jenis Uji | Skenario Pengujian | Prasyarat | Langkah Pengujian & Data Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|---|---|---|---|
| TC-RECUR-26 | AC-03, AC-05 (pendukung) | Positif | Pesanan terkonfirmasi yang sudah ada tetap terlihat setelah edit rencana | Customer A memiliki rencana aktif dan pesanan terkonfirmasi yang terlihat di Pesanan Saya | 1. Klik **Pesanan Saya**, buka detail pesanan, dan ambil screenshot nama jasa, penyedia, status, tanggal serta jam.<br>2. Kembali ke Rencana Berulang dan edit jadwal rencana ke jadwal valid.<br>3. Buka kembali pesanan yang sama. | Pesanan masih terlihat; informasi yang dicatat tidak berubah. Pemeriksaan ini hanya memastikan pesanan existing tidak terganggu, bukan membuktikan bahwa pesanan berasal dari rencana tersebut. | NOT RUN |
| TC-RECUR-27 | AC-04, AC-05 (pendukung) | Positif | Pesanan terkonfirmasi yang sudah ada tetap terlihat setelah cancel rencana | Customer A memiliki rencana aktif dan pesanan terkonfirmasi | 1. Buka Pesanan Saya dan screenshot detail pesanan.<br>2. Kembali ke Rencana Berulang; batalkan rencana melalui konfirmasi.<br>3. Buka kembali detail pesanan yang sama. | Pesanan tetap dapat ditemukan; status, nama jasa, penyedia, tanggal, dan jam tidak berubah. Ini pemeriksaan tampilan pesanan existing, bukan bukti hubungan pesanan dengan rencana. | NOT RUN |
| TC-RECUR-28 | AC-01 | Positif | Form, menu, dan dialog nyaman digunakan pada layar kecil dan dengan keyboard | Browser desktop dan perangkat/layar ponsel; Customer login | 1. Pada ponsel, buka menu lalu pilih Rencana Berulang.<br>2. Buka form, pilih jasa, tanggal, dan jam; periksa tombol Simpan/Batal.<br>3. Buka detail lalu dialog pembatalan.<br>4. Pada desktop, pindah antarkontrol dengan Tab; tutup dialog menggunakan Escape saat tidak memproses. | Tulisan, field, dan tombol terbaca serta dapat digunakan tanpa terpotong; urutan fokus dapat diikuti; dialog tertutup dengan Escape dan fokus kembali ke tombol pembuka. | NOT RUN |
| TC-RECUR-29 | AC-03, AC-05 | Positif | Riwayat pesanan dari rencana berulang tetap tersedia setelah edit | Memerlukan pesanan terkonfirmasi yang asal rencana berulangnya dapat dikenali melalui tampilan aplikasi; belum tersedia | 1. Ketika fitur tersedia, buka pesanan yang ditampilkan sebagai bagian dari rencana dan screenshot detailnya.<br>2. Edit jadwal mendatang rencana melalui form dan simpan.<br>3. Buka kembali pesanan terkonfirmasi yang sama melalui riwayat. | Pesanan tetap tersedia; jasa, penyedia, status, tanggal dan jam sebelumnya tidak berubah; keterkaitannya dengan rencana masih dapat dikenali di layar. | BLOCKED |
| TC-RECUR-30 | AC-04, AC-05 | Positif | Riwayat pesanan dari rencana berulang tetap tersedia setelah pembatalan | Memerlukan pesanan terkonfirmasi yang asal rencana berulangnya dapat dikenali melalui tampilan aplikasi; belum tersedia | 1. Ketika fitur tersedia, buka pesanan terkait rencana dan screenshot detailnya.<br>2. Batalkan rencana melalui dialog konfirmasi.<br>3. Buka kembali pesanan terkonfirmasi yang sama di riwayat. | Rencana tampil Dibatalkan; pesanan terkonfirmasi tetap terlihat dengan jasa, penyedia, status, tanggal dan jam sebelumnya; hubungan yang ditampilkan tidak hilang. | BLOCKED |
| TC-RECUR-31 | Pendukung akses UI | Security | Membuka halaman rencana sebelum login | Browser privat atau Customer sudah keluar dari aplikasi | 1. Buka alamat halaman Rencana Berulang yang sebelumnya digunakan.<br>2. Tunggu proses pengalihan.<br>3. Isi akun Customer pada halaman Login dan masuk. | Sebelum login, daftar rencana tidak ditampilkan dan pengguna diarahkan ke Login. Setelah login berhasil, Customer dapat membuka Rencana Berulang melalui menu dashboard. | NOT RUN |
| TC-RECUR-32 | Pendukung akses UI | Security | Daftar rencana mengikuti akun Customer yang sedang login | A mempunyai rencana dengan informasi yang dapat dikenali; akun B berbeda | 1. Login sebagai A, buka Rencana Berulang, dan catat informasi rencana A.<br>2. Klik **Keluar**.<br>3. Login sebagai B dan buka Rencana Berulang.<br>4. Keluar dan login kembali sebagai A. | Rencana A tidak terlihat pada daftar B; ketika kembali sebagai A, rencana A kembali terlihat. Pemeriksaan hanya melalui daftar pada layar, tanpa menguji akses di luar antarmuka. | NOT RUN |

## 5. Ringkasan Hasil Eksekusi

Belum ada pengujian UI/UX yang dijalankan untuk dokumen revisi ini. Semua skenario yang dapat dicoba melalui tampilan saat ini berstatus **NOT RUN**.

| Ref AC | Test Case | Hasil |
|---|---|---|
| AC-01 | TC-RECUR-01–07, TC-RECUR-11–17, TC-RECUR-28 | NOT RUN |
| AC-02 | TC-RECUR-08–10, TC-RECUR-19 | NOT RUN |
| AC-03 | TC-RECUR-18–21, TC-RECUR-25–26; TC-RECUR-29 | NOT RUN; TC-RECUR-29 BLOCKED |
| AC-04 | TC-RECUR-22–25, TC-RECUR-27; TC-RECUR-30 | NOT RUN; TC-RECUR-30 BLOCKED |
| AC-05 | TC-RECUR-29–30; pendukung TC-RECUR-26–27 | TC-RECUR-29–30 BLOCKED; pendukung NOT RUN |
| Pendukung akses UI | TC-RECUR-31–32 | NOT RUN |

| Total Test Case | PASS | FAIL | BLOCKED | NOT RUN |
|---|---:|---:|---:|---:|
| 32 | 0 | 0 | 2 | 30 |

Satu test case yang mendukung beberapa AC tetap dihitung satu kali. Setelah pengujian dilakukan, catat tanggal, perangkat/browser, isian yang digunakan, screenshot, dan hasil aktual untuk setiap skenario, lalu perbarui total.

## 6. Keterbatasan dan Catatan Pelaksanaan

1. **TC-RECUR-29 dan TC-RECUR-30 tertahan** karena aplikasi belum menyediakan pesanan otomatis dari rencana berulang beserta penanda asal rencananya pada tampilan. Skenario tersebut tidak boleh dinyatakan PASS hanya karena pesanan biasa masih terlihat.
2. **TC-RECUR-26 dan TC-RECUR-27 merupakan pemeriksaan pendukung** terhadap riwayat yang terlihat. AC-05 belum terbukti penuh sampai pesanan terkait rencana dapat diuji.
3. Detail saat ini dapat menampilkan **“Jadwal mendatang belum tersedia. Rencana ini belum menghasilkan booking otomatis.”** Jangan menganggap rencana Aktif berarti pesanan sudah dikonfirmasi.
4. Bila jasa, paket, jadwal, atau akun uji yang diperlukan belum tersedia pada layar, catat hambatan dan minta tim menyiapkan data uji melalui alur aplikasi yang sesuai; jangan mengganti langkah dengan pemeriksaan teknis di luar UI.
5. Pesan wajib dari pemilih tanggal/jam dapat mengikuti bahasa browser. Periksa bahwa kesalahan dijelaskan dan Customer dapat memperbaikinya, tanpa mewajibkan teks bawaan browser tertentu.
6. Bukti dan hasil hanya berasal dari interaksi serta informasi yang terlihat di aplikasi. Tidak ada klaim pengujian fitur di luar UI/UX pada dokumen ini.

# TPR-16 — Open Service Request Management

## Status frontend TPR-85

Route Customer: `/customer/open-requests`, menu **Permintaan Terbuka**.
Menggunakan `CustomerSidebarLayout`, `RoleGate`, `DashboardShell`, notifikasi
`ToastProvider`, dan dialog native existing dari halaman rencana berulang (TPR-81).
Lokasi berupa teks area/kota seperti input pencarian Customer existing.
Format nominal mengikuti Rupiah pada katalog/booking.

Inspeksi branch saat implementasi: belum ada model, migration, route, enum status,
atau kontrak HTTP permintaan terbuka di backend. Karena itu **belum ada operasi
persisten**, belum ada penyajian permintaan ke penyedia, dan tidak ada endpoint
baru yang ditebak oleh frontend. Tidak ada fixture produksi, localStorage,
booking baru, atau perubahan schema dari subtask ini.

Form kebutuhan jasa, lokasi, dan anggaran dapat dibuka dan diisi. Menyimpan saat
integrasi belum tersedia menampilkan pesan gagal yang eksplisit, mempertahankan
isian, dan tidak menampilkan notifikasi berhasil atau menambah kartu semu.
Daftar yang gagal dimuat tidak diperlakukan sebagai daftar kosong.

## Titik integrasi TPR-86

`frontend/src/types/open-request.ts` adalah **view model frontend sementara**,
bukan spesifikasi nama field, enum, atau response backend:

- `OpenRequestInput`: kebutuhan (`requirements`), area/kota (`location`),
  anggaran numerik (`budget`).
- `OpenRequestItem`: ID, pemilik, informasi kebutuhan, status mentah dan label
  tampilan, ID booking terkait atau null, serta kemampuan aksi dan alasannya.
- `OpenRequestRepository`: `listMine`, `create`, `update`, `finish`.

`openRequestApi` berada di `frontend/src/lib/api.ts`, mengikuti lokasi client API
existing. Untuk saat ini semua operasi menolak dengan `ApiError` lokal
`OPEN_REQUEST_INTEGRATION_PENDING`; ini bukan kode error backend.
Ganti implementasi tersebut dengan helper `request` existing setelah endpoint dan
kontrak disepakati, lalu hapus `integrationNotice`. Jangan mengembalikan sukses
sebelum server mengonfirmasi penyimpanan.

Hal yang harus diverifikasi/disepakati dengan TPR-86:

1. Path, method, envelope daftar/detail/mutasi, dan mekanisme pagination bila ada.
   UI saat ini memakai detail inline dari record daftar; bila daftar hanya ringkasan,
   tambahkan pemuatan detail sebelum edit.
2. Nama field kebutuhan/lokasi/anggaran; satu nominal atau rentang; satuan uang,
   batas panjang, batas nilai dan presisi, serta kebutuhan kategori/koordinat.
3. Mapping status aktual ke label, `bookingId`, kemampuan edit/akhiri dan alasan.
4. Apakah operasi mengakhiri berupa cancel atau close. UI memakai satu aksi yang
   label/konfirmasinya disediakan adapter. Jangan membuat dua operasi tanpa kontrak.
5. Kepemilikan diambil dari sesi terautentikasi, bukan ID Customer dari form.
   Gunakan cookie dan pola response `success/data` existing bila memang dipakai.
6. Response mutasi harus berisi data terbaru yang terkonfirmasi; daftar dimuat ulang
   setelah sukses. Mapping error field ke field form dan pelestarian pesan error umum.

## Aturan menunggu TPR-87

- Jangan menyimpulkan status editable dari string enum rekaan. Adapter harus
  memetakan kemampuan aksi dari aturan/response backend yang benar.
- UI menolak edit/aksi akhiri jika ada booking terkait, sekalipun capability tidak
  konsisten. Alur pengecualian yang diizinkan belum didefinisikan dan tidak dibuat.
- Backend tetap wajib memverifikasi pemilik, status terbuka, relasi booking dan
  validasi data secara atomik. Pembatasan tombol bukan pengganti keamanan backend.
- Error HTTP 403/404/409 memuat ulang daftar, mempertahankan isian form, dan
  meminta Customer membuka ulang data sebelum melanjutkan.
- Validasi dasar UI sementara: kebutuhan/lokasi tidak boleh whitespace; anggaran
  wajib berupa bilangan bulat Rupiah nonnegatif yang aman direpresentasikan.
  Ini belum merupakan batas bisnis backend (termasuk apakah Rp0 diperbolehkan).
  Sesuaikan validator dan input setelah kontrak tersedia.
- Belum ada version/ETag atau aturan lost-update yang dapat diintegrasikan;
  dukungan konkurensi/booking yang terjadi bersamaan adalah dependensi backend.

## Batas dan verifikasi

TPR-85 tidak membuat endpoint/schema (TPR-86), aturan bisnis backend (TPR-87),
test case formal (TPR-146), atau suite E2E PBI (TPR-88).
Penyajian ke penyedia relevan/penawaran juga belum tersedia.

Untuk memeriksa frontend: jalankan `npx tsc --noEmit --incremental false` dan
`npm run build` dari `frontend`. Uji route setelah login Customer, buka form,
validasi field kosong/anggaran, error simpan tanpa kehilangan isian, tombol Batal,
menu ponsel, serta akses sebelum login. Pengujian create/update/finish persisten,
status aktual, kepemilikan backend dan booking race baru dapat dilakukan sesudah
TPR-86/87 terintegrasi.

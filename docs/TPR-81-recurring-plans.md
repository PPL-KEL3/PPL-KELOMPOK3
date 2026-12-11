# TPR-81 — Halaman dan form rencana berulang

> Pembaruan TPR-82: halaman kini memakai API nyata; adapter memori dan label
> pratinjau sudah diganti. Migration baru harus diterapkan sebelum digunakan.
> Kontrak dan batasan terbaru ada di `docs/TPR-82-recurring-plan-api.md`.
> Uraian di bawah mempertahankan catatan hasil pengerjaan TPR-81 sebelumnya.

## Inspeksi aktual

- Branch `Arsya_branch`; working tree awal bersih; tidak ada `AGENTS.md` saat
  inspeksi awal. Next dev kemudian membuat `frontend/AGENTS.md` secara otomatis;
  panduan routing/layout lokal Next yang dirujuk sudah dibaca.
- Frontend: Next.js 16 App Router, React 19, TypeScript strict, Tailwind v4
  dan CSS per fitur. Backend: Express/TypeScript, Supabase PostgreSQL/Auth.
- `src/app/customer/layout.tsx` memakai `RoleGate role="customer"` dan
  `CustomerSidebarLayout` (sidebar desktop + drawer mobile).
- TPR-13: `BookingFormClient`, `BookingDetailClient`, `CustomerBookingsSection`,
  `types/booking.ts`, `bookingApi`. Booking baru menerima query `serviceId`;
  daftar booking berada di dashboard, detail di `/customer/booking/[id]`.
- TPR-14: `BookingRequirementsForm/Card`, catatan/attachment, inline error,
  disabled submit dan API upload terpisah. Fitur tersebut tidak diubah.
- Reuse: `DashboardShell`, `CustomerSidebarLayout`, `RoleGate`, `ToastProvider`,
  icon SVG existing, `booking.css`, `formatBookingDate`, `todayInputValue`,
  `formatRupiah`, `serviceApi`, `packageApi`, `availabilityApi`.
- Katalog publik hanya mengekspos layanan yang memenuhi kebijakan visibilitas
  provider terverifikasi. UI juga memfilter `isActive`.
- Environment: API melalui `NEXT_PUBLIC_API_URL` atau development proxy
  `BACKEND_URL`; cookie sesi httpOnly melalui backend. Credential tidak diubah.
- Tidak ditemukan schema, migration, endpoint, type ataupun rancangan recurrence
  pada repository. Tidak ada migration/endpoint baru dalam TPR-81.

### Kontrak database yang ditemukan

| Tabel | Identitas/relasi dan atribut relevan |
|---|---|
| `profiles` | `id` UUID → `auth.users.id`; role customer/provider/admin |
| `provider_profiles` | PK `profile_id` → `profiles.id`; `business_name`, `operating_hours`, `is_public`, alamat/wilayah |
| `provider_profiles.service_areas` | Kolom JSONB wilayah layanan + radius, bukan tabel terpisah |
| `services` | PK `id`; `provider_id` → `profiles.id`; `category_id`, `name`, `price`, `is_active` |
| `service_packages` | PK `id`; `service_id` → `services.id`; nama, harga, `is_active`; tidak ada durasi paket dalam type frontend |
| `bookings` | PK `id`; FK customer/provider → `profiles`, jasa → `services`, paket opsional → `service_packages`; `work_date`, `work_time` |
| `provider_schedule_overrides` | PK `id`; FK `provider_id`; tanggal, rentang jam; kind `day_off`/`closed`/`open` |
| `booking_requirements` / `booking_requirement_attachments` | Catatan dan lampiran booking, tidak dipakai ulang sebagai penyimpanan recurring plan |

Booking memakai status `pending_provider_confirmation`, `accepted`, `cancelled`,
bukan status rencana. RLS membatasi booking ke peserta/admin dan insert customer
milik sesi. Jam kerja berasal dari `provider_profiles.operating_hours` ditambah
override; slot publik melalui API TPR-12. Belum ada relasi booking–recurring plan,
enum frekuensi, maupun RLS recurring plan.

## Halaman dan perilaku

Route `/customer/recurring-plans`; menu **Rencana Berulang** setelah Pesanan Saya.
Mengikuti layout, header dan role guard existing, termasuk active state dan mobile.

- Mode **pratinjau** selalu diberi label; daftar awal kosong, bukan data Customer
  yang diambil dari database.
- Daftar card: jasa, provider, paket, frekuensi, tanggal mulai/akhir, waktu,
  badge aktif/dibatalkan/selesai. Detail tersedia untuk semua status;
  edit/batal hanya aktif.
- Form create/edit yang sama; jasa/provider/paket terkunci pada edit.
- Jasa dan paket dari API aktual, bukan fixture. Paket opsional, harga ditampilkan,
  pilihan paket direset saat jasa berubah. Gagal memuat paket bukan dianggap kosong.
- Frekuensi terpusat sementara: `weekly`, `fortnightly`, `monthly`.
- Tanggal mulai, usulan waktu (`HH:mm`), tanggal akhir opsional. Label terhubung,
  native date/time untuk mobile; validasi required, tanggal mulai create tidak
  sebelum hari ini dan tanggal akhir tidak sebelum mulai.
- Slot tanggal mulai dibaca dari API availability existing sebagai informasi,
  bukan jaminan seluruh pengulangan. Time input merupakan usulan, bukan slot
  terkonfirmasi. Kegagalan availability diberi pesan, tidak membuat slot palsu.
- Catatan tidak ditambahkan karena belum ada dukungan schema recurring plan.
- Submit dikunci selama proses berjalan; toast menyebut perubahan **pratinjau**,
  tidak mengklaim tersimpan di database.
- Detail menampilkan jadwal mendatang hanya jika adapter mengembalikan `upcoming`;
  adapter preview tidak menghitung/mengarang recurrence.
- Dialog native modal: focus trap, Escape, return focus, tombol kembali dan
  konfirmasi. Pesan menjelaskan booking terkonfirmasi tidak otomatis dibatalkan.
- Loading, empty, catalog error/retry, package error/retry, availability
  loading/error, submit error tersedia. Tidak ada endpoint booking yang dipanggil.

## Batas adapter dan integrasi TPR-82/83

`types/recurring-plan.ts` adalah kontrak **frontend sementara**, bukan schema DB.
`RecurringPlanRepository` memisahkan list/create/update/cancel dari UI.
`createPreviewPlanRepository` dibuat per mount, dengan workspace dikunci key
identitas user; data tidak dibagi antar akun dan hilang saat meninggalkan halaman
atau reload. Tidak menggunakan localStorage, fixture produksi atau database.
ID `preview-*` hanya identitas rencana sementara; service/package ID berasal API.

TPR-82 perlu mengganti factory preview dengan adapter autentikasi existing:

- list milik Customer sesi; create dari `serviceId`, `packageId | null`,
  `frequency`, `startDate`, `endDate | null`, `workTime`.
- update **hanya** frekuensi/jadwal, tanpa update booking.
- cancel rencana tanpa hard delete/endpoint pembatalan booking.
- return ID, provider/jasa/paket display, status, jadwal berikutnya bila tersedia.
- Backend menentukan customer/provider otoritatif dan authorization, tidak dari
  input bebas UI; sepakati enum status/frekuensi, zona waktu, format waktu,
  batas edit tanggal awal vs effective date, serta bentuk relasi booking.
- Tidak ada URL produksi yang ditebak pada frontend.
- TPR-83 menangani validasi seluruh recurrence, konflik, slot, tanggal lampau
  pada edit, aturan bulanan, dan dampak perubahan terhadap booking terkonfirmasi.
- Preview tidak menyediakan completed otomatis, upcoming otomatis, scheduler,
  attachment atau penyimpanan produksi. Status completed siap dirender jika
  disediakan adapter; pengujian menyeluruh PBI tetap scope TPR-84.

## Pengujian

Tidak ada component test runner frontend. File Selenium khusus TPR-81 telah
dihapus sesuai keputusan pengerjaan: automated Selenium test akan dibuat nanti
pada level PBI TPR-15, bukan pada subtask ini. Panduan manual testing tersedia
di bawah.

Command:

```powershell
# frontend/
npm run lint
npx tsc --noEmit --incremental false
npm run build

# Jalankan frontend untuk manual testing
npm run dev
```

Lint existing `next lint` gagal pada Next.js 16 (`Invalid project directory .../lint`);
tidak mengubah tooling lint di luar scope. TypeScript awal sebelum perubahan lolos.
TypeScript check dan build sebelumnya lolos. Eksperimen Selenium sebelumnya
sempat dijalankan (7 passed), tetapi file tesnya tidak disertakan dalam hasil
akhir subtask ini.
Suite booking/payment/database existing tidak dijalankan karena bukan tes UI-only
dan dapat memutasi data. Build bukan bukti seluruh fitur existing bebas regression.

## Manual testing

1. Dari `backend`, `npm run dev`; environment Supabase existing harus valid.
2. Dari `frontend`, `npm run dev`; buka `http://localhost:3000/login`.
3. Login Customer terdaftar (atau registrasi lalu verifikasi email jika diwajibkan).
4. Buka menu **Rencana Berulang**; periksa active state dan label pratinjau.
5. Tambah rencana, pilih jasa publik aktual; pilih paket bila tersedia. Ganti jasa
   dan pastikan paket sebelumnya direset.
6. Pilih frekuensi, tanggal mulai, waktu, dan tanggal akhir opsional. Coba field
   wajib kosong dan akhir sebelum mulai. Simpan Pratinjau.
7. Lihat card/detail. Tidak ada jadwal/booking mendatang sintetis.
8. Edit, periksa nilai lama/informasi booking terlindungi; Batal tidak mengubah
   card. Ulangi lalu simpan perubahan.
9. Batalkan rencana; Kembali tidak mengubahnya. Konfirmasi mengubah status lokal
   menjadi Dibatalkan dan menghilangkan action edit/batal.
10. Refresh/tinggalkan halaman: preview hilang. Coba viewport mobile 390px,
    drawer, date/time picker, keyboard Tab/Escape pada dialog.
11. Logout dan akses route: diarahkan login. Provider/admin diarahkan dashboard
    masing-masing tanpa menu Customer.
12. Jika katalog/jadwal API gagal, periksa pesan error dan retry; jangan
    menganggapnya hasil katalog kosong sukses.

## Catatan merge

Hanya shared navigation `CustomerSidebar.tsx` diubah (satu menu).
Tidak ada perubahan shared CSS/UI component, auth, booking, backend, migration,
environment, dependency atau package lock. Next dev otomatis membuat
`frontend/AGENTS.md` (terverifikasi dari `generate-agent-files.js`) dan mengganti
`frontend/tsconfig.json` dari JSX `preserve` ke `react-jsx`; kedua perubahan
tool-generated ini dipertahankan dan perlu ditinjau saat merge.
Potensi konflik pada daftar menu,
route baru dan kontrak frontend saat TPR-82 terintegrasi. Ganti adapter dan label
pratinjau bersama-sama ketika integrasi backend benar-benar tersedia.

Suggested commit (tidak dijalankan):

`TPR-15 TPR-81 feat: implement recurring service plan page and form`

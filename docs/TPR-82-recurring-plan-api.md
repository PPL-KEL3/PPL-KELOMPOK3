# TPR-82 — CRUD rencana layanan berulang

## A. Inspeksi dan keputusan scope

- Branch saat mulai: `Arsya_branch`, working tree bersih. TPR-81 sudah tersedia.
- Backend Express/TypeScript memakai router → service dengan interface store,
  Supabase client per request dengan access token user, `AppError`,
  `asyncHandler` dan response `sendSuccess`/`sendError`.
- `requireAuth` memvalidasi sesi cookie Supabase, membaca profil/role terpercaya
  dan memasang `req.auth`; `requireCustomer` dipakai ulang dari booking.
- Booking: tabel `bookings`, FK ke `profiles`, `services`, `service_packages`.
  Status aktual `pending_provider_confirmation`, `accepted`, `cancelled`.
  Booking individual hanya dapat diedit selama pending melalui fitur existing.
- TPR-81 sebelumnya memakai adapter memori. Payload: `serviceId`, `packageId`,
  `frequency`, `startDate`, `endDate`, `workTime`. Form tidak mengirim Customer ID.
- Belum ada schema recurring plan, relasi plan–booking, generator/scheduler,
  maupun aturan regenerasi booking dari recurring plan. Tidak ditemukan
  deskripsi resmi TPR-82 lain dalam repository.
- Karena itu endpoint menyimpan **konfigurasi rencana** saja. Tidak mengubah
  booking pending maupun accepted, tidak membuat jadwal/booking otomatis,
  tidak memakai endpoint cancel/update booking. Implementasi aturan menyeluruh
  tetap TPR-83, pengujian menyeluruh PBI tetap ST04.

## B. Kontrak API

Semua path diawali `/api`, membutuhkan sesi cookie valid dan role Customer.
ID Customer dan provider tidak diterima dalam payload. Provider diperoleh dari
jasa aktual. Pemilikan diperiksa di query, service, dan RLS.
Record asing diperlakukan sama seperti tidak ada: `404 PLAN_NOT_FOUND`.

| Method/path | Request | Response |
|---|---|---|
| `POST /recurring-plans` | CreatePlanInput | `201 { success: true, data: { plan } }` |
| `GET /recurring-plans` | — | `200 { success: true, data: { plans: [...] } }` |
| `GET /recurring-plans/:id` | UUID | `200 { success: true, data: { plan } }` |
| `PATCH /recurring-plans/:id` | Satu atau beberapa field jadwal | `200 { success: true, data: { plan } }` |
| `POST /recurring-plans/:id/cancel` | Tanpa body atau `{}` | `200 { success: true, data: { plan } }` |

Tidak ada hard-delete endpoint. Cancel berulang idempotent: record cancelled
dikembalikan tanpa penulisan ulang. Rencana completed tidak dapat diubah/cancel.
`completed` disediakan sebagai status untuk kompatibilitas UI, tetapi tidak
ada auto-completion/endpoint transisi completed pada task ini.

### Create

```json
{
  "serviceId": "<UUID jasa aktual>",
  "packageId": null,
  "frequency": "weekly",
  "startDate": "2099-01-05",
  "endDate": null,
  "workTime": "09:00"
}
```

`packageId` dan `endDate` opsional, dinormalisasi menjadi null; packageId `""`
juga dinormalisasi menjadi null mengikuti pola booking.
Jasa harus terlihat oleh Customer dan aktif. Paket harus sesuai jasa, aktif,
dan belum soft-deleted. Trigger insert juga memeriksa referensi terhadap RLS
katalog existing serta profil provider publik.

Frekuensi: `weekly`, `fortnightly`, `monthly`. Tanggal kalender valid
`YYYY-MM-DD`; waktu `HH:mm` 24 jam. Bukan format rentang booking seperti
`08.00–09.00`. Waktu/tanggal disimpan literal tanpa konversi zona waktu;
batas tanggal lampau menggunakan hari UTC, mengikuti validator booking existing.
Zona waktu operasional dan pemetaan ke slot booking perlu diputuskan TPR-83.

### Update

```json
{
  "frequency": "monthly",
  "startDate": "2099-02-01",
  "workTime": "10:30",
  "endDate": "2099-06-01"
}
```

Hanya `frequency`, `startDate`, `endDate`, `workTime` yang diterima; minimal satu
field. Field unknown, identitas, paket/jasa/provider, status, dan version ditolak.
`endDate: null` menghapus batas akhir. Required field null ditolak.
Nilai digabung dengan record lalu divalidasi agar akhir tidak sebelum mulai.
Tanggal mulai/akhir yang baru tidak boleh lampau. Anchor lama yang sudah lampau
boleh tetap dipertahankan ketika hanya frekuensi/waktu diubah.
`startDate` menjadi anchor konfigurasi mendatang, bukan perubahan tanggal pada
booking lama. Tidak ada jadwal occurrence terpisah yang ditulis ulang.

### DTO plan

```text
id, customerId, providerId, serviceId, packageId,
serviceName, providerName, packageName,
frequency, startDate, endDate, workTime, status,
version, createdAt, updatedAt
```

Nama jasa/provider/paket adalah snapshot authoritative dari katalog saat insert
melalui trigger database, bukan input browser. List/detail tidak membutuhkan
join katalog yang mungkin kemudian tidak terlihat karena RLS.
Tidak ada `upcoming` sintetis. List mengikuti pola booking existing:
urut `created_at desc`, lalu ID; belum ada parameter pagination/filter.

### Error utama

Format: `{ success: false, error: { code, message, fields? } }`.

| HTTP | Kode/kondisi |
|---|---|
| 400 | `INVALID_PLAN_ID`, `VALIDATION_ERROR`, `PLAN_DATE_IN_PAST`, `PLAN_FIELD_FORBIDDEN`, `INVALID_PLAN_REFERENCE`; JSON invalid mengikuti handler aplikasi |
| 401 | Sesi tidak ada/tidak valid, mengikuti auth existing |
| 403 | Role selain Customer (`FORBIDDEN`), penolakan RLS (`PLAN_FORBIDDEN`) |
| 404 | `PLAN_NOT_FOUND`, `SERVICE_NOT_FOUND`, `PACKAGE_NOT_FOUND` |
| 409 | `PLAN_LOCKED`, `PLAN_UPDATE_CONFLICT`, `PLAN_REFERENCE_UNAVAILABLE` |
| 502 | `PLAN_SERVICE_ERROR`, `PLAN_CREATE_FAILED` |
| 503 | `PLAN_SERVICE_UNAVAILABLE`, `PLAN_SCHEMA_UNAVAILABLE` |

Error database internal tidak dikirim mentah ke pengguna.

## C. Konsistensi dan perlindungan riwayat

- Satu operasi create/update/cancel hanya menulis **satu row plan**. Snapshot dan
  lifecycle guard berada dalam trigger pada statement yang sama. Tidak diperlukan
  transaksi multi-write aplikasi karena tidak ada penulisan booking/occurrence.
- Update memakai kondisi ID + owner + status active + version yang dibaca service.
  Trigger menaikkan version; perubahan bersamaan setelah pembacaan service
  menghasilkan 409, bukan overwrite terhadap hasil pembatalan.
- Ini bukan mekanisme If-Match untuk mendeteksi form lama yang disubmit setelah
  request lain selesai; optimistic guard melindungi rentang read–write service.
- Trigger melarang perubahan identitas/snapshot/created_at, perubahan record
  nonaktif, dan pembatalan sekaligus perubahan jadwal.
- RLS select/insert/update hanya untuk owner ber-role Customer; tidak ada grant
  atau policy DELETE bagi authenticated.
- Seluruh FK plan memakai `on delete restrict`. Tidak ada FK/trigger baru pada
  tabel `bookings`, tidak ada cascade ke riwayat booking/payment.
- Hapus jasa yang direferensikan plan menghasilkan
  `409 SERVICE_HAS_RECURRING_PLANS` (penyesuaian mapping error kecil).
- Semua booking existing, termasuk pending, dipertahankan. Menentukan occurrence
  mana yang boleh diregenerasi, aturan bulanan, konflik provider, pemetaan slot
  dan efek terhadap pending booking adalah keputusan lanjutan TPR-83.

## D. File baru

- `backend/src/routes/recurring-plan.routes.ts`
- `backend/src/services/recurring-plan-validation.ts`
- `backend/src/services/recurring-plan.service.ts`
- `backend/src/tests/recurring-plan.test.ts`
- `supabase/migrations/20261207000000_recurring_service_plans.sql`
- `docs/TPR-82-recurring-plan-api.md`

## E. File diubah/dihapus

- `backend/src/app.ts`: mendaftarkan router.
- `backend/package.json`: menambahkan tes terfokus dan memasukkannya dalam npm test.
- `backend/src/services/service-listing.service.ts`: mapping FK plan saat hapus jasa.
- `frontend/src/lib/api.ts`: `recurringPlanApi`, credentials/error existing.
- `frontend/src/types/recurring-plan.ts`: DTO persistence dan metadata.
- `frontend/src/components/customer/recurring-plans/RecurringPlansClient.tsx`:
  list/detail/create/update/cancel nyata; katalog hanya dimuat saat create,
  kegagalan katalog tidak memblokir baca/edit/cancel rencana.
- `frontend/src/components/customer/recurring-plans/RecurringPlanForm.tsx`:
  label submit/persistence, tanpa redesign form.
- `frontend/src/components/customer/recurring-plans/RecurringPlanDetails.tsx`:
  pesan batasan jadwal otomatis.
- `docs/TPR-81-recurring-plans.md`: catatan status integrasi terbaru.
- Dihapus `frontend/src/lib/recurring-plan-preview.ts`: adapter memori tidak
  digunakan lagi, tidak ada fallback ke data mock bila API gagal.

## F. Migration dan aktivasi

Migration `20261207000000_recurring_service_plans.sql` menambahkan tabel plan,
FK restrict, constraint frekuensi/status/tanggal/waktu, index owner, version,
trigger lifecycle/snapshot dan RLS. Migration dibungkus `begin`/`commit`.
Tidak mengubah tabel booking, data lama, credential atau environment.

1. Pastikan migration existing sampai `20261206000000_saved_searches.sql`
   sudah dijalankan sesuai urutan repository.
2. Jalankan **seluruh isi** migration baru melalui Supabase SQL Editor pada
   project yang benar. Jika memakai migration CLI yang sudah dikonfigurasi tim,
   terapkan melalui workflow migration tim; jangan reset database.
3. Jalankan backend `npm run dev` dan frontend `npm run dev`.
4. Login Customer, buka `/customer/recurring-plans`, buat rencana dengan jasa
   publik aktual. Reload lalu periksa persistence, edit dan cancel.
5. Setelah diterapkan, verifikasi secara langsung dengan Customer A/B, provider,
   admin dan sesi anonim; uji juga RLS via authenticated Supabase client.
6. Bandingkan booking accepted/pending sebelum dan sesudah update/cancel;
   riwayat tetap dapat dibaca pada alur booking existing.

Migration **belum diterapkan** pada Supabase oleh agent. Tidak ada `psql`,
`supabase` atau `docker` di PATH pada lingkungan ini, dan tidak ada command
migration check repository. SQL/RLS/trigger perlu diverifikasi pada PostgreSQL
nyata sebelum deployment. Tidak mengklaim database integration telah lolos.

## G. Validasi

Command dari `backend`:

```powershell
npm run build
npx tsc --noEmit
npm run test:recurring-plans
node --test dist/tests/booking-validation.test.js dist/tests/booking-requirements-validation.test.js
npm test
npm run lint
```

Command dari `frontend`:

```powershell
npx tsc --noEmit --incremental false
npm run build
npm run lint
```

Tes terfokus menggunakan node:test + Express dengan auth/store in-memory
terisolasi, bukan Supabase produksi. Mencakup kontrak CRUD, pemilikan/role,
validasi, status terkunci, cancel idempotent, kegagalan store dan conflict.
Tidak membuktikan RLS/trigger berjalan di database atau sesi cookie nyata.
Tidak membuat/mengembalikan tes Selenium; tes E2E tetap nanti pada level PBI.

Lint backend tidak tersedia (`Missing script: lint`).
Lint frontend masih memakai `next lint` yang tidak didukung Next.js 16
(`Invalid project directory .../lint`), masalah tooling existing.
Build dan type check backend/frontend lolos. Hasil final:
`npm run test:recurring-plans` **12 passed**, `npm test` **243 passed**,
tes validator booking/requirements **7 passed**, `git diff --check` lolos.
Error DB `08006` pada output tes merupakan simulasi failure.

## H. Integrasi dan tindak lanjut

TPR-81 kini menggunakan API nyata tanpa adapter preview/localStorage. Toast sukses
hanya setelah response mutasi berhasil; state diperbarui langsung dari DTO
response agar kegagalan refetch tidak memicu submit create ulang.
Detail dibaca dari endpoint detail. Refresh halaman membaca data server.
Jika migration belum ada, tampilkan error schema, bukan empty/mock success.

Sebelum merge/deploy:

- Jalankan migration dan pengujian database nyata, RLS, trigger, FK dan riwayat.
- Sepakati aturan jadwal/slot/zona waktu/occurrence TPR-83 sebelum membuat
  generator; tidak ada scheduler/booking otomatis pada TPR-82.
- Review konflik router registration, API client, DTO, migration timestamp,
  test script dan mapping error jasa. Tidak ada dependency baru.

Suggested commit (tidak dijalankan):

`TPR-15 TPR-82 feat: implement recurring service plan CRUD API`

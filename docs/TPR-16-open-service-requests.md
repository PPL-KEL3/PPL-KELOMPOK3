# TPR-16 — Open Service Request Management

## Implementasi TPR-85/86

Halaman Customer: `/customer/open-requests`, menu **Permintaan Terbuka**.
Frontend memakai layout/RoleGate Customer, DashboardShell, ToastProvider dan
dialog existing. Daftar menampilkan detail inline, form create/edit, serta
konfirmasi **Batalkan permintaan**. Semua operasi sekarang memakai API nyata,
tanpa fixture produksi, localStorage atau sukses sebelum penyimpanan terkonfirmasi.

Inspeksi sebelum TPR-86 tidak menemukan schema, endpoint, enum status, alur
penawaran maupun konversi open request ke booking. TPR-86 menetapkan kontrak
berikut berdasarkan field TPR-85 dan pola route/service/Supabase/RLS existing.

## Kontrak API Customer

Semua path diawali `/api`, memerlukan sesi cookie LOKA dan role `customer`.
Pemilik selalu diambil dari sesi server. Provider/Admin tidak dapat memakai
endpoint Customer ini. Identitas, status, relasi booking, timestamp, action dan
field di luar kontrak ditolak jika dikirim melalui payload.

| Method | Path | Payload | Response sukses |
|---|---|---|---|
| POST | `/open-requests` | kebutuhan, lokasi, anggaran | 201 `{ success: true, data: { request } }` |
| GET | `/open-requests` | — | 200 `{ success: true, data: { requests: [...] } }` |
| GET | `/open-requests/:id` | UUID | 200 `{ success: true, data: { request } }` |
| PATCH | `/open-requests/:id` | sebagian field isi, `version` opsional | 200 `{ success: true, data: { request } }` |
| POST | `/open-requests/:id/cancel` | kosong, `{}`, atau `{ version }` | 200 `{ success: true, data: { request } }` |

Contoh create:

```json
{
  "requirements": "Perbaikan keran dapur yang bocor.",
  "location": "Coblong, Bandung",
  "budget": 250000
}
```

- `requirements`: string wajib, trim, 1–3000 karakter Unicode.
- `location`: string area/kota wajib, trim, 1–255 karakter Unicode.
- `budget`: number wajib, Rupiah bulat nonnegatif, maksimum 9007199254740991
  agar aman direpresentasikan JavaScript. Rp0 diizinkan; bukan instruksi pembayaran.
- PATCH memvalidasi **nilai akhir setelah merge**, bukan hanya field yang dikirim.
  Null, string nominal, nilai pecahan/negatif, objek/array, dan whitespace kosong ditolak.
- Tidak ada pagination/filter baru: daftar penuh milik sesi, urut `created_at DESC,
  id DESC`, mengikuti pola daftar rencana berulang existing.

DTO `request`:

```text
id, customerId, requirements, location, budget,
status, statusLabel, bookingId, version, createdAt, updatedAt,
actions: { canEdit, finish: { label, confirmation } | null, reason? }
```

Status baru pada schema: `open` (**Terbuka**), `cancelled` (**Dibatalkan**),
`booked` (**Terikat booking**). `actions.finish` memakai satu operasi pembatalan,
bukan operasi close/delete yang berbeda. Status awal dan versi berasal dari DB.
List berisi DTO lengkap sehingga form edit tidak membutuhkan fetch detail tambahan.

Contoh edit dan pembatalan:

```text
PATCH /api/open-requests/<id>
{ "budget": 300000, "version": 1 }

POST /api/open-requests/<id>/cancel
{ "version": 2 }
```

Frontend selalu mengirim versi **ketika form/dialog dibuka**, bukan versi yang
mungkin baru dimuat di belakang draft. Konsumen API lain sebaiknya melakukan hal
yang sama. Jika version dihilangkan, service tetap melakukan conditional update
dengan versi yang dibacanya untuk melindungi interval read→write, tetapi tidak bisa
mendeteksi draft lama yang dibuat sebelum request API dimulai.

## Response error

Pola existing:
`{ success: false, error: { code, message, fields? } }`.

| HTTP | Kode utama | Kondisi |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Field wajib/tipe/batas/versi tidak valid |
| 400 | `INVALID_OPEN_REQUEST_ID` | ID bukan UUID sesuai konvensi project |
| 400 | `OPEN_REQUEST_FIELD_FORBIDDEN` | Field di luar kontrak/field server dikirim |
| 401 | kode sesi existing | Tidak login/sesi tidak valid |
| 403 | `FORBIDDEN`, `OPEN_REQUEST_FORBIDDEN` | Role atau izin DB tidak sesuai |
| 404 | `OPEN_REQUEST_NOT_FOUND` | Tidak ada atau milik Customer lain; response sama |
| 409 | `OPEN_REQUEST_LOCKED` | Tidak terbuka atau sudah terikat booking |
| 409 | `OPEN_REQUEST_UPDATE_CONFLICT` | Versi/status/booking berubah sebelum write |
| 503 | `OPEN_REQUEST_SCHEMA_UNAVAILABLE` | Migration belum diterapkan/schema belum siap |
| 502 | `OPEN_REQUEST_SERVICE_ERROR` | Kegagalan database lain, tanpa membocorkan detail |

Isian form dipertahankan saat gagal. HTTP 403/404/409 memuat ulang daftar dan meminta
Customer membuka ulang form sebelum melanjutkan. Daftar gagal dimuat tidak
ditampilkan sebagai empty state. UI sukses hanya setelah API mengonfirmasi hasil.

## Database, kepemilikan, dan retensi

Migration: `supabase/migrations/20261213000000_open_service_requests.sql`.
Jalankan isi file sekali melalui **Supabase SQL Editor** pada project tujuan,
setelah migration profil dan booking existing. Migration transactional dan meminta
PostgREST reload schema. Tidak mengubah atau menghapus booking existing.

Tabel baru `public.open_service_requests` menyimpan field isi, pemilik, status,
`booking_id` nullable/unique, versi, dan timestamp.

- Service memfilter pemilik pada list/find, memeriksa pemilik lagi, dan memakai
  Supabase client bersesi dengan RLS; tidak memakai service-role key.
- RLS hanya mengizinkan Customer membaca/membuat/mengubah record miliknya.
- Grant per kolom membatasi INSERT ke pemilik+field isi dan UPDATE ke field isi/status.
  Customer tidak bisa menetapkan ID, relasi booking, versi, timestamp atau mengubah pemilik.
- Conditional UPDATE memakai ID+pemilik+status `open`+booking NULL+versi dalam satu
  statement. Ketidakcocokan menghasilkan konflik, bukan overwrite kondisi lama.
- Trigger mengunci record cancelled/booked, melindungi identitas, mengendalikan
  versi/timestamp, dan menolak cancel yang sekaligus mengubah isi.
- Pembatalan mengubah status, bukan DELETE. Pengulangan cancel pada record cancelled
  yang tetap tanpa booking mengembalikan record yang sama tanpa write baru.
- FK booking menggunakan `ON DELETE RESTRICT`, bukan cascade. CRUD tidak
  mengubah/membatalkan/menghapus booking maupun payment.

## Dependensi penyedia, konversi booking, dan TPR-87

**AC-02 baru terpenuhi untuk penyimpanan dan baca Customer.** Belum ada aturan
relevansi penyedia, kategori permintaan, matching area, alur penawaran atau konversi
yang bisa dipakai. Karena itu tidak ada endpoint/provider RLS yang membuka semua
permintaan kepada penyedia tanpa aturan. Penyajian kepada penyedia relevan masih
tertahan sampai kontrak kategori/lokasi/relevansi dan alur modul tersebut tersedia.

`open_service_requests.booking_id` adalah relasi otoritatif yang disiapkan untuk
konversi nanti. Tidak ada endpoint Customer untuk mengisinya, dan payload CRUD
menolak relasi palsu. Konversi harus melalui transaksi tepercaya yang:

1. Mengunci/memeriksa request masih terbuka dan versi sesuai.
2. Membuat booking melalui aturan booking existing, untuk Customer pemilik yang sama.
3. Mengisi `booking_id` dalam transaksi yang sama; trigger memeriksa pemilik booking
   dan menetapkan status `booked`.
4. Me-rollback pembuatan booking apabila pengaitan gagal (misalnya cancel menang race).

Jangan menambahkan alur konversi non-atomik terpisah hanya untuk mengisi relasi.
Trigger dan kondisi update melindungi request saat relasi sudah terisi, tetapi alur
transaksi konversi belum diimplementasikan oleh subtask CRUD ini.
Relasi tidak dapat dihapus/diganti setelah linked; record tetap terkunci meskipun
booking kelak cancelled. Belum ada pengecualian edit/reopen/unlink yang ditetapkan.
Aturan lanjutan tersebut, batas bisnis tambahan, dan izin khusus adalah dependensi
TPR-87/modul penawaran-booking, bukan asumsi frontend.

## Pemeriksaan pengembangan

Dari `backend`: `npm run test:open-requests` (tes route/service dengan store/sesi
terkontrol, bukan klaim sesi Supabase nyata). Dari `frontend`:
`npx tsc --noEmit --incremental false` dan `npm run build`.

Pengujian database terisolasi dapat memeriksa RLS/grant/trigger/FK migration tanpa
mengubah Supabase. Ini tidak menggantikan pengujian di project Supabase tujuan,
uji konkurensi multi-proses, atau suite E2E TPR-88. Dokumentasi test case formal
TPR-146 tidak dibuat oleh perubahan ini.

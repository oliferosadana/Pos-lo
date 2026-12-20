# LONgasir — Point of Sale

**Ngasir lebih rapi, usaha lebih berdaya.**
LONgasir by LOCOLECTIVE — Kolektif Berkarya, Bersama Berdaya.

Aplikasi kasir web/PWA untuk warung dan toko retail Indonesia, dengan fitur berbasis
paket dan plugin (entitlement per tenant). Ini fondasi produksi MVP yang terhubung
ke Supabase sungguhan — bukan mockup dan tidak memakai data contoh. Bila Supabase
belum dikonfigurasi, aplikasi menampilkan layar setup, bukan data palsu.

## Status

Fondasi produksi MVP untuk pilot terbatas. Belum siap dijual massal: pembayaran
langganan masih manual, QRIS masih statis, undangan anggota belum ada backend-nya,
dan migrasi database wajib diuji di Supabase POS sebelum dipakai tenant pertama.
Lihat [Batasan yang diketahui](#batasan-yang-diketahui).

## Fitur yang terhubung

- **Akun & onboarding** — daftar/masuk email-password Supabase Auth, buat usaha +
  outlet pertama, Owner UMKM terpisah dari Pemilik Sistem (Super Admin).
- **Kasir** — cari produk/SKU, barcode scanner USB/Bluetooth mode keyboard,
  BarcodeDetector kamera bila browser mendukung, satuan bertingkat
  (pcs/pack/dus dengan faktor konversi), keranjang, diskon, pembayaran
  tunai/transfer/QRIS statis/kasbon, kembalian, shift buka/tutup, struk cetak
  browser dan bagikan teks WhatsApp.
- **Offline** — katalog dan pelanggan terakhir di-cache di IndexedDB; transaksi
  offline masuk antrean dengan `client_uuid` yang sama dan tersinkron otomatis
  saat online. RPC checkout idempotent, jadi sinkron ulang tidak menggandakan
  penjualan. Stok boleh menjadi negatif akibat konflik offline dan ditandai
  untuk dicek owner, kasir tidak berhenti.
- **Produk & stok** — CRUD produk/kategori/satuan/barcode, impor & ekspor CSV,
  stok awal, penyesuaian/opname yang tercatat sebagai stock movement,
  peringatan stok menipis.
- **Kasbon** — pelanggan, saldo dari ledger, riwayat, pembayaran kasbon.
- **Kulakan** — supplier, draft pembelian, terima barang (stok bertambah,
  harga beli diperbarui, hutang supplier tercatat), pembayaran supplier.
- **Laporan** — penjualan hari ini/periode, produk terlaris, laba kotor,
  stok menipis, kasbon belum lunas, ekspor CSV.
- **Plugin & paket** — Gratis/Basic Rp49rb/Pro Rp99rb/Bisnis Rp199rb per
  outlet/bulan; plugin Harga Grosir Rp19rb, WhatsApp Bisnis Rp19rb, dan lainnya.
  Bundle Warung (Pro + Harga Grosir + WhatsApp) Rp137rb/bulan. Owner mengajukan
  perubahan; aktivasi dilakukan Pemilik Sistem setelah pembayaran manual
  terkonfirmasi. Tidak ada pembayaran palsu di aplikasi.
- **Pemilik Sistem** — hanya untuk `platform_admins`: daftar tenant, ubah
  paket/status langganan, nyala/matikan entitlement plugin, ringkasan MRR.
- **Pengaturan** — profil outlet, QRIS statis (keterangan + URL gambar),
  daftar anggota dan ubah role oleh Owner.

Keamanan data: semua tabel tenant memakai `tenant_id` + Row Level Security
berbasis membership; tidak ada policy anon terbuka. Checkout, penerimaan
pembelian, pembayaran kasbon/supplier, dan penyesuaian stok berjalan lewat RPC
atomik `security definer` dengan validasi role dan harga dihitung dari database.

## Stack

- React + Vite + TypeScript (strict), CSS sendiri tanpa library UI berat
- Supabase (Postgres + Auth + RLS) lewat `@supabase/supabase-js`
- PWA: manifest + service worker (app shell; API Supabase tidak di-cache)
- Deploy: Cloudflare Pages (utama) atau Docker + nginx di Dokploy; CI GitHub Actions

## Menyiapkan Supabase

Gunakan Supabase **terpisah khusus POS** — jangan dicampur dengan Supabase
aplikasi lain.

1. Buat project/instance Supabase POS.
2. Jalankan migrasi berurutan di SQL editor atau Supabase CLI:
   - `supabase/migrations/202612200001_longasir_core.sql`
   - `supabase/migrations/202612200002_longasir_rpc.sql`
3. Di pengaturan Auth, putuskan apakah konfirmasi email wajib. Untuk pilot,
   konfirmasi email disarankan aktif; pastikan SMTP pengirim berfungsi.
4. Daftarkan akun Pemilik Sistem lewat aplikasi, lalu jadikan platform admin
   lewat SQL editor (ganti UUID dengan UUID user tersebut):

   ```sql
   insert into public.platform_admins (user_id) values ('<uuid-user-pemilik-sistem>');
   ```

5. Ambil Project URL dan **anon key** dari pengaturan API Supabase.

Jangan pernah menaruh `service_role` key di frontend, repo, atau build argument.
Anon key memang dipakai browser; perlindungan data ada di RLS.

## Menjalankan lokal

```bash
cp .env.example .env.local   # isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

Verifikasi:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Deploy ke Cloudflare Pages

Repo sudah disiapkan untuk Cloudflare Pages: `wrangler.toml`
(`pages_build_output_dir = "dist"`), `.nvmrc` Node 22, SPA fallback
header keamanan/cache `public/_headers`, dan fallback SPA
`not_found_handling` untuk static assets.

Pengaturan integrasi Git di Cloudflare Pages:

- Repository: `oliferosadana/Pos-lo`, production branch `main`
- Framework preset: Vite, root directory `/`
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable Production dan Preview:
  `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`

Setelah URL Pages/domain final diketahui, atur Site URL dan Redirect URLs di
Supabase Auth. Panduan lengkap dan checklist ada di
[`docs/deploy-cloudflare-pages.md`](docs/deploy-cloudflare-pages.md).

## Deploy ke Dokploy

Repo ini berisi `Dockerfile` (build Vite lalu nginx) dan `nginx.conf`
(SPA fallback + cache aset).

1. Buat aplikasi di Dokploy dari repo ini.
2. Isi build argument:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Deploy. Container melayani port 80; arahkan domain + HTTPS dari Dokploy.
   HTTPS wajib untuk PWA, kamera barcode, dan service worker.
4. Setiap perubahan URL/anon key Supabase membutuhkan build ulang karena
   variabel `VITE_*` ditanam saat build.

## Struktur repo

```text
src/
  App.tsx              shell, auth, onboarding, beranda, pengaturan
  pages/               Kasir, Produk, Kasbon, Kulakan, Laporan, Paket, Platform
  components/ui.tsx    logo SVG, kartu, field, tipe props halaman
  lib/
    supabase.ts        klien Supabase dari env
    api.ts             muat data tenant, checkout RPC, sinkron antrean
    offline.ts         antrean + cache IndexedDB
    utils.ts           uang, keranjang, konversi satuan, CSV
    types.ts           tipe domain
    utils.test.ts      unit test uang/keranjang/satuan/CSV/antrean
public/                manifest PWA, service worker, ikon SVG
supabase/migrations/   skema multi-tenant + RLS + RPC atomik
.github/workflows/     CI lint, typecheck, test, build
Dockerfile, nginx.conf deploy Dokploy
```

## Batasan yang diketahui

- **Belum ada payment gateway.** Langganan dibayar manual dan diaktifkan
  Pemilik Sistem; QRIS kasir masih QRIS statis toko.
- **Undangan anggota belum ada.** Backend undangan (edge function/service role)
  belum dibangun; anggota baru ditambahkan operator lewat database setelah
  mendaftar. Owner bisa mengubah role anggota yang sudah ada.
- **Mode Support berizin belum dibangun.** Pemilik Sistem mengelola tenant dan
  entitlement, tetapi tidak membuka data transaksi UMKM dari aplikasi.
- **Batas paket belum ditegakkan otomatis** (mis. 100 produk/300 transaksi
  paket Gratis, jumlah pengguna). Harga dan entitlement sudah tercatat;
  penegakan limit adalah pekerjaan berikutnya sebelum jual massal.
- **Plugin adalah entitlement**, sebagian belum punya fitur operasional penuh
  (mis. WhatsApp Bisnis resmi, loyalty, toko online). Jangan menjual plugin
  yang fiturnya belum dibangun.
- **Printer thermal** memakai cetak browser; hasil antarperangkat tidak seragam.
  Wajib diuji pada printer pilot, dengan cadangan struk WhatsApp/PDF.
- **Barcode kamera** bergantung pada `BarcodeDetector` dan HTTPS; scanner
  USB/Bluetooth mode keyboard adalah jalur paling aman.
- **Data offline** tersimpan di browser perangkat; membersihkan data situs
  sebelum sinkron dapat menghilangkan antrean. Indikator antrean harus dicek
  sebelum menutup kasir.
- Laporan memuat maksimal 90 hari terakhir dari klien; laporan jangka panjang
  dan akuntansi lengkap belum termasuk.
- Migrasi SQL sudah diuji di Postgres lokal (PGlite, dengan stub skema
  `auth`): kedua migrasi jalan, onboarding dua tenant, isolasi RLS antar-tenant,
  checkout idempoten, dan penolakan akses anon/insert langsung terverifikasi.
  Grant Data API dinyatakan eksplisit di migrasi inti karena Supabase tidak lagi
  memberi grant otomatis pada tabel baru. Tetap jalankan di staging Supabase POS
  sungguhan sebelum tenant pertama, karena stub lokal tidak meniru seluruh
  perilaku Auth/PostgREST Supabase.

## Lisensi

Proprietary — LONgasir by LOCOLECTIVE. Belum untuk didistribusikan.

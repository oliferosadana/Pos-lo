# Deploy LONgasir ke Cloudflare Pages

Panduan ini menyiapkan aplikasi LONgasir dari repo GitHub `oliferosadana/Pos-lo`
ke Cloudflare Pages. Backend tetap Supabase terpisah khusus POS; Cloudflare Pages
hanya melayani frontend statis hasil build Vite.

## Pengaturan project Pages

Di dashboard Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**,
pilih repository `oliferosadana/Pos-lo`, lalu isi:

| Pengaturan | Nilai |
|---|---|
| Project name | `longasir-pos` |
| Production branch | `main` |
| Framework preset | Vite |
| Root directory | `/` |
| Build command | `npm run build` |
| Build output directory | `dist` |

Repo sudah berisi `wrangler.toml` dengan `pages_build_output_dir = "dist"`,
`.nvmrc` Node 22 dan `public/_headers` untuk header keamanan/cache PWA.
Fallback SPA memakai `not_found_handling = "single-page-application"` pada
konfigurasi static assets; jangan menambahkan aturan `_redirects`
`/* /index.html 200`, karena Workers static assets menolaknya sebagai
infinite loop.

## Environment variable

Isi di **Settings → Environment variables** untuk **Production** dan
**Preview**:

```text
VITE_SUPABASE_URL=https://<supabase-pos-anda>
VITE_SUPABASE_ANON_KEY=<anon-key-supabase-pos>
```

Catatan penting:

- Variabel `VITE_*` ditanam ke JavaScript saat build. Mengubahnya di dashboard
  tidak mengubah deployment yang sudah jadi; jalankan deployment baru/retry
  setelah mengubah nilai.
- Anon key memang terlihat di browser; perlindungan data ada di RLS Supabase.
- Jangan pernah menaruh `service_role` key di Cloudflare Pages, repo, atau
  variabel `VITE_*` mana pun.
- Preview deployment sebaiknya menunjuk Supabase staging, bukan produksi.

## Supabase Auth

Setelah URL Pages diketahui, misalnya `https://longasir-pos.pages.dev`, atur di
Supabase POS pada **Authentication → URL Configuration**:

- **Site URL:** URL produksi Pages atau domain kustom final.
- **Redirect URLs:** tambahkan URL produksi dan, bila dipakai, pola preview
  Pages yang memang digunakan tim.

Tanpa ini, tautan konfirmasi email/reset password bisa kembali ke alamat yang
salah. Pastikan SMTP Auth berfungsi bila konfirmasi email diaktifkan.

## Domain kustom

Di project Pages: **Custom domains → Set up a custom domain**, lalu ikuti
instruksi DNS Cloudflare. Setelah domain aktif, perbarui Site URL dan Redirect
URLs Supabase ke domain tersebut. HTTPS dari Cloudflare wajib untuk PWA,
service worker, dan barcode kamera.

## Deploy manual (opsional)

Integrasi Git adalah jalur utama. Untuk unggah manual dari komputer yang sudah
login Wrangler:

```bash
npm ci
npm run build
npx wrangler pages deploy dist --project-name longasir-pos
```

Perintah manual tetap membutuhkan `VITE_SUPABASE_URL` dan
`VITE_SUPABASE_ANON_KEY` tersedia saat `npm run build` dijalankan lokal.

## Checklist setelah deploy pertama

1. Buka URL Pages; aplikasi tidak boleh menampilkan layar setup Supabase.
2. Daftar/masuk, onboarding usaha, lalu muat ulang halaman untuk memastikan
   aplikasi dan sesi tetap termuat.
3. Cek manifest dan service worker termuat, lalu pasang PWA di perangkat pilot.
4. Uji transaksi online, mode offline, lalu sinkronisasi saat online kembali.
5. Uji barcode kamera/scanner dan cetak struk di perangkat pilot.
6. Pastikan tenant kedua tidak melihat data tenant pertama.

## Troubleshooting: `Missing entry-point to Worker script`

Bila log menunjukkan `Executing user deploy command: npx wrangler deploy`,
project dibuat sebagai **Workers Builds**, bukan Pages Git integration. Build
Vite-nya sendiri sudah berhasil; yang gagal hanya perintah deploy Worker.

Repo menyertakan konfigurasi `[assets]` di `wrangler.toml`, jadi project
Workers tersebut dapat di-retry dan akan melayani `dist` sebagai static assets
SPA di domain `workers.dev`.

Bila targetnya khusus domain `pages.dev`, buat project baru lewat
**Workers & Pages → Create → Pages → Connect to Git**. Pada Pages Git
integration tidak ada deploy command terpisah: cukup build command
`npm run build` dan build output directory `dist`.

## Troubleshooting: `Infinite loop detected` pada `_redirects`

Aturan `/* /index.html 200` tidak dipakai di repo ini. Pada Workers static
assets aturan itu ditolak (code 100324) karena `/index` dinormalisasi lalu
memicu aturan yang sama; fallback SPA sudah ditangani
`not_found_handling = "single-page-application"` di `wrangler.toml`.

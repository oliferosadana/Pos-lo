# PRD — LONgasir Point of Sale

**Produk:** LONgasir by LOCOLECTIVE — aplikasi kasir (POS) web/PWA untuk UMKM
**Tagline:** Ngasir lebih rapi, usaha lebih berdaya.
**Tagline induk:** Kolektif Berkarya, Bersama Berdaya.
**Pemilik sistem:** Ollifer Megi Osadana (Super Admin platform)
**Versi dokumen:** 1.0 — 20 Desember 2026
**Status:** Siap dipakai sebagai acuan pembangunan dengan AI (vibe coding / AI coding assistant)

> Dokumen ini adalah sumber kebenaran produk. AI yang membangun aplikasi ini
> wajib mengikuti PRD ini. Bila ada konflik antara PRD dan instruksi sesaat,
> tanyakan ke pemilik sistem sebelum mengubah keputusan yang sudah dikunci
> di bagian "Keputusan yang Sudah Dikunci".

---

## 1. Ringkasan Produk

LONgasir adalah aplikasi kasir berbasis web (PWA responsif) untuk UMKM
Indonesia, dengan model bisnis **paket inti + plugin**: UMKM hanya membayar
fitur yang mereka pakai. Plugin bukan kode terpisah, melainkan **hak akses
fitur per tenant (entitlement)** yang dinyalakan/dimatikan dari dashboard
pemilik sistem.

Segmen pertama yang dilayani adalah **retail/warung**: warung kelontong, toko
sembako, dan minimarket kecil 1 outlet dengan 200–2.000 SKU dan 1–3 kasir,
yang saat ini masih mengandalkan hafalan harga, buku kasbon, dan catatan stok
manual.

Satu aplikasi web melayani tiga sisi:

1. **Kasir** — layar transaksi cepat untuk kasir toko.
2. **Dashboard Owner UMKM** — produk, stok, kasbon, kulakan, laporan, paket.
3. **Dashboard Pemilik Sistem** — pengelolaan tenant, paket, plugin, MRR.

Android native **tidak** dibuat di fase awal. PWA dipasang di HP, tablet, atau
PC kasir. Android native hanya dipertimbangkan bila pilot membuktikan PWA
tidak cukup (mis. printer/barcode tidak andal).

## 2. Masalah yang Diselesaikan

Masalah nyata warung/toko retail yang menjadi fokus MVP:

1. Harga dihafal kasir → rawan salah dan berbeda antar-kasir.
2. Stok kosong tanpa diketahui owner.
3. Penjualan ecer, per pack, dan per dus dengan harga berbeda-beda.
4. Kasbon pelanggan dicatat di buku, sulit ditagih dan dilacak.
5. Kulakan dan hutang supplier tidak tercatat rapi.
6. Owner tidak tahu produk mana yang menghasilkan laba.
7. Selisih uang kas sulit dilacak per shift/kasir.

## 3. Target Pengguna

### 3.1 Tenant (pelanggan)

- Warung kelontong, toko sembako, minimarket kecil 1 outlet.
- 200–2.000 SKU, 1–3 kasir.
- Perangkat: HP Android, tablet, atau PC kasir dengan browser modern.
- Internet tidak selalu stabil → aplikasi wajib tetap bisa transaksi offline.

### 3.2 Role dalam sistem

Hierarki role (dari atas ke bawah):

| Role | Siapa | Kewenangan |
|---|---|---|
| **Pemilik Sistem / Super Admin** | Ollifer | Kelola tenant, paket, plugin, harga, langganan, suspend, pengumuman, MRR. **Tidak** membuka data transaksi UMKM kecuali Mode Support berizin dan tercatat. |
| **Owner UMKM** | Pemilik toko (tenant) | Semua data tokonya: produk, stok, kasir, laporan, anggota, paket/plugin yang diajukan. |
| **Manager/Admin Outlet** | Kepercayaan owner | Operasional harian, laporan, stok; tanpa ubah paket/anggota owner. |
| **Kasir** | Petugas kasir | Transaksi, shift, lihat produk/stok; tanpa ubah harga beli/laporan laba. |
| **Gudang/Inventory** | Petugas stok | Produk, stok, opname, kulakan; tanpa kasir/laporan keuangan. |
| Role plugin (nanti) | Supervisor, Pelayan, Dapur, Finance | Sesuai plugin yang aktif. |

Role platform tambahan (Admin Support/CS, Admin Billing, Sales/Reseller,
Technical Admin) hanya dibuat bila tim bertambah. Fase awal cukup Super Admin.

**Prinsip privasi:** Super Admin terpisah total dari Owner UMKM. Data bisnis
tenant bukan milik platform dan tidak dibuka tanpa izin tercatat.

## 4. Keputusan yang Sudah Dikunci

Keputusan berikut sudah diambil pemilik sistem dan **tidak boleh diubah AI**
tanpa persetujuan eksplisit:

1. Nama produk **LONgasir** (penulisan persis), by LOCOLECTIVE.
2. Segmen pertama **retail/warung**.
3. Platform **web saja dulu** (PWA responsif), bukan Android-first.
4. Plugin = **entitlement per tenant**, bukan kode/plugin terpisah.
5. Ollifer adalah **pemilik sistem/Super Admin**, terpisah dari Owner UMKM.
6. Branding varian 02: navy gelap `#1A2656`, titik amber `#FDC14F`,
   latar putih. Logo monogram LO.
7. Backend **Supabase terpisah khusus POS** (tidak dicampur aplikasi lain).
8. Harga paket/plugin pada Bab 7 adalah harga kerja saat ini (boleh diubah
   pemilik sistem lewat dashboard, bukan hardcode di banyak tempat).

## 5. Ruang Lingkup MVP (Fase Pilot)

MVP ditujukan untuk pilot terbatas di 3 toko, bukan jual massal.

### 5.1 Wajib ada di MVP

- Registrasi usaha, login email-password, onboarding tenant + outlet pertama.
- Role Owner + Kasir (PIN kasir bila memungkinkan), Manager, Gudang.
- Produk/kategori, SKU, barcode, harga beli, harga jual.
- Impor produk dari CSV/Excel dan ekspor CSV.
- Satuan bertingkat dengan konversi (1 dus = 12 pack = 144 pcs), harga per satuan.
- Stok, peringatan stok menipis, stok opname, penyesuaian tercatat.
- Kasir cepat: pencarian, scan barcode (scanner USB/Bluetooth mode keyboard
  dan BarcodeDetector kamera bila tersedia), keranjang, diskon manual,
  promo sederhana.
- Pembayaran tunai, transfer, QRIS statis, kasbon; hitung kembalian.
- Kasbon pelanggan: saldo, pembayaran sebagian, sisa hutang, riwayat.
- Kulakan/pembelian: supplier, draft pembelian, terima barang, harga beli
  terakhir, hutang supplier, pembayaran supplier.
- Retur penjualan dan pembelian sederhana.
- Transaksi offline + sinkronisasi otomatis saat online.
- Struk: cetak browser (printer thermal) dan bagikan teks WhatsApp/PDF.
- Shift buka/tutup kasir dan selisih kas.
- Laporan: penjualan hari ini/periode, produk terlaris, laba kotor per
  produk, stok menipis, kasbon belum lunas, ekspor CSV.
- Dashboard Pemilik Sistem: daftar tenant, status trial/aktif/kedaluwarsa/
  suspend, entitlement paket/plugin, ringkasan MRR, aktivasi manual.
- Pengaturan outlet dan QRIS statis (keterangan + URL gambar).

### 5.2 Sengaja ditunda (di luar MVP)

- QRIS dinamis dan payment gateway (bergantung persetujuan pihak ketiga).
- Pembayaran langganan otomatis (awal: manual, diaktifkan Super Admin).
- Akuntansi lengkap, payroll.
- Multi-outlet penuh (dashboard multi-outlet ada di paket Bisnis, fase lanjut).
- API publik/webhook untuk tenant.
- Plugin F&B (meja/dapur), jasa, laundry, apotek.
- Undangan anggota via email (awal: operator menambahkan lewat database).
- Mode Support berizin (wajib sebelum Super Admin boleh melihat data tenant).
- Penegakan otomatis limit paket (wajib sebelum jual massal).

## 6. Kebutuhan Fungsional per Modul

### 6.1 Akun & Onboarding

- Daftar dengan email + password (Supabase Auth).
- Onboarding: nama usaha, nama outlet pertama, alamat/telepon opsional.
- Satu user dapat menjadi anggota lebih dari satu tenant (membership).
- Setelah onboarding, user menjadi Owner tenant tersebut.
- Bila Supabase belum dikonfigurasi, tampilkan layar setup yang jujur —
  **dilarang menampilkan data palsu/contoh seolah data asli**.

### 6.2 Kasir

- Cari produk berdasarkan nama, SKU, atau barcode; hasil tampil cepat.
- Scan barcode: scanner mode keyboard adalah jalur utama; kamera memakai
  `BarcodeDetector` bila browser mendukung dan HTTPS aktif.
- Pilih satuan jual (pcs/pack/dus) dengan harga masing-masing.
- Keranjang: ubah qty, hapus item, diskon per item dan per transaksi.
- Promo sederhana (mis. Buy 2 Get 1, diskon persen) sesuai paket.
- Pembayaran: tunai (hitung kembalian), transfer, QRIS statis, kasbon
  (wajib pilih pelanggan), dan pembayaran sebagian bila didukung.
- Checkout harus **atomik dan idempotent**: setiap transaksi membawa
  `client_uuid` unik dari perangkat; sinkron ulang tidak menggandakan
  penjualan, stok, atau ledger.
- Harga dan total dihitung ulang di server (RPC) dari database, bukan
  dipercaya dari klien.
- Stok boleh menjadi negatif akibat konflik offline, tetapi ditandai untuk
  dicek owner. Kasir tidak boleh berhenti hanya karena stok server berbeda.
- Setelah checkout: struk dapat dicetak dan dibagikan via WhatsApp.
- Shift: buka shift dengan modal awal, tutup shift dengan hitung uang fisik
  dan selisih kas tercatat.

### 6.3 Offline & Sinkronisasi

- Katalog produk dan pelanggan terakhir di-cache di IndexedDB.
- Transaksi offline masuk antrean lokal dengan `client_uuid` yang sama.
- Indikator online/offline dan jumlah transaksi belum tersinkron selalu
  terlihat jelas.
- Sinkronisasi otomatis begitu online, plus tombol sinkron manual.
- Peringatan: data offline hilang bila data situs dibersihkan sebelum
  sinkron — indikator antrean wajib dicek sebelum kasir ditutup.

### 6.4 Produk & Stok

- CRUD produk, kategori, satuan bertingkat, barcode per satuan.
- Harga beli, harga jual per satuan, stok awal, batas stok menipis.
- Impor CSV dengan template dan laporan baris gagal; ekspor CSV.
- Stok opname dan penyesuaian wajib tercatat sebagai stock movement
  (siapa, kapan, alasan, selisih).
- Daftar stok menipis untuk bahan kulakan.

### 6.5 Kasbon Pelanggan

- CRUD pelanggan, saldo hutang dari ledger (bukan angka yang diedit manual).
- Transaksi kasbon menambah hutang; pembayaran kasbon mengurangi.
- Riwayat per pelanggan, sisa hutang, dan daftar kasbon belum lunas.
- Pengingat WhatsApp termasuk plugin WhatsApp Bisnis (fase lanjut).

### 6.6 Kulakan & Supplier

- CRUD supplier.
- Draft pembelian → terima barang: stok bertambah, harga beli diperbarui,
  hutang supplier tercatat di ledger.
- Pembayaran supplier mengurangi hutang; riwayat per supplier.

### 6.7 Laporan

- Penjualan hari ini dan per periode, jumlah transaksi, rata-rata struk.
- Produk terlaris (qty dan nilai), laba kotor per produk.
- Stok menipis, kasbon belum lunas, hutang supplier.
- Ekspor CSV. Laporan klien maksimal 90 hari terakhir pada fase awal.

### 6.8 Paket, Plugin & Langganan

- Owner melihat paket dan plugin beserta harga dari database.
- Owner mengajukan perubahan paket/plugin; **aktivasi dilakukan Super Admin**
  setelah pembayaran manual terkonfirmasi. Tidak ada pembayaran palsu.
- Fitur yang tidak termasuk entitlement tenant harus terkunci dengan
  penjelasan paket yang dibutuhkan, bukan error mentah.
- Plugin yang fitur operasionalnya belum dibangun **tidak boleh dijual**.

### 6.9 Dashboard Pemilik Sistem

- Hanya untuk user di tabel `platform_admins`.
- Daftar tenant: pencarian, filter status/paket, detail tenant.
- Ubah paket, status langganan (trial/aktif/kedaluwarsa/suspend),
  nyala/matikan entitlement plugin, perpanjang langganan.
- Ringkasan MRR dari langganan aktif.
- Super Admin tidak membuka data transaksi tenant dari aplikasi.

## 7. Model Bisnis & Harga

Harga per outlet per bulan (harga kerja, dapat diubah pemilik sistem):

| Paket | Harga | Isi utama |
|---|---|---|
| Gratis | Rp0 | 1 outlet, 1 perangkat, 1 pengguna, maks. 100 produk, 300 transaksi/bln, kasir dasar tunai/transfer, offline, struk WhatsApp/PDF, laporan harian |
| Basic | Rp49.000 | Produk & transaksi tanpa batas, 2 pengguna, stok + opname + peringatan menipis, barcode, printer thermal, QRIS, diskon manual, laporan terlaris, ekspor Excel, backup cloud |
| Pro | Rp99.000 | Semua Basic + 5 pengguna, PIN & hak akses, multi-kasir, shift/tutup kasir, promo otomatis, pelanggan & kasbon, supplier & pembelian, bahan baku/resep/HPP, laba kotor, pajak & service charge |
| Bisnis | Rp199.000 | Semua Pro + dashboard multi-outlet, transfer stok, harga per outlet, persetujuan void/refund, audit log, API/webhook, dukungan prioritas |

Plugin tambahan per outlet per bulan:

| Plugin | Harga | Fase |
|---|---|---|
| Harga Grosir & Pelanggan Khusus | Rp19.000 | Retail pertama |
| WhatsApp Bisnis | Rp19.000 | Retail pertama |
| Loyalty | Rp29.000 | Lanjut |
| Konsinyasi/Titip Jual | Rp29.000 | Lanjut |
| Meja & Dapur/KDS | Rp29.000 | F&B, di luar MVP |
| QR Order | Rp29.000 | F&B, di luar MVP |
| Reservasi & Antrean | Rp29.000 | Jasa, di luar MVP |
| Laundry | Rp29.000 | Di luar MVP |
| Karyawan | Rp39.000 | Lanjut |
| Akuntansi | Rp49.000 | Lanjut |
| Apotek | Rp49.000 | Di luar MVP |
| Toko Online/Marketplace | Rp49.000 | Lanjut |
| GoFood/GrabFood/ShopeeFood | Rp79.000 | Bergantung pihak ketiga |

**Bundle Warung (penawaran utama pilot):** Pro Rp99.000 + Harga Grosir
Rp19.000 + WhatsApp Bisnis Rp19.000 = **Rp137.000/bulan**.

Patokan pendapatan (sebelum biaya gateway/WhatsApp/dukungan): 20 tenant
berbayar rata-rata Rp100.000 ≈ Rp2 juta/bln; 50 tenant ≈ Rp5 juta/bln;
100 tenant ≈ Rp10 juta/bln.

Catatan kejujuran penjualan: QRIS dinamis, integrasi food delivery, dan
WhatsApp resmi bergantung persetujuan serta biaya pihak ketiga — tidak boleh
dijanjikan seolah pasti tersedia sejak awal.

## 8. Arsitektur Teknis

### 8.1 Stack

- **Frontend:** React + Vite + TypeScript strict, CSS sendiri (tanpa library
  UI berat), PWA (manifest + service worker; API Supabase tidak di-cache).
- **Backend:** Supabase (Postgres + Auth + RLS + RPC) lewat
  `@supabase/supabase-js`. Instance terpisah khusus POS.
- **Hosting frontend:** Cloudflare (Pages/Workers static assets) dari repo
  GitHub; alternatif Docker + nginx di Dokploy.
- **Repo:** `oliferosadana/Pos-lo`, branch `main`.

### 8.2 Aturan data multi-tenant (wajib)

1. Setiap tabel bisnis tenant memiliki `tenant_id`.
2. Row Level Security aktif di **semua** tabel; policy berbasis membership
   tenant dan `platform_admins`. Tidak ada policy anon terbuka.
3. Grant tabel untuk role `authenticated` dinyatakan **eksplisit** di migrasi
   (Supabase tidak lagi memberi grant otomatis pada tabel baru).
4. Insert penjualan, ledger, dan stock movement hanya lewat RPC atomik
   `security definer` dengan `search_path` tetap dan grant hanya untuk
   `authenticated`. Insert langsung ke tabel tersebut harus ditolak.
5. RPC memvalidasi role pemanggil dan menghitung harga/biaya dari database.
6. `service_role` key tidak pernah ada di frontend, repo, atau build arg.
   Anon/publishable key memang dipakai browser; perlindungan ada di RLS.
7. Migrasi SQL berurutan, idempotent sebisa mungkin, dan diuji sebelum
   dipasang ke instance bersama.

### 8.3 Tabel inti

`tenants`, `outlets`, `profiles`, `memberships` (role owner/manager/
cashier/inventory), `platform_admins`, `categories`, `products`,
`product_units`, `barcodes`, `stock_levels`, `stock_movements`,
`customers`, `customer_ledger`, `suppliers`, `purchases`,
`purchase_items`, `supplier_ledger`, `shifts`, `sales` (dengan
`client_uuid` unik per tenant), `sale_items`, `payments`, `plans`,
`plugins`, `subscriptions`, `tenant_plugins`, `subscription_requests`,
`audit_logs`.

### 8.4 RPC inti

Onboarding tenant, checkout, terima pembelian, bayar kasbon, bayar supplier,
penyesuaian/opname stok, set langganan/plugin oleh Pemilik Sistem.

### 8.5 Environment

```text
VITE_SUPABASE_URL=https://<supabase-pos>
VITE_SUPABASE_ANON_KEY=<anon-key-supabase-pos>
```

Variabel `VITE_*` ditanam saat build; mengubahnya membutuhkan build ulang.
HTTPS wajib untuk PWA, service worker, dan barcode kamera.

### 8.6 Keamanan & privasi

- Header keamanan di hosting: `nosniff`, referrer policy, permissions
  policy (kamera hanya untuk origin sendiri), frame deny, CSP.
- Password, service role key, JWT secret, dan kredensial database tidak
  pernah ditulis di chat, repo, atau memori AI.
- Audit log untuk aksi sensitif (void/refund, ubah harga, suspend tenant,
  Mode Support).

## 9. Desain & Branding

- Nama: **LONgasir**, keterangan "Point of Sale · by LOCOLECTIVE".
- Tagline: "Ngasir lebih rapi, usaha lebih berdaya."
- Warna varian 02: navy `#1A2656` (utama), amber `#FDC14F` (aksen/titik
  logo, peringatan kasbon/stok menipis), teal untuk status berhasil/stok
  aman, latar putih.
- Logo monogram LO (L menyatu lingkaran O) dengan titik amber; tampil di
  sidebar, header mobile, favicon, ikon PWA, dan kepala struk.
- Bahasa antarmuka: Bahasa Indonesia sederhana, akrab untuk pemilik warung.
  Istilah teknis (tenant, entitlement) hanya di dashboard pemilik sistem.
- Kasir harus cepat dipakai satu tangan di HP dan nyaman di tablet/PC:
  tombol besar, kontras jelas, angka uang format Rupiah (`Rp137.000`).
- Logo final produksi sebaiknya vektor SVG dari bentuk LO asli LOCOLECTIVE.

## 10. Kebutuhan Non-Fungsional

- **Kecepatan kasir:** tambah produk ke keranjang terasa instan dari cache
  lokal; pencarian tidak menunggu jaringan.
- **Offline-first:** transaksi tetap jalan tanpa internet; antrean terlihat
  dan tersinkron otomatis.
- **Keandalan data:** checkout idempotent, ledger tidak bisa diedit manual,
  stock movement tercatat.
- **Isolasi tenant:** tenant A tidak pernah melihat/mengubah data tenant B,
  termasuk lewat RPC lintas tenant (wajib ada test).
- **Perangkat pilot wajib diuji:** barcode kamera, scanner keyboard,
  printer thermal via cetak browser, instalasi PWA, mode offline.
- **Kualitas kode:** `npm run lint`, `npm run typecheck` (strict),
  `npm test`, dan `npm run build` harus lulus sebelum push/deploy.
- **Kejujuran status:** fitur belum jadi ditandai apa adanya; tidak ada data
  contoh yang menyamar sebagai data asli; tidak ada pembayaran palsu.

## 11. Roadmap Pembangunan

1. **Fondasi** — database multi-tenant, registrasi/login, role, entitlement,
   dashboard pemilik sistem dasar. *(Sudah dibangun sebagai fondasi MVP.)*
2. **Produk & stok** — kategori, barcode, satuan bertingkat, impor CSV,
   opname. *(Sudah ada di fondasi.)*
3. **Kasir** — pembayaran, struk, printer, shift. *(Sudah ada di fondasi.)*
4. **Offline** — antrean IndexedDB + sinkronisasi idempotent.
   *(Sudah ada di fondasi.)*
5. **Kasbon & kulakan** — pelanggan, supplier, hutang, retur.
   *(Kasbon/kulakan sudah ada; retur dilengkapi.)*
6. **Laporan** — penjualan, terlaris, laba kotor, ekspor.
   *(Sudah ada di fondasi.)*
7. **Staging & pilot** — uji di Supabase POS sungguhan, onboarding tenant
   pertama, uji perangkat pilot, pilot 3 toko.
8. **Plugin retail pertama** — Harga Grosir dan WhatsApp, jual Bundle Warung.
9. **Siap jual** — penegakan limit paket, undangan anggota, Mode Support
   berizin, SMTP asli, pembayaran langganan (gateway), QRIS dinamis.

Validasi pasar berjalan paralel: kuesioner warung → wawancara 5–10 toko →
pilih 3 pilot (skor kelayakan 9–12 dari 12). Fitur hanya dianggap wajib bila
masalahnya disebut minimal separuh warung target. Pujian bukan validasi;
validasi adalah kesediaan memberi waktu, data produk, dan uang.

Hambatan onboarding terbesar adalah input ratusan–ribuan SKU: siapkan
template impor, panduan singkat, dan opsi jasa input awal berbayar.

## 12. Kriteria Penerimaan (Acceptance Criteria)

Fitur dianggap selesai hanya bila semua yang relevan terbukti:

- [ ] User baru bisa daftar, onboarding usaha + outlet, dan masuk sebagai Owner.
- [ ] Kasir bisa transaksi tunai/transfer/QRIS statis/kasbon dan stok
      berkurang sesuai konversi satuan.
- [ ] Transaksi offline tersimpan, terlihat antreannya, dan tersinkron tanpa
      dobel saat online (uji `client_uuid` yang sama dua kali).
- [ ] Tenant B tidak melihat produk/tenant A; checkout lintas tenant ditolak.
- [ ] Insert langsung ke tabel penjualan/ledger ditolak; akses anon ditolak.
- [ ] Kasbon menambah/mengurangi saldo lewat ledger; riwayat benar.
- [ ] Terima pembelian menambah stok dan hutang supplier dengan benar.
- [ ] Laporan penjualan, terlaris, dan laba kotor cocok dengan data transaksi.
- [ ] Super Admin bisa ubah paket/plugin/status tenant; MRR berubah benar.
- [ ] Fitur di luar entitlement terkunci dengan penjelasan yang jelas.
- [ ] Lint, typecheck, test, dan build lulus; tidak ada secret di repo.
- [ ] Barcode, printer thermal, PWA, dan offline teruji di perangkat pilot.

## 13. Risiko & Mitigasi

| Risiko | Mitigasi |
|---|---|
| Cetak printer thermal dari browser tidak seragam | Daftar perangkat teruji + cadangan struk WhatsApp/PDF |
| Barcode kamera butuh HTTPS + izin browser | Scanner USB/Bluetooth mode keyboard sebagai jalur utama |
| Data offline hilang bila data situs dibersihkan | Indikator antrean jelas, sinkron agresif saat online |
| Konflik stok antar-perangkat offline | Transaksi diterima, stok negatif ditandai untuk dicek owner |
| Onboarding SKU lambat | Template impor CSV, panduan, jasa input awal |
| Email konfirmasi tidak terkirim (SMTP) | Pasang SMTP asli sebelum pendaftaran publik; uji daftar akun pertama |
| Plugin dijual sebelum fiturnya jadi | Entitlement saja tidak cukup; tandai status fitur dengan jujur |
| Kebocoran data antar-tenant | RLS + RPC tervalidasi + test isolasi dua tenant |

## 14. Status Saat Ini (20 Desember 2026)

Sudah ada:

- Mockup interaktif LONgasir (sisi UMKM + dashboard pemilik sistem).
- Aplikasi produksi fondasi MVP di repo `oliferosadana/Pos-lo`
  (React/Vite/PWA + Supabase), lulus lint/typecheck/9 test/build.
- Migrasi SQL teruji di Postgres lokal: onboarding dua tenant, isolasi RLS,
  checkout idempoten, penolakan anon/insert langsung.
- Supabase khusus LONgasir di Dokploy oracle-vps
  (`https://supabase-longasir.146.235.22.182.sslip.io`), skema terpasang
  (27 tabel, RLS aktif, seed paket/plugin), tenant masih 0.
- Persiapan deploy Cloudflare (wrangler, header keamanan, Node 22).

Belum selesai:

- Deploy frontend final + env Supabase terpasang dan terverifikasi.
- Uji daftar + onboarding tenant pertama di instance sungguhan.
- SMTP Auth asli (email konfirmasi/reset).
- Akun Super Admin Ollifer terdaftar di `platform_admins`.
- Penegakan limit paket, undangan anggota, Mode Support, payment gateway,
  QRIS dinamis, fitur operasional penuh sebagian plugin.
- Validasi warung: penyebaran kuesioner, respons, dan 3 pilot.

## 15. Cara Memakai PRD Ini dengan AI

Salin prompt berikut ke AI coding assistant (ChatGPT, Claude, Gemini, Cursor,
dan sejenisnya) bersama isi PRD ini atau tautan file-nya di repo:

```text
Kamu adalah senior full-stack engineer yang membangun aplikasi LONgasir POS
sesuai PRD terlampir. Aturan kerja:

1. Ikuti PRD sebagai sumber kebenaran. Keputusan di Bab 4 sudah dikunci;
   jangan diubah tanpa bertanya dulu.
2. Kerjakan satu modul/fase dalam satu waktu sesuai roadmap Bab 11.
   Sebelum menulis kode, sebutkan rencana file yang akan dibuat/diubah.
3. Stack: React + Vite + TypeScript strict + Supabase (Postgres, Auth, RLS,
   RPC). Plugin adalah entitlement per tenant, bukan kode terpisah.
4. Keamanan data wajib: semua tabel tenant punya tenant_id, RLS aktif,
   grant authenticated eksplisit, insert penjualan/ledger hanya lewat RPC
   atomik security definer, checkout idempotent dengan client_uuid.
   Jangan pernah menaruh service_role key di frontend atau repo.
5. Dilarang data palsu yang menyamar sebagai data asli dan dilarang
   pembayaran palsu. Fitur belum jadi ditandai apa adanya.
6. Bahasa antarmuka Bahasa Indonesia sederhana. Branding navy #1A2656 dan
   amber #FDC14F, nama produk persis "LONgasir".
7. Setiap selesai satu bagian: jalankan lint, typecheck, test, dan build;
   laporkan hasilnya apa adanya, termasuk yang gagal.
8. Uji isolasi dua tenant dan checkout idempotent setiap mengubah skema/RPC.
9. Bila kebutuhan belum jelas dan memengaruhi hasil, tanyakan satu pertanyaan
   singkat sebelum membangun. Jangan menebak keputusan bisnis.
10. Akhiri setiap sesi dengan ringkasan: yang selesai, yang terverifikasi,
    yang belum, dan langkah berikutnya.

Mulai dari: [sebutkan modul/fase yang mau dikerjakan]
```

## 16. Pertanyaan Terbuka

Hal berikut belum diputuskan pemilik sistem dan perlu jawaban sebelum fase
terkait dibangun:

1. Harga final paket/plugin (angka Bab 7 masih harga kerja).
2. Domain final aplikasi (pages.dev/workers.dev atau domain kustom).
3. SMTP pengirim email Auth (penyedia dan alamat pengirim).
4. Payment gateway langganan dan QRIS dinamis (penyedia, biaya, syarat).
5. Kebijakan trial: durasi, kartu wajib atau tidak, pengingat kedaluwarsa.
6. Syarat & ketentuan, kebijakan privasi, dan refund untuk tenant.
7. Tiga toko pilot pertama dan jadwal uji perangkatnya.

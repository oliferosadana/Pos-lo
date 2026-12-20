# Arsitektur LONgasir

## Prinsip

1. **Multi-tenant ketat.** Setiap tabel bisnis punya `tenant_id`; RLS berbasis
   membership (`owner`, `manager`, `cashier`, `inventory`). Pemilik Sistem
   (`platform_admins`) terpisah dari Owner UMKM.
2. **Plugin = entitlement.** Paket dan plugin adalah baris data
   (`subscriptions`, `tenant_plugins`), bukan cabang kode per tenant.
3. **Uang dihitung server.** RPC `checkout_sale` menghitung harga dan biaya
   dari database; klien hanya mengirim produk, satuan, jumlah, diskon, dan
   pembayaran.
4. **Offline tidak menggandakan.** Setiap transaksi membawa `client_uuid` dari
   perangkat; unik per tenant dan dicek sebelum stok dikurangi.
5. **Stok dalam satuan dasar.** Satuan bertingkat menyimpan faktor konversi
   (dus = 144 pcs); `stock_levels` dan `stock_movements` selalu satuan dasar.
6. **Ledger, bukan saldo tempelan.** Kasbon dan hutang supplier adalah ledger
   bertanda; saldo adalah jumlah ledger.

## Alur checkout

Kasir (online) → RPC `checkout_sale` → validasi role/outlet → hitung harga
server → insert sale/items/payments → kurangi stok + movement → ledger kasbon
bila ada → audit log. Kasir (offline) → antrean IndexedDB → saat online RPC
yang sama dengan `client_uuid` yang sama.

## Yang sengaja belum dibangun

Payment gateway, QRIS dinamis, undangan anggota, Mode Support berizin,
penegakan limit paket, WhatsApp Business API resmi, akuntansi lengkap,
multi-outlet transfer stok. Lihat README bagian batasan.

-- LONgasir POS — skema inti multi-tenant.
-- Jalankan di Supabase khusus POS (bukan Supabase aplikasi lain).
-- Semua tabel tenant dilindungi RLS; tidak ada policy anon terbuka.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Paket & plugin (entitlement per tenant, bukan kode terpisah)
-- ---------------------------------------------------------------------------
create table public.plans (
  id text primary key,
  name text not null,
  price_monthly bigint not null check (price_monthly >= 0),
  features jsonb not null default '[]'::jsonb,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.plugins (
  id text primary key,
  name text not null,
  description text not null default '',
  price_monthly bigint not null check (price_monthly >= 0),
  segment text not null default 'retail',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.plans (id, name, price_monthly, features, sort_order) values
  ('free', 'Gratis', 0, '["1 outlet","1 pengguna","Maksimal 100 produk","300 transaksi/bulan","Kasir offline","Struk WhatsApp/PDF"]'::jsonb, 1),
  ('basic', 'Basic', 49000, '["Produk & transaksi tanpa batas","2 pengguna","Stok & stok opname","Barcode & printer thermal","QRIS statis","Ekspor laporan"]'::jsonb, 2),
  ('pro', 'Pro', 99000, '["5 pengguna + PIN & hak akses","Multi-kasir & shift","Promo otomatis","Kasbon pelanggan","Supplier & pembelian","Laba kotor per produk"]'::jsonb, 3),
  ('business', 'Bisnis', 199000, '["Dashboard multi-outlet","Transfer stok","Harga per outlet","Persetujuan void/refund","Audit log","Dukungan prioritas"]'::jsonb, 4)
on conflict (id) do update set name = excluded.name, price_monthly = excluded.price_monthly,
  features = excluded.features, sort_order = excluded.sort_order;

insert into public.plugins (id, name, description, price_monthly, segment, sort_order) values
  ('wholesale_pricing', 'Harga Grosir & Pelanggan Khusus', 'Harga berbeda untuk pelanggan grosir dan pelanggan khusus.', 19000, 'retail', 1),
  ('whatsapp_business', 'WhatsApp Bisnis', 'Kirim struk, pengingat kasbon, dan info promo lewat WhatsApp.', 19000, 'retail', 2),
  ('loyalty', 'Loyalty', 'Poin dan hadiah untuk pelanggan setia.', 29000, 'retail', 3),
  ('consignment', 'Konsinyasi / Titip Jual', 'Catat barang titipan dan bagi hasil penjualan.', 29000, 'retail', 4),
  ('online_store', 'Toko Online / Marketplace', 'Sinkronkan katalog ke toko online dan marketplace.', 49000, 'retail', 5),
  ('table_kitchen', 'Meja & Dapur (KDS)', 'Denah meja dan layar dapur untuk F&B.', 29000, 'fnb', 6),
  ('qr_order', 'QR Order', 'Pelanggan pesan sendiri lewat QR di meja.', 29000, 'fnb', 7),
  ('employees', 'Karyawan', 'Absensi, jadwal shift, dan komisi karyawan.', 39000, 'umum', 8),
  ('accounting', 'Akuntansi', 'Jurnal, neraca, dan laporan laba rugi.', 49000, 'umum', 9)
on conflict (id) do update set name = excluded.name, description = excluded.description,
  price_monthly = excluded.price_monthly, segment = excluded.segment, sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- Tenant, outlet, pengguna
-- ---------------------------------------------------------------------------
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  slug text unique,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.outlets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  address text,
  phone text,
  qris_static_text text,
  qris_image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index outlets_tenant_idx on public.outlets (tenant_id);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  outlet_id uuid references public.outlets (id) on delete set null,
  role text not null check (role in ('owner', 'manager', 'cashier', 'inventory')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);
create index memberships_tenant_idx on public.memberships (tenant_id);

-- Pemilik sistem (Super Admin) terpisah dari Owner UMKM.
-- Baris pertama ditambahkan manual oleh operator lewat SQL editor:
--   insert into public.platform_admins (user_id) values ('<uuid-user>');
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references public.tenants (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status text not null default 'trial' check (status in ('trial', 'active', 'past_due', 'cancelled', 'suspended')),
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenant_plugins (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  plugin_id text not null references public.plugins (id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, plugin_id)
);

create table public.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  requested_by uuid references auth.users (id) on delete set null,
  request_type text not null check (request_type in ('plan', 'plugin', 'bundle_warung')),
  target_id text not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
create index subscription_requests_tenant_idx on public.subscription_requests (tenant_id);

-- ---------------------------------------------------------------------------
-- Katalog & stok
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  unique (tenant_id, name)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  category_id uuid references public.categories (id) on delete set null,
  name text not null check (char_length(trim(name)) > 0),
  sku text,
  base_unit_name text not null default 'pcs',
  cost_price bigint not null default 0 check (cost_price >= 0), -- per satuan dasar
  track_stock boolean not null default true,
  min_stock numeric not null default 0 check (min_stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_tenant_idx on public.products (tenant_id);
create unique index products_tenant_sku_uidx on public.products (tenant_id, sku) where sku is not null and sku <> '';

-- Satuan bertingkat: 1 dus = 12 pack = 144 pcs.
-- conversion_factor = jumlah satuan dasar dalam 1 satuan ini.
create table public.product_units (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  conversion_factor numeric not null default 1 check (conversion_factor > 0),
  sale_price bigint not null default 0 check (sale_price >= 0),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (product_id, name)
);
create index product_units_product_idx on public.product_units (product_id);

create table public.barcodes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  product_unit_id uuid references public.product_units (id) on delete cascade,
  code text not null check (char_length(trim(code)) > 0),
  created_at timestamptz not null default now(),
  unique (tenant_id, code)
);

create table public.stock_levels (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  outlet_id uuid not null references public.outlets (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  quantity numeric not null default 0, -- dalam satuan dasar; boleh negatif akibat sinkron offline
  updated_at timestamptz not null default now(),
  primary key (outlet_id, product_id)
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  outlet_id uuid not null references public.outlets (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  delta numeric not null, -- satuan dasar, positif masuk / negatif keluar
  movement_type text not null check (movement_type in ('sale', 'purchase', 'adjustment', 'opname', 'return', 'transfer')),
  reference_id uuid,
  note text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_movements_tenant_idx on public.stock_movements (tenant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Pelanggan, kasbon, supplier, pembelian
-- ---------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text,
  address text,
  credit_limit bigint not null default 0 check (credit_limit >= 0),
  created_at timestamptz not null default now()
);
create index customers_tenant_idx on public.customers (tenant_id);

-- amount positif = menambah hutang pelanggan (kasbon), negatif = pembayaran.
create table public.customer_ledger (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  sale_id uuid,
  entry_type text not null check (entry_type in ('charge', 'payment', 'adjustment')),
  amount bigint not null check (amount <> 0),
  method text check (method in ('cash', 'transfer', 'qris_static', 'other')),
  note text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index customer_ledger_customer_idx on public.customer_ledger (customer_id, created_at desc);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text,
  address text,
  created_at timestamptz not null default now()
);
create index suppliers_tenant_idx on public.suppliers (tenant_id);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  outlet_id uuid not null references public.outlets (id) on delete cascade,
  supplier_id uuid references public.suppliers (id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'received', 'cancelled')),
  total bigint not null default 0 check (total >= 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  note text,
  created_by uuid references auth.users (id) on delete set null,
  received_at timestamptz,
  created_at timestamptz not null default now()
);
create index purchases_tenant_idx on public.purchases (tenant_id, created_at desc);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete restrict,
  unit_name text not null default 'pcs',
  conversion_factor numeric not null default 1 check (conversion_factor > 0),
  quantity numeric not null check (quantity > 0),
  unit_cost bigint not null default 0 check (unit_cost >= 0),
  line_total bigint not null default 0 check (line_total >= 0)
);
create index purchase_items_purchase_idx on public.purchase_items (purchase_id);

-- amount positif = menambah hutang ke supplier, negatif = pembayaran.
create table public.supplier_ledger (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  purchase_id uuid references public.purchases (id) on delete set null,
  entry_type text not null check (entry_type in ('charge', 'payment', 'adjustment')),
  amount bigint not null check (amount <> 0),
  method text check (method in ('cash', 'transfer', 'other')),
  note text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index supplier_ledger_supplier_idx on public.supplier_ledger (supplier_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Shift & penjualan
-- ---------------------------------------------------------------------------
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  outlet_id uuid not null references public.outlets (id) on delete cascade,
  cashier_id uuid not null references auth.users (id) on delete restrict,
  opening_cash bigint not null default 0 check (opening_cash >= 0),
  closing_cash bigint check (closing_cash >= 0),
  expected_cash bigint,
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create index shifts_tenant_idx on public.shifts (tenant_id, opened_at desc);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  outlet_id uuid not null references public.outlets (id) on delete restrict,
  cashier_id uuid references auth.users (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  shift_id uuid references public.shifts (id) on delete set null,
  client_uuid uuid not null, -- dibuat perangkat kasir; kunci idempotensi offline
  subtotal bigint not null check (subtotal >= 0),
  discount bigint not null default 0 check (discount >= 0),
  total bigint not null check (total >= 0),
  cost_total bigint not null default 0 check (cost_total >= 0),
  status text not null default 'completed' check (status in ('completed', 'void')),
  payment_status text not null default 'paid' check (payment_status in ('paid', 'partial', 'credit')),
  client_created_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, client_uuid)
);
create index sales_tenant_created_idx on public.sales (tenant_id, created_at desc);

alter table public.customer_ledger
  add constraint customer_ledger_sale_fk foreign key (sale_id) references public.sales (id) on delete set null;

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  sale_id uuid not null references public.sales (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null,
  unit_name text not null,
  conversion_factor numeric not null default 1 check (conversion_factor > 0),
  quantity numeric not null check (quantity > 0),
  unit_price bigint not null check (unit_price >= 0),
  unit_cost bigint not null default 0 check (unit_cost >= 0),
  line_total bigint not null check (line_total >= 0)
);
create index sale_items_sale_idx on public.sale_items (sale_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  sale_id uuid not null references public.sales (id) on delete cascade,
  method text not null check (method in ('cash', 'transfer', 'qris_static', 'credit')),
  amount bigint not null check (amount > 0),
  reference text,
  created_at timestamptz not null default now()
);
create index payments_sale_idx on public.payments (sale_id);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_tenant_idx on public.audit_logs (tenant_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helper otorisasi (security definer agar policy tidak rekursif)
-- ---------------------------------------------------------------------------
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

create or replace function public.is_tenant_member(p_tenant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships
    where tenant_id = p_tenant_id and user_id = auth.uid() and is_active
  );
$$;

create or replace function public.has_tenant_role(p_tenant_id uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships
    where tenant_id = p_tenant_id and user_id = auth.uid() and is_active and role = any (p_roles)
  );
$$;

create or replace function public.shares_tenant_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.memberships mine
    join public.memberships theirs on theirs.tenant_id = mine.tenant_id
    where mine.user_id = auth.uid() and mine.is_active
      and theirs.user_id = p_user_id and theirs.is_active
  );
$$;

revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.is_tenant_member(uuid) from public, anon;
revoke all on function public.has_tenant_role(uuid, text[]) from public, anon;
revoke all on function public.shares_tenant_with(uuid) from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_tenant_member(uuid) to authenticated;
grant execute on function public.has_tenant_role(uuid, text[]) to authenticated;
grant execute on function public.shares_tenant_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.plans enable row level security;
alter table public.plugins enable row level security;
alter table public.tenants enable row level security;
alter table public.outlets enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.platform_admins enable row level security;
alter table public.subscriptions enable row level security;
alter table public.tenant_plugins enable row level security;
alter table public.subscription_requests enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_units enable row level security;
alter table public.barcodes enable row level security;
alter table public.stock_levels enable row level security;
alter table public.stock_movements enable row level security;
alter table public.customers enable row level security;
alter table public.customer_ledger enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_ledger enable row level security;
alter table public.shifts enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;

create policy plans_select on public.plans for select to authenticated using (true);
create policy plans_write on public.plans for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy plugins_select on public.plugins for select to authenticated using (true);
create policy plugins_write on public.plugins for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy tenants_select on public.tenants for select to authenticated
  using (public.is_tenant_member(id) or public.is_platform_admin());
create policy tenants_update on public.tenants for update to authenticated
  using (public.has_tenant_role(id, array['owner']) or public.is_platform_admin())
  with check (public.has_tenant_role(id, array['owner']) or public.is_platform_admin());
-- Insert tenant hanya lewat RPC onboarding.

create policy outlets_select on public.outlets for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy outlets_write on public.outlets for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager']) or public.is_platform_admin());

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_tenant_with(id) or public.is_platform_admin());
create policy profiles_insert on public.profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy memberships_select on public.memberships for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy memberships_write on public.memberships for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner']) or public.is_platform_admin());

create policy platform_admins_select on public.platform_admins for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());
create policy platform_admins_write on public.platform_admins for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy subscriptions_write on public.subscriptions for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy tenant_plugins_select on public.tenant_plugins for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy tenant_plugins_write on public.tenant_plugins for all to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create policy subscription_requests_select on public.subscription_requests for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy subscription_requests_insert on public.subscription_requests for insert to authenticated
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager']) and requested_by = auth.uid());
create policy subscription_requests_update on public.subscription_requests for update to authenticated
  using (public.is_platform_admin()) with check (public.is_platform_admin());

-- Katalog: semua anggota membaca; owner/manager/inventory menulis.
create policy categories_select on public.categories for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy categories_write on public.categories for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy products_select on public.products for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy products_write on public.products for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy product_units_select on public.product_units for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy product_units_write on public.product_units for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy barcodes_select on public.barcodes for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy barcodes_write on public.barcodes for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy stock_levels_select on public.stock_levels for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy stock_levels_write on public.stock_levels for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy stock_movements_select on public.stock_movements for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
-- Insert movement hanya lewat RPC (checkout/pembelian/penyesuaian).

create policy customers_select on public.customers for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy customers_write on public.customers for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'cashier']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'cashier']) or public.is_platform_admin());

create policy customer_ledger_select on public.customer_ledger for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
-- Insert ledger hanya lewat RPC.

create policy suppliers_select on public.suppliers for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy suppliers_write on public.suppliers for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy purchases_select on public.purchases for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy purchases_write on public.purchases for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy purchase_items_select on public.purchase_items for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy purchase_items_write on public.purchase_items for all to authenticated
  using (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin())
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'inventory']) or public.is_platform_admin());

create policy supplier_ledger_select on public.supplier_ledger for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());

create policy shifts_select on public.shifts for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy shifts_insert on public.shifts for insert to authenticated
  with check (public.has_tenant_role(tenant_id, array['owner', 'manager', 'cashier']) and cashier_id = auth.uid());
create policy shifts_update on public.shifts for update to authenticated
  using (cashier_id = auth.uid() or public.has_tenant_role(tenant_id, array['owner', 'manager']) or public.is_platform_admin())
  with check (cashier_id = auth.uid() or public.has_tenant_role(tenant_id, array['owner', 'manager']) or public.is_platform_admin());

create policy sales_select on public.sales for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy sale_items_select on public.sale_items for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy payments_select on public.payments for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
-- Insert penjualan/item/pembayaran hanya lewat RPC checkout_sale.

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.has_tenant_role(tenant_id, array['owner']) or public.is_platform_admin());

-- ---------------------------------------------------------------------------
-- Grants Data API (PostgREST/supabase-js)
-- RLS saja tidak cukup: role API juga butuh privilege tabel. Supabase tidak
-- lagi memberi grant otomatis pada tabel baru di schema public, jadi grant
-- dinyatakan eksplisit di sini. anon tidak diberi akses tabel apa pun;
-- baris yang boleh diakses authenticated tetap dibatasi policy RLS di atas,
-- dan tabel yang hanya ditulis lewat RPC tidak diberi insert/update/delete.
-- ---------------------------------------------------------------------------
grant select on
  public.plans, public.plugins, public.tenants, public.outlets,
  public.profiles, public.memberships, public.platform_admins,
  public.subscriptions, public.tenant_plugins, public.subscription_requests,
  public.categories, public.products, public.product_units, public.barcodes,
  public.stock_levels, public.stock_movements, public.customers,
  public.customer_ledger, public.suppliers, public.purchases,
  public.purchase_items, public.supplier_ledger, public.shifts,
  public.sales, public.sale_items, public.payments, public.audit_logs
to authenticated;

grant insert, update, delete on
  public.plans, public.plugins, public.outlets, public.memberships,
  public.platform_admins, public.subscriptions, public.tenant_plugins,
  public.categories, public.products, public.product_units, public.barcodes,
  public.stock_levels, public.customers, public.suppliers,
  public.purchases, public.purchase_items
to authenticated;

grant insert, update on
  public.profiles, public.subscription_requests, public.shifts
to authenticated;

grant update on public.tenants to authenticated;

grant select, insert, update, delete on
  public.plans, public.plugins, public.tenants, public.outlets,
  public.profiles, public.memberships, public.platform_admins,
  public.subscriptions, public.tenant_plugins, public.subscription_requests,
  public.categories, public.products, public.product_units, public.barcodes,
  public.stock_levels, public.stock_movements, public.customers,
  public.customer_ledger, public.suppliers, public.purchases,
  public.purchase_items, public.supplier_ledger, public.shifts,
  public.sales, public.sale_items, public.payments, public.audit_logs
to service_role;

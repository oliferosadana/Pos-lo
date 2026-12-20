-- LONgasir POS — RPC atomik.
-- Semua fungsi: security definer + search_path tetap + validasi auth/role manual,
-- execute hanya untuk role authenticated (bukan anon/public).

-- Onboarding: buat tenant + outlet + membership owner + langganan Gratis.
create or replace function public.create_tenant_onboarding(
  p_tenant_name text,
  p_outlet_name text,
  p_display_name text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_tenant public.tenants;
  v_outlet public.outlets;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if char_length(trim(coalesce(p_tenant_name, ''))) = 0 then raise exception 'Nama usaha wajib diisi'; end if;
  if char_length(trim(coalesce(p_outlet_name, ''))) = 0 then raise exception 'Nama outlet wajib diisi'; end if;

  insert into public.profiles (id, display_name, email)
  values (v_user, nullif(trim(coalesce(p_display_name, '')), ''),
          (select email from auth.users where id = v_user))
  on conflict (id) do update set
    display_name = coalesce(excluded.display_name, public.profiles.display_name),
    email = coalesce(excluded.email, public.profiles.email),
    updated_at = now();

  insert into public.tenants (name, created_by) values (trim(p_tenant_name), v_user)
  returning * into v_tenant;

  insert into public.outlets (tenant_id, name) values (v_tenant.id, trim(p_outlet_name))
  returning * into v_outlet;

  insert into public.memberships (tenant_id, user_id, outlet_id, role)
  values (v_tenant.id, v_user, v_outlet.id, 'owner');

  insert into public.subscriptions (tenant_id, plan_id, status, current_period_end)
  values (v_tenant.id, 'free', 'active', null);

  insert into public.tenant_plugins (tenant_id, plugin_id, enabled)
  select v_tenant.id, id, false from public.plugins;

  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id)
  values (v_tenant.id, v_user, 'tenant.onboarding', 'tenant', v_tenant.id::text);

  return jsonb_build_object('tenant_id', v_tenant.id, 'outlet_id', v_outlet.id);
end;
$$;

-- Checkout atomik + idempotent.
-- p_items:    [{"product_id": uuid, "product_unit_id": uuid, "quantity": numeric}]
-- p_payments: [{"method": "cash|transfer|qris_static|credit", "amount": bigint, "reference": text?}]
-- Harga & biaya selalu dihitung dari database, bukan dari klien.
create or replace function public.checkout_sale(
  p_tenant_id uuid,
  p_outlet_id uuid,
  p_client_uuid uuid,
  p_items jsonb,
  p_discount bigint default 0,
  p_payments jsonb default '[]'::jsonb,
  p_customer_id uuid default null,
  p_shift_id uuid default null,
  p_client_created_at timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_existing public.sales;
  v_sale public.sales;
  v_item jsonb;
  v_payment jsonb;
  v_product public.products;
  v_unit public.product_units;
  v_qty numeric;
  v_line_total bigint;
  v_line_cost bigint;
  v_subtotal bigint := 0;
  v_cost_total bigint := 0;
  v_total bigint;
  v_paid_non_credit bigint := 0;
  v_credit bigint := 0;
  v_method text;
  v_amount bigint;
  v_stock_after numeric;
  v_warnings jsonb := '[]'::jsonb;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_tenant_role(p_tenant_id, array['owner', 'manager', 'cashier']) then
    raise exception 'Tidak punya akses kasir di usaha ini';
  end if;
  if not exists (select 1 from public.outlets where id = p_outlet_id and tenant_id = p_tenant_id and is_active) then
    raise exception 'Outlet tidak ditemukan';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and tenant_id = p_tenant_id
  ) then raise exception 'Pelanggan tidak ditemukan'; end if;
  if p_shift_id is not null and not exists (
    select 1 from public.shifts where id = p_shift_id and tenant_id = p_tenant_id and outlet_id = p_outlet_id
  ) then raise exception 'Shift tidak ditemukan'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Keranjang kosong';
  end if;
  if coalesce(p_discount, 0) < 0 then raise exception 'Diskon tidak valid'; end if;

  -- Idempotensi: sinkron ulang transaksi offline yang sama tidak menggandakan penjualan.
  select * into v_existing from public.sales
  where tenant_id = p_tenant_id and client_uuid = p_client_uuid;
  if found then
    return jsonb_build_object('sale_id', v_existing.id, 'total', v_existing.total,
      'payment_status', v_existing.payment_status, 'duplicate', true, 'warnings', '[]'::jsonb);
  end if;

  -- Hitung subtotal dari harga server.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'Jumlah item tidak valid'; end if;
    select * into v_product from public.products
    where id = (v_item ->> 'product_id')::uuid and tenant_id = p_tenant_id and is_active;
    if not found then raise exception 'Produk tidak ditemukan'; end if;
    select * into v_unit from public.product_units
    where id = (v_item ->> 'product_unit_id')::uuid and product_id = v_product.id and tenant_id = p_tenant_id;
    if not found then raise exception 'Satuan produk tidak ditemukan'; end if;
    v_subtotal := v_subtotal + round(v_unit.sale_price * v_qty)::bigint;
    v_cost_total := v_cost_total + round(v_product.cost_price * v_unit.conversion_factor * v_qty)::bigint;
  end loop;

  if p_discount > v_subtotal then raise exception 'Diskon melebihi subtotal'; end if;
  v_total := v_subtotal - p_discount;

  for v_payment in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    v_method := v_payment ->> 'method';
    v_amount := (v_payment ->> 'amount')::bigint;
    if v_method not in ('cash', 'transfer', 'qris_static', 'credit') then
      raise exception 'Metode pembayaran tidak valid';
    end if;
    if v_amount is null or v_amount <= 0 then raise exception 'Nominal pembayaran tidak valid'; end if;
    if v_method = 'credit' then v_credit := v_credit + v_amount;
    else v_paid_non_credit := v_paid_non_credit + v_amount; end if;
  end loop;

  if v_credit > 0 and p_customer_id is null then
    raise exception 'Kasbon wajib memilih pelanggan';
  end if;
  if v_paid_non_credit + v_credit < v_total then
    raise exception 'Pembayaran kurang dari total';
  end if;
  if v_credit > v_total then raise exception 'Kasbon melebihi total'; end if;

  insert into public.sales (
    tenant_id, outlet_id, cashier_id, customer_id, shift_id, client_uuid,
    subtotal, discount, total, cost_total, payment_status, client_created_at
  ) values (
    p_tenant_id, p_outlet_id, v_user, p_customer_id, p_shift_id, p_client_uuid,
    v_subtotal, p_discount, v_total, v_cost_total,
    case when v_credit = 0 then 'paid' when v_paid_non_credit = 0 then 'credit' else 'partial' end,
    p_client_created_at
  ) returning * into v_sale;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::numeric;
    select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid;
    select * into v_unit from public.product_units where id = (v_item ->> 'product_unit_id')::uuid;
    v_line_total := round(v_unit.sale_price * v_qty)::bigint;
    v_line_cost := round(v_product.cost_price * v_unit.conversion_factor)::bigint;

    insert into public.sale_items (
      tenant_id, sale_id, product_id, product_name, unit_name,
      conversion_factor, quantity, unit_price, unit_cost, line_total
    ) values (
      p_tenant_id, v_sale.id, v_product.id, v_product.name, v_unit.name,
      v_unit.conversion_factor, v_qty, v_unit.sale_price, v_line_cost, v_line_total
    );

    if v_product.track_stock then
      insert into public.stock_levels (tenant_id, outlet_id, product_id, quantity)
      values (p_tenant_id, p_outlet_id, v_product.id, -(v_qty * v_unit.conversion_factor))
      on conflict (outlet_id, product_id) do update
        set quantity = public.stock_levels.quantity - (v_qty * v_unit.conversion_factor),
            updated_at = now()
      returning quantity into v_stock_after;

      insert into public.stock_movements (
        tenant_id, outlet_id, product_id, delta, movement_type, reference_id, created_by
      ) values (
        p_tenant_id, p_outlet_id, v_product.id,
        -(v_qty * v_unit.conversion_factor), 'sale', v_sale.id, v_user
      );

      -- Stok boleh negatif (konflik sinkron offline): transaksi tidak ditolak,
      -- tetapi ditandai agar owner memeriksa selisihnya.
      if v_stock_after < 0 then
        v_warnings := v_warnings || jsonb_build_object(
          'product_id', v_product.id, 'product_name', v_product.name,
          'stock_after', v_stock_after, 'message', 'Stok menjadi negatif, perlu dicek owner');
      end if;
    end if;
  end loop;

  for v_payment in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    insert into public.payments (tenant_id, sale_id, method, amount, reference)
    values (p_tenant_id, v_sale.id, v_payment ->> 'method',
            (v_payment ->> 'amount')::bigint, nullif(v_payment ->> 'reference', ''));
  end loop;

  if v_credit > 0 then
    insert into public.customer_ledger (
      tenant_id, customer_id, sale_id, entry_type, amount, note, created_by
    ) values (p_tenant_id, p_customer_id, v_sale.id, 'charge', v_credit, 'Kasbon dari penjualan', v_user);
  end if;

  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_tenant_id, v_user, 'sale.checkout', 'sale', v_sale.id::text,
          jsonb_build_object('total', v_total, 'client_uuid', p_client_uuid));

  return jsonb_build_object('sale_id', v_sale.id, 'total', v_total,
    'payment_status', v_sale.payment_status, 'duplicate', false, 'warnings', v_warnings);
end;
$$;

-- Terima pembelian: tambah stok, catat hutang supplier, perbarui harga beli.
create or replace function public.receive_purchase(p_purchase_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_purchase public.purchases;
  v_item public.purchase_items;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  select * into v_purchase from public.purchases where id = p_purchase_id for update;
  if not found then raise exception 'Pembelian tidak ditemukan'; end if;
  if not public.has_tenant_role(v_purchase.tenant_id, array['owner', 'manager', 'inventory']) then
    raise exception 'Tidak punya akses kulakan di usaha ini';
  end if;
  if v_purchase.status <> 'draft' then raise exception 'Pembelian sudah diproses'; end if;
  if not exists (select 1 from public.purchase_items where purchase_id = p_purchase_id) then
    raise exception 'Pembelian belum punya item';
  end if;

  for v_item in select * from public.purchase_items where purchase_id = p_purchase_id loop
    insert into public.stock_levels (tenant_id, outlet_id, product_id, quantity)
    values (v_purchase.tenant_id, v_purchase.outlet_id, v_item.product_id,
            v_item.quantity * v_item.conversion_factor)
    on conflict (outlet_id, product_id) do update
      set quantity = public.stock_levels.quantity + (v_item.quantity * v_item.conversion_factor),
          updated_at = now();

    insert into public.stock_movements (
      tenant_id, outlet_id, product_id, delta, movement_type, reference_id, created_by
    ) values (v_purchase.tenant_id, v_purchase.outlet_id, v_item.product_id,
              v_item.quantity * v_item.conversion_factor, 'purchase', v_purchase.id, v_user);

    update public.products
    set cost_price = round(v_item.unit_cost / v_item.conversion_factor)::bigint, updated_at = now()
    where id = v_item.product_id;
  end loop;

  if v_purchase.supplier_id is not null and v_purchase.total > 0 then
    insert into public.supplier_ledger (
      tenant_id, supplier_id, purchase_id, entry_type, amount, note, created_by
    ) values (v_purchase.tenant_id, v_purchase.supplier_id, v_purchase.id,
              'charge', v_purchase.total, 'Pembelian barang', v_user);
    if v_purchase.paid_amount > 0 then
      insert into public.supplier_ledger (
        tenant_id, supplier_id, purchase_id, entry_type, amount, method, note, created_by
      ) values (v_purchase.tenant_id, v_purchase.supplier_id, v_purchase.id,
                'payment', -least(v_purchase.paid_amount, v_purchase.total),
                'transfer', 'Pembayaran awal pembelian', v_user);
    end if;
  end if;

  update public.purchases set status = 'received', received_at = now() where id = p_purchase_id;

  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id)
  values (v_purchase.tenant_id, v_user, 'purchase.receive', 'purchase', v_purchase.id::text);

  return jsonb_build_object('purchase_id', v_purchase.id, 'status', 'received');
end;
$$;

-- Bayar kasbon pelanggan.
create or replace function public.pay_customer_credit(
  p_tenant_id uuid, p_customer_id uuid, p_amount bigint,
  p_method text default 'cash', p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_balance bigint;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_tenant_role(p_tenant_id, array['owner', 'manager', 'cashier']) then
    raise exception 'Tidak punya akses kasbon di usaha ini';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal tidak valid'; end if;
  if p_method not in ('cash', 'transfer', 'qris_static', 'other') then
    raise exception 'Metode pembayaran tidak valid';
  end if;
  if not exists (select 1 from public.customers where id = p_customer_id and tenant_id = p_tenant_id) then
    raise exception 'Pelanggan tidak ditemukan';
  end if;

  select coalesce(sum(amount), 0) into v_balance from public.customer_ledger
  where tenant_id = p_tenant_id and customer_id = p_customer_id;
  if p_amount > v_balance then raise exception 'Pembayaran melebihi sisa kasbon'; end if;

  insert into public.customer_ledger (
    tenant_id, customer_id, entry_type, amount, method, note, created_by
  ) values (p_tenant_id, p_customer_id, 'payment', -p_amount, p_method, p_note, v_user);

  return jsonb_build_object('customer_id', p_customer_id, 'balance_after', v_balance - p_amount);
end;
$$;

-- Bayar hutang supplier.
create or replace function public.pay_supplier(
  p_tenant_id uuid, p_supplier_id uuid, p_amount bigint,
  p_method text default 'transfer', p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_balance bigint;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_tenant_role(p_tenant_id, array['owner', 'manager', 'inventory']) then
    raise exception 'Tidak punya akses kulakan di usaha ini';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Nominal tidak valid'; end if;
  if p_method not in ('cash', 'transfer', 'other') then
    raise exception 'Metode pembayaran tidak valid';
  end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id and tenant_id = p_tenant_id) then
    raise exception 'Supplier tidak ditemukan';
  end if;

  select coalesce(sum(amount), 0) into v_balance from public.supplier_ledger
  where tenant_id = p_tenant_id and supplier_id = p_supplier_id;
  if p_amount > v_balance then raise exception 'Pembayaran melebihi sisa hutang supplier'; end if;

  insert into public.supplier_ledger (
    tenant_id, supplier_id, entry_type, amount, method, note, created_by
  ) values (p_tenant_id, p_supplier_id, 'payment', -p_amount, p_method, p_note, v_user);

  return jsonb_build_object('supplier_id', p_supplier_id, 'balance_after', v_balance - p_amount);
end;
$$;

-- Penyesuaian / opname stok (delta dalam satuan dasar, boleh negatif).
create or replace function public.adjust_stock(
  p_tenant_id uuid, p_outlet_id uuid, p_product_id uuid,
  p_delta numeric, p_movement_type text default 'adjustment', p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_after numeric;
begin
  if v_user is null then raise exception 'Belum login'; end if;
  if not public.has_tenant_role(p_tenant_id, array['owner', 'manager', 'inventory']) then
    raise exception 'Tidak punya akses stok di usaha ini';
  end if;
  if p_delta is null or p_delta = 0 then raise exception 'Selisih stok tidak valid'; end if;
  if p_movement_type not in ('adjustment', 'opname', 'return') then
    raise exception 'Jenis penyesuaian tidak valid';
  end if;
  if not exists (select 1 from public.products where id = p_product_id and tenant_id = p_tenant_id) then
    raise exception 'Produk tidak ditemukan';
  end if;
  if not exists (select 1 from public.outlets where id = p_outlet_id and tenant_id = p_tenant_id) then
    raise exception 'Outlet tidak ditemukan';
  end if;

  insert into public.stock_levels (tenant_id, outlet_id, product_id, quantity)
  values (p_tenant_id, p_outlet_id, p_product_id, p_delta)
  on conflict (outlet_id, product_id) do update
    set quantity = public.stock_levels.quantity + p_delta, updated_at = now()
  returning quantity into v_after;

  insert into public.stock_movements (
    tenant_id, outlet_id, product_id, delta, movement_type, note, created_by
  ) values (p_tenant_id, p_outlet_id, p_product_id, p_delta, p_movement_type, p_note, v_user);

  return jsonb_build_object('product_id', p_product_id, 'quantity_after', v_after);
end;
$$;

-- Pemilik Sistem: ubah paket/status langganan tenant.
create or replace function public.set_tenant_subscription(
  p_tenant_id uuid, p_plan_id text, p_status text,
  p_current_period_end timestamptz default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Hanya pemilik sistem'; end if;
  if p_status not in ('trial', 'active', 'past_due', 'cancelled', 'suspended') then
    raise exception 'Status langganan tidak valid';
  end if;
  insert into public.subscriptions (tenant_id, plan_id, status, current_period_end)
  values (p_tenant_id, p_plan_id, p_status, p_current_period_end)
  on conflict (tenant_id) do update set plan_id = excluded.plan_id, status = excluded.status,
    current_period_end = excluded.current_period_end, updated_at = now();
  update public.tenants set status = case when p_status = 'suspended' then 'suspended' else 'active' end,
    updated_at = now() where id = p_tenant_id;
  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_tenant_id, auth.uid(), 'subscription.set', 'tenant', p_tenant_id::text,
          jsonb_build_object('plan_id', p_plan_id, 'status', p_status));
  return jsonb_build_object('tenant_id', p_tenant_id, 'plan_id', p_plan_id, 'status', p_status);
end;
$$;

-- Pemilik Sistem: nyala/matikan entitlement plugin tenant.
create or replace function public.set_tenant_plugin(
  p_tenant_id uuid, p_plugin_id text, p_enabled boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Hanya pemilik sistem'; end if;
  insert into public.tenant_plugins (tenant_id, plugin_id, enabled)
  values (p_tenant_id, p_plugin_id, p_enabled)
  on conflict (tenant_id, plugin_id) do update set enabled = excluded.enabled, updated_at = now();
  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
  values (p_tenant_id, auth.uid(), 'plugin.set', 'plugin', p_plugin_id,
          jsonb_build_object('enabled', p_enabled));
  return jsonb_build_object('tenant_id', p_tenant_id, 'plugin_id', p_plugin_id, 'enabled', p_enabled);
end;
$$;

revoke all on function public.create_tenant_onboarding(text, text, text) from public, anon;
revoke all on function public.checkout_sale(uuid, uuid, uuid, jsonb, bigint, jsonb, uuid, uuid, timestamptz) from public, anon;
revoke all on function public.receive_purchase(uuid) from public, anon;
revoke all on function public.pay_customer_credit(uuid, uuid, bigint, text, text) from public, anon;
revoke all on function public.pay_supplier(uuid, uuid, bigint, text, text) from public, anon;
revoke all on function public.adjust_stock(uuid, uuid, uuid, numeric, text, text) from public, anon;
revoke all on function public.set_tenant_subscription(uuid, text, text, timestamptz) from public, anon;
revoke all on function public.set_tenant_plugin(uuid, text, boolean) from public, anon;

grant execute on function public.create_tenant_onboarding(text, text, text) to authenticated;
grant execute on function public.checkout_sale(uuid, uuid, uuid, jsonb, bigint, jsonb, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.receive_purchase(uuid) to authenticated;
grant execute on function public.pay_customer_credit(uuid, uuid, bigint, text, text) to authenticated;
grant execute on function public.pay_supplier(uuid, uuid, bigint, text, text) to authenticated;
grant execute on function public.adjust_stock(uuid, uuid, uuid, numeric, text, text) to authenticated;
grant execute on function public.set_tenant_subscription(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.set_tenant_plugin(uuid, text, boolean) to authenticated;

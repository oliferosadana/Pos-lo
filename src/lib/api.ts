import type { SupabaseClient } from '@supabase/supabase-js';
import type { CheckoutPayload, Tenant, TenantData } from './types';
import { cacheGet, cacheSet, listQueue, markQueueError, removeFromQueue } from './offline';
import { errorMessage } from './utils';

async function rows<T>(promise: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function loadTenantData(db: SupabaseClient, tenantId: string): Promise<TenantData> {
  const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const [outlets, categories, products, units, barcodes, stock, customers, customerLedger,
    suppliers, purchases, purchaseItems, supplierLedger, shifts, sales, plans, plugins,
    subscriptionRows, tenantPlugins, memberships] = await Promise.all([
    rows(db.from('outlets').select('*').eq('tenant_id', tenantId).order('created_at')),
    rows(db.from('categories').select('*').eq('tenant_id', tenantId).order('name')),
    rows(db.from('products').select('*').eq('tenant_id', tenantId).eq('is_active', true).order('name')),
    rows(db.from('product_units').select('*').eq('tenant_id', tenantId).order('conversion_factor')),
    rows(db.from('barcodes').select('*').eq('tenant_id', tenantId)),
    rows(db.from('stock_levels').select('*').eq('tenant_id', tenantId)),
    rows(db.from('customers').select('*').eq('tenant_id', tenantId).order('name')),
    rows(db.from('customer_ledger').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(1000)),
    rows(db.from('suppliers').select('*').eq('tenant_id', tenantId).order('name')),
    rows(db.from('purchases').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(200)),
    rows(db.from('purchase_items').select('*').eq('tenant_id', tenantId)),
    rows(db.from('supplier_ledger').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(1000)),
    rows(db.from('shifts').select('*').eq('tenant_id', tenantId).order('opened_at', { ascending: false }).limit(50)),
    rows(db.from('sales').select('*').eq('tenant_id', tenantId).gte('created_at', since).order('created_at', { ascending: false }).limit(2000)),
    rows(db.from('plans').select('*').order('sort_order')),
    rows(db.from('plugins').select('*').order('sort_order')),
    rows(db.from('subscriptions').select('*').eq('tenant_id', tenantId)),
    rows(db.from('tenant_plugins').select('*').eq('tenant_id', tenantId)),
    rows(db.from('memberships').select('*').eq('tenant_id', tenantId)),
  ]);

  const saleIds = (sales as { id: string }[]).map((s) => s.id);
  const [saleItems, payments, profiles] = await Promise.all([
    saleIds.length ? rows(db.from('sale_items').select('*').in('sale_id', saleIds)) : Promise.resolve([]),
    saleIds.length ? rows(db.from('payments').select('*').in('sale_id', saleIds)) : Promise.resolve([]),
    rows(db.from('profiles').select('*')),
  ]);

  const data = {
    outlets, categories, products, units, barcodes, stock, customers, customerLedger,
    suppliers, purchases, purchaseItems, supplierLedger, shifts, sales, saleItems, payments,
    plans, plugins, subscription: subscriptionRows[0] ?? null, tenantPlugins, memberships, profiles,
  } as unknown as TenantData;

  // Cache katalog & pelanggan terakhir untuk kasir offline.
  await cacheSet(`tenant:${tenantId}`, {
    categories: data.categories, products: data.products, units: data.units,
    barcodes: data.barcodes, stock: data.stock, customers: data.customers, outlets: data.outlets,
  }).catch(() => undefined);
  return data;
}

export async function loadCachedCatalog(tenantId: string): Promise<Partial<TenantData> | null> {
  return cacheGet<Partial<TenantData>>(`tenant:${tenantId}`);
}

export interface CheckoutResult {
  sale_id: string;
  total: number;
  payment_status: string;
  duplicate: boolean;
  warnings: { product_name: string; message: string }[];
}

export async function checkout(db: SupabaseClient, payload: CheckoutPayload): Promise<CheckoutResult> {
  const { data, error } = await db.rpc('checkout_sale', {
    p_tenant_id: payload.tenant_id,
    p_outlet_id: payload.outlet_id,
    p_client_uuid: payload.client_uuid,
    p_items: payload.items,
    p_discount: payload.discount,
    p_payments: payload.payments,
    p_customer_id: payload.customer_id,
    p_shift_id: payload.shift_id,
    p_client_created_at: payload.client_created_at,
  });
  if (error) throw new Error(error.message);
  return data as CheckoutResult;
}

/** Kirim ulang antrean offline; client_uuid sama sehingga server idempotent. */
export async function syncQueue(db: SupabaseClient): Promise<{ synced: number; failed: number }> {
  const queue = await listQueue();
  let synced = 0;
  let failed = 0;
  for (const item of queue) {
    try {
      await checkout(db, item.payload);
      await removeFromQueue(item.client_uuid);
      synced += 1;
    } catch (error) {
      failed += 1;
      await markQueueError(item, errorMessage(error)).catch(() => undefined);
    }
  }
  return { synced, failed };
}

export interface PlatformData {
  tenants: Tenant[];
  subscriptions: TenantData['subscription'][];
  tenantPlugins: TenantData['tenantPlugins'];
  plans: TenantData['plans'];
  plugins: TenantData['plugins'];
}

export async function loadPlatformData(db: SupabaseClient): Promise<PlatformData> {
  const [tenants, subscriptions, tenantPlugins, plans, plugins] = await Promise.all([
    rows(db.from('tenants').select('*').order('created_at')),
    rows(db.from('subscriptions').select('*')),
    rows(db.from('tenant_plugins').select('*')),
    rows(db.from('plans').select('*').order('sort_order')),
    rows(db.from('plugins').select('*').order('sort_order')),
  ]);
  return { tenants, subscriptions, tenantPlugins, plans, plugins } as unknown as PlatformData;
}

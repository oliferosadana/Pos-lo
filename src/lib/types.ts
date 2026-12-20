export type Role = 'owner' | 'manager' | 'cashier' | 'inventory';
export type PaymentMethod = 'cash' | 'transfer' | 'qris_static' | 'credit';

export interface Tenant { id: string; name: string; status: string; created_at: string }
export interface Outlet {
  id: string; tenant_id: string; name: string; address: string | null; phone: string | null;
  qris_static_text: string | null; qris_image_url: string | null; is_active: boolean;
}
export interface Membership { id: string; tenant_id: string; user_id: string; outlet_id: string | null; role: Role; is_active: boolean }
export interface Profile { id: string; display_name: string | null; email: string | null }
export interface Plan { id: string; name: string; price_monthly: number; features: string[]; sort_order: number }
export interface Plugin { id: string; name: string; description: string; price_monthly: number; segment: string; sort_order: number }
export interface Subscription { id: string; tenant_id: string; plan_id: string; status: string; current_period_end: string | null }
export interface TenantPlugin { tenant_id: string; plugin_id: string; enabled: boolean }
export interface Category { id: string; tenant_id: string; name: string }
export interface Product {
  id: string; tenant_id: string; category_id: string | null; name: string; sku: string | null;
  base_unit_name: string; cost_price: number; track_stock: boolean; min_stock: number; is_active: boolean;
}
export interface ProductUnit {
  id: string; tenant_id: string; product_id: string; name: string;
  conversion_factor: number; sale_price: number; is_default: boolean;
}
export interface Barcode { id: string; tenant_id: string; product_id: string; product_unit_id: string | null; code: string }
export interface StockLevel { tenant_id: string; outlet_id: string; product_id: string; quantity: number }
export interface Customer { id: string; tenant_id: string; name: string; phone: string | null; address: string | null; credit_limit: number }
export interface CustomerLedger {
  id: string; tenant_id: string; customer_id: string; sale_id: string | null;
  entry_type: string; amount: number; method: string | null; note: string | null; created_at: string;
}
export interface Supplier { id: string; tenant_id: string; name: string; phone: string | null; address: string | null }
export interface Purchase {
  id: string; tenant_id: string; outlet_id: string; supplier_id: string | null; status: string;
  total: number; paid_amount: number; note: string | null; created_at: string; received_at: string | null;
}
export interface PurchaseItem {
  id: string; tenant_id: string; purchase_id: string; product_id: string; unit_name: string;
  conversion_factor: number; quantity: number; unit_cost: number; line_total: number;
}
export interface SupplierLedger {
  id: string; tenant_id: string; supplier_id: string; purchase_id: string | null;
  entry_type: string; amount: number; method: string | null; note: string | null; created_at: string;
}
export interface Shift {
  id: string; tenant_id: string; outlet_id: string; cashier_id: string;
  opening_cash: number; closing_cash: number | null; expected_cash: number | null;
  opened_at: string; closed_at: string | null;
}
export interface Sale {
  id: string; tenant_id: string; outlet_id: string; cashier_id: string | null; customer_id: string | null;
  shift_id: string | null; client_uuid: string; subtotal: number; discount: number; total: number;
  cost_total: number; status: string; payment_status: string; created_at: string;
}
export interface SaleItem {
  id: string; tenant_id: string; sale_id: string; product_id: string | null; product_name: string;
  unit_name: string; conversion_factor: number; quantity: number; unit_price: number;
  unit_cost: number; line_total: number;
}
export interface Payment { id: string; tenant_id: string; sale_id: string; method: string; amount: number; reference: string | null; created_at: string }

export interface TenantData {
  outlets: Outlet[];
  categories: Category[];
  products: Product[];
  units: ProductUnit[];
  barcodes: Barcode[];
  stock: StockLevel[];
  customers: Customer[];
  customerLedger: CustomerLedger[];
  suppliers: Supplier[];
  purchases: Purchase[];
  purchaseItems: PurchaseItem[];
  supplierLedger: SupplierLedger[];
  shifts: Shift[];
  sales: Sale[];
  saleItems: SaleItem[];
  payments: Payment[];
  plans: Plan[];
  plugins: Plugin[];
  subscription: Subscription | null;
  tenantPlugins: TenantPlugin[];
  memberships: Membership[];
  profiles: Profile[];
}

export interface CartLine {
  product: Product;
  unit: ProductUnit;
  quantity: number;
}

export interface CheckoutPayload {
  tenant_id: string;
  outlet_id: string;
  client_uuid: string;
  items: { product_id: string; product_unit_id: string; quantity: number }[];
  discount: number;
  payments: { method: PaymentMethod; amount: number; reference?: string }[];
  customer_id: string | null;
  shift_id: string | null;
  client_created_at: string;
  // Ringkasan lokal untuk struk offline; server tetap menghitung ulang.
  summary: { outlet_name: string; customer_name: string | null; lines: { name: string; unit_name: string; quantity: number; unit_price: number; line_total: number }[]; subtotal: number; total: number };
}

export interface QueuedCheckout {
  client_uuid: string;
  payload: CheckoutPayload;
  queued_at: string;
  last_error: string | null;
  attempts: number;
}

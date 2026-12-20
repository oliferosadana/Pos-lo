import { describe, expect, it } from 'vitest';
import { addToCart, baseQuantity, cartSubtotal, cartTotal, changeDue, parseCsv, parseMoneyInput, pricePerBaseUnit, toCsv } from './utils';
import { makeQueuedCheckout, mergeQueue } from './offline';
import type { CartLine, CheckoutPayload } from './types';

const line = (price: number, qty: number, factor = 1): CartLine => ({
  product: { id: 'p1', tenant_id: 't', category_id: null, name: 'Indomie', sku: null, base_unit_name: 'pcs', cost_price: 2500, track_stock: true, min_stock: 0, is_active: true },
  unit: { id: 'u1', tenant_id: 't', product_id: 'p1', name: 'pcs', conversion_factor: factor, sale_price: price, is_default: true },
  quantity: qty,
});

describe('uang & keranjang', () => {
  it('menghitung subtotal dan total setelah diskon', () => {
    const lines = [line(3500, 3), line(12000, 1)];
    expect(cartSubtotal(lines)).toBe(22500);
    expect(cartTotal(lines, 2500)).toBe(20000);
    expect(cartTotal(lines, 999999)).toBe(0);
  });
  it('menghitung kembalian', () => {
    expect(changeDue(20000, 50000)).toBe(30000);
    expect(changeDue(20000, 15000)).toBe(0);
  });
  it('parse input uang berformat Indonesia', () => {
    expect(parseMoneyInput('Rp50.000')).toBe(50000);
    expect(parseMoneyInput('')).toBe(0);
  });
  it('menggabungkan baris produk+satuan yang sama', () => {
    const merged = addToCart([line(3500, 1)], line(3500, 2));
    expect(merged).toHaveLength(1);
    expect(merged[0].quantity).toBe(3);
  });
});

describe('konversi satuan bertingkat', () => {
  it('1 dus isi 12 pack isi 144 pcs mengurangi stok dasar dengan benar', () => {
    expect(baseQuantity(2, 144)).toBe(288);
    expect(baseQuantity(3, 12)).toBe(36);
    expect(baseQuantity(5, 1)).toBe(5);
  });
  it('harga per satuan dasar', () => {
    expect(pricePerBaseUnit(144000, 144)).toBe(1000);
    expect(pricePerBaseUnit(1000, 0)).toBe(0);
  });
});

describe('CSV', () => {
  it('parse CSV berkutip', () => {
    const rows = parseCsv('name,sale_price\n"Kopi, Susu",8000\nTeh,5000');
    expect(rows).toEqual([{ name: 'Kopi, Susu', sale_price: '8000' }, { name: 'Teh', sale_price: '5000' }]);
  });
  it('menulis CSV dengan escaping', () => {
    expect(toCsv(['a'], [['x,y']])).toBe('a\n"x,y"');
  });
});

describe('antrean offline', () => {
  const payload = (uuid: string): CheckoutPayload => ({
    tenant_id: 't', outlet_id: 'o', client_uuid: uuid, items: [], discount: 0,
    payments: [], customer_id: null, shift_id: null, client_created_at: new Date().toISOString(),
    summary: { outlet_name: 'Warung', customer_name: null, lines: [], subtotal: 0, total: 0 },
  });
  it('tidak menggandakan client_uuid yang sama', () => {
    const first = makeQueuedCheckout(payload('uuid-1'));
    const merged = mergeQueue([first], makeQueuedCheckout(payload('uuid-1')));
    expect(merged).toHaveLength(1);
    expect(mergeQueue([first], makeQueuedCheckout(payload('uuid-2')))).toHaveLength(2);
  });
});

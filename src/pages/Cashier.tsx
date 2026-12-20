import { useEffect, useMemo, useRef, useState } from 'react';
import type { CartLine, CheckoutPayload, PaymentMethod, Product, ProductUnit } from '../lib/types';
import { checkout } from '../lib/api';
import { enqueueCheckout } from '../lib/offline';
import { addToCart, cartSubtotal, cartTotal, changeDue, errorMessage, formatNumber, formatRupiah, parseMoneyInput } from '../lib/utils';
import { Card, Empty, Field, Logo, type PageProps } from '../components/ui';

interface Receipt {
  clientUuid: string;
  outletName: string;
  customerName: string | null;
  lines: { name: string; unit_name: string; quantity: number; unit_price: number; line_total: number }[];
  subtotal: number;
  discount: number;
  total: number;
  method: PaymentMethod;
  tendered: number;
  queued: boolean;
  warnings: string[];
  createdAt: string;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => {
      detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>;
    };
  }
}

export default function Cashier({ db, tenant, outlet, data, reload, notify, refreshQueue }: PageProps) {
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [tendered, setTendered] = useState(0);
  const [customerId, setCustomerId] = useState('');
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [openingCash, setOpeningCash] = useState(0);
  const [closingCash, setClosingCash] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const unitsByProduct = useMemo(() => {
    const map = new Map<string, ProductUnit[]>();
    for (const unit of data.units) map.set(unit.product_id, [...(map.get(unit.product_id) ?? []), unit]);
    return map;
  }, [data.units]);

  const stockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of data.stock) if (row.outlet_id === outlet.id) map.set(row.product_id, Number(row.quantity));
    return map;
  }, [data.stock, outlet.id]);

  const openShift = data.shifts.find((s) => s.outlet_id === outlet.id && !s.closed_at);
  const subtotal = cartSubtotal(cart);
  const total = cartTotal(cart, discount);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.products.filter((p) => p.is_active);
    if (!q) return list.slice(0, 60);
    const barcodeProductIds = new Set(data.barcodes.filter((b) => b.code.toLowerCase().includes(q)).map((b) => b.product_id));
    return list.filter((p) => p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q) || barcodeProductIds.has(p.id)).slice(0, 60);
  }, [data.products, data.barcodes, query]);

  function defaultUnit(product: Product): ProductUnit | undefined {
    const units = unitsByProduct.get(product.id) ?? [];
    return units.find((u) => u.is_default) ?? units[0];
  }

  function addProduct(product: Product, unit?: ProductUnit) {
    const chosen = unit ?? defaultUnit(product);
    if (!chosen) { notify(`Produk ${product.name} belum punya satuan/harga. Lengkapi di Produk & Stok.`, 'error'); return; }
    setCart((lines) => addToCart(lines, { product, unit: chosen, quantity: 1 }));
  }

  function handleSearchEnter() {
    const code = query.trim();
    const barcode = data.barcodes.find((b) => b.code === code);
    if (barcode) {
      const product = data.products.find((p) => p.id === barcode.product_id);
      const unit = barcode.product_unit_id ? data.units.find((u) => u.id === barcode.product_unit_id) : undefined;
      if (product) { addProduct(product, unit); setQuery(''); return; }
    }
    if (filtered.length === 1) { addProduct(filtered[0]); setQuery(''); }
  }

  useEffect(() => {
    if (!cameraOn) return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    async function start() {
      if (!window.BarcodeDetector) { notify('Browser ini belum mendukung BarcodeDetector. Pakai scanner USB/Bluetooth atau ketik barcode.', 'error'); setCameraOn(false); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
        const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'] });
        const scan = async () => {
          if (stopped || !videoRef.current) return;
          try {
            const results = await detector.detect(videoRef.current);
            if (results[0]?.rawValue) {
              setQuery(results[0].rawValue);
              setCameraOn(false);
              notify(`Barcode terbaca: ${results[0].rawValue}. Tekan Enter untuk masuk keranjang.`);
              searchRef.current?.focus();
              return;
            }
          } catch { /* frame belum terbaca */ }
          timer = window.setTimeout(scan, 350);
        };
        void scan();
      } catch (error) {
        notify(`Kamera tidak bisa dibuka: ${errorMessage(error)}`, 'error');
        setCameraOn(false);
      }
    }
    void start();
    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [cameraOn, notify]);

  async function openNewShift() {
    const { data: userData } = await db.auth.getUser();
    if (!userData.user) return;
    const { error } = await db.from('shifts').insert({
      tenant_id: tenant.id, outlet_id: outlet.id, cashier_id: userData.user.id, opening_cash: openingCash,
    });
    if (error) notify(error.message, 'error');
    else { notify('Shift dibuka.'); await reload(); }
  }

  async function closeShift() {
    if (!openShift) return;
    const cashSales = data.payments
      .filter((p) => p.method === 'cash' && data.sales.some((s) => s.id === p.sale_id && s.shift_id === openShift.id))
      .reduce((sum, p) => sum + Math.min(p.amount, data.sales.find((s) => s.id === p.sale_id)?.total ?? p.amount), 0);
    const expected = openShift.opening_cash + cashSales;
    const { error } = await db.from('shifts').update({
      closing_cash: closingCash, expected_cash: expected, closed_at: new Date().toISOString(),
    }).eq('id', openShift.id);
    if (error) notify(error.message, 'error');
    else {
      notify(`Shift ditutup. Kas seharusnya ${formatRupiah(expected)}, selisih ${formatRupiah(closingCash - expected)}.`);
      await reload();
    }
  }

  async function submitCheckout() {
    if (cart.length === 0) { notify('Keranjang masih kosong.', 'error'); return; }
    if (method === 'credit' && !customerId) { notify('Kasbon wajib memilih pelanggan.', 'error'); return; }
    if (method === 'cash' && tendered < total) { notify('Uang tunai kurang dari total.', 'error'); return; }
    const customer = data.customers.find((c) => c.id === customerId);
    const paidAmount = method === 'cash' ? tendered : total;
    const payload: CheckoutPayload = {
      tenant_id: tenant.id,
      outlet_id: outlet.id,
      client_uuid: crypto.randomUUID(),
      items: cart.map((line) => ({ product_id: line.product.id, product_unit_id: line.unit.id, quantity: line.quantity })),
      discount,
      payments: [{ method, amount: paidAmount }],
      customer_id: customerId || null,
      shift_id: openShift?.id ?? null,
      client_created_at: new Date().toISOString(),
      summary: {
        outlet_name: outlet.name,
        customer_name: customer?.name ?? null,
        lines: cart.map((line) => ({
          name: line.product.name, unit_name: line.unit.name, quantity: line.quantity,
          unit_price: line.unit.sale_price, line_total: Math.round(line.unit.sale_price * line.quantity),
        })),
        subtotal, total,
      },
    };
    setBusy(true);
    try {
      let queued = false;
      let warnings: string[] = [];
      if (!navigator.onLine) {
        await enqueueCheckout(payload);
        queued = true;
      } else {
        try {
          const result = await checkout(db, payload);
          warnings = result.warnings.map((w) => `${w.product_name}: ${w.message}`);
        } catch (error) {
          // Gagal jaringan di tengah jalan: simpan antrean dengan client_uuid sama.
          const message = errorMessage(error);
          if (/fetch|network|failed/i.test(message)) {
            await enqueueCheckout(payload);
            queued = true;
          } else throw error;
        }
      }
      setReceipt({
        clientUuid: payload.client_uuid, outletName: outlet.name, customerName: customer?.name ?? null,
        lines: payload.summary.lines, subtotal, discount, total, method, tendered: paidAmount,
        queued, warnings, createdAt: new Date().toISOString(),
      });
      setCart([]); setDiscount(0); setTendered(0); setCustomerId('');
      await refreshQueue();
      if (!queued) await reload();
      notify(queued ? 'Offline: transaksi masuk antrean dan akan tersinkron otomatis.' : 'Transaksi berhasil.');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setBusy(false);
    }
  }

  const receiptText = receipt ? [
    `*${receipt.outletName}*`,
    'Struk LONgasir',
    new Date(receipt.createdAt).toLocaleString('id-ID'),
    ...receipt.lines.map((l) => `${l.name} ${formatNumber(l.quantity)} ${l.unit_name} x ${formatRupiah(l.unit_price)} = ${formatRupiah(l.line_total)}`),
    `Subtotal: ${formatRupiah(receipt.subtotal)}`,
    receipt.discount ? `Diskon: -${formatRupiah(receipt.discount)}` : '',
    `Total: ${formatRupiah(receipt.total)}`,
    `Bayar (${receipt.method}): ${formatRupiah(receipt.tendered)}`,
    receipt.method === 'cash' ? `Kembali: ${formatRupiah(changeDue(receipt.total, receipt.tendered))}` : '',
    'Terima kasih.',
  ].filter(Boolean).join('\n') : '';

  return (
    <div className="cashier-layout">
      <div className="stack">
        <Card title="Kasir" action={<button className="btn ghost" onClick={() => setCameraOn((v) => !v)}>{cameraOn ? 'Matikan kamera' : 'Scan kamera'}</button>}>
          <div className="row">
            <input
              ref={searchRef}
              className="input grow"
              placeholder="Cari produk, SKU, atau scan barcode lalu Enter…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearchEnter(); }}
              autoFocus
            />
          </div>
          {cameraOn && <video ref={videoRef} className="camera" muted playsInline />}
          <p className="hint">Scanner USB/Bluetooth mode keyboard langsung bekerja di kolom pencarian. Kamera memakai BarcodeDetector bila browser mendukungnya.</p>
          <div className="product-grid">
            {filtered.map((product) => {
              const unit = defaultUnit(product);
              const stock = stockByProduct.get(product.id);
              return (
                <button key={product.id} className="product-tile" onClick={() => addProduct(product)}>
                  <strong>{product.name}</strong>
                  <span>{unit ? `${formatRupiah(unit.sale_price)} / ${unit.name}` : 'Belum ada harga'}</span>
                  <small>{product.track_stock ? `Stok ${formatNumber(stock ?? 0)} ${product.base_unit_name}` : 'Tanpa stok'}</small>
                </button>
              );
            })}
          </div>
          {filtered.length === 0 && <Empty text="Tidak ada produk yang cocok. Tambahkan produk di menu Produk & Stok." />}
        </Card>

        <Card title="Shift kasir">
          {openShift ? (
            <div className="row wrap">
              <span>Shift terbuka sejak {new Date(openShift.opened_at).toLocaleString('id-ID')} · modal {formatRupiah(openShift.opening_cash)}</span>
              <input className="input small" inputMode="numeric" placeholder="Kas akhir" value={closingCash || ''} onChange={(e) => setClosingCash(parseMoneyInput(e.target.value))} />
              <button className="btn" onClick={() => void closeShift()}>Tutup shift</button>
            </div>
          ) : (
            <div className="row wrap">
              <span>Belum ada shift terbuka di outlet ini.</span>
              <input className="input small" inputMode="numeric" placeholder="Modal awal" value={openingCash || ''} onChange={(e) => setOpeningCash(parseMoneyInput(e.target.value))} />
              <button className="btn" onClick={() => void openNewShift()}>Buka shift</button>
            </div>
          )}
        </Card>
      </div>

      <Card title="Keranjang">
        {cart.length === 0 ? <Empty text="Keranjang kosong. Ketuk produk atau scan barcode." /> : (
          <div className="stack">
            {cart.map((line) => (
              <div key={`${line.product.id}-${line.unit.id}`} className="cart-line">
                <div className="grow">
                  <strong>{line.product.name}</strong>
                  <div className="row">
                    <select
                      className="input small"
                      value={line.unit.id}
                      onChange={(e) => {
                        const unit = (unitsByProduct.get(line.product.id) ?? []).find((u) => u.id === e.target.value);
                        if (unit) setCart((lines) => lines.map((l) => (l === line ? { ...l, unit } : l)));
                      }}
                    >
                      {(unitsByProduct.get(line.product.id) ?? []).map((u) => (
                        <option key={u.id} value={u.id}>{u.name} · {formatRupiah(u.sale_price)}</option>
                      ))}
                    </select>
                    <button className="btn ghost" onClick={() => setCart((lines) => lines.map((l) => (l === line ? { ...l, quantity: Math.max(0, l.quantity - 1) } : l)).filter((l) => l.quantity > 0))}>−</button>
                    <input
                      className="input qty" inputMode="decimal" value={line.quantity}
                      onChange={(e) => {
                        const qty = Number(e.target.value.replace(',', '.'));
                        setCart((lines) => lines.map((l) => (l === line ? { ...l, quantity: Number.isFinite(qty) ? qty : 0 } : l)));
                      }}
                    />
                    <button className="btn ghost" onClick={() => setCart((lines) => lines.map((l) => (l === line ? { ...l, quantity: l.quantity + 1 } : l)))}>+</button>
                  </div>
                </div>
                <strong>{formatRupiah(line.unit.sale_price * line.quantity)}</strong>
              </div>
            ))}
          </div>
        )}

        <div className="totals">
          <div><span>Subtotal</span><strong>{formatRupiah(subtotal)}</strong></div>
          <div>
            <span>Diskon</span>
            <input className="input small" inputMode="numeric" value={discount || ''} placeholder="0" onChange={(e) => setDiscount(parseMoneyInput(e.target.value))} />
          </div>
          <div className="grand"><span>Total</span><strong>{formatRupiah(total)}</strong></div>
        </div>

        <Field label="Pelanggan (wajib untuk kasbon)">
          <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">Pelanggan umum</option>
            {data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>

        <div className="pay-methods">
          {([['cash', 'Tunai'], ['transfer', 'Transfer'], ['qris_static', 'QRIS'], ['credit', 'Kasbon']] as [PaymentMethod, string][]).map(([value, label]) => (
            <button key={value} className={method === value ? 'btn primary' : 'btn'} onClick={() => setMethod(value)}>{label}</button>
          ))}
        </div>

        {method === 'cash' && (
          <div className="stack">
            <Field label="Uang diterima">
              <input className="input" inputMode="numeric" value={tendered || ''} placeholder={formatRupiah(total)} onChange={(e) => setTendered(parseMoneyInput(e.target.value))} />
            </Field>
            <div className="row wrap">
              {[total, 20000, 50000, 100000].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i).map((v) => (
                <button key={v} className="btn ghost" onClick={() => setTendered(v)}>{formatRupiah(v)}</button>
              ))}
            </div>
            <p className="hint">Kembalian: <strong>{formatRupiah(changeDue(total, tendered))}</strong></p>
          </div>
        )}
        {method === 'qris_static' && (
          <div className="stack">
            {outlet.qris_image_url
              ? <img className="qris-img" src={outlet.qris_image_url} alt="QRIS outlet" />
              : <p className="hint">QRIS statis belum diatur. Owner bisa mengisi URL gambar QRIS di Pengaturan. Pelanggan memindai QRIS toko lalu kasir memastikan nominal masuk.</p>}
            {outlet.qris_static_text && <p className="hint">{outlet.qris_static_text}</p>}
          </div>
        )}
        {method === 'credit' && <p className="hint">Total akan dicatat sebagai kasbon pelanggan terpilih.</p>}

        <button className="btn primary big" disabled={busy || cart.length === 0} onClick={() => void submitCheckout()}>
          {busy ? 'Memproses…' : `Bayar ${formatRupiah(total)}`}
        </button>
      </Card>

      {receipt && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Struk transaksi">
          <div className="modal receipt">
            <div className="receipt-head">
              <Logo size={44} />
              <div>
                <strong>{receipt.outletName}</strong>
                <div className="hint">LONgasir · {new Date(receipt.createdAt).toLocaleString('id-ID')}</div>
                {receipt.customerName && <div className="hint">Pelanggan: {receipt.customerName}</div>}
              </div>
            </div>
            {receipt.queued && <p className="badge amber">Tersimpan offline — menunggu sinkronisasi</p>}
            {receipt.warnings.map((w) => <p key={w} className="badge amber">{w}</p>)}
            <div className="receipt-lines">
              {receipt.lines.map((l, i) => (
                <div key={i}><span>{l.name}<br /><small>{formatNumber(l.quantity)} {l.unit_name} × {formatRupiah(l.unit_price)}</small></span><strong>{formatRupiah(l.line_total)}</strong></div>
              ))}
            </div>
            <div className="totals">
              <div><span>Subtotal</span><span>{formatRupiah(receipt.subtotal)}</span></div>
              {receipt.discount > 0 && <div><span>Diskon</span><span>-{formatRupiah(receipt.discount)}</span></div>}
              <div className="grand"><span>Total</span><strong>{formatRupiah(receipt.total)}</strong></div>
              <div><span>Bayar ({receipt.method})</span><span>{formatRupiah(receipt.tendered)}</span></div>
              {receipt.method === 'cash' && <div><span>Kembali</span><strong>{formatRupiah(changeDue(receipt.total, receipt.tendered))}</strong></div>}
            </div>
            <p className="hint center">Terima kasih. Ngasir lebih rapi, usaha lebih berdaya.</p>
            <div className="row wrap no-print">
              <button className="btn" onClick={() => window.print()}>Cetak struk</button>
              <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(receiptText)}`} target="_blank" rel="noreferrer">Kirim WhatsApp</a>
              <button className="btn primary" onClick={() => setReceipt(null)}>Transaksi baru</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { errorMessage, formatNumber, formatRupiah, parseMoneyInput } from '../lib/utils';
import { Card, Empty, Field, canWriteCatalog, type PageProps } from '../components/ui';

interface DraftItem { product_id: string; unit_name: string; conversion_factor: number; quantity: number; unit_cost: number }

export default function Purchasing({ db, tenant, outlet, role, data, reload, notify }: PageProps) {
  const writable = canWriteCatalog(role);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [paidAmount, setPaidAmount] = useState(0);
  const [items, setItems] = useState<DraftItem[]>([{ product_id: '', unit_name: 'dus', conversion_factor: 1, quantity: 1, unit_cost: 0 }]);
  const [paySupplierId, setPaySupplierId] = useState('');
  const [payAmount, setPayAmount] = useState(0);
  const [busy, setBusy] = useState(false);

  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of data.supplierLedger) map.set(entry.supplier_id, (map.get(entry.supplier_id) ?? 0) + entry.amount);
    return map;
  }, [data.supplierLedger]);

  const draftTotal = items.reduce((sum, i) => sum + Math.round(i.quantity * i.unit_cost), 0);

  async function addSupplier() {
    if (!supplierName.trim()) { notify('Nama supplier wajib diisi.', 'error'); return; }
    const { error } = await db.from('suppliers').insert({ tenant_id: tenant.id, name: supplierName.trim(), phone: supplierPhone.trim() || null });
    if (error) notify(error.message, 'error');
    else { setSupplierName(''); setSupplierPhone(''); notify('Supplier ditambahkan.'); await reload(); }
  }

  async function createPurchase(receiveNow: boolean) {
    const valid = items.filter((i) => i.product_id && i.quantity > 0 && i.conversion_factor > 0);
    if (valid.length === 0) { notify('Tambahkan minimal satu item kulakan.', 'error'); return; }
    setBusy(true);
    try {
      const { data: userData } = await db.auth.getUser();
      const { data: purchase, error } = await db.from('purchases').insert({
        tenant_id: tenant.id, outlet_id: outlet.id, supplier_id: supplierId || null,
        status: 'draft', total: draftTotal, paid_amount: paidAmount, created_by: userData.user?.id ?? null,
      }).select('id').single();
      if (error) throw error;
      const { error: itemError } = await db.from('purchase_items').insert(valid.map((i) => ({
        tenant_id: tenant.id, purchase_id: purchase.id, product_id: i.product_id,
        unit_name: i.unit_name || 'pcs', conversion_factor: i.conversion_factor,
        quantity: i.quantity, unit_cost: i.unit_cost, line_total: Math.round(i.quantity * i.unit_cost),
      })));
      if (itemError) throw itemError;
      if (receiveNow) {
        const { error: receiveError } = await db.rpc('receive_purchase', { p_purchase_id: purchase.id });
        if (receiveError) throw receiveError;
        notify('Kulakan diterima: stok bertambah dan hutang supplier tercatat.');
      } else {
        notify('Draft kulakan tersimpan. Terima barang dari daftar di bawah bila sudah datang.');
      }
      setItems([{ product_id: '', unit_name: 'dus', conversion_factor: 1, quantity: 1, unit_cost: 0 }]);
      setPaidAmount(0);
      await reload();
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally { setBusy(false); }
  }

  async function receive(purchaseId: string) {
    const { error } = await db.rpc('receive_purchase', { p_purchase_id: purchaseId });
    if (error) notify(errorMessage(error), 'error');
    else { notify('Barang diterima: stok dan hutang supplier diperbarui.'); await reload(); }
  }

  async function paySupplier() {
    if (!paySupplierId || payAmount <= 0) { notify('Pilih supplier dan isi nominal.', 'error'); return; }
    const { data: result, error } = await db.rpc('pay_supplier', {
      p_tenant_id: tenant.id, p_supplier_id: paySupplierId, p_amount: payAmount,
      p_method: 'transfer', p_note: 'Pembayaran hutang supplier',
    });
    if (error) notify(errorMessage(error), 'error');
    else {
      notify(`Pembayaran tercatat. Sisa hutang ${formatRupiah((result as { balance_after: number }).balance_after)}.`);
      setPayAmount(0);
      await reload();
    }
  }

  return (
    <div className="stack">
      <div className="grid-2">
        <Card title="Buat kulakan">
          {!writable && <p className="hint">Kulakan ditulis oleh Owner, Manager, atau Gudang.</p>}
          <Field label="Supplier">
            <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} disabled={!writable}>
              <option value="">Tanpa supplier / pasar</option>
              {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          {items.map((item, index) => (
            <div key={index} className="unit-row">
              <select className="input" value={item.product_id} disabled={!writable}
                onChange={(e) => setItems(items.map((i, x) => (x === index ? { ...i, product_id: e.target.value } : i)))}>
                <option value="">Pilih produk</option>
                {data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input className="input" placeholder="Satuan" value={item.unit_name} disabled={!writable}
                onChange={(e) => setItems(items.map((i, x) => (x === index ? { ...i, unit_name: e.target.value } : i)))} />
              <input className="input" placeholder="Isi/satuan" inputMode="decimal" value={item.conversion_factor || ''} disabled={!writable}
                onChange={(e) => setItems(items.map((i, x) => (x === index ? { ...i, conversion_factor: Number(e.target.value) || 0 } : i)))} />
              <input className="input" placeholder="Qty" inputMode="decimal" value={item.quantity || ''} disabled={!writable}
                onChange={(e) => setItems(items.map((i, x) => (x === index ? { ...i, quantity: Number(e.target.value) || 0 } : i)))} />
              <input className="input" placeholder="Harga beli/satuan" inputMode="numeric" value={item.unit_cost || ''} disabled={!writable}
                onChange={(e) => setItems(items.map((i, x) => (x === index ? { ...i, unit_cost: parseMoneyInput(e.target.value) } : i)))} />
              {writable && items.length > 1 && <button className="btn ghost" onClick={() => setItems(items.filter((_, x) => x !== index))}>Hapus</button>}
            </div>
          ))}
          <p className="hint">Isi/satuan = jumlah satuan dasar. Contoh beli 2 dus isi 144 pcs: qty 2, isi/satuan 144, stok bertambah 288 pcs.</p>
          <div className="row wrap">
            <span>Total kulakan: <strong>{formatRupiah(draftTotal)}</strong></span>
            <input className="input small" inputMode="numeric" placeholder="Dibayar awal" value={paidAmount || ''} disabled={!writable}
              onChange={(e) => setPaidAmount(parseMoneyInput(e.target.value))} />
          </div>
          {writable && (
            <div className="row wrap">
              <button className="btn ghost" onClick={() => setItems([...items, { product_id: '', unit_name: 'dus', conversion_factor: 1, quantity: 1, unit_cost: 0 }])}>+ Item</button>
              <button className="btn" disabled={busy} onClick={() => void createPurchase(false)}>Simpan draft</button>
              <button className="btn primary" disabled={busy} onClick={() => void createPurchase(true)}>Simpan & terima barang</button>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card title="Supplier & hutang">
            {data.suppliers.length === 0 ? <Empty text="Belum ada supplier." /> : (
              <ul className="list">
                {data.suppliers.map((s) => (
                  <li key={s.id}><span><strong>{s.name}</strong>{s.phone && <span className="hint"> · {s.phone}</span>}</span>
                    <strong className={(balances.get(s.id) ?? 0) > 0 ? 'amber-text' : ''}>{formatRupiah(balances.get(s.id) ?? 0)}</strong></li>
                ))}
              </ul>
            )}
            {writable && (
              <>
                <div className="form-grid">
                  <Field label="Supplier baru"><input className="input" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} /></Field>
                  <Field label="Telepon"><input className="input" value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} /></Field>
                </div>
                <button className="btn" onClick={() => void addSupplier()}>Tambah supplier</button>
                <div className="form-grid">
                  <Field label="Bayar hutang supplier">
                    <select className="input" value={paySupplierId} onChange={(e) => setPaySupplierId(e.target.value)}>
                      <option value="">Pilih supplier</option>
                      {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name} — sisa {formatRupiah(balances.get(s.id) ?? 0)}</option>)}
                    </select>
                  </Field>
                  <Field label="Nominal"><input className="input" inputMode="numeric" value={payAmount || ''} onChange={(e) => setPayAmount(parseMoneyInput(e.target.value))} /></Field>
                </div>
                <button className="btn primary" onClick={() => void paySupplier()}>Catat pembayaran supplier</button>
              </>
            )}
          </Card>
        </div>
      </div>

      <Card title="Riwayat kulakan">
        {data.purchases.length === 0 ? <Empty text="Belum ada kulakan." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Waktu</th><th>Supplier</th><th>Item</th><th>Total</th><th>Dibayar awal</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {data.purchases.map((p) => (
                  <tr key={p.id}>
                    <td>{new Date(p.created_at).toLocaleString('id-ID')}</td>
                    <td>{data.suppliers.find((s) => s.id === p.supplier_id)?.name ?? '—'}</td>
                    <td>{data.purchaseItems.filter((i) => i.purchase_id === p.id).map((i) => {
                      const product = data.products.find((x) => x.id === i.product_id);
                      return `${product?.name ?? 'Produk'} ${formatNumber(Number(i.quantity))} ${i.unit_name}`;
                    }).join(', ')}</td>
                    <td>{formatRupiah(p.total)}</td>
                    <td>{formatRupiah(p.paid_amount)}</td>
                    <td>{p.status === 'received' ? 'Diterima' : p.status === 'draft' ? 'Draft' : 'Batal'}</td>
                    <td>{writable && p.status === 'draft' && <button className="btn ghost" onClick={() => void receive(p.id)}>Terima barang</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

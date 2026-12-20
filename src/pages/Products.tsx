import { useMemo, useRef, useState } from 'react';
import type { Product } from '../lib/types';
import { downloadText, errorMessage, formatNumber, formatRupiah, parseCsv, parseMoneyInput, toCsv } from '../lib/utils';
import { Card, Empty, Field, canWriteCatalog, type PageProps } from '../components/ui';

interface UnitDraft { name: string; conversion_factor: number; sale_price: number; barcode: string }

export default function Products({ db, tenant, outlet, role, data, reload, notify }: PageProps) {
  const writable = canWriteCatalog(role);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [baseUnit, setBaseUnit] = useState('pcs');
  const [costPrice, setCostPrice] = useState(0);
  const [minStock, setMinStock] = useState(0);
  const [initialStock, setInitialStock] = useState(0);
  const [units, setUnits] = useState<UnitDraft[]>([{ name: 'pcs', conversion_factor: 1, sale_price: 0, barcode: '' }]);
  const [adjustProduct, setAdjustProduct] = useState('');
  const [adjustDelta, setAdjustDelta] = useState(0);
  const [adjustNote, setAdjustNote] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const stockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of data.stock) if (row.outlet_id === outlet.id) map.set(row.product_id, Number(row.quantity));
    return map;
  }, [data.stock, outlet.id]);

  const filtered = data.products.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()) || (p.sku ?? '').includes(query));
  const lowStock = data.products.filter((p) => p.track_stock && (stockByProduct.get(p.id) ?? 0) <= Number(p.min_stock));

  function startEdit(product: Product) {
    setEditing(product);
    setName(product.name); setSku(product.sku ?? ''); setCategoryId(product.category_id ?? '');
    setBaseUnit(product.base_unit_name); setCostPrice(product.cost_price); setMinStock(Number(product.min_stock));
    setInitialStock(0);
    const productUnits = data.units.filter((u) => u.product_id === product.id);
    setUnits(productUnits.length ? productUnits.map((u) => ({
      name: u.name, conversion_factor: Number(u.conversion_factor), sale_price: u.sale_price,
      barcode: data.barcodes.find((b) => b.product_unit_id === u.id)?.code ?? '',
    })) : [{ name: product.base_unit_name, conversion_factor: 1, sale_price: 0, barcode: '' }]);
  }

  function resetForm() {
    setEditing(null); setName(''); setSku(''); setCategoryId(''); setBaseUnit('pcs');
    setCostPrice(0); setMinStock(0); setInitialStock(0);
    setUnits([{ name: 'pcs', conversion_factor: 1, sale_price: 0, barcode: '' }]);
  }

  async function saveProduct() {
    if (!name.trim()) { notify('Nama produk wajib diisi.', 'error'); return; }
    if (units.some((u) => !u.name.trim() || u.conversion_factor <= 0)) { notify('Satuan dan faktor konversi harus valid.', 'error'); return; }
    setBusy(true);
    try {
      let productId = editing?.id;
      const payload = {
        tenant_id: tenant.id, name: name.trim(), sku: sku.trim() || null,
        category_id: categoryId || null, base_unit_name: baseUnit.trim() || 'pcs',
        cost_price: costPrice, min_stock: minStock, track_stock: true, is_active: true,
      };
      if (editing) {
        const { error } = await db.from('products').update(payload).eq('id', editing.id);
        if (error) throw error;
      } else {
        const { data: created, error } = await db.from('products').insert(payload).select('id').single();
        if (error) throw error;
        productId = created.id as string;
      }
      if (!productId) throw new Error('Produk gagal disimpan');

      // Satuan diganti seluruhnya agar sederhana dan konsisten.
      await db.from('barcodes').delete().eq('product_id', productId);
      await db.from('product_units').delete().eq('product_id', productId);
      const { data: createdUnits, error: unitError } = await db.from('product_units').insert(
        units.map((u, index) => ({
          tenant_id: tenant.id, product_id: productId, name: u.name.trim(),
          conversion_factor: u.conversion_factor, sale_price: u.sale_price, is_default: index === 0,
        })),
      ).select('id,name');
      if (unitError) throw unitError;
      const barcodeRows = units
        .map((u) => ({ unit: u, created: (createdUnits ?? []).find((c: { name: string }) => c.name === u.name.trim()) }))
        .filter((row) => row.unit.barcode.trim() && row.created)
        .map((row) => ({
          tenant_id: tenant.id, product_id: productId,
          product_unit_id: (row.created as { id: string }).id, code: row.unit.barcode.trim(),
        }));
      if (barcodeRows.length) {
        const { error } = await db.from('barcodes').insert(barcodeRows);
        if (error) throw error;
      }
      if (!editing && initialStock !== 0) {
        const { error } = await db.rpc('adjust_stock', {
          p_tenant_id: tenant.id, p_outlet_id: outlet.id, p_product_id: productId,
          p_delta: initialStock, p_movement_type: 'opname', p_note: 'Stok awal produk',
        });
        if (error) throw error;
      }
      notify(editing ? 'Produk diperbarui.' : 'Produk ditambahkan.');
      resetForm();
      await reload();
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally { setBusy(false); }
  }

  async function addCategory() {
    if (!newCategory.trim()) return;
    const { error } = await db.from('categories').insert({ tenant_id: tenant.id, name: newCategory.trim() });
    if (error) notify(error.message, 'error');
    else { setNewCategory(''); notify('Kategori ditambahkan.'); await reload(); }
  }

  async function deactivate(product: Product) {
    const { error } = await db.from('products').update({ is_active: false }).eq('id', product.id);
    if (error) notify(error.message, 'error');
    else { notify('Produk dinonaktifkan.'); await reload(); }
  }

  async function adjust() {
    if (!adjustProduct || adjustDelta === 0) { notify('Pilih produk dan isi selisih stok (boleh negatif).', 'error'); return; }
    const { error } = await db.rpc('adjust_stock', {
      p_tenant_id: tenant.id, p_outlet_id: outlet.id, p_product_id: adjustProduct,
      p_delta: adjustDelta, p_movement_type: 'opname', p_note: adjustNote || 'Stok opname',
    });
    if (error) notify(error.message, 'error');
    else { notify('Stok disesuaikan dan tercatat sebagai movement.'); setAdjustDelta(0); setAdjustNote(''); await reload(); }
  }

  async function importCsv(file: File) {
    setBusy(true);
    try {
      const rows = parseCsv(await file.text());
      let created = 0;
      for (const row of rows) {
        if (!row.name) continue;
        let catId: string | null = null;
        if (row.category) {
          const existing = data.categories.find((c) => c.name.toLowerCase() === row.category.toLowerCase());
          if (existing) catId = existing.id;
          else {
            const { data: cat } = await db.from('categories').insert({ tenant_id: tenant.id, name: row.category }).select('id').single();
            catId = (cat?.id as string) ?? null;
          }
        }
        const { data: product, error } = await db.from('products').insert({
          tenant_id: tenant.id, name: row.name, sku: row.sku || null, category_id: catId,
          base_unit_name: row.base_unit || 'pcs', cost_price: parseMoneyInput(row.cost_price ?? ''),
          min_stock: Number(row.min_stock ?? 0) || 0,
        }).select('id').single();
        if (error || !product) continue;
        const { data: unit } = await db.from('product_units').insert({
          tenant_id: tenant.id, product_id: product.id, name: row.base_unit || 'pcs',
          conversion_factor: 1, sale_price: parseMoneyInput(row.sale_price ?? ''), is_default: true,
        }).select('id').single();
        if (row.barcode && unit) {
          await db.from('barcodes').insert({ tenant_id: tenant.id, product_id: product.id, product_unit_id: unit.id, code: row.barcode });
        }
        const stock = Number(row.stock ?? 0);
        if (stock) {
          await db.rpc('adjust_stock', {
            p_tenant_id: tenant.id, p_outlet_id: outlet.id, p_product_id: product.id,
            p_delta: stock, p_movement_type: 'opname', p_note: 'Impor CSV',
          });
        }
        created += 1;
      }
      notify(`Impor selesai: ${created} produk dibuat dari ${rows.length} baris.`);
      await reload();
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally { setBusy(false); }
  }

  function exportCsv() {
    const csv = toCsv(
      ['name', 'category', 'sku', 'base_unit', 'cost_price', 'sale_price', 'barcode', 'stock', 'min_stock'],
      data.products.map((p) => {
        const unit = data.units.find((u) => u.product_id === p.id && u.is_default) ?? data.units.find((u) => u.product_id === p.id);
        return [p.name, data.categories.find((c) => c.id === p.category_id)?.name ?? '', p.sku ?? '',
          p.base_unit_name, p.cost_price, unit?.sale_price ?? 0,
          data.barcodes.find((b) => b.product_id === p.id)?.code ?? '',
          stockByProduct.get(p.id) ?? 0, Number(p.min_stock)];
      }),
    );
    downloadText('produk-longasir.csv', csv);
  }

  return (
    <div className="stack">
      <div className="grid-2">
        <Card title={editing ? 'Ubah produk' : 'Tambah produk'}>
          {!writable && <p className="hint">Role kamu hanya bisa melihat katalog. Penulisan katalog untuk Owner, Manager, dan Gudang.</p>}
          <div className="form-grid">
            <Field label="Nama produk"><input className="input" value={name} onChange={(e) => setName(e.target.value)} disabled={!writable} /></Field>
            <Field label="SKU (opsional)"><input className="input" value={sku} onChange={(e) => setSku(e.target.value)} disabled={!writable} /></Field>
            <Field label="Kategori">
              <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} disabled={!writable}>
                <option value="">Tanpa kategori</option>
                {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Satuan dasar"><input className="input" value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} disabled={!writable} /></Field>
            <Field label="Harga beli per satuan dasar"><input className="input" inputMode="numeric" value={costPrice || ''} onChange={(e) => setCostPrice(parseMoneyInput(e.target.value))} disabled={!writable} /></Field>
            <Field label="Stok minimum"><input className="input" inputMode="decimal" value={minStock || ''} onChange={(e) => setMinStock(Number(e.target.value) || 0)} disabled={!writable} /></Field>
            {!editing && <Field label="Stok awal (satuan dasar)"><input className="input" inputMode="decimal" value={initialStock || ''} onChange={(e) => setInitialStock(Number(e.target.value) || 0)} disabled={!writable} /></Field>}
          </div>
          <h3>Satuan & harga jual</h3>
          <p className="hint">Contoh bertingkat: pcs faktor 1, pack faktor 12, dus faktor 144. Stok selalu disimpan dalam satuan dasar.</p>
          {units.map((unit, index) => (
            <div key={index} className="unit-row">
              <input className="input" placeholder="Satuan" value={unit.name} disabled={!writable}
                onChange={(e) => setUnits(units.map((u, i) => (i === index ? { ...u, name: e.target.value } : u)))} />
              <input className="input" placeholder="Faktor" inputMode="decimal" value={unit.conversion_factor || ''} disabled={!writable}
                onChange={(e) => setUnits(units.map((u, i) => (i === index ? { ...u, conversion_factor: Number(e.target.value) || 0 } : u)))} />
              <input className="input" placeholder="Harga jual" inputMode="numeric" value={unit.sale_price || ''} disabled={!writable}
                onChange={(e) => setUnits(units.map((u, i) => (i === index ? { ...u, sale_price: parseMoneyInput(e.target.value) } : u)))} />
              <input className="input" placeholder="Barcode" value={unit.barcode} disabled={!writable}
                onChange={(e) => setUnits(units.map((u, i) => (i === index ? { ...u, barcode: e.target.value } : u)))} />
              {writable && units.length > 1 && <button className="btn ghost" onClick={() => setUnits(units.filter((_, i) => i !== index))}>Hapus</button>}
            </div>
          ))}
          {writable && (
            <div className="row wrap">
              <button className="btn ghost" onClick={() => setUnits([...units, { name: '', conversion_factor: 1, sale_price: 0, barcode: '' }])}>+ Satuan</button>
              <button className="btn primary" disabled={busy} onClick={() => void saveProduct()}>{busy ? 'Menyimpan…' : 'Simpan produk'}</button>
              {editing && <button className="btn" onClick={resetForm}>Batal ubah</button>}
            </div>
          )}
          {writable && (
            <div className="row wrap">
              <input className="input grow" placeholder="Kategori baru" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
              <button className="btn" onClick={() => void addCategory()}>Tambah kategori</button>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card title="Impor / ekspor CSV">
            <p className="hint">Kolom impor: name, category, sku, base_unit, cost_price, sale_price, barcode, stock, min_stock. Satu baris menjadi satu produk dengan satuan dasar.</p>
            <div className="row wrap">
              <input ref={fileRef} type="file" accept=".csv,text/csv" hidden disabled={!writable}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ''; }} />
              <button className="btn" disabled={!writable || busy} onClick={() => fileRef.current?.click()}>Impor CSV</button>
              <button className="btn" onClick={exportCsv}>Ekspor CSV</button>
              <button className="btn ghost" onClick={() => downloadText('template-produk-longasir.csv', 'name,category,sku,base_unit,cost_price,sale_price,barcode,stock,min_stock\nContoh Produk,Sembako,,pcs,2500,3500,,100,10')}>
                Unduh template
              </button>
            </div>
          </Card>

          <Card title="Penyesuaian / stok opname">
            <div className="form-grid">
              <Field label="Produk">
                <select className="input" value={adjustProduct} onChange={(e) => setAdjustProduct(e.target.value)} disabled={!writable}>
                  <option value="">Pilih produk</option>
                  {data.products.map((p) => <option key={p.id} value={p.id}>{p.name} (stok {formatNumber(stockByProduct.get(p.id) ?? 0)})</option>)}
                </select>
              </Field>
              <Field label="Selisih satuan dasar (+/-)">
                <input className="input" inputMode="decimal" value={adjustDelta || ''} onChange={(e) => setAdjustDelta(Number(e.target.value) || 0)} disabled={!writable} />
              </Field>
              <Field label="Catatan"><input className="input" value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} disabled={!writable} /></Field>
            </div>
            {writable && <button className="btn primary" onClick={() => void adjust()}>Catat penyesuaian</button>}
          </Card>

          <Card title={`Stok menipis (${lowStock.length})`}>
            {lowStock.length === 0 ? <Empty text="Tidak ada stok di bawah minimum." /> : (
              <ul className="list">
                {lowStock.map((p) => <li key={p.id}><span>{p.name}</span><strong>{formatNumber(stockByProduct.get(p.id) ?? 0)} {p.base_unit_name}</strong></li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Card title={`Produk (${filtered.length})`} action={<input className="input small" placeholder="Cari produk…" value={query} onChange={(e) => setQuery(e.target.value)} />}>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Produk</th><th>Kategori</th><th>Satuan & harga</th><th>Harga beli</th><th>Stok</th><th></th></tr></thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong>{p.sku && <div className="hint">{p.sku}</div>}</td>
                  <td>{data.categories.find((c) => c.id === p.category_id)?.name ?? '—'}</td>
                  <td>{data.units.filter((u) => u.product_id === p.id).map((u) => `${u.name} ${formatRupiah(u.sale_price)}`).join(' · ') || '—'}</td>
                  <td>{formatRupiah(p.cost_price)}</td>
                  <td>{formatNumber(stockByProduct.get(p.id) ?? 0)} {p.base_unit_name}</td>
                  <td>
                    {writable && (
                      <div className="row">
                        <button className="btn ghost" onClick={() => startEdit(p)}>Ubah</button>
                        <button className="btn ghost danger" onClick={() => void deactivate(p)}>Nonaktifkan</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && <Empty text="Belum ada produk." />}
      </Card>
    </div>
  );
}

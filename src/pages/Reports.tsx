import { useMemo, useState } from 'react';
import { downloadText, formatNumber, formatRupiah, isSameDay, toCsv } from '../lib/utils';
import { Card, Empty, type PageProps } from '../components/ui';

export default function Reports({ outlet, data }: PageProps) {
  const [days, setDays] = useState(7);
  const since = useMemo(() => Date.now() - days * 24 * 60 * 60 * 1000, [days]);
  const sales = data.sales.filter((s) => s.outlet_id === outlet.id && s.status === 'completed' && new Date(s.created_at).getTime() >= since);
  const todaySales = data.sales.filter((s) => s.outlet_id === outlet.id && s.status === 'completed' && isSameDay(s.created_at));
  const revenue = sales.reduce((sum, s) => sum + s.total, 0);
  const grossProfit = sales.reduce((sum, s) => sum + (s.total - s.cost_total), 0);
  const todayRevenue = todaySales.reduce((sum, s) => sum + s.total, 0);

  const bestSellers = useMemo(() => {
    const saleIds = new Set(sales.map((s) => s.id));
    const map = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
    for (const item of data.saleItems) {
      if (!saleIds.has(item.sale_id)) continue;
      const key = item.product_id ?? item.product_name;
      const current = map.get(key) ?? { name: item.product_name, qty: 0, revenue: 0, profit: 0 };
      current.qty += Number(item.quantity) * Number(item.conversion_factor);
      current.revenue += item.line_total;
      current.profit += item.line_total - Math.round(item.unit_cost * Number(item.quantity));
      map.set(key, current);
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  }, [data.saleItems, sales]);

  const stockByProduct = new Map(data.stock.filter((s) => s.outlet_id === outlet.id).map((s) => [s.product_id, Number(s.quantity)]));
  const lowStock = data.products.filter((p) => p.track_stock && (stockByProduct.get(p.id) ?? 0) <= Number(p.min_stock));
  const creditBalances = new Map<string, number>();
  for (const entry of data.customerLedger) creditBalances.set(entry.customer_id, (creditBalances.get(entry.customer_id) ?? 0) + entry.amount);
  const unpaidCredit = data.customers
    .map((c) => ({ customer: c, balance: creditBalances.get(c.id) ?? 0 }))
    .filter((row) => row.balance > 0)
    .sort((a, b) => b.balance - a.balance);

  function exportSales() {
    downloadText(`penjualan-${days}-hari.csv`, toCsv(
      ['waktu', 'total', 'diskon', 'biaya', 'laba_kotor', 'status_bayar', 'pelanggan'],
      sales.map((s) => [s.created_at, s.total, s.discount, s.cost_total, s.total - s.cost_total,
        s.payment_status, data.customers.find((c) => c.id === s.customer_id)?.name ?? '']),
    ));
  }

  return (
    <div className="stack">
      <div className="row wrap">
        <strong>Periode laporan:</strong>
        {[1, 7, 30, 90].map((d) => (
          <button key={d} className={days === d ? 'btn primary' : 'btn'} onClick={() => setDays(d)}>
            {d === 1 ? 'Hari ini' : `${d} hari`}
          </button>
        ))}
        <button className="btn" onClick={exportSales}>Ekspor CSV penjualan</button>
      </div>

      <div className="stat-grid">
        <div className="stat"><span>Penjualan hari ini</span><strong>{formatRupiah(todayRevenue)}</strong><small>{todaySales.length} transaksi</small></div>
        <div className="stat"><span>Omzet periode</span><strong>{formatRupiah(revenue)}</strong><small>{sales.length} transaksi</small></div>
        <div className="stat"><span>Laba kotor periode</span><strong>{formatRupiah(grossProfit)}</strong><small>sebelum biaya operasional</small></div>
        <div className="stat"><span>Kasbon belum lunas</span><strong>{formatRupiah(unpaidCredit.reduce((s, r) => s + r.balance, 0))}</strong><small>{unpaidCredit.length} pelanggan</small></div>
      </div>

      <div className="grid-2">
        <Card title="Produk terlaris">
          {bestSellers.length === 0 ? <Empty text="Belum ada penjualan pada periode ini." /> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Produk</th><th>Terjual (satuan dasar)</th><th>Omzet</th><th>Laba kotor</th></tr></thead>
              <tbody>{bestSellers.map((row) => (
                <tr key={row.name}><td>{row.name}</td><td>{formatNumber(row.qty)}</td><td>{formatRupiah(row.revenue)}</td><td>{formatRupiah(row.profit)}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Card>
        <div className="stack">
          <Card title={`Stok menipis (${lowStock.length})`}>
            {lowStock.length === 0 ? <Empty text="Stok aman." /> : (
              <ul className="list">{lowStock.map((p) => (
                <li key={p.id}><span>{p.name}</span><strong>{formatNumber(stockByProduct.get(p.id) ?? 0)} {p.base_unit_name}</strong></li>
              ))}</ul>
            )}
          </Card>
          <Card title="Kasbon belum lunas">
            {unpaidCredit.length === 0 ? <Empty text="Tidak ada kasbon tertunggak." /> : (
              <ul className="list">{unpaidCredit.map((row) => (
                <li key={row.customer.id}><span>{row.customer.name}</span><strong className="amber-text">{formatRupiah(row.balance)}</strong></li>
              ))}</ul>
            )}
          </Card>
        </div>
      </div>

      <Card title="Transaksi terakhir">
        {sales.length === 0 ? <Empty text="Belum ada transaksi." /> : (
          <div className="table-wrap"><table>
            <thead><tr><th>Waktu</th><th>Total</th><th>Diskon</th><th>Laba kotor</th><th>Status bayar</th></tr></thead>
            <tbody>{sales.slice(0, 30).map((s) => (
              <tr key={s.id}>
                <td>{new Date(s.created_at).toLocaleString('id-ID')}</td>
                <td>{formatRupiah(s.total)}</td><td>{formatRupiah(s.discount)}</td>
                <td>{formatRupiah(s.total - s.cost_total)}</td>
                <td>{s.payment_status === 'paid' ? 'Lunas' : s.payment_status === 'credit' ? 'Kasbon' : 'Sebagian'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </Card>
    </div>
  );
}

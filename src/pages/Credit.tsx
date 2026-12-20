import { useMemo, useState } from 'react';
import { errorMessage, formatRupiah, parseMoneyInput } from '../lib/utils';
import { Card, Empty, Field, type PageProps } from '../components/ui';

export default function Credit({ db, tenant, data, reload, notify }: PageProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [selected, setSelected] = useState('');
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState('cash');
  const [busy, setBusy] = useState(false);

  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of data.customerLedger) map.set(entry.customer_id, (map.get(entry.customer_id) ?? 0) + entry.amount);
    return map;
  }, [data.customerLedger]);

  const totalCredit = [...balances.values()].reduce((sum, v) => sum + Math.max(0, v), 0);
  const history = data.customerLedger.filter((e) => !selected || e.customer_id === selected).slice(0, 50);

  async function addCustomer() {
    if (!name.trim()) { notify('Nama pelanggan wajib diisi.', 'error'); return; }
    const { error } = await db.from('customers').insert({ tenant_id: tenant.id, name: name.trim(), phone: phone.trim() || null });
    if (error) notify(error.message, 'error');
    else { setName(''); setPhone(''); notify('Pelanggan ditambahkan.'); await reload(); }
  }

  async function pay() {
    if (!selected || amount <= 0) { notify('Pilih pelanggan dan isi nominal pembayaran.', 'error'); return; }
    setBusy(true);
    const { data: result, error } = await db.rpc('pay_customer_credit', {
      p_tenant_id: tenant.id, p_customer_id: selected, p_amount: amount, p_method: method, p_note: 'Pembayaran kasbon',
    });
    setBusy(false);
    if (error) notify(errorMessage(error), 'error');
    else {
      const balance = (result as { balance_after: number }).balance_after;
      notify(`Pembayaran tercatat. Sisa kasbon ${formatRupiah(balance)}.`);
      setAmount(0);
      await reload();
    }
  }

  return (
    <div className="stack">
      <div className="grid-2">
        <Card title="Pelanggan & saldo kasbon">
          <p className="hint">Total kasbon belum lunas: <strong>{formatRupiah(totalCredit)}</strong></p>
          {data.customers.length === 0 ? <Empty text="Belum ada pelanggan. Tambahkan pelanggan pertama di samping." /> : (
            <ul className="list">
              {data.customers.map((c) => (
                <li key={c.id}>
                  <button className="linklike" onClick={() => setSelected(c.id)}>
                    <strong>{c.name}</strong>{c.phone && <span className="hint"> · {c.phone}</span>}
                  </button>
                  <strong className={(balances.get(c.id) ?? 0) > 0 ? 'amber-text' : ''}>{formatRupiah(balances.get(c.id) ?? 0)}</strong>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="stack">
          <Card title="Tambah pelanggan">
            <div className="form-grid">
              <Field label="Nama"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="WhatsApp"><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="08…" /></Field>
            </div>
            <button className="btn primary" onClick={() => void addCustomer()}>Tambah pelanggan</button>
          </Card>

          <Card title="Catat pembayaran kasbon">
            <div className="form-grid">
              <Field label="Pelanggan">
                <select className="input" value={selected} onChange={(e) => setSelected(e.target.value)}>
                  <option value="">Pilih pelanggan</option>
                  {data.customers.map((c) => <option key={c.id} value={c.id}>{c.name} — sisa {formatRupiah(balances.get(c.id) ?? 0)}</option>)}
                </select>
              </Field>
              <Field label="Nominal"><input className="input" inputMode="numeric" value={amount || ''} onChange={(e) => setAmount(parseMoneyInput(e.target.value))} /></Field>
              <Field label="Metode">
                <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="cash">Tunai</option>
                  <option value="transfer">Transfer</option>
                  <option value="qris_static">QRIS</option>
                  <option value="other">Lainnya</option>
                </select>
              </Field>
            </div>
            <button className="btn primary" disabled={busy} onClick={() => void pay()}>Catat pembayaran</button>
          </Card>
        </div>
      </div>

      <Card title={selected ? 'Riwayat pelanggan terpilih' : 'Riwayat kasbon terakhir'}>
        {history.length === 0 ? <Empty text="Belum ada riwayat kasbon." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Waktu</th><th>Pelanggan</th><th>Jenis</th><th>Nominal</th><th>Catatan</th></tr></thead>
              <tbody>
                {history.map((e) => (
                  <tr key={e.id}>
                    <td>{new Date(e.created_at).toLocaleString('id-ID')}</td>
                    <td>{data.customers.find((c) => c.id === e.customer_id)?.name ?? '—'}</td>
                    <td>{e.entry_type === 'charge' ? 'Kasbon baru' : e.entry_type === 'payment' ? 'Pembayaran' : 'Penyesuaian'}</td>
                    <td className={e.amount > 0 ? 'amber-text' : 'green-text'}>{formatRupiah(e.amount)}</td>
                    <td>{e.note ?? '—'}</td>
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

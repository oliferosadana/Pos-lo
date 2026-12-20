import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseConfigured } from './lib/supabase';
import { loadCachedCatalog, loadTenantData, syncQueue } from './lib/api';
import { listQueue } from './lib/offline';
import { errorMessage, formatRupiah, isSameDay } from './lib/utils';
import type { Membership, Role, Tenant, TenantData } from './lib/types';
import { Card, Empty, Field, Logo, roleLabel, type PageProps } from './components/ui';
import Cashier from './pages/Cashier';
import Products from './pages/Products';
import Credit from './pages/Credit';
import Purchasing from './pages/Purchasing';
import Reports from './pages/Reports';
import { Billing, PlatformAdmin } from './pages/Billing';

type Page = 'beranda' | 'kasir' | 'produk' | 'kasbon' | 'kulakan' | 'laporan' | 'paket' | 'pengaturan' | 'platform';

const NAV: { id: Page; label: string; icon: string }[] = [
  { id: 'beranda', label: 'Beranda', icon: '⌂' },
  { id: 'kasir', label: 'Kasir', icon: '▣' },
  { id: 'produk', label: 'Produk & Stok', icon: '▦' },
  { id: 'kasbon', label: 'Kasbon', icon: '✎' },
  { id: 'kulakan', label: 'Kulakan', icon: '⇥' },
  { id: 'laporan', label: 'Laporan', icon: '▥' },
  { id: 'paket', label: 'Plugin & Paket', icon: '✦' },
  { id: 'pengaturan', label: 'Pengaturan', icon: '⚙' },
];

function SetupScreen() {
  return (
    <main className="auth-wrap">
      <div className="auth-card">
        <Logo size={72} />
        <h1>LONgasir</h1>
        <p className="tagline">Ngasir lebih rapi, usaha lebih berdaya.</p>
        <h2>Supabase belum terhubung</h2>
        <p>Aplikasi ini tidak menampilkan data contoh. Hubungkan Supabase khusus POS terlebih dahulu:</p>
        <ol className="steps">
          <li>Buat project Supabase terpisah khusus LONgasir (misalnya di Dokploy).</li>
          <li>Jalankan migrasi di folder <code>supabase/migrations/</code> secara berurutan.</li>
          <li>Isi <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code> (lihat <code>.env.example</code>), lalu build ulang.</li>
        </ol>
        <p className="hint">Jangan pernah menaruh service_role key di frontend. Keamanan data dijaga Row Level Security.</p>
      </div>
    </main>
  );
}

function AuthScreen({ notify }: { notify: PageProps['notify'] }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!supabase) return;
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (!data.session) notify('Akun dibuat. Cek email untuk konfirmasi, lalu masuk.');
      }
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally { setBusy(false); }
  }

  return (
    <main className="auth-wrap">
      <div className="auth-card">
        <Logo size={72} />
        <h1>LONgasir</h1>
        <p className="tagline">Point of Sale by LOCOLECTIVE<br />Ngasir lebih rapi, usaha lebih berdaya.</p>
        <div className="row">
          <button className={mode === 'login' ? 'btn primary grow' : 'btn grow'} onClick={() => setMode('login')}>Masuk</button>
          <button className={mode === 'register' ? 'btn primary grow' : 'btn grow'} onClick={() => setMode('register')}>Daftar usaha</button>
        </div>
        <Field label="Email"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void submit(); }} /></Field>
        <button className="btn primary big" disabled={busy} onClick={() => void submit()}>
          {busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Buat akun'}
        </button>
      </div>
    </main>
  );
}

function Onboarding({ notify, done }: { notify: PageProps['notify']; done: () => Promise<void> }) {
  const [displayName, setDisplayName] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [outletName, setOutletName] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.rpc('create_tenant_onboarding', {
      p_tenant_name: tenantName.trim(), p_outlet_name: outletName.trim(), p_display_name: displayName.trim() || null,
    });
    setBusy(false);
    if (error) notify(error.message, 'error');
    else { notify('Usaha berhasil dibuat. Selamat ngasir!'); await done(); }
  }

  return (
    <main className="auth-wrap">
      <div className="auth-card">
        <Logo size={64} />
        <h1>Buat usaha kamu</h1>
        <p className="hint">Kamu menjadi Owner usaha ini. Pemilik sistem LONgasir terpisah dan tidak membuka data transaksimu.</p>
        <Field label="Nama kamu"><input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></Field>
        <Field label="Nama usaha / warung"><input className="input" value={tenantName} onChange={(e) => setTenantName(e.target.value)} placeholder="Warung Berkah" /></Field>
        <Field label="Nama outlet pertama"><input className="input" value={outletName} onChange={(e) => setOutletName(e.target.value)} placeholder="Outlet Utama" /></Field>
        <button className="btn primary big" disabled={busy} onClick={() => void submit()}>Buat usaha & mulai</button>
      </div>
    </main>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [tenantId, setTenantId] = useState('');
  const [outletId, setOutletId] = useState('');
  const [data, setData] = useState<TenantData | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [page, setPage] = useState<Page>('beranda');
  const [loading, setLoading] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [queueCount, setQueueCount] = useState(0);
  const [toast, setToast] = useState<{ message: string; kind: 'ok' | 'error' } | null>(null);
  const toastTimer = useRef(0);

  const notify = useCallback((message: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ message, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 6000);
  }, []);

  const refreshQueue = useCallback(async () => {
    try { setQueueCount((await listQueue()).length); } catch { setQueueCount(0); }
  }, []);

  const loadMemberships = useCallback(async () => {
    if (!supabase) return;
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    const [memberRows, adminRows] = await Promise.all([
      supabase.from('memberships').select('*').eq('user_id', userData.user.id).eq('is_active', true),
      supabase.from('platform_admins').select('user_id').eq('user_id', userData.user.id),
    ]);
    const members = (memberRows.data ?? []) as Membership[];
    setMemberships(members);
    setIsPlatformAdmin((adminRows.data ?? []).length > 0);
    if (members.length) {
      const { data: tenantRows } = await supabase.from('tenants').select('*').in('id', members.map((m) => m.tenant_id));
      const list = (tenantRows ?? []) as Tenant[];
      setTenants(list);
      setTenantId((current) => current && list.some((t) => t.id === current) ? current : list[0]?.id ?? '');
    } else {
      setTenants([]); setTenantId('');
    }
  }, []);

  const reload = useCallback(async () => {
    if (!supabase || !tenantId) return;
    setLoading(true);
    try {
      const loaded = await loadTenantData(supabase, tenantId);
      setData(loaded);
      setOutletId((current) => current && loaded.outlets.some((o) => o.id === current) ? current : loaded.outlets[0]?.id ?? '');
    } catch (error) {
      const cached = await loadCachedCatalog(tenantId).catch(() => null);
      if (cached && cached.products) {
        setData((current) => current ?? {
          outlets: cached.outlets ?? [], categories: cached.categories ?? [], products: cached.products ?? [],
          units: cached.units ?? [], barcodes: cached.barcodes ?? [], stock: cached.stock ?? [],
          customers: cached.customers ?? [], customerLedger: [], suppliers: [], purchases: [], purchaseItems: [],
          supplierLedger: [], shifts: [], sales: [], saleItems: [], payments: [], plans: [], plugins: [],
          subscription: null, tenantPlugins: [], memberships: [], profiles: [],
        });
        setOutletId((current) => current || cached.outlets?.[0]?.id || '');
        notify('Offline: memakai katalog terakhir yang tersimpan di perangkat.', 'error');
      } else {
        notify(errorMessage(error), 'error');
      }
    } finally { setLoading(false); }
  }, [tenantId, notify]);

  const runSync = useCallback(async (manual = false) => {
    if (!supabase || !navigator.onLine) return;
    const result = await syncQueue(supabase).catch(() => ({ synced: 0, failed: 0 }));
    await refreshQueue();
    if (result.synced > 0) {
      notify(`${result.synced} transaksi offline berhasil tersinkron.`);
      await reload();
    } else if (manual && result.failed > 0) {
      notify(`${result.failed} transaksi belum bisa tersinkron. Periksa koneksi lalu coba lagi.`, 'error');
    } else if (manual) {
      notify('Antrean offline kosong.');
    }
  }, [notify, refreshQueue, reload]);

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return; }
    void supabase.auth.getSession().then(({ data: sessionData }) => {
      setSession(sessionData.session);
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session) void loadMemberships(); }, [session, loadMemberships]);
  useEffect(() => { if (tenantId) void reload(); }, [tenantId, reload]);
  useEffect(() => { void refreshQueue(); }, [refreshQueue]);
  useEffect(() => {
    const onOnline = () => { setOnline(true); void runSync(); };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, [runSync]);
  useEffect(() => { if (session && online) void runSync(); }, [session, online, runSync]);

  const tenant = tenants.find((t) => t.id === tenantId);
  const membership = memberships.find((m) => m.tenant_id === tenantId);
  const role: Role = membership?.role ?? 'cashier';
  const outlet = data?.outlets.find((o) => o.id === outletId) ?? data?.outlets[0];

  const pageProps: PageProps | null = useMemo(() => {
    if (!supabase || !tenant || !outlet || !data) return null;
    return { db: supabase, tenant, outlet, role, data, reload, notify, queueCount, refreshQueue };
  }, [tenant, outlet, role, data, reload, notify, queueCount, refreshQueue]);

  if (!supabaseConfigured || !supabase) return <SetupScreen />;
  if (!authReady) return <main className="auth-wrap"><p>Memuat LONgasir…</p></main>;
  if (!session) return <>{toast && <div className={`toast ${toast.kind}`}>{toast.message}</div>}<AuthScreen notify={notify} /></>;
  if (memberships.length === 0 && !isPlatformAdmin) {
    return <>{toast && <div className={`toast ${toast.kind}`}>{toast.message}</div>}<Onboarding notify={notify} done={loadMemberships} /></>;
  }

  const db = supabase;
  const todaySales = data && outlet
    ? data.sales.filter((s) => s.outlet_id === outlet.id && s.status === 'completed' && isSameDay(s.created_at))
    : [];
  const stockMap = new Map((data?.stock ?? []).filter((s) => s.outlet_id === outlet?.id).map((s) => [s.product_id, Number(s.quantity)]));
  const lowStockCount = (data?.products ?? []).filter((p) => p.track_stock && (stockMap.get(p.id) ?? 0) <= Number(p.min_stock)).length;
  const creditTotal = (() => {
    const balances = new Map<string, number>();
    for (const e of data?.customerLedger ?? []) balances.set(e.customer_id, (balances.get(e.customer_id) ?? 0) + e.amount);
    return [...balances.values()].reduce((sum, v) => sum + Math.max(0, v), 0);
  })();

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <Logo size={44} />
          <div>
            <strong>LONgasir</strong>
            <small>Point of Sale · by LOCOLECTIVE</small>
          </div>
        </div>
        <nav>
          {NAV.map((item) => (
            <button key={item.id} className={page === item.id ? 'nav-item active' : 'nav-item'} onClick={() => setPage(item.id)}>
              <span aria-hidden>{item.icon}</span>{item.label}
            </button>
          ))}
          {isPlatformAdmin && (
            <button className={page === 'platform' ? 'nav-item active' : 'nav-item'} onClick={() => setPage('platform')}>
              <span aria-hidden>⬢</span>Pemilik Sistem
            </button>
          )}
        </nav>
        <div className="sidebar-foot">
          <span className={online ? 'badge green' : 'badge amber'}>{online ? 'Online' : 'Offline'}</span>
          {queueCount > 0 && <button className="btn small" onClick={() => void runSync(true)}>Sinkronkan {queueCount} antrean</button>}
          <small>{session.user.email}</small>
          <button className="btn ghost" onClick={() => void db.auth.signOut()}>Keluar</button>
        </div>
      </aside>

      <main className="content">
        <header className="topbar">
          <div>
            <h1>{page === 'platform' ? 'Pemilik Sistem' : NAV.find((n) => n.id === page)?.label}</h1>
            <p className="hint">{tenant ? `${tenant.name} · ${roleLabel[role]}` : 'Platform LONgasir'} · Ngasir lebih rapi, usaha lebih berdaya.</p>
          </div>
          <div className="row wrap">
            {tenants.length > 1 && (
              <select className="input small" value={tenantId} onChange={(e) => setTenantId(e.target.value)} aria-label="Pilih usaha">
                {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            {data && data.outlets.length > 0 && (
              <select className="input small" value={outlet?.id ?? ''} onChange={(e) => setOutletId(e.target.value)} aria-label="Pilih outlet">
                {data.outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )}
            <span className={online ? 'badge green' : 'badge amber'}>{online ? 'Online' : 'Offline'}{queueCount > 0 ? ` · ${queueCount} antrean` : ''}</span>
          </div>
        </header>

        {loading && <p className="hint">Memuat data…</p>}

        {page === 'platform' && isPlatformAdmin && <PlatformAdmin db={db} notify={notify} />}

        {page !== 'platform' && !pageProps && (
          <Card title="Menyiapkan usaha">
            <Empty text={memberships.length === 0
              ? 'Akun ini adalah pemilik sistem tanpa usaha UMKM. Buka menu Pemilik Sistem untuk mengelola tenant.'
              : 'Memuat data usaha…'} />
          </Card>
        )}

        {pageProps && page === 'beranda' && (
          <div className="stack">
            <div className="stat-grid">
              <div className="stat"><span>Penjualan hari ini</span><strong>{formatRupiah(todaySales.reduce((s, x) => s + x.total, 0))}</strong><small>{todaySales.length} transaksi</small></div>
              <div className="stat"><span>Produk aktif</span><strong>{pageProps.data.products.length}</strong><small>{pageProps.data.categories.length} kategori</small></div>
              <div className="stat"><span>Stok menipis</span><strong>{lowStockCount}</strong><small>perlu kulakan</small></div>
              <div className="stat"><span>Kasbon belum lunas</span><strong>{formatRupiah(creditTotal)}</strong><small>{pageProps.data.customers.length} pelanggan</small></div>
            </div>
            <Card title="Mulai ngasir">
              <div className="row wrap">
                <button className="btn primary big" onClick={() => setPage('kasir')}>Buka kasir</button>
                <button className="btn big" onClick={() => setPage('produk')}>Kelola produk & stok</button>
                <button className="btn big" onClick={() => setPage('kulakan')}>Catat kulakan</button>
                {queueCount > 0 && <button className="btn big" onClick={() => void runSync(true)}>Sinkronkan {queueCount} transaksi offline</button>}
              </div>
              <p className="hint">Transaksi offline tersimpan di perangkat ini dan tersinkron otomatis saat online, tanpa menggandakan penjualan.</p>
            </Card>
          </div>
        )}
        {pageProps && page === 'kasir' && <Cashier {...pageProps} />}
        {pageProps && page === 'produk' && <Products {...pageProps} />}
        {pageProps && page === 'kasbon' && <Credit {...pageProps} />}
        {pageProps && page === 'kulakan' && <Purchasing {...pageProps} />}
        {pageProps && page === 'laporan' && <Reports {...pageProps} />}
        {pageProps && page === 'paket' && <Billing {...pageProps} />}
        {pageProps && page === 'pengaturan' && <Settings {...pageProps} />}
      </main>

      <nav className="bottom-nav" aria-label="Navigasi utama">
        {NAV.slice(0, 5).map((item) => (
          <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => setPage(item.id)}>
            <span aria-hidden>{item.icon}</span><small>{item.label.split(' ')[0]}</small>
          </button>
        ))}
        <button className={['laporan', 'paket', 'pengaturan', 'platform'].includes(page) ? 'active' : ''} onClick={() => setPage('pengaturan')}>
          <span aria-hidden>⚙</span><small>Lainnya</small>
        </button>
      </nav>
      <div className="mobile-more">
        {(['laporan', 'paket', 'pengaturan'] as Page[]).map((id) => (
          <button key={id} className={page === id ? 'btn small primary' : 'btn small'} onClick={() => setPage(id)}>
            {NAV.find((n) => n.id === id)?.label}
          </button>
        ))}
        {isPlatformAdmin && <button className={page === 'platform' ? 'btn small primary' : 'btn small'} onClick={() => setPage('platform')}>Pemilik Sistem</button>}
      </div>

      {toast && <div className={`toast ${toast.kind}`} role="status">{toast.message}</div>}
    </div>
  );
}

function Settings({ db, tenant, outlet, role, data, reload, notify }: PageProps) {
  const [name, setName] = useState(outlet.name);
  const [address, setAddress] = useState(outlet.address ?? '');
  const [phone, setPhone] = useState(outlet.phone ?? '');
  const [qrisText, setQrisText] = useState(outlet.qris_static_text ?? '');
  const [qrisUrl, setQrisUrl] = useState(outlet.qris_image_url ?? '');
  const canEdit = role === 'owner' || role === 'manager';

  useEffect(() => {
    setName(outlet.name); setAddress(outlet.address ?? ''); setPhone(outlet.phone ?? '');
    setQrisText(outlet.qris_static_text ?? ''); setQrisUrl(outlet.qris_image_url ?? '');
  }, [outlet]);

  async function save() {
    const { error } = await db.from('outlets').update({
      name: name.trim(), address: address.trim() || null, phone: phone.trim() || null,
      qris_static_text: qrisText.trim() || null, qris_image_url: qrisUrl.trim() || null,
    }).eq('id', outlet.id);
    if (error) notify(error.message, 'error');
    else { notify('Pengaturan outlet disimpan.'); await reload(); }
  }

  async function changeRole(membershipId: string, nextRole: Role) {
    const { error } = await db.from('memberships').update({ role: nextRole }).eq('id', membershipId);
    if (error) notify(error.message, 'error');
    else { notify('Role anggota diperbarui.'); await reload(); }
  }

  return (
    <div className="stack">
      <Card title={`Outlet: ${outlet.name}`}>
        <div className="form-grid">
          <Field label="Nama outlet"><input className="input" value={name} disabled={!canEdit} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Telepon/WhatsApp"><input className="input" value={phone} disabled={!canEdit} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="Alamat"><input className="input" value={address} disabled={!canEdit} onChange={(e) => setAddress(e.target.value)} /></Field>
          <Field label="Keterangan QRIS statis"><input className="input" value={qrisText} disabled={!canEdit} onChange={(e) => setQrisText(e.target.value)} placeholder="QRIS Warung Berkah" /></Field>
          <Field label="URL gambar QRIS statis"><input className="input" value={qrisUrl} disabled={!canEdit} onChange={(e) => setQrisUrl(e.target.value)} placeholder="https://…" /></Field>
        </div>
        {qrisUrl && <img className="qris-img" src={qrisUrl} alt="Pratinjau QRIS outlet" />}
        <p className="hint">QRIS di sini statis: pelanggan memindai QR toko dan kasir memastikan nominal yang masuk. QRIS dinamis butuh payment gateway dan belum termasuk.</p>
        {canEdit && <button className="btn primary" onClick={() => void save()}>Simpan pengaturan</button>}
      </Card>

      <Card title="Anggota & role">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Nama</th><th>Email</th><th>Role</th></tr></thead>
            <tbody>
              {data.memberships.map((m) => {
                const profile = data.profiles.find((p) => p.id === m.user_id);
                return (
                  <tr key={m.id}>
                    <td>{profile?.display_name ?? '—'}</td>
                    <td>{profile?.email ?? m.user_id}</td>
                    <td>
                      {role === 'owner' ? (
                        <select className="input small" value={m.role} onChange={(e) => void changeRole(m.id, e.target.value as Role)}>
                          {(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                        </select>
                      ) : roleLabel[m.role]}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">
          Undangan anggota baru lewat email belum tersedia karena membutuhkan backend undangan (service role/edge function).
          Untuk sementara anggota ditambahkan operator lewat database setelah pengguna mendaftar; jangan membagikan password Owner ke kasir.
          Usaha: {tenant.name}.
        </p>
      </Card>
    </div>
  );
}

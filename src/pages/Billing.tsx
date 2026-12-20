import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadPlatformData, type PlatformData } from '../lib/api';
import { errorMessage, formatRupiah } from '../lib/utils';
import { Card, Empty, type PageProps } from '../components/ui';

export function Billing({ db, tenant, role, data, notify }: PageProps) {
  const currentPlan = data.plans.find((p) => p.id === data.subscription?.plan_id);
  const enabledPlugins = data.tenantPlugins.filter((p) => p.enabled);
  const monthly = (currentPlan?.price_monthly ?? 0)
    + enabledPlugins.reduce((sum, tp) => sum + (data.plugins.find((p) => p.id === tp.plugin_id)?.price_monthly ?? 0), 0);

  async function requestChange(requestType: string, targetId: string, label: string) {
    const { data: userData } = await db.auth.getUser();
    const { error } = await db.from('subscription_requests').insert({
      tenant_id: tenant.id, requested_by: userData.user?.id ?? null,
      request_type: requestType, target_id: targetId, note: `Pengajuan ${label}`,
    });
    if (error) notify(error.message, 'error');
    else notify(`Pengajuan ${label} terkirim ke pemilik sistem. Belum ada pembayaran otomatis; aktivasi dilakukan setelah pembayaran terkonfirmasi manual.`);
  }

  return (
    <div className="stack">
      <Card title="Langganan saat ini">
        <p>
          Paket <strong>{currentPlan?.name ?? '—'}</strong>
          {' · '}status <strong>{data.subscription?.status ?? '—'}</strong>
          {' · '}estimasi <strong>{formatRupiah(monthly)}/bulan</strong>
          {data.subscription?.current_period_end && <> · berlaku sampai {new Date(data.subscription.current_period_end).toLocaleDateString('id-ID')}</>}
        </p>
        <p className="hint">Plugin aktif: {enabledPlugins.length
          ? enabledPlugins.map((tp) => data.plugins.find((p) => p.id === tp.plugin_id)?.name ?? tp.plugin_id).join(', ')
          : 'belum ada'}.</p>
        <p className="hint">Bundle Warung: Pro + Harga Grosir + WhatsApp Bisnis = {formatRupiah(137000)}/bulan.</p>
        {(role === 'owner' || role === 'manager') && (
          <button className="btn primary" onClick={() => void requestChange('bundle_warung', 'bundle_warung', 'Bundle Warung')}>
            Ajukan Bundle Warung
          </button>
        )}
      </Card>

      <div className="plan-grid">
        {data.plans.map((plan) => (
          <Card key={plan.id} title={`${plan.name} · ${formatRupiah(plan.price_monthly)}/bulan`}>
            <ul className="checklist">{plan.features.map((f) => <li key={f}>{f}</li>)}</ul>
            {plan.id === currentPlan?.id
              ? <span className="badge">Paket aktif</span>
              : (role === 'owner' || role === 'manager') && (
                <button className="btn" onClick={() => void requestChange('plan', plan.id, `paket ${plan.name}`)}>Ajukan paket ini</button>
              )}
          </Card>
        ))}
      </div>

      <Card title="Plugin">
        <div className="plan-grid">
          {data.plugins.map((plugin) => {
            const enabled = data.tenantPlugins.some((tp) => tp.plugin_id === plugin.id && tp.enabled);
            return (
              <div key={plugin.id} className="plugin-tile">
                <strong>{plugin.name}</strong>
                <span>{formatRupiah(plugin.price_monthly)}/bulan</span>
                <p className="hint">{plugin.description}</p>
                {enabled ? <span className="badge">Aktif</span>
                  : (role === 'owner' || role === 'manager') && (
                    <button className="btn ghost" onClick={() => void requestChange('plugin', plugin.id, `plugin ${plugin.name}`)}>Ajukan aktivasi</button>
                  )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

export function PlatformAdmin({ db, notify }: { db: SupabaseClient; notify: PageProps['notify'] }) {
  const [platform, setPlatform] = useState<PlatformData | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try { setPlatform(await loadPlatformData(db)); setError(''); }
    catch (e) { setError(errorMessage(e)); }
  }, [db]);
  useEffect(() => { void refresh(); }, [refresh]);

  if (error) return <Card title="Pemilik Sistem"><p className="error">{error}</p></Card>;
  if (!platform) return <Card title="Pemilik Sistem"><Empty text="Memuat data platform…" /></Card>;

  const mrr = platform.subscriptions
    .filter((s) => s && s.status === 'active')
    .reduce((sum, s) => {
      const plan = platform.plans.find((p) => p.id === s?.plan_id);
      const plugins = platform.tenantPlugins
        .filter((tp) => tp.tenant_id === s?.tenant_id && tp.enabled)
        .reduce((acc, tp) => acc + (platform.plugins.find((p) => p.id === tp.plugin_id)?.price_monthly ?? 0), 0);
      return sum + (plan?.price_monthly ?? 0) + plugins;
    }, 0);

  async function setSubscription(tenantId: string, planId: string, status: string) {
    const periodEnd = status === 'active' ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() : null;
    const { error: rpcError } = await db.rpc('set_tenant_subscription', {
      p_tenant_id: tenantId, p_plan_id: planId, p_status: status, p_current_period_end: periodEnd,
    });
    if (rpcError) notify(rpcError.message, 'error');
    else { notify('Langganan tenant diperbarui.'); await refresh(); }
  }

  async function togglePlugin(tenantId: string, pluginId: string, enabled: boolean) {
    const { error: rpcError } = await db.rpc('set_tenant_plugin', {
      p_tenant_id: tenantId, p_plugin_id: pluginId, p_enabled: enabled,
    });
    if (rpcError) notify(rpcError.message, 'error');
    else { notify('Entitlement plugin diperbarui.'); await refresh(); }
  }

  return (
    <div className="stack">
      <div className="stat-grid">
        <div className="stat"><span>MRR aktif</span><strong>{formatRupiah(mrr)}</strong><small>paket + plugin aktif</small></div>
        <div className="stat"><span>Tenant</span><strong>{platform.tenants.length}</strong><small>semua usaha terdaftar</small></div>
        <div className="stat"><span>Langganan aktif</span><strong>{platform.subscriptions.filter((s) => s?.status === 'active').length}</strong><small>status active</small></div>
        <div className="stat"><span>Perlu perhatian</span><strong>{platform.subscriptions.filter((s) => s && ['past_due', 'suspended'].includes(s.status)).length}</strong><small>past due / suspend</small></div>
      </div>

      <Card title="Tenant UMKM">
        {platform.tenants.length === 0 ? <Empty text="Belum ada tenant." /> : (
          <div className="stack">
            {platform.tenants.map((tenant) => {
              const sub = platform.subscriptions.find((s) => s?.tenant_id === tenant.id);
              return (
                <div key={tenant.id} className="tenant-row">
                  <div className="grow">
                    <strong>{tenant.name}</strong>
                    <div className="hint">Daftar {new Date(tenant.created_at).toLocaleDateString('id-ID')} · status usaha {tenant.status}</div>
                    <div className="row wrap">
                      {platform.plugins.map((plugin) => {
                        const enabled = platform.tenantPlugins.some((tp) => tp.tenant_id === tenant.id && tp.plugin_id === plugin.id && tp.enabled);
                        return (
                          <button key={plugin.id} className={enabled ? 'btn small primary' : 'btn small ghost'}
                            onClick={() => void togglePlugin(tenant.id, plugin.id, !enabled)}>
                            {plugin.name}{enabled ? ' ✓' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <select className="input small" value={sub?.plan_id ?? 'free'}
                    onChange={(e) => void setSubscription(tenant.id, e.target.value, sub?.status ?? 'active')}>
                    {platform.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <select className="input small" value={sub?.status ?? 'trial'}
                    onChange={(e) => void setSubscription(tenant.id, sub?.plan_id ?? 'free', e.target.value)}>
                    {['trial', 'active', 'past_due', 'cancelled', 'suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              );
            })}
          </div>
        )}
        <p className="hint">Mode Support berizin dan akses data transaksi tenant oleh pemilik sistem belum dibangun; pemilik sistem tidak membuka data UMKM dari layar ini.</p>
      </Card>
    </div>
  );
}

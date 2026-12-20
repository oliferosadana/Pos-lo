import type { ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Outlet, Role, Tenant, TenantData } from '../lib/types';

export interface PageProps {
  db: SupabaseClient;
  tenant: Tenant;
  outlet: Outlet;
  role: Role;
  data: TenantData;
  reload: () => Promise<void>;
  notify: (message: string, kind?: 'ok' | 'error') => void;
  queueCount: number;
  refreshQueue: () => Promise<void>;
}

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Logo LONgasir">
      <rect width="512" height="512" rx="112" fill="#1A2656" />
      <path d="M118 150v176c0 34 24 56 58 56h118v-58H178V150z" fill="#FFFFFF" />
      <circle cx="322" cy="302" r="80" fill="none" stroke="#FFFFFF" strokeWidth="58" />
      <circle cx="410" cy="118" r="34" fill="#FDC14F" />
    </svg>
  );
}

export function Card({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card">
      {(title || action) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export const roleLabel: Record<Role, string> = {
  owner: 'Owner',
  manager: 'Manager Outlet',
  cashier: 'Kasir',
  inventory: 'Gudang',
};

export function canWriteCatalog(role: Role): boolean {
  return role === 'owner' || role === 'manager' || role === 'inventory';
}

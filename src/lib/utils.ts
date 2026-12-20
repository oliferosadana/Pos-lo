import type { CartLine } from './types';

export function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(Math.round(value));
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(value);
}

export function parseMoneyInput(value: string): number {
  const digits = value.replace(/[^0-9-]/g, '');
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function cartSubtotal(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + Math.round(line.unit.sale_price * line.quantity), 0);
}

export function cartTotal(lines: CartLine[], discount: number): number {
  return Math.max(0, cartSubtotal(lines) - Math.max(0, discount));
}

export function changeDue(total: number, tendered: number): number {
  return Math.max(0, tendered - total);
}

/** Stok dasar yang berkurang untuk satu baris keranjang. */
export function baseQuantity(quantity: number, conversionFactor: number): number {
  return quantity * conversionFactor;
}

/** Harga per satuan dasar dari harga satuan bertingkat. */
export function pricePerBaseUnit(price: number, conversionFactor: number): number {
  if (conversionFactor <= 0) return 0;
  return price / conversionFactor;
}

export function addToCart(lines: CartLine[], line: CartLine): CartLine[] {
  const existing = lines.find((l) => l.product.id === line.product.id && l.unit.id === line.unit.id);
  if (!existing) return [...lines, line];
  return lines.map((l) => (l === existing ? { ...l, quantity: l.quantity + line.quantity } : l));
}

export function todayKey(date = new Date()): string {
  return date.toLocaleDateString('en-CA');
}

export function isSameDay(iso: string, date = new Date()): boolean {
  return todayKey(new Date(iso)) === todayKey(date);
}

export function downloadText(filename: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function escapeCsv(value: string | number): string {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  return [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}

/** Parser CSV sederhana yang mendukung tanda kutip dan koma di dalam kutip. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') inQuotes = false;
      else cell += char;
    } else if (char === '"') inQuotes = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (char !== '\r') cell += char;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((key, index) => [key, (r[index] ?? '').trim()])));
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'Terjadi kesalahan. Coba lagi.';
}

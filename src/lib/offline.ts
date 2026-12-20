import type { CheckoutPayload, QueuedCheckout } from './types';

// Antrean transaksi offline + cache katalog di IndexedDB (tanpa dependensi tambahan).
const DB_NAME = 'longasir';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'client_uuid' });
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = run(transaction.objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
  }));
}

export function makeQueuedCheckout(payload: CheckoutPayload): QueuedCheckout {
  return { client_uuid: payload.client_uuid, payload, queued_at: new Date().toISOString(), last_error: null, attempts: 0 };
}

/** Gabungkan antrean tanpa menggandakan client_uuid yang sama (idempotensi). */
export function mergeQueue(existing: QueuedCheckout[], incoming: QueuedCheckout): QueuedCheckout[] {
  if (existing.some((item) => item.client_uuid === incoming.client_uuid)) return existing;
  return [...existing, incoming];
}

export async function enqueueCheckout(payload: CheckoutPayload): Promise<void> {
  const current = await listQueue();
  const merged = mergeQueue(current, makeQueuedCheckout(payload));
  if (merged.length === current.length) return;
  await tx('queue', 'readwrite', (store) => store.put(makeQueuedCheckout(payload)));
}

export async function listQueue(): Promise<QueuedCheckout[]> {
  const items = await tx<QueuedCheckout[]>('queue', 'readonly', (store) => store.getAll() as IDBRequest<QueuedCheckout[]>);
  return items.sort((a, b) => a.queued_at.localeCompare(b.queued_at));
}

export async function removeFromQueue(clientUuid: string): Promise<void> {
  await tx('queue', 'readwrite', (store) => store.delete(clientUuid));
}

export async function markQueueError(item: QueuedCheckout, message: string): Promise<void> {
  await tx('queue', 'readwrite', (store) => store.put({ ...item, last_error: message, attempts: item.attempts + 1 }));
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  await tx('cache', 'readwrite', (store) => store.put({ key, value, saved_at: new Date().toISOString() }));
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const row = await tx<{ key: string; value: T } | undefined>('cache', 'readonly',
    (store) => store.get(key) as IDBRequest<{ key: string; value: T } | undefined>);
  return row?.value ?? null;
}

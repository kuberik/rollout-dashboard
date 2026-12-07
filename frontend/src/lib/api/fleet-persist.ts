/**
 * The fleet survives a reload. Every page draws from the rollouts list (plus the fleet's health checks and the cluster info), and a reload
 * or a new tab used to start with none of it: skeletons until /api/rollouts answered. The last answer is now kept in IndexedDB and put in
 * the query cache the moment it is read, keeping its original `updatedAt`, so the query is stale and refetches at once in the background
 * while the page already shows the fleet as it was. The change stream then patches it as usual.
 *
 * IndexedDB, not localStorage: the list is ~1 MB raw and is patched by every change event, so writes are debounced and structured-cloned
 * off the main thread's JSON path. Anything older than MAX_AGE_MS is not painted. A 401/403 on a fleet query (signed out, a different
 * user) drops the copy. Storage failures only cost the cache, never the page.
 */
import type { QueryClient, QueryKey } from '@tanstack/svelte-query';

const DB = 'kuberik-fleet';
const STORE = 'queries';
const VERSION = 1;
/** older than this, the fleet is not worth painting: the page would show a day-old world and then rearrange itself */
export const MAX_AGE_MS = 12 * 3600_000;
const WRITE_DEBOUNCE_MS = 2000;

/**
 * The queries every page's fleet view is built from: the list, the health checks, the cluster info, the per-cluster schedules (without them
 * a held rollout's rule kind is unknown and the page keeps a placeholder for it) and the GitHub status (without it the changes are held).
 * Matched on the key's first element, plus the second for the list.
 */
const PERSISTED_FAMILIES = ['fleet-health-checks', 'cluster-info', 'network-schedules', 'github-status'];

type Row = { key: string; t: number; v: unknown };

const keyOf = (k: QueryKey): string => JSON.stringify(k);
export const isFleetKey = (k: QueryKey): boolean =>
	(k[0] === 'rollouts' && k[1] === 'all' && k.length === 2) || PERSISTED_FAMILIES.includes(String(k[0]));

let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
	if (dbp) return dbp;
	dbp = new Promise((resolve) => {
		try {
			if (typeof indexedDB === 'undefined') return resolve(null);
			const req = indexedDB.open(DB, VERSION);
			req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
			req.onblocked = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
	return dbp;
}

async function readAll(): Promise<Row[]> {
	const d = await db();
	if (!d) return [];
	return new Promise((resolve) => {
		try {
			const req = d.transaction(STORE, 'readonly').objectStore(STORE).getAll();
			req.onsuccess = () => resolve((req.result as Row[]) ?? []);
			req.onerror = () => resolve([]);
		} catch {
			resolve([]);
		}
	});
}

async function writeRows(rows: Row[]): Promise<void> {
	const d = await db();
	if (!d || !rows.length) return;
	try {
		const tx = d.transaction(STORE, 'readwrite');
		const s = tx.objectStore(STORE);
		for (const r of rows) s.put(r);
	} catch { /* quota or a data clone error: the cache is optional */ }
}

export async function clearFleetPersist(): Promise<void> {
	pending.clear();
	const d = await db();
	if (!d) return;
	try { d.transaction(STORE, 'readwrite').objectStore(STORE).clear(); } catch { /* nothing to do */ }
}

const pending = new Map<string, Row>();
const written = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
function flush(): void {
	if (timer !== null) clearTimeout(timer);
	timer = null;
	const rows = [...pending.values()];
	pending.clear();
	void writeRows(rows);
}

/**
 * Seed the fleet queries from the last visit and keep the copy current. Call once, right after the query client is made. The read is async
 * (IndexedDB), so a page's first frame may still be its skeleton; a network answer that lands first is never overwritten by the older copy.
 */
export function installFleetPersistence(client: QueryClient): () => void {
	if (typeof window === 'undefined') return () => {};
	const hydrated = readAll().then((rows) => {
		const now = Date.now();
		for (const r of rows) {
			if (now - r.t > MAX_AGE_MS) continue;
			let key: QueryKey;
			try { key = JSON.parse(r.key) as QueryKey; } catch { continue; }
			if (!isFleetKey(key)) continue;
			const st = client.getQueryState(key);
			if (st?.data !== undefined && st.dataUpdatedAt >= r.t) continue; /* the network already answered */
			client.setQueryData(key, r.v, { updatedAt: r.t });
		}
	});
	const unsub = client.getQueryCache().subscribe((ev) => {
		if (ev.type !== 'updated' || !isFleetKey(ev.query.queryKey)) return;
		const k = keyOf(ev.query.queryKey);
		if (ev.action.type === 'error') {
			const status = (ev.action.error as { status?: number } | null)?.status;
			if (status === 401 || status === 403) void clearFleetPersist();
			return;
		}
		if (ev.action.type !== 'success') return;
		pending.set(k, { key: k, t: ev.query.state.dataUpdatedAt || Date.now(), v: ev.query.state.data });
		/* the first answer of a visit is written at once (a short visit must still leave a copy); the change stream's patches are batched */
		if (!written.has(k)) { written.add(k); flush(); return; }
		if (timer === null) timer = setTimeout(flush, WRITE_DEBOUNCE_MS);
	});
	const onHide = () => { if (timer !== null) { clearTimeout(timer); flush(); } };
	window.addEventListener('pagehide', onHide);
	lastHydration = hydrated;
	return () => { unsub(); window.removeEventListener('pagehide', onHide); };
}

let lastHydration: Promise<void> = Promise.resolve();
/** resolves once the stored copy has been read into the client (tests, and anything that must not race the seed) */
export const fleetHydrated = (): Promise<void> => lastHydration;
export function resetFleetPersistForTests(): void {
	pending.clear();
	written.clear();
	if (timer !== null) clearTimeout(timer);
	timer = null;
	dbp = null;
}
export const flushFleetPersistForTests = flush;

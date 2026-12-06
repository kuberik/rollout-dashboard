/**
 * GitHub answers survive a reload. Every GitHub-backed read (commit ranges, commits, PR records, the changes feed) used to live only in the
 * tab's memory, so each visit, reload or new tab asked the server again, which asked GitHub again, and the page painted names, subjects and
 * diff sizes a second or more after everything else. Now the last answer is kept in localStorage and painted at once; a mutable answer older
 * than its query's staleTime is refetched in the background as usual (stale-while-revalidate), an immutable one (sha..sha) is never asked again.
 *
 * Two readers share this store: the TanStack queries (keyed by their query key, hydrated into the client before the first render) and the
 * synchronous `githubJson` reads of the view models (keyed by URL). Scoped to the GitHub identity: a different login, a disconnect or a
 * not-configured server drops everything. Storage failures (private mode, quota) only cost the cache, never the page.
 */
import type { QueryClient, QueryKey } from '@tanstack/svelte-query';

const STORAGE_KEY = 'kuberik.github.v1';
/** what one browser keeps; the oldest answers go first past it */
const MAX_BYTES = 2_000_000;
/** an immutable answer is dropped after this long unread-or-not (keeps the store from growing forever) */
const IMMUTABLE_MAX_AGE_MS = 30 * 24 * 3600_000;
/** a mutable answer this old is not worth painting: the page would show a week-old feed and then jump */
const MUTABLE_MAX_AGE_MS = 7 * 24 * 3600_000;
const WRITE_DEBOUNCE_MS = 500;
/** a 404 is asked again after a day (a commit can be pushed later); until then every visit knows there is nothing to show */
export const NOT_FOUND_MAX_AGE_MS = 24 * 3600_000;

/** the query families that are GitHub answers; nothing else is persisted */
export const PERSISTED_QUERY_PREFIXES = ['rollout-commits', 'github-changes', 'github-commit', 'github-commit-pulls', 'github-pull'] as const;

/** `nf`: the server answered 404 (no such commit/PR, not a GitHub source): remembered as "not available" for NOT_FOUND_MAX_AGE_MS */
type Entry = { t: number; v: unknown; nf?: true };
type Stored = { login: string | null; entries: Record<string, Entry> };

const SHA = /^[0-9a-f]{40}$/i;
/** an answer about fixed objects only: a range between two shas, or one commit by sha */
export function isImmutableGithubKey(key: string): boolean {
	if (key.startsWith('q:')) {
		try {
			const k = JSON.parse(key.slice(2)) as unknown[];
			if (k[0] === 'rollout-commits') return SHA.test(String(k[3])) && SHA.test(String(k[4]));
			if (k[0] === 'github-commit' || k[0] === 'github-commit-pulls') return false; /* commit-pulls can gain a PR; commit facts are cheap */
		} catch { /* fall through */ }
		return false;
	}
	const [path, qs] = key.split('?');
	if (/\/commits\/[0-9a-f]{40}$/i.test(path)) return true;
	if (/\/commits$/.test(path)) {
		const q = new URLSearchParams(qs ?? '');
		return SHA.test(q.get('base') ?? '') && SHA.test(q.get('head') ?? '');
	}
	return false;
}

let store: Stored | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function storage(): Storage | null {
	try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

function load(): Stored {
	if (store) return store;
	store = { login: null, entries: {} };
	const ls = storage();
	if (!ls) return store;
	try {
		const raw = ls.getItem(STORAGE_KEY);
		if (!raw) return store;
		const parsed = JSON.parse(raw) as Stored;
		const now = Date.now();
		for (const [k, e] of Object.entries(parsed.entries ?? {})) {
			const max = e?.nf ? NOT_FOUND_MAX_AGE_MS : isImmutableGithubKey(k) ? IMMUTABLE_MAX_AGE_MS : MUTABLE_MAX_AGE_MS;
			if (e && typeof e.t === 'number' && now - e.t < max) store.entries[k] = e;
		}
		store.login = parsed.login ?? null;
	} catch { /* a corrupt blob is an empty cache */ }
	return store;
}

function flush(): void {
	writeTimer = null;
	const ls = storage();
	if (!ls || !store) return;
	let entries = Object.entries(store.entries);
	let json = JSON.stringify({ login: store.login, entries: store.entries });
	if (json.length > MAX_BYTES) {
		/* newest first, keep what fits */
		entries = entries.sort((a, b) => b[1].t - a[1].t);
		const kept: Record<string, Entry> = {};
		let size = 64;
		for (const [k, e] of entries) {
			const s = k.length + JSON.stringify(e).length + 4;
			if (size + s > MAX_BYTES) break;
			kept[k] = e; size += s;
		}
		store.entries = kept;
		json = JSON.stringify({ login: store.login, entries: kept });
	}
	try { ls.setItem(STORAGE_KEY, json); } catch {
		/* quota: start over rather than keep failing every write */
		try { ls.removeItem(STORAGE_KEY); } catch { /* nothing to do */ }
	}
}

function scheduleWrite(): void {
	if (writeTimer !== null) return;
	writeTimer = setTimeout(flush, WRITE_DEBOUNCE_MS);
}

/** the persisted answer for a key, or undefined */
export function readPersisted(key: string): Entry | undefined {
	return load().entries[key];
}

/** every persisted answer whose key starts with `prefix` */
export function persistedEntries(prefix: string): [string, Entry][] {
	return Object.entries(load().entries).filter(([k]) => k.startsWith(prefix));
}

export function writePersisted(key: string, v: unknown, t = Date.now()): void {
	if (v === null || v === undefined) return; /* "not available" is not worth remembering across visits */
	load().entries[key] = { t, v };
	scheduleWrite();
}

/** the server said 404 for this key: remember "nothing to show" so the next visit does not ask again */
export function writeNotFound(key: string, t = Date.now()): void {
	load().entries[key] = { t, v: null, nf: true };
	scheduleWrite();
}

/** drop everything (disconnect, a different GitHub user) */
export function clearPersisted(): void {
	const s = load();
	s.entries = {};
	s.login = null;
	if (writeTimer !== null) { clearTimeout(writeTimer); writeTimer = null; }
	try { storage()?.removeItem(STORAGE_KEY); } catch { /* nothing to do */ }
}

/**
 * What the server said about GitHub. Not connected (on a server that has GitHub configured) or a different login than the one these answers
 * were read as: forget them. An unknown status (`configured: null`, the status call itself failed) changes nothing.
 */
export function persistedIdentity(st: { configured?: boolean | null; connected?: boolean; login?: string } | null | undefined): void {
	if (!st || st.configured === null || st.configured === undefined) return;
	const s = load();
	if (!st.configured || !st.connected) {
		if (Object.keys(s.entries).length || s.login) clearPersisted();
		return;
	}
	const login = st.login ?? null;
	if (s.login !== null && login !== null && s.login !== login) clearPersisted();
	if (login !== null && load().login !== login) { load().login = login; scheduleWrite(); }
}

const queryStoreKey = (key: QueryKey): string => 'q:' + JSON.stringify(key);
const isPersistedQuery = (key: QueryKey): boolean => typeof key[0] === 'string' && (PERSISTED_QUERY_PREFIXES as readonly string[]).includes(key[0]);

/**
 * Seed the query client with the persisted GitHub answers (keeping their original `updatedAt`, so each query's own staleTime decides whether
 * it refetches on mount), and persist every later successful GitHub answer. Call once, right after the client is made, before any page mounts.
 */
export function installGithubPersistence(client: QueryClient): () => void {
	if (typeof window === 'undefined') return () => {};
	for (const [k, e] of persistedEntries('q:')) {
		try {
			const key = JSON.parse(k.slice(2)) as QueryKey;
			if (isPersistedQuery(key) && client.getQueryData(key) === undefined) client.setQueryData(key, e.v, { updatedAt: e.t });
		} catch { /* skip a bad key */ }
	}
	return client.getQueryCache().subscribe((ev) => {
		if (ev.type !== 'updated') return;
		const q = ev.query;
		if (!isPersistedQuery(q.queryKey)) return;
		/* a 404 is a fact (no such commit/PR): remembered so the next visit's queryFn answers it without the network (rememberedNotFound) */
		if (ev.action.type === 'error') {
			if ((ev.action.error as { status?: number } | null)?.status === 404) writeNotFound(queryStoreKey(q.queryKey));
			return;
		}
		if (ev.action.type !== 'success') return;
		/* setQueryData from the hydration above fires `success` too: it carries the stored updatedAt, so this rewrite is a no-op */
		writePersisted(queryStoreKey(q.queryKey), q.state.data, q.state.dataUpdatedAt);
	});
}

/** this GitHub query answered 404 within the last day: its queryFn throws its own not-found error instead of asking again */
export function rememberedNotFound(key: QueryKey): boolean {
	return !!readPersisted(queryStoreKey(key))?.nf;
}

/** test seam */
export function resetGithubPersistForTests(): void {
	if (writeTimer !== null) clearTimeout(writeTimer);
	writeTimer = null;
	store = null;
}
export const flushGithubPersistForTests = flush;

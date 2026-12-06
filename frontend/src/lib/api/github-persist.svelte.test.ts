import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/svelte-query';
import {
	clearPersisted,
	flushGithubPersistForTests,
	installGithubPersistence,
	isImmutableGithubKey,
	persistedIdentity,
	readPersisted,
	rememberedNotFound,
	resetGithubPersistForTests,
	writeNotFound,
	writePersisted
} from './github-persist';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const STORAGE_KEY = 'kuberik.github.v1';

beforeEach(() => {
	localStorage.clear();
	resetGithubPersistForTests();
});
afterEach(() => vi.useRealTimers());

describe('isImmutableGithubKey', () => {
	it('a sha..sha range and a commit by sha are fixed; a branch range and a PR are not', () => {
		expect(isImmutableGithubKey(`/api/rollouts/ns/app/commits?base=${A}&head=${B}`)).toBe(true);
		expect(isImmutableGithubKey(`/api/clusters/prod/rollouts/ns/app/commits?base=${A}&head=main`)).toBe(false);
		expect(isImmutableGithubKey(`/api/github/repos/o/r/commits/${A}`)).toBe(true);
		expect(isImmutableGithubKey('/api/github/pulls/o/r/12')).toBe(false);
		expect(isImmutableGithubKey('q:' + JSON.stringify(['rollout-commits', 'ns', 'app', A, B, null]))).toBe(true);
		expect(isImmutableGithubKey('q:' + JSON.stringify(['rollout-commits', 'ns', 'app', A, 'v1.2.0', null]))).toBe(false);
		expect(isImmutableGithubKey('q:' + JSON.stringify(['github-changes', 30, null]))).toBe(false);
	});
});

describe('the store', () => {
	it('survives a reload (a fresh module state reads what the last one wrote)', () => {
		writePersisted('/api/github/pulls/o/r/1', { title: 'Fix it' });
		flushGithubPersistForTests();
		resetGithubPersistForTests();
		expect(readPersisted('/api/github/pulls/o/r/1')?.v).toEqual({ title: 'Fix it' });
	});

	it('does not remember "not available"', () => {
		writePersisted('/api/github/pulls/o/r/2', null);
		expect(readPersisted('/api/github/pulls/o/r/2')).toBeUndefined();
	});

	it('drops a mutable answer older than a week but keeps an immutable one', () => {
		const old = Date.now() - 8 * 24 * 3600_000;
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({
				login: 'ada',
				entries: {
					'/api/github/pulls/o/r/3': { t: old, v: { title: 'old' } },
					[`/api/github/repos/o/r/commits/${A}`]: { t: old, v: { subject: 'kept' } }
				}
			})
		);
		expect(readPersisted('/api/github/pulls/o/r/3')).toBeUndefined();
		expect(readPersisted(`/api/github/repos/o/r/commits/${A}`)?.v).toEqual({ subject: 'kept' });
	});

	it('remembers a 404 for a day, then forgets it', () => {
		writeNotFound('/api/github/repos/o/r/commits/' + A, Date.now() - 3600_000);
		writeNotFound('/api/github/repos/o/r/commits/' + B, Date.now() - 25 * 3600_000);
		flushGithubPersistForTests();
		resetGithubPersistForTests();
		expect(readPersisted('/api/github/repos/o/r/commits/' + A)).toMatchObject({ v: null, nf: true });
		expect(readPersisted('/api/github/repos/o/r/commits/' + B)).toBeUndefined();
	});

	it('a corrupt blob is an empty cache, not an error', () => {
		localStorage.setItem(STORAGE_KEY, '{not json');
		expect(readPersisted('/api/github/pulls/o/r/4')).toBeUndefined();
	});

	it('keeps the newest answers when the store grows past its budget', () => {
		const big = 'x'.repeat(300_000);
		for (let i = 0; i < 10; i++) writePersisted(`/api/github/pulls/o/r/${i}`, { big }, Date.now() - 10_000 + i);
		flushGithubPersistForTests();
		const raw = localStorage.getItem(STORAGE_KEY)!;
		expect(raw.length).toBeLessThanOrEqual(2_000_000);
		resetGithubPersistForTests();
		expect(readPersisted('/api/github/pulls/o/r/9')).toBeDefined();
		expect(readPersisted('/api/github/pulls/o/r/0')).toBeUndefined();
	});
});

describe('persistedIdentity', () => {
	it('a disconnect forgets everything', () => {
		writePersisted('/api/github/pulls/o/r/1', { title: 'x' });
		persistedIdentity({ configured: true, connected: false });
		expect(readPersisted('/api/github/pulls/o/r/1')).toBeUndefined();
	});

	it('a different login forgets everything; the same login keeps it', () => {
		persistedIdentity({ configured: true, connected: true, login: 'ada' });
		writePersisted('/api/github/pulls/o/r/1', { title: 'x' });
		persistedIdentity({ configured: true, connected: true, login: 'ada' });
		expect(readPersisted('/api/github/pulls/o/r/1')).toBeDefined();
		persistedIdentity({ configured: true, connected: true, login: 'grace' });
		expect(readPersisted('/api/github/pulls/o/r/1')).toBeUndefined();
	});

	it('an unknown status (the status call failed) changes nothing', () => {
		writePersisted('/api/github/pulls/o/r/1', { title: 'x' });
		persistedIdentity({ configured: null, connected: false });
		expect(readPersisted('/api/github/pulls/o/r/1')).toBeDefined();
	});
});

describe('installGithubPersistence', () => {
	it('hydrates GitHub queries with their original age and persists new GitHub answers only', async () => {
		const t = Date.now() - 60_000;
		const key = ['github-pull', 'o', 'r', 7, null];
		writePersisted('q:' + JSON.stringify(key), { number: 7 }, t);
		const client = new QueryClient();
		const stop = installGithubPersistence(client);
		expect(client.getQueryData(key)).toEqual({ number: 7 });
		expect(client.getQueryState(key)?.dataUpdatedAt).toBe(t);

		client.setQueryData(['github-commit', 'o', 'r', A, null], { subject: 's' });
		client.setQueryData(['rollouts'], { items: [] });
		expect(readPersisted('q:' + JSON.stringify(['github-commit', 'o', 'r', A, null]))?.v).toEqual({ subject: 's' });
		expect(readPersisted('q:' + JSON.stringify(['rollouts']))).toBeUndefined();
		stop();
		clearPersisted();
	});
});

describe('a 404 from a GitHub query', () => {
	it('is remembered so the next visit does not ask; other errors are not', async () => {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		const stop = installGithubPersistence(client);
		const gone = ['github-commit', 'o', 'r', A, 'dev'];
		const down = ['github-commit', 'o', 'r', B, 'dev'];
		await client.fetchQuery({ queryKey: gone, queryFn: () => Promise.reject(Object.assign(new Error('nf'), { status: 404 })) }).catch(() => {});
		await client.fetchQuery({ queryKey: down, queryFn: () => Promise.reject(Object.assign(new Error('x'), { status: 502 })) }).catch(() => {});
		expect(rememberedNotFound(gone)).toBe(true);
		expect(rememberedNotFound(down)).toBe(false);
		stop();
	});
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./events', () => ({
	areAllClustersHealthy: () => false,
	isClusterStreamHealthy: () => false
}));

import { ApiError, apiFetch, isProxySessionGone, reauthenticateQuietly, REAUTH_COOLDOWN_MS } from './errors';

let store: Map<string, string>;
let reload: ReturnType<typeof vi.fn>;

beforeEach(() => {
	store = new Map();
	reload = vi.fn();
	vi.stubGlobal('window', {
		location: { reload },
		sessionStorage: {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => void store.set(k, v)
		}
	});
});
afterEach(() => vi.unstubAllGlobals());

const respond = (status: number, body: string) =>
	vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

describe('isProxySessionGone — only the auth proxy’s own 401', () => {
	it('is the proxy when the body names no reason (oauth2-proxy answers `{}`)', () => {
		expect(isProxySessionGone({})).toBe(true);
	});
	it('is not the proxy when the backend named a reason', () => {
		expect(isProxySessionGone({ error: 'github_not_connected' })).toBe(false);
		expect(isProxySessionGone({ error: 'Unauthorized' })).toBe(false);
	});
	it('never reloads under a write', () => {
		expect(isProxySessionGone({}, { method: 'POST' })).toBe(false);
		expect(isProxySessionGone({}, { method: 'get' })).toBe(true);
	});
});

describe('reauthenticateQuietly — one quiet sign-in, then the banner', () => {
	it('reloads once, then holds off for the cooldown', () => {
		expect(reauthenticateQuietly(1_000_000)).toBe(true);
		expect(reauthenticateQuietly(1_000_000 + REAUTH_COOLDOWN_MS - 1)).toBe(false);
		expect(reload).toHaveBeenCalledTimes(1);
		expect(reauthenticateQuietly(1_000_000 + REAUTH_COOLDOWN_MS)).toBe(true);
		expect(reload).toHaveBeenCalledTimes(2);
	});
	it('does nothing when session storage is unavailable', () => {
		vi.stubGlobal('window', {
			location: { reload },
			sessionStorage: {
				getItem: () => {
					throw new Error('denied');
				}
			}
		});
		expect(reauthenticateQuietly()).toBe(false);
		expect(reload).not.toHaveBeenCalled();
	});
});

describe('apiFetch on a 401', () => {
	it('signs back in quietly when the proxy session is gone, and still throws', async () => {
		respond(401, '{}');
		await expect(apiFetch('/api/rollouts')).rejects.toBeInstanceOf(ApiError);
		expect(reload).toHaveBeenCalledTimes(1);
	});
	it('leaves a backend 401 to the page (GitHub not connected)', async () => {
		respond(401, '{"error":"github_not_connected"}');
		await expect(apiFetch('/api/github/pulls')).rejects.toBeInstanceOf(ApiError);
		expect(reload).not.toHaveBeenCalled();
	});
	it('does not reload for other statuses', async () => {
		respond(403, '{}');
		await expect(apiFetch('/api/rollouts')).rejects.toBeInstanceOf(ApiError);
		expect(reload).not.toHaveBeenCalled();
	});
});

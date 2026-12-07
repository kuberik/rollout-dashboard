import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/svelte-query';
import { HOVER_MS, installHoverPrefetch, rolloutTarget } from './hover-prefetch';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ''; });

describe('rolloutTarget', () => {
	it('reads cluster, namespace and name from a rollout path, tab or not', () => {
		expect(rolloutTarget('/rollouts/dev/ns/app')).toEqual({ cluster: 'dev', namespace: 'ns', name: 'app' });
		expect(rolloutTarget('/rollouts/prod/ns/app/history')).toEqual({ cluster: 'prod', namespace: 'ns', name: 'app' });
		expect(rolloutTarget('/rollouts')).toBeNull();
		expect(rolloutTarget('/apps/app')).toBeNull();
	});
});

describe('installHoverPrefetch', () => {
	it('prefetches the detail and permissions after the pointer rests, not on a pass-over', async () => {
		vi.useFakeTimers();
		const fetch = vi.fn(async () => new Response('{}', { status: 200 }));
		vi.stubGlobal('fetch', fetch);
		document.body.innerHTML = '<a id="a" href="/rollouts/dev/ns/app">app</a><a id="b" href="/rollouts/dev/ns/other">other</a><span id="c">x</span>';
		const stop = installHoverPrefetch(new QueryClient());
		const over = (id: string) => document.getElementById(id)!.dispatchEvent(new Event('pointerover', { bubbles: true }));
		over('b');
		await vi.advanceTimersByTimeAsync(HOVER_MS / 2);
		over('c'); /* moved on before the dwell: nothing */
		document.getElementById('b')!.dispatchEvent(Object.assign(new Event('pointerout', { bubbles: true }), { relatedTarget: document.getElementById('c') }));
		await vi.advanceTimersByTimeAsync(HOVER_MS * 2);
		expect(fetch).not.toHaveBeenCalled();
		over('a');
		await vi.advanceTimersByTimeAsync(HOVER_MS + 10);
		const urls = fetch.mock.calls.map((c) => String((c as unknown[])[0]));
		expect(urls.some((u) => u.includes('/rollouts/ns/app') && !u.includes('permissions'))).toBe(true);
		expect(urls.some((u) => u.includes('/rollouts/ns/app') && u.includes('permissions'))).toBe(true);
		stop();
	});
});

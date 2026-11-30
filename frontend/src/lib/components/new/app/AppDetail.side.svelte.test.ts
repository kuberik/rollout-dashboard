import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import { install } from '../../../demo/health-failures-fixtures';
import { render, waitFor } from '@testing-library/svelte';
import { readFileSync } from 'node:fs';
import Harness from './AppDetail.retry-harness.svelte';
import { respond } from '../../../demo/respond';
import { resetDemoState } from '../../../demo/state';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';

/** r5 sidebars (Luka 2026-11-30: "app overview had some sidebar before which was actually good"): the ledger and a FLUID side column
 *  (data-layout="aside-fluid", 2fr / 1fr, never a fixed track) with Recent activity; Holding only while something holds. */
const mount = (app: string) => {
	resetDemoState('calm');
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'demo' }, me: 'demo', now: new Date() } as unknown as FleetSource);
	vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => { const r = respond(init?.method ?? 'GET', String(url)); return new Response(r.body ?? '{}', { status: r.status ?? 200, headers: { 'Content-Type': 'application/json' } }); });
	return render(Harness, { props: { name: app } });
};
describe('AppDetail side column', { timeout: 20_000 }, () => {
	beforeAll(() => { install(true); });
	afterEach(() => { installLiveSource(null); vi.unstubAllGlobals(); });
	it('draws the ledger and a marked fluid side column with Recent activity, and no empty Holding card', async () => {
		const m = mount('search-indexer');
		await waitFor(() => expect(m.container.querySelector('[data-layout="aside-fluid"] aside[data-app-rail]')).not.toBeNull(), { timeout: 8000 });
		const split = m.container.querySelector('[data-layout="aside-fluid"]')!;
		expect(split.getAttribute('data-layout-reason')).toBeTruthy();
		expect(split.firstElementChild?.id).toBe('regions');
		const aside = split.querySelector('aside')!;
		expect(aside.textContent).toContain('Recent activity');
		expect(aside.textContent).not.toContain('Nothing held');
	});
	it('the split is an fr share, never a fixed track', () => {
		const src = readFileSync('src/lib/components/new/app/AppDetail.svelte', 'utf8');
		expect(src).toContain('grid-template-columns: minmax(0, 2fr) minmax(0, 1fr)');
		const cols = [...src.matchAll(/\.app-split \{[^}]*grid-template-columns:([^;]+);/g)].map((x) => x[1]);
		expect(cols.length).toBeGreaterThan(0);
		for (const c of cols) expect(c).not.toMatch(/\d(px|rem)/);
	});
});

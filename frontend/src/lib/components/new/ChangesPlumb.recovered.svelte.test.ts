import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import ChangesPlumb from './ChangesPlumb.svelte';
import type { Plumb, PlumbRow } from './changes-plumb';

vi.mock('$app/state', () => ({ page: { url: new URL('http://x/changes') } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
const plumb = vi.hoisted(() => ({ value: null as unknown as Plumb }));
vi.mock('./changes-plumb', async (orig) => ({ ...(await orig<typeof import('./changes-plumb')>()), plumbOf: () => plumb.value }));
/* identity r3: ChangesPlumb reads the one Your-changes model (yourPlumb), which narrows plumbOf to the fixture's own keys: hand it the plumb as is */
vi.mock('./your-changes', async (orig) => ({ ...(await orig<typeof import('./your-changes')>()), yourPlumb: () => ({ ...plumb.value, rest: [] }) }));

/** The Changes plumb: a failed change whose checks recovered is the ring on its row; a failed service of a multi-service change is the ring on its own mark; failing now is the solid disc. */
describe('ChangesPlumb: the failed marks', () => {
	const svc = (app: string, recovered: boolean) => ({ app, tier: 'prod', state: 'failed' as const, next: null, since: 1, href: `/${app}`, done: false, recovered });
	const row = (key: string, extra: Partial<PlumbRow>): PlumbRow => ({ key, repo: 'acme/widget', ref: '#1', title: key, href: `/c/${key}`, state: 'failed', col: 'prod', age: '3m', since: 1, worst: null, services: null, rest: false, ask: false, ...extra });
	const draw = (rows: PlumbRow[]) => {
		plumb.value = { stops: [{ col: 'prod', rows }], total: rows.length, chips: [], landed: [], counts: { inFlight: 1, toApprove: 0, atRest: 0 }, landedToday: 0, rest: [], liveStops: [{ col: 'prod', rows: rows }] };
		return render(ChangesPlumb, { props: { state: 'incident' } }).container;
	};
	const chip = (c: HTMLElement, sel: string) => c.querySelector(`${sel} span.rounded-full.ring-inset`)!.className;
	it('row: recovered = ring, failing now = solid, a recovered flag on a non-failed row changes nothing', () => {
		const c = draw([row('rec', { recovered: true }), row('live', {}), row('move', { state: 'deploying', recovered: true })]);
		expect(chip(c, '[data-key="rec"]')).toContain('ring-[1.5px]');
		expect(chip(c, '[data-key="rec"]')).not.toContain('bg-danger-solid');
		expect(chip(c, '[data-key="live"]')).toContain('bg-danger-solid');
		expect(chip(c, '[data-key="move"]')).not.toContain('ring-[1.5px]');
	});
	it('row word: a recovered failure reads Failed in neutral ink, failing now reads Failing in danger ink', () => {
		const c = draw([row('rec', { recovered: true }), row('live', {})]);
		const word = (k: string) => c.querySelector(`[data-key="${k}"] .crow-word`)!;
		expect(word('rec').textContent).toBe('Failed');
		expect(word('rec').className).toContain('text-fg-muted');
		expect(word('rec').className).not.toMatch(/(?:^|\s)text-fg(?:\s|$)/);
		expect(word('live').textContent).toBe('Failing');
		expect(word('live').className).toMatch(/(?:^|\s)text-fg(?:\s|$)/);
	});
	/* ship-feeds 2026-11-30: the per-service list (a third nesting level) is gone from the index; the row names its worst service and counts the rest,
	   the change page lists them. A healthy change is the done dot and "Deployed", never the checking clock. */
	/* changes-r6 (Luka 2026-12-03 "missing stuff"): the list is back as a fold, closed by default; "N services" is its toggle */
	it('services: the row counts them and names the worst; the list is a closed fold that the count opens', async () => {
		const c = draw([row('multi', { services: [svc('indexer', true), svc('worker', false)], worst: 'worker', app: 'worker', more: 1 })]);
		const t = c.querySelector<HTMLButtonElement>('button[data-services-count]')!;
		expect(t.textContent).toContain('+1');
		expect(t.getAttribute('aria-label')).toBe('2 services');
		expect(t.getAttribute('aria-expanded')).toBe('false');
		expect(c.querySelector('[data-key="multi"] [data-meta-app]')!.textContent).toContain('worker');
		expect(c.querySelector('.plb-svc')).toBeNull();
		t.click();
		await new Promise((r) => setTimeout(r, 0));
		expect(t.getAttribute('aria-expanded')).toBe('true');
		const names = [...c.querySelectorAll('[data-services="multi"] [data-service]')].map((e) => e.getAttribute('data-service'));
		expect(names.sort()).toEqual(['indexer', 'worker']);
		expect(c.querySelector('[data-service="worker"] .plb-svc-word')!.textContent).toBe('Failing in prod');
	});
	it('an idle service reads "In <tier>" with the done dot, never Checking', async () => {
		const idle = { app: 'idle', tier: 'dev', state: 'checking' as const, next: null, since: 1, href: null, done: false, idle: true };
		const c = draw([row('m2', { state: 'checking', col: 'dev', services: [idle, { ...idle, app: 'busy', idle: undefined }] })]);
		c.querySelector<HTMLButtonElement>('button[data-services-count]')!.click();
		await new Promise((r) => setTimeout(r, 0));
		expect(c.querySelector('[data-service="idle"] .plb-svc-word')!.textContent).toBe('In dev');
		expect(c.querySelector('[data-service="busy"] .plb-svc-word')!.textContent).toBe('Checking in dev');
	});
	it('a change whose apps have no release source says so on its line', () => {
		const c = draw([row('nr', { state: 'healthy', col: 'dev', noReleases: 'No release source' })]);
		expect(c.querySelector('[data-key="nr"] .crow-word')!.textContent).toBe('No release source');
	});
	it('healthy: Deployed with the done dot, not a checking clock', () => {
		const c = draw([row('ok', { state: 'healthy', col: 'dev' })]);
		expect(c.querySelector('[data-key="ok"] .crow-word')!.textContent).toBe('Deployed');
		expect(c.querySelector('[data-key="ok"] .crow-mark')!.innerHTML).not.toMatch(/checking|warning/i);
	});
});

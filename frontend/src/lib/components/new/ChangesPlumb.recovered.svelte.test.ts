import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import ChangesPlumb from './ChangesPlumb.svelte';
import type { Plumb, PlumbRow } from './changes-plumb';

vi.mock('$app/state', () => ({ page: { url: new URL('http://x/changes') } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
const plumb = vi.hoisted(() => ({ value: null as unknown as Plumb }));
vi.mock('./changes-plumb', async (orig) => ({ ...(await orig<typeof import('./changes-plumb')>()), plumbOf: () => plumb.value }));

/** The Changes plumb: a failed change whose checks recovered is the ring on its row; a failed service of a multi-service change is the ring on its own mark; failing now is the solid disc. */
describe('ChangesPlumb: the failed marks', () => {
	const svc = (app: string, recovered: boolean) => ({ app, tier: 'prod', state: 'failed' as const, next: null, since: 1, href: `/${app}`, done: false, recovered });
	const row = (key: string, extra: Partial<PlumbRow>): PlumbRow => ({ key, repo: 'acme/widget', ref: '#1', title: key, href: `/c/${key}`, state: 'failed', col: 'prod', age: '3m', since: 1, worst: null, services: null, ...extra });
	const draw = (rows: PlumbRow[]) => {
		plumb.value = { stops: [{ col: 'prod', rows }], total: rows.length, chips: [], landed: [] };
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
		const word = (k: string) => c.querySelector(`[data-key="${k}"] .plb-word > span:last-child`)!;
		expect(word('rec').textContent).toBe('Failed');
		expect(word('rec').className).toContain('text-fg-muted');
		expect(word('rec').className).not.toContain('text-danger');
		expect(word('live').textContent).toBe('Failing');
		expect(word('live').className).toContain('text-danger');
	});
	/* ship-feeds 2026-11-30: the per-service list (a third nesting level) is gone from the index; the row names its worst service and counts the rest,
	   the change page lists them. A healthy change is the done dot and "Deployed", never the checking clock. */
	it('services: the row counts them and names the worst; no nested list', () => {
		const c = draw([row('multi', { services: [svc('indexer', true), svc('worker', false)], worst: 'worker' })]);
		expect(c.querySelector('[data-services-count]')!.textContent).toContain('2 services');
		expect(c.querySelector('[data-key="multi"] [data-worst]')!.textContent).toContain('worker');
		expect(c.querySelector('.plb-svc, .plb-spread')).toBeNull();
	});
	it('healthy: Deployed with the done dot, not a checking clock', () => {
		const c = draw([row('ok', { state: 'healthy', col: 'dev' })]);
		expect(c.querySelector('[data-key="ok"] .plb-word > span:last-child')!.textContent).toBe('Deployed');
		expect(c.querySelector('[data-key="ok"] .plb-mark')!.innerHTML).not.toMatch(/checking|warning/i);
	});
});

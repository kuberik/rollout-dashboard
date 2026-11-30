import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import * as D from '../data';
import { rolloutsList } from '../rollouts-page';
import { rowChanges } from './row-changes';
import HeaderChanges from './HeaderChanges.svelte';

vi.mock('$app/state', () => ({ page: { params: {}, url: new URL('http://localhost/'), route: { id: null }, status: 200, error: null, data: {}, form: null } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn(), invalidateAll: vi.fn(), pushState: vi.fn(), replaceState: vi.fn(), beforeNavigate: vi.fn(), afterNavigate: vi.fn() }));

/* r5 follow-up (coordinator): the rollout Overview's header says the same "N changes" as the /rollouts row of the same place */
describe('/rollouts and the rollout Overview agree on the changes', () => {
	/* a place that moves or fails is about the build it runs: the Overview header asks for exactly that build */
	const rows = rolloutsList('incident').groups.flatMap((g) => g.rows).filter((r) => r.row.group !== 'held' && r.row.group !== 'approval');
	it('every moving / failing row and its Overview header count the same changes', () => {
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) expect(rowChanges({ href: r.href, app: r.app, version: r.row.version }).n, r.key).toBe(r.change?.n);
	});
	it('the header draws "N changes" and opens the same list; one change draws nothing', async () => {
		const multi = rows.find((r) => (r.change?.items.length ?? 0) > 1)!;
		const { container } = render(HeaderChanges, { ready: true, href: multi.href, app: multi.app, version: multi.row.version ?? "" });
		const btn = container.querySelector('[data-header-change-count]') as HTMLButtonElement;
		expect(btn.textContent).toContain(`${multi.change!.n} changes`);
		await fireEvent.click(btn);
		expect([...container.querySelectorAll('[data-change-list] li')].map((li) => li.textContent?.includes(multi.change!.items[0].ref))[0]).toBe(true);
		expect(container.querySelectorAll('[data-change-list] li')).toHaveLength(multi.change!.items.length);
		const single = D.rollouts('incident').rows.find((r) => r.group !== 'held' && r.group !== 'approval' && rowChanges(r).items.length === 1)!;
		const s = render(HeaderChanges, { ready: true, href: single.href, app: single.app, version: single.version ?? "" });
		expect(s.container.querySelector('[data-header-change-count]')).toBeNull();
	});
	it('the demo authors are people, not handles', () => {
		const people = D.rollouts('incident').rows.flatMap((r) => rowChanges(r).items.map((x) => x.person)).filter((p): p is string => !!p);
		expect(people.length).toBeGreaterThan(0);
		for (const p of people) expect(p, p).toMatch(/^(You|[A-Z][a-z]+ [A-Z][a-z]+)$/);
	});
});

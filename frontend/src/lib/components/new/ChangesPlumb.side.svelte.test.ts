import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import { readFileSync } from 'node:fs';
import ChangesPlumb from './ChangesPlumb.svelte';
import type { Plumb, PlumbRow } from './changes-plumb';

vi.mock('$app/state', () => ({ page: { url: new URL('http://x/changes') } }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
const plumb = vi.hoisted(() => ({ value: null as unknown as Plumb }));
vi.mock('./changes-plumb', async (orig) => ({ ...(await orig<typeof import('./changes-plumb')>()), plumbOf: () => plumb.value }));
/* identity r3: ChangesPlumb reads the one Your-changes model (yourPlumb), which narrows plumbOf to the fixture's own keys: hand it the plumb as is */
vi.mock('./your-changes', async (orig) => ({ ...(await orig<typeof import('./your-changes')>()), yourPlumb: () => ({ ...plumb.value, rest: [] }) }));

/** r5 sidebars + scan: Landed is the fluid side column beside In flight (marked aside-fluid, 3fr / 2fr). exp/identity: every row is the shared
 *  ChangeRow, a subgrid of the route's one `change-rows` grid, so the mark, the word and the age sit at one x across every stop. */
describe('ChangesPlumb: Landed beside In flight, one right track', () => {
	const row = (key: string): PlumbRow => ({ key, repo: 'acme/widget', ref: '#1', title: key, href: `/c/${key}`, state: 'checking', col: 'prod', age: '3m', since: 1, worst: null, services: null, rest: false, ask: false });
	it('marks the split and puts Landed last', () => {
		plumb.value = { stops: [{ col: 'prod', rows: [row('a')] }], total: 1, chips: [], landed: [], counts: { inFlight: 1, toApprove: 0, atRest: 0 }, landedToday: 0, rest: [], liveStops: [{ col: 'prod', rows: [row('a')] }] };
		const c = render(ChangesPlumb, { props: { state: 'incident' } }).container;
		const split = c.querySelector('[data-layout="aside-fluid"]')!;
		expect(split.getAttribute('data-layout-reason')).toBeTruthy();
		expect(split.lastElementChild?.id).toBe('landed');
		const r = c.querySelector('[data-key="a"]')!;
		const kids = [...r.children].map((e) => e.className.split(' ')[0]);
		expect(kids.indexOf('crow-word')).toBeGreaterThan(-1);
		expect(kids.indexOf('crow-word')).toBeLessThan(kids.indexOf('crow-age'));
	});
	it('the rows are ONE grid (identity ChangeRow subgrid: mark, word, age at one x down the line); the side column is an fr share', () => {
		const src = readFileSync('src/lib/components/new/ChangesPlumb.svelte', 'utf8');
		expect(src).toContain('<ol class="plb-route change-rows">');
		expect(src).toContain('.plb-stop, .plb-rows { display: contents; }');
		expect(src).toContain('.plb { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);');
	});
});

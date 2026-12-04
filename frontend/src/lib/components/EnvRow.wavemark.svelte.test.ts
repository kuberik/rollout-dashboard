const state = vi.hoisted(() => ({ page: { url: new URL('http://localhost/rollouts/prod/x/x'), params: {}, route: { id: null }, status: 200, error: null, data: {}, form: null } }));
vi.mock('$app/state', () => state);
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/svelte';
import EnvRow from './EnvRow.svelte';

/* ?opt=wavemark | wavedots | wavebar (Luka 2026-12-04, "the split disc is weird"): every strip node draws exactly ONE mark object. Nodes of
   1, 2, 3 and 6 sites in mixed states; the count after the word is true of the sites it sums. */
type St = 'done' | 'checking' | 'deploying' | 'held' | 'failed';
const mk = (key: string, wave: number | null, state: St) => ({ key, name: key, wave, state, word: state, href: '/' + key });
const one = { key: 'dev', label: 'dev', word: 'Deploying', sites: [mk('dev', null, 'deploying')] };
const two = { key: 'staging', label: 'staging', word: 'Deploying', sites: [mk('us', 1, 'deploying'), mk('eu', 2, 'done')] };
const three = { key: 'test', label: 'test', word: 'Waiting', sites: [mk('us', 1, 'checking'), mk('eu', 2, 'held'), mk('ap', 2, 'done')] };
const six = { key: 'prod', label: 'prod', word: 'Failing', sites: [mk('us', 1, 'failed'), mk('eu', 2, 'deploying'), mk('de', 2, 'checking'), mk('ap', 3, 'held'), mk('jp', 3, 'done'), mk('br', 3, 'done')] };
const cells = [one, two, three, six];
const at = (opt: string | null) => (state.page.url = new URL('http://localhost/x' + (opt ? '?opt=' + opt : '')));
const box = (c: HTMLElement, t: string) => c.querySelector<HTMLElement>(`[data-tier="${t}"] .env-box`)!;
const counted = (c: HTMLElement, t: string) => box(c, t).querySelector('[data-env-count]')?.textContent?.trim();

describe('?opt=wavemark: one mark per node plus a true count', () => {
	it('each node draws exactly one mark, its most urgent site', () => {
		at('wavemark');
		const { container } = render(EnvRow, { cells, variant: 'film' });
		const kinds = Object.fromEntries(['dev', 'staging', 'test', 'prod'].map((t) => [t, [...box(container, t).querySelectorAll('svg[data-wave-mark]')].map((s) => s.getAttribute('data-kinds'))]));
		expect(kinds).toEqual({ dev: ['deploying'], staging: ['deploying'], test: ['held'], prod: ['failed'] });
	});
	it('the count says k of N for the shown state, and nothing for one site', () => {
		at('wavemark');
		const { container } = render(EnvRow, { cells, variant: 'film' });
		expect(counted(container, 'dev')).toBeUndefined();
		expect(counted(container, 'staging')).toBe('1 of 2');
		expect(counted(container, 'test')).toBe('1 of 3');
		expect(counted(container, 'prod')).toBe('1 of 6');
	});
	it('the count names what it counts: "Failing 1 of 6", the state word first in the strip\'s case, the count quiet (12/500 t-card-rollup, subtle ink)', () => {
		at('wavemark');
		const { container } = render(EnvRow, { cells, variant: 'film' });
		const c = box(container, 'prod').querySelector('[data-env-word-slot] [data-env-count]')!;
		expect(c.classList.contains('t-card-rollup')).toBe(true);
		expect(c.className).toMatch(/text-fg-subtle/);
		expect(c.previousElementSibling?.textContent).toBe('Failing');
		expect(box(container, 'test').querySelector('[data-env-word-slot] [data-env-phrase]')?.textContent).toBe('Waiting1 of 3');
	});
	it('sites that agree say the word alone, no count', () => {
		at('wavemark');
		const calm = { key: 'prod', label: 'prod', word: 'Deployed', sites: [mk('us', 1, 'done'), mk('eu', 2, 'done'), mk('ap', 2, 'done')] };
		const { container } = render(EnvRow, { cells: [calm], variant: 'film' });
		expect(box(container, 'prod').querySelector('[data-env-count]')).toBeNull();
		expect(box(container, 'prod').querySelector('[data-env-word-slot]')?.textContent).toMatch(/Deployed/);
	});
	it('the same node draws the same size at 2 sites and at 6 (one 16px mark)', () => {
		at('wavemark');
		const { container } = render(EnvRow, { cells, variant: 'film' });
		for (const t of ['staging', 'prod']) expect(box(container, t).querySelectorAll('[data-node-mark] > .nm-site')).toHaveLength(1);
	});
});

describe('?opt=wavemark: an approval reads with the approval mark, in one-site and many-site nodes alike', () => {
	it('draws the small held dot (no glyph in a pill, Luka 2026-12-04 13:27), is tagged an approval, and counts approvals', () => {
		at('wavemark');
		const ask = (key: string, sites: ReturnType<typeof mk>[]) => ({ key, label: key, word: 'Waiting', sites });
		const a = { ...mk('st', null, 'held'), state: 'approval' } as unknown as ReturnType<typeof mk>;
		const b = { ...mk('us', 1, 'done') };
		const c = { ...mk('eu', 2, 'held'), state: 'approval' } as unknown as ReturnType<typeof mk>;
		const { container } = render(EnvRow, { cells: [ask('staging', [a]), ask('prod', [b, c])], variant: 'film' });
		for (const t of ['staging', 'prod']) {
			expect(box(container, t).querySelector('[data-stage-state="approval"]')).not.toBeNull();
			expect(box(container, t).querySelector('[data-wave-mark] path[stroke]')).toBeNull();
		}
		expect(box(container, 'prod').querySelector('[data-env-word-slot] [data-env-phrase]')?.textContent).toBe('Waiting1 of 2');
	});
});

describe('?opt=wavedots: one mark object per node, a dot per site, at most 5 then +N', () => {
	it('dots in topology order, no pie anywhere', () => {
		at('wavedots');
		const { container } = render(EnvRow, { cells: [three], variant: 'film' });
		const ks = [...box(container, 'test').querySelectorAll('svg[data-wave-mark]')].map((s) => s.getAttribute('data-kinds'));
		expect(ks).toEqual(['checking', 'held', 'done']);
		expect(box(container, 'test').querySelectorAll('[data-node-mark]')).toHaveLength(1);
	});
	it('6 sites draw 5 dots and +1, and the failing site is among the 5', () => {
		at('wavedots');
		const { container } = render(EnvRow, { cells: [six], variant: 'film' });
		const ks = [...box(container, 'prod').querySelectorAll('svg[data-wave-mark]')].map((s) => s.getAttribute('data-kinds'));
		expect(ks).toHaveLength(5);
		expect(ks).toContain('failed');
		expect(box(container, 'prod').querySelector('[data-node-more]')?.textContent).toBe('+1 more');
	});
});

describe('?opt=wavebar: one bar per multi-site node, a segment per site, fixed width', () => {
	it('draws a bar with one segment per site and no per-wave pies', () => {
		at('wavebar');
		const { container } = render(EnvRow, { cells, variant: 'film' });
		for (const [t, n] of [['staging', 2], ['test', 3], ['prod', 6]] as const) {
			expect(box(container, t).querySelectorAll('[data-node-bar]')).toHaveLength(1);
			expect(box(container, t).querySelectorAll('[data-node-bar] > *')).toHaveLength(n);
			expect(box(container, t).querySelectorAll('svg[data-wave-mark]')).toHaveLength(0);
		}
		expect([...box(container, 'prod').querySelectorAll('[data-node-bar] > *')].map((e) => e.getAttribute('data-stage-state'))).toEqual(['failed', 'deploying', 'checking', 'held', 'done', 'done']);
		/* a one-site node keeps its one mark */
		expect(box(container, 'dev').querySelectorAll('svg[data-wave-mark]')).toHaveLength(1);
	});
});

describe('without the flag nothing changes', () => {
	it('a multi-wave node still draws one pie per wave', () => {
		at(null);
		const { container } = render(EnvRow, { cells: [six], variant: 'film' });
		expect(box(container, 'prod').querySelectorAll('svg[data-wave-mark]')).toHaveLength(3);
		expect(box(container, 'prod').querySelector('[data-node-mark]')).toBeNull();
	});
});

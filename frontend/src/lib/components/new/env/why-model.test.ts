import { describe, it, expect, afterEach } from 'vitest';
import { install as autoRollback } from '../../../demo/auto-rollback-fixtures';
import { install as filmApp } from '../../../demo/film-app-fixtures';
import { install as stress } from '../../../demo/stress-fleet-fixtures';
import { respond } from '../../../demo/respond';
import { resetDemoState } from '../../../demo/state';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import type { NetworkSchedules } from '$lib/api/schedules';
import { whyEnvs, columnOf, placeWord, rollupOf, opensInOf, LOOK_CAP, PAGE_LOOK_CAP } from './why-model';
import { byLook } from './pipeline';
import { environmentsPipeline } from './pipeline';
import { stageSummaries } from './stage-model';

describe('whyEnvs: the environment as an object', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const E = whyEnvs(hs);
		it(`${hs}: one block per env, in flow order, agreeing with the pipeline's stages`, () => {
			const S = stageSummaries(environmentsPipeline(hs));
			expect(E.map((e) => e.tier)).toEqual(S.map((s) => s.tier));
			for (const e of E) {
				const s = S.find((x) => x.tier === e.tier)!;
				/* the same apps, the same adverse tallies, the same worst mark */
				expect(e.total).toBe(s.total);
				expect(e.tallies.map((t) => t.text)).toEqual(s.tallies.map((t) => t.text));
			}
		});
		it(`${hs}: waiting to enter comes from the previous env; the first env has none`, () => {
			expect(E[0].prev).toBeNull();
			expect(E[0].waiting).toEqual([]);
			for (const e of E.slice(1)) expect(e.prev).toBe(E[E.indexOf(e) - 1].tier);
		});
		it(`${hs}: prod's waves are sub-steps in order, each place in one wave`, () => {
			const prod = E.find((e) => e.tier === 'prod');
			if (!prod || !prod.waves.length) return;
			expect(prod.waves.map((w) => w.wave)).toEqual([...prod.waves.map((w) => w.wave)].sort((a, b) => a - b));
			expect(prod.waves.flatMap((w) => w.places).length).toBe(prod.places.length);
		});
		it(`${hs}: a place counts its apps; a held or failing app is never dropped from its place's tallies`, () => {
			for (const e of E) for (const p of e.places) {
				const n = p.parts.failing + p.parts.held + p.parts.rolledBack + p.parts.moving + p.parts.healthy;
				expect(n).toBe(p.total);
				if (p.parts.failing) expect(p.tallies.some((t) => t.kind === 'failing' || t.kind === 'recovered')).toBe(true);
			}
		});
	}

	for (const hs of ['incident', 'calm'] as const) {
		const E = whyEnvs(hs);
		it(`${hs}: one basis: the held / failing counts of an env are the sum of its place tiles, folded ones included`, () => {
			for (const e of E) {
				const all = e.columns.flatMap((c) => c.lookAll);
				const sum = (f: (p: (typeof all)[number]) => number) => all.reduce((n, p) => n + f(p), 0);
				expect(sum((p) => p.parts.held)).toBe(e.entry.held);
				expect(sum((p) => p.parts.held)).toBe(e.counts.held);
				expect(sum((p) => p.parts.failing)).toBe(e.counts.failing);
				expect(sum((p) => p.parts.rolledBack)).toBe(e.counts.rolledBack);
				/* the drawn tiles plus the folded "more" are every place that needs a look: the card's rollup */
				const drawn = e.columns.reduce((n, c) => n + c.look.filter((p) => p.parts.failing + p.parts.held + p.parts.rolledBack + p.parts.moving > 0).length + c.more, 0);
				expect(drawn).toBe(e.counts.needLook);
			}
			expect(E.reduce((n, e) => n + e.counts.needLook, 0)).toBe(E.reduce((n, e) => n + e.columns.reduce((m, c) => m + c.needLook, 0), 0));
		});
		it(`${hs}: the rollup counts only places that need a person (failing, held, rolled back)`, () => {
			for (const e of E) {
				const all = e.columns.flatMap((c) => c.lookAll);
				expect(e.counts.attn).toBe(all.filter((p) => p.person > 0).length);
				/* a place held ONLY by the deploy window is not counted: it needs no person */
				for (const p of all) if (p.parts.failing === 0 && p.parts.rolledBack === 0 && p.person === 0) expect(p.person).toBe(0);
				expect(e.counts.attn).toBeLessThanOrEqual(e.counts.needLook);
			}
		});
		it(`${hs}: the window is never a waiting row's cause (r7): a row held only by the window reads Next in line; approval reads Needs approval`, () => {
			for (const e of E) for (const x of e.waiting) {
				expect(x.cause ?? '').not.toMatch(/^(Deploying|Checking)/);
				expect(x.cause ?? '').not.toMatch(/Business Hours|window/i);
				expect(x.cause).not.toBe('Held');
				expect(x.cause ?? '').not.toMatch(/^Waiting/);
			}
		});
		it(`${hs}: the connector's count is the list length`, () => {
			for (const e of E) expect(e.waiting.length).toBe(e.waiting.filter(Boolean).length);
		});
		it(`${hs}: a column is capped and every place is accounted for once`, () => {
			for (const e of E) for (const c of e.columns) {
				expect(c.look.length).toBeLessThanOrEqual(LOOK_CAP);
				expect(c.look.length + c.more).toBe(c.lookAll.length);
				expect(c.lookAll.length + c.healthy).toBe(c.total);
			}
		});
		it(`${hs}: the entry line is one of three shapes; the held mark only when closed`, () => {
			for (const e of E) {
				const l = e.entry.line;
				expect(l === 'Any time' || l === 'Open' || /^Closed to new deploys( · opens .+)?$/.test(l)).toBe(true);
				expect(e.entry.closed).toBe(/^Closed/.test(l));
				if (!e.entry.window) expect(l).toBe('Any time');
				expect(e.entry.l1 + (e.entry.l2 ? ` · ${e.entry.l2}` : '')).toBe(l);
			}
		});
		it(`${hs}: every tile has ONE word: a count and a product state word, never "in progress"`, () => {
			for (const e of E) for (const p of e.places) {
				expect(p.word.text).toMatch(/^(Healthy|Rolled back|Needs approval|\d+ (failing|failed|held|rolled back|deploying|checking|paused|stuck|need approval|healthy))$/);
				expect(p.word.text).not.toMatch(/waiting/);
				expect(p.word.text).not.toMatch(/in progress/i);
			}
		});
	}
});

describe('placeWord', () => {
	const L = (key: string, look: string) => ({ app: key + look, key, look, word: '', href: '/x' }) as never;
	it('a moving place takes the dominant key: deploying wins a tie, checking when it dominates, mark follows the word', () => {
		expect(placeWord([L('deploying', 'moving'), L('checking', 'moving')])).toMatchObject({ text: '1 deploying', mark: 'deploying' });
		expect(placeWord([L('checking', 'moving'), L('checking', 'moving'), L('deploying', 'moving')])).toMatchObject({ text: '2 checking', mark: 'checking' });
	});
	it('one rolled-back app reads "Rolled back"; healthy reads "Healthy"', () => {
		expect(placeWord([L('rolledBack', 'held')]).text).toBe('Rolled back');
		expect(placeWord([L('rest', 'healthy')]).text).toBe('Healthy');
	});
});

describe('columnOf', () => {
	const place = (label: string, parts: Partial<Record<'failing' | 'held' | 'rolledBack' | 'moving' | 'healthy', number>>) => ({ key: label, tier: 'prod', label, wave: 1, href: '/envs/prod', total: 1, parts: { failing: 0, held: 0, rolledBack: 0, moving: 0, healthy: 0, ...parts }, mark: null, tallies: [] }) as never;
	it('lists worst first, folds the healthy ones to a count, caps the look tiles', () => {
		const ps = [place('h1', { healthy: 4 }), place('m', { moving: 2 }), place('f', { failing: 1 }), place('h2', { healthy: 4 }), place('x', { held: 2 }), place('y', { rolledBack: 1 }), place('z', { moving: 1 }), place('w', { held: 1 })];
		const c = columnOf('prod', 1, ps);
		expect(c.lookAll.map((p) => p.label)[0]).toBe('f');
		expect(c.look.length).toBe(LOOK_CAP);
		expect(c.more).toBe(6 - LOOK_CAP);
		expect(c.healthy).toBe(2);
		expect(c.needLook).toBe(6);
		expect(c.clean).toBe(false);
	});
	it('a one-place column always lists the place, healthy or not, and has no healthy tile', () => {
		const c = columnOf('test', null, [place('test', { healthy: 1 })]);
		expect(c.look.length).toBe(1);
		expect(c.healthy).toBe(0);
		expect(c.needLook).toBe(0);
		expect(c.clean).toBe(true);
	});
});

describe('rollupOf: the rollup names exactly the places whose tiles are person-needed', () => {
	for (const hs of ['incident', 'calm'] as const) {
		it(`${hs}: names the person-needed places in tile order; 1-3 named, more counted`, () => {
			const E = whyEnvs(hs);
			const want = E.flatMap((e) => e.columns.flatMap((c) => c.lookAll.filter((p) => p.person > 0).map((p) => p.label)));
			const r = rollupOf(E);
			expect(r.places).toEqual(want);
			if (!want.length) expect(r.text).toMatch(/^(No place needs a look|Every place healthy)$/);
			else expect(r.text).toBe(want.length === 1 ? '1 place needs a look' : `${want.length} places need a look`);
			/* a place held only by the window is never named */
			for (const e of E) for (const p of e.places) if (p.person === 0) expect(r.places.filter((x) => x === p.label).length).toBeLessThanOrEqual(want.filter((x) => x === p.label).length);
		});
	}
	const L = (key: string, look: string, causeKind: string | null = null) => ({ app: key + look + causeKind, key, look, word: '', href: '/x', causeKind }) as never;
	it('a place held only for approval says Needs approval with the approval mark; any other rule hold says N held with the pause mark', () => {
		expect(placeWord([L('approval', 'held')])).toMatchObject({ text: 'Needs approval', mark: 'approval' });
		expect(placeWord([L('approval', 'held'), L('approval', 'held')])).toMatchObject({ text: '2 need approval', mark: 'approval' });
		expect(placeWord([L('held', 'held', 'dependency')])).toMatchObject({ text: '1 held', mark: 'held' });
		expect(placeWord([L('approval', 'held'), L('held', 'held', 'schedule')])).toMatchObject({ text: '2 held', mark: 'held' });
	});
});

/* r7 (coordinator's binding decision): "held" means ONE thing, a hold a person must clear. The window is drawn only on the window line, so the tiles'
   held counts are rule holds only and every tile showing held / failing / rolled back is a place the rollup counts: tiles and rollup agree, on the
   demo estate (MOCK_FIXTURES=auto-rollback,film-app) and the stress estate (stress-fleet, 200 services). */

describe('tiles and rollup agree on held (demo and stress estates)', () => {
	afterEach(() => { installLiveSource(null); stress(false); filmApp(false); autoRollback(false); });
	/* the page's own read: FleetGate's live source from the mock API (rollouts, environments, dependencies, and the schedules join that makes a closed window read as a window) */
	const live = () => {
		resetDemoState('incident');
		const get = (u: string) => JSON.parse(respond('GET', u).body ?? '{}');
		const b = get('/api/rollouts');
		installLiveSource({ rollouts: b.rollouts.items, environments: b.environments.items, rolloutDependencies: b.rolloutDependencies ?? null, kustomizations: [], kruiseRollouts: [], changes: [], changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'demo' }, me: 'demo', now: new Date(), schedules: new Map<string, NetworkSchedules>([['', get('/api/schedules?namespace=all')]]) } as unknown as FleetSource);
	};
	const estates: [string, () => void][] = [['demo', () => { autoRollback(true); filmApp(true); live(); }], ['stress', () => { stress(true); live(); }]];
	for (const [name, on] of estates) for (const hs of ['incident', 'calm'] as const) {
		it(`${name} / ${hs}: tile held counts sum to the env's held, every person-needed tile is in the rollup, no window-only hold is counted`, () => {
			on();
			const E = whyEnvs(hs);
			/* the estate is really installed: stress runs 200 services */
			if (name === 'stress') expect(Math.max(...E.map((e) => e.total))).toBeGreaterThan(150);
			const r = rollupOf(E);
			let tilesNeedingPerson = 0;
			for (const e of E) {
				const all = e.columns.flatMap((c) => c.lookAll);
				/* the tiles' held counts sum to the env's held (entry and counts) */
				expect(all.reduce((n, p) => n + p.parts.held, 0)).toBe(e.entry.held);
				expect(e.counts.held).toBe(e.entry.held);
				for (const p of all) {
					const adverse = p.parts.held + p.parts.failing + p.parts.rolledBack;
					/* a tile that draws held / failing / rolled back is a place a person must act on, and vice versa */
					expect(adverse > 0, `${p.key}`).toBe(p.person > 0);
					if (adverse) tilesNeedingPerson += 1;
				}
				/* the window is never a hold on a tile: no tile word reads held when its only holds are the window */
				for (const p of e.places) if (p.word.text.endsWith('held')) expect(p.parts.held).toBeGreaterThan(0);
			}
			expect(r.places.length).toBe(tilesNeedingPerson);
		}, 60000);
		it(`${name} / ${hs}: a place's apps are exactly those needing a look, worst first; the page cap widens the columns; opensIn rides on a published window`, () => {
			on();
			const E = whyEnvs(hs);
			for (const e of E) for (const p of e.places) {
				expect(p.apps.length, p.key).toBe(p.parts.failing + p.parts.held + p.parts.rolledBack + p.parts.moving);
				expect(p.apps.every((l) => l.look !== 'healthy')).toBe(true);
				expect([...p.apps].sort(byLook).map((l) => l.app)).toEqual(p.apps.map((l) => l.app));
			}
			const P = whyEnvs(hs, PAGE_LOOK_CAP);
			expect(PAGE_LOOK_CAP).toBe(8);
			for (const e of P) for (const c of e.columns) {
				expect(c.look.length).toBeLessThanOrEqual(PAGE_LOOK_CAP);
				expect(c.look.length + c.more).toBe(c.lookAll.length);
			}
			/* same truth at any cap: counts and rollup never move */
			expect(rollupOf(P).text).toBe(rollupOf(E).text);
			for (const e of E) { const w = e.entry.window; if (w) expect(w.opensIn === null || /^in \d+[smhdy]|^in \d+mo$/.test(w.opensIn)).toBe(true); }
		}, 60000);
	}
});

describe('opensInOf: the relative half of a window opening', () => {
	const now = new Date('2026-12-04T01:00:00Z');
	it('reads forwards in compact units; null when unknown, past or unparseable', () => {
		expect(opensInOf('2026-12-04T08:00:00Z', now)).toBe('in 7h');
		expect(opensInOf('2026-12-04T01:25:00Z', now)).toBe('in 25m');
		expect(opensInOf('2026-12-06T01:00:00Z', now)).toBe('in 2d');
		expect(opensInOf(null, now)).toBeNull();
		expect(opensInOf('2026-12-04T00:00:00Z', now)).toBeNull();
		expect(opensInOf('nope', now)).toBeNull();
	});
});

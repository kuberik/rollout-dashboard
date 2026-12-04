import { describe, it, expect } from 'vitest';
import { chooseMoving, nowMoving, movingEnvOnly, nextWaveHrefs } from './now-moving';
import { homeFilm } from '../home-film';

const r = (app: string, regions: number, since: string, mine = false, group = 'moving') => ({ app, group, regions: Array(regions).fill('x'), since, change: { mine } });
const T = '2026-01-01T10:00:00Z';

describe('now moving: which rollout', () => {
	it('a coherent app (one build story) wins over a bigger or the viewer’s own', () => {
		const rows = [r('a', 5, T), r('b', 1, T, true), r('c', 1, T)];
		expect(chooseMoving(['a', 'b', 'c'], rows, (x) => ({ coherent: x === 'c', size: 2, rows: 1 })).pick?.app).toBe('c');
	});
	it('among coherent apps the one with the most places drawn wins over the viewer’s own', () => {
		const size: Record<string, number> = { a: 2, b: 5 };
		expect(chooseMoving(['a', 'b'], [r('a', 1, T, true), r('b', 1, T)], (x) => ({ coherent: true, size: size[x], rows: 2 })).pick?.app).toBe('b');
	});
	it('then the viewer’s own moving change wins over a bigger one', () => {
		expect(chooseMoving(['a', 'b'], [r('a', 5, T), r('b', 1, '2026-01-01T09:00:00Z', true)]).pick?.app).toBe('b');
	});
	it('else the app with the most places; ties go to the newest start', () => {
		expect(chooseMoving(['a', 'b'], [r('a', 1, T), r('b', 3, '2026-01-01T09:00:00Z')]).pick?.app).toBe('b');
		expect(chooseMoving(['a', 'b'], [r('a', 2, '2026-01-01T09:00:00Z'), r('b', 2, T)]).pick?.app).toBe('b');
	});
	it('only Fleet’s moving apps are candidates; more = the others; a folded row counts its regions', () => {
		const c = chooseMoving(['a', 'b'], [r('a', 3, T), r('a', 1, T), r('b', 1, T), r('x', 9, T), r('c', 9, T, false, 'failed')]);
		expect(c.pick).toMatchObject({ app: 'a', places: 4 });
		expect(c.more).toBe(1);
	});
	it('nothing moving: no pick, no more', () => { expect(chooseMoving([], [r('c', 1, T, false, 'held')])).toEqual({ pick: null, more: 0 }); });
	for (const hs of ['incident', 'calm', 'quiet'] as const) it(`${hs}: the default mock decides without throwing; calm keeps a last deploy`, () => {
		const m = nowMoving(hs as never, homeFilm(hs as never));
		expect(m.more).toBeGreaterThanOrEqual(0);
		if (!m.pick) expect(m.calm === null || typeof m.calm.age === 'string').toBe(true);
	});
});

describe('now moving: only the env that is moving is drawn', () => {
	const pl = (tier: string, name: string, state: string, live = false) => ({ tier, name, state, live, app: 'a', href: `/${tier}/${name}` });
	const col = (tier: string, wave: number | null) => ({ key: `${tier}:${wave}`, tier, wave, label: tier, multi: wave !== null });
	const st = (cols: ReturnType<typeof col>[], cells: ReturnType<typeof pl>[][]) => ({ columns: cols, lanes: [{ app: 'a', cells: cells.map((p) => ({ places: p })) }], rollup: { text: '', parts: [] } }) as never;
	it('keeps the tier of the live place; earlier done envs and later ones are dropped', () => {
		const { stages, lone } = movingEnvOnly(st([col('dev', null), col('prod', 1), col('prod', 2)], [[pl('dev', 'dev', 'deployed')], [pl('prod', 'us-east-1', 'deploying', true), pl('prod', 'us-east-2', 'checking')], [pl('prod', 'eu-west-1', 'notreached')]]));
		expect(stages.columns.map((c) => c.key)).toEqual(['prod:1', 'prod:2']);
		expect(stages.lanes[0].cells.flatMap((c) => c?.places ?? []).map((p) => p.tier)).toEqual(['prod', 'prod', 'prod']);
		expect(lone).toBe(false);
	});
	it('no live place: the first place in flight; a lone same-named place drops the env tag', () => {
		const r = movingEnvOnly(st([col('dev', null), col('staging', null)], [[pl('dev', 'dev', 'deployed')], [pl('staging', 'staging', 'held')]]));
		expect(r.stages.columns.map((c) => c.tier)).toEqual(['staging']);
		expect(r.lone).toBe(true);
	});
});

describe('nextWaveHrefs (r4: the next wave countdown sits on the tiles it starts)', () => {
	const pl = (href: string, state: string) => ({ href, state }) as never;
	const st = (cols: { tier: string; places: [string, string][] }[]) => ({
		columns: cols.map((c, i) => ({ key: String(i), tier: c.tier, wave: i + 1, label: c.tier, multi: true })),
		lanes: [{ app: 'a', cells: cols.map((c) => ({ places: c.places.map(([h, s]) => pl(h, s)) })) }],
		rollup: { text: '', parts: [] }
	}) as never;
	it('returns the first all-waiting wave after one that started', () => {
		const s = st([{ tier: 'prod', places: [['u1', 'deploying'], ['u2', 'checking']] }, { tier: 'prod', places: [['e1', 'notreached']] }, { tier: 'prod', places: [['a1', 'notreached']] }]);
		expect([...nextWaveHrefs(s, 'prod')]).toEqual(['e1']);
	});
	it('nothing when no wave has started', () => {
		const s = st([{ tier: 'prod', places: [['u1', 'notreached']] }, { tier: 'prod', places: [['e1', 'notreached']] }]);
		expect(nextWaveHrefs(s, 'prod').size).toBe(0);
	});
});

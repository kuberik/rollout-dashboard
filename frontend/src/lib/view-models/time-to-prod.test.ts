import { describe, expect, it } from 'vitest';
import { appTtp, buildTtp, fmtSpan, medianTtp, type TtpInput } from './time-to-prod';

const T0 = Date.parse('2026-12-16T00:00:00Z');
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const base = (o: Partial<TtpInput> = {}): TtpInput => ({ mergedAt: at(0), tiers: [], holds: [], now: T0 + 600 * 60_000, ...o });

describe('fmtSpan', () => {
	it('spells like the rest of the page (no zero padding, whole days)', () => {
		expect(fmtSpan(20_000)).toBe('<1m');
		expect(fmtSpan(52 * 60_000)).toBe('52m');
		expect(fmtSpan(186 * 60_000)).toBe('3h 6m');
		expect(fmtSpan(20 * 3_600_000)).toBe('20h');
		expect(fmtSpan(52 * 3_600_000)).toBe('2d');
	});
});

describe('buildTtp', () => {
	it('draws review, release, each tier from its first deploy, and the prod tick', () => {
		const vm = buildTtp(base({ openedAt: at(-1200), releasedAt: at(12), tiers: [{ tier: 'dev', at: at(20) }, { tier: 'staging', at: at(82) }, { tier: 'prod', at: at(412) }], prodAt: at(412), prod: { done: 3, of: 5 } }))!;
		expect(vm.rows.map((r) => r.key)).toEqual(['review', 'release', 'env:dev', 'env:staging', 'prod']);
		expect(vm.toProdMs).toBe(412 * 60_000);
		const dev = vm.rows.find((r) => r.key === 'env:dev')!;
		expect(dev.startMs).toBe(12 * 60_000); // the hand-off from the release is the first stage's
		expect(dev.durMs).toBe(70 * 60_000); // until staging starts
		const sum = vm.rows.filter((r) => r.kind === 'release' || r.kind === 'env').reduce((n, r) => (r.kind === 'release' ? n + r.durMs : n + r.durMs), 0);
		expect(sum).toBe(vm.toProdMs);
		expect(vm.rows.find((r) => r.key === 'prod')!.durMs).toBe(0);
		expect(vm.rows.find((r) => r.key === 'prod')!.regions).toEqual({ done: 3, of: 5 });
	});
	it('a waiting approval is the hatched tail of the stage the build sits in, never its own row', () => {
		const vm = buildTtp(base({ tiers: [{ tier: 'staging', at: at(100) }], holds: [{ tier: 'prod', kind: 'approval', since: at(170) }] }))!;
		expect(vm.rows.map((r) => r.key)).toEqual(['env:staging']);
		const s = vm.rows[0];
		expect(s).toMatchObject({ open: true, waitKind: 'approval' });
		expect(s.durMs).toBe(500 * 60_000);
		expect(s.waitMs).toBe(430 * 60_000);
	});
	it('an approval before any deploy hatches the gated tier', () => {
		const vm = buildTtp(base({ holds: [{ tier: 'dev', kind: 'approval', since: at(30) }] }))!;
		expect(vm.rows).toHaveLength(1);
		expect(vm.rows[0]).toMatchObject({ key: 'env:dev', waitKind: 'approval', open: true });
	});
	it('an approval for a later prod region is not a stage of the time to first prod', () => {
		const vm = buildTtp(base({ tiers: [{ tier: 'prod', at: at(100) }], prodAt: at(100), holds: [{ tier: 'prod', kind: 'approval', since: at(30) }] }))!;
		expect(vm.rows.every((r) => r.waitMs === 0)).toBe(true);
	});
	it('a hold on leaving a stage is the hatched tail of that stage', () => {
		const vm = buildTtp(base({ tiers: [{ tier: 'staging', at: at(0) }, { tier: 'prod', at: at(100) }], prodAt: at(100), holds: [{ tier: 'prod', kind: 'held', since: at(65) }] }))!;
		const s = vm.rows.find((r) => r.key === 'env:staging')!;
		expect(s.waitMs).toBe(35 * 60_000);
		expect(s.durMs).toBe(100 * 60_000);
	});
	it('a change not in prod reads since merge, and its last stage is open', () => {
		const vm = buildTtp(base({ tiers: [{ tier: 'dev', at: at(10) }] }))!;
		expect(vm.toProdMs).toBeNull();
		expect(vm.rows.at(-1)!.open).toBe(true);
		expect(vm.rows.at(-1)!.durMs).toBe(590 * 60_000);
	});
	it('a change only held, nothing deployed, still shows where', () => {
		const vm = buildTtp(base({ holds: [{ tier: 'staging', kind: 'held', since: at(60) }] }))!;
		expect(vm.rows).toHaveLength(1);
		expect(vm.rows[0]).toMatchObject({ key: 'env:staging', open: true, waitMs: vm.rows[0].durMs });
	});
	it('no merge time, no card', () => {
		expect(buildTtp(base({ mergedAt: 'nope' }))).toBeNull();
	});
});

describe('medianTtp', () => {
	const mk = (dev: number, total: number) => buildTtp(base({ tiers: [{ tier: 'dev', at: at(5) }, { tier: 'prod', at: at(5 + dev) }], prodAt: at(total), releasedAt: at(5) }))!;
	it('draws the median change and counts only changes that reached prod', () => {
		const m = medianTtp([mk(60, 100), mk(120, 200), mk(90, 150), buildTtp(base({ tiers: [{ tier: 'dev', at: at(5) }] }))!])!;
		expect(m.n).toBe(3);
		expect(m.vm.toProdMs).toBe(150 * 60_000);
		expect(m.trend!.values).toEqual([100 * 60_000, 200 * 60_000, 150 * 60_000]);
	});
	it('no sparkline under three changes', () => {
		expect(medianTtp([mk(60, 100), mk(90, 150)])!.trend).toBeNull();
	});
});

describe('appTtp', () => {
	const mk = (total: number) => buildTtp(base({ tiers: [{ tier: 'dev', at: at(5) }, { tier: 'prod', at: at(total) }], prodAt: at(total), prod: { done: 1, of: 3 } }))!;
	it('says last change below three, and draws its first prod with no fan-out tail', () => {
		const a = appTtp([mk(100), mk(150)])!;
		expect(a.qualifier).toBe('last change');
		expect(a.vm.toProdMs).toBe(150 * 60_000);
		const p = a.vm.rows.find((r) => r.kind === 'prod')!;
		expect(p.durMs).toBe(0);
		expect(p.regions).toBeUndefined();
	});
	it('says median of N from three', () => {
		expect(appTtp([mk(100), mk(150), mk(200)])!.qualifier).toBe('median of 3');
	});
	it('nothing reached prod, no card', () => {
		expect(appTtp([buildTtp(base({ tiers: [{ tier: 'dev', at: at(5) }] }))!])).toBeNull();
	});
});

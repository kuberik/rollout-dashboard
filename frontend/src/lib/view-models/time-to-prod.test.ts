import { describe, expect, it } from 'vitest';
import { appTtp, buildTtp, fmtSpan, medianTtp, TTP_PHRASE, type TtpInput, type TtpPlace } from './time-to-prod';

const T0 = Date.parse('2026-12-16T00:00:00Z');
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const M = 60_000;
const base = (o: Partial<TtpInput> = {}): TtpInput => ({ mergedAt: at(0), places: [], holds: [], now: T0 + 600 * M, ...o });
/** a place: deployed at d, healthy h minutes later, bake finished b minutes later */
const pl = (tier: string, d: number, h: number | null = 2, b: number | null = 10): TtpPlace => ({ tier, at: at(d), healthyAt: h == null ? null : at(d + h), bakedAt: b == null ? null : at(d + b) });
const row = (vm: ReturnType<typeof buildTtp>, k: string) => vm!.rows.find((r) => r.key === k)!;

describe('fmtSpan', () => {
	it('spells like the rest of the page (no zero padding, whole days)', () => {
		expect(fmtSpan(20_000)).toBe('<1m');
		expect(fmtSpan(52 * M)).toBe('52m');
		expect(fmtSpan(186 * M)).toBe('3h 6m');
		expect(fmtSpan(20 * 3_600_000)).toBe('20h');
		expect(fmtSpan(52 * 3_600_000)).toBe('2d');
	});
});

describe('buildTtp', () => {
	it('starts at ready: Merge, Release, each tier, and Prod as a bar to its first healthy', () => {
		const vm = buildTtp(base({ readyAt: at(-40), readySource: 'merge_queue', releasedAt: at(12), places: [pl('dev', 20, 3, 10), pl('staging', 82, 4, 30), pl('prod', 412, 6, 60), pl('prod', 430, 2, 40)] }))!;
		expect(vm.rows.map((r) => r.key)).toEqual(['merge', 'release', 'env:dev', 'env:staging', 'prod']);
		expect(row(vm, 'merge')).toMatchObject({ startMs: 0, durMs: 40 * M });
		expect(row(vm, 'release')).toMatchObject({ startMs: 40 * M, durMs: 12 * M });
		/* the hand-off (release 12m -> first deploy 20m) belongs to dev: the bars tile */
		expect(row(vm, 'env:dev')).toMatchObject({ startMs: 52 * M, durMs: 70 * M });
		/* prod: first prod deploy (412) -> healthy (418) */
		expect(row(vm, 'prod')).toMatchObject({ startMs: 452 * M, durMs: 6 * M, open: false });
		expect(vm.toProdMs).toBe(458 * M);
		expect(vm.readySource).toBe('merge_queue');
		const sum = vm.rows.reduce((a, r) => a + r.durMs, 0);
		expect(sum).toBe(vm.toProdMs);
	});

	it('a wait is bake end -> the next tier deploy, neutral when it is in the past', () => {
		const vm = buildTtp(base({ places: [pl('staging', 0, 3, 20), pl('prod', 100, 5, 30)] }))!;
		expect(row(vm, 'env:staging')).toMatchObject({ durMs: 100 * M, waitMs: 80 * M, waitKind: 'wait' });
	});

	it('no wait when the next tier started before the bake ended', () => {
		const vm = buildTtp(base({ places: [pl('dev', 0, 2, 30), pl('staging', 20)] }))!;
		expect(row(vm, 'env:dev')).toMatchObject({ waitMs: 0 });
		expect(row(vm, 'env:dev').waitKind).toBeUndefined();
	});

	it('a hold still active names its kind on the open stage (approval keeps its distinction)', () => {
		const vm = buildTtp(base({ places: [pl('staging', 100, 3, 20)], holds: [{ tier: 'prod', kind: 'approval', since: at(125) }] }))!;
		/* no release instant: the first stage starts at the merge */
		expect(row(vm, 'env:staging')).toMatchObject({ open: true, startMs: 0, durMs: 600 * M, waitMs: 480 * M, waitKind: 'approval' });
		expect(vm.toProdMs).toBeNull();
		expect(vm.sinceMs).toBe(600 * M);
	});

	it('an open stage still baking has no wait', () => {
		const vm = buildTtp(base({ places: [pl('dev', 590, 2, null)] }))!;
		expect(row(vm, 'env:dev')).toMatchObject({ open: true, waitMs: 0 });
	});

	it('with no bake end recorded, an active hold starts the wait at its own clock', () => {
		const vm = buildTtp(base({ places: [pl('staging', 0, null, null)], holds: [{ tier: 'prod', kind: 'held', since: at(400) }] }))!;
		expect(row(vm, 'env:staging')).toMatchObject({ waitMs: 200 * M, waitKind: 'held' });
	});

	it('held before any deploy: the tier the hold is on, all hatched', () => {
		const vm = buildTtp(base({ releasedAt: at(10), holds: [{ tier: 'dev', kind: 'held', since: at(30) }] }))!;
		expect(row(vm, 'env:dev')).toMatchObject({ startMs: 10 * M, durMs: 590 * M, waitMs: 590 * M, waitKind: 'held', open: true });
	});

	it('prod deploying but not healthy yet: an open bar, no figure', () => {
		const vm = buildTtp(base({ places: [pl('staging', 0), pl('prod', 580, null, null)] }))!;
		expect(row(vm, 'prod')).toMatchObject({ open: true, startMs: 580 * M, durMs: 20 * M });
		expect(vm.toProdMs).toBeNull();
	});

	it('ready unknown or equal to the merge: no Merge row, the axis starts at the merge', () => {
		expect(buildTtp(base({ places: [pl('dev', 5)] }))!.rows[0].key).toBe('env:dev');
		const same = buildTtp(base({ readyAt: at(0), readySource: null, places: [pl('dev', 5)] }))!;
		expect(same.rows.some((r) => r.kind === 'merge')).toBe(false);
		expect(same.readySource).toBeNull();
	});

	it('never draws a Review stage', () => {
		const vm = buildTtp(base({ readyAt: at(-30), readySource: 'approval', places: [pl('prod', 10)] }))!;
		expect(vm.rows.map((r) => r.kind)).toEqual(['merge', 'prod']);
	});

	it('returns null for an unparseable merge', () => {
		expect(buildTtp(base({ mergedAt: 'nope' }))).toBeNull();
	});

	it('names the metric Ready -> prod', () => {
		expect(TTP_PHRASE).toBe('Ready → prod');
	});
});

describe('medianTtp', () => {
	const mk = (total: number) => buildTtp(base({ places: [pl('dev', 5), pl('prod', total - 2, 2)] }))!;
	it('draws the median change as it was, and a trend from three', () => {
		const m = medianTtp([mk(100), mk(200), mk(150), buildTtp(base({ places: [pl('dev', 5)] }))!])!;
		expect(m.n).toBe(3);
		expect(m.vm.toProdMs).toBe(150 * M);
		expect(m.trend).toMatchObject({ values: [100 * M, 200 * M, 150 * M], latest: 150 * M, median: 150 * M });
	});
	it('no trend below three', () => {
		expect(medianTtp([mk(100), mk(150)])!.trend).toBeNull();
	});
});

describe('appTtp', () => {
	const mk = (total: number) => buildTtp(base({ places: [pl('dev', 5), pl('prod', total - 2, 2)] }))!;
	it('below three reached prod: the last change, never a median of one', () => {
		const a = appTtp([mk(100), mk(150)])!;
		expect(a.qualifier).toBe('last change');
		expect(a.vm.toProdMs).toBe(150 * M);
		expect(a.trend).toBeNull();
	});
	it('from three: the median of N', () => {
		expect(appTtp([mk(100), mk(150), mk(200)])!.qualifier).toBe('median of 3');
	});
	it('nothing reached prod: no card', () => {
		expect(appTtp([buildTtp(base({ places: [pl('dev', 5)] }))!])).toBeNull();
	});
});

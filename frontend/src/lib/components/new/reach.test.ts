import { describe, it, expect } from 'vitest';
import { containsBuild, placeReach, type Deploy } from './reach';

/* the change #28 merged as 4b9c2e1; 9d1f7a3 is the next build on the line (its ancestry includes 4b9c2e1); 88c0e51 is the build before the change */
const contained = ['4b9c2e1', '9d1f7a3'];
const own = '4b9c2e1';
const d = (rev: string, at: number, extra: Partial<Deploy> = {}): Deploy => ({ rev, at, ...extra });

describe('containsBuild', () => {
	it('is the change\'s own build or a newer build of the line, never an older one', () => {
		expect(containsBuild(contained, '4b9c2e1')).toBe(true);
		expect(containsBuild(contained, '9d1f7a3')).toBe(true);
		expect(containsBuild(contained, '88c0e51')).toBe(false);
	});
	it('a Custom build (off the release line) and a failed deploy never carry it', () => {
		expect(containsBuild(contained, '9d1f7a3', { onLine: false })).toBe(false);
		expect(containsBuild(contained, '9d1f7a3', { failed: true })).toBe(false);
	});
	it('takes a Set as well as a list', () => expect(containsBuild(new Set(contained), '9d1f7a3')).toBe(true));
});

describe('placeReach', () => {
	it('exact build deployed: reached at that deploy, not skipped', () => {
		const r = placeReach([d('88c0e51', 1), d('4b9c2e1', 5)], contained, own);
		expect(r).toMatchObject({ reached: true, at: 5, via: '4b9c2e1', skipped: false, runs: true, left: false });
	});
	it('skipped build: a newer containing build deployed counts, at ITS time, and says it skipped', () => {
		const r = placeReach([d('88c0e51', 1), d('9d1f7a3', 7)], contained, own);
		expect(r).toMatchObject({ reached: true, at: 7, via: '9d1f7a3', skipped: true, runs: true, left: false });
	});
	it('the first containing deploy is the time, not the latest', () => {
		const r = placeReach([d('88c0e51', 1), d('4b9c2e1', 5), d('9d1f7a3', 9)], contained, own);
		expect(r).toMatchObject({ at: 5, via: '4b9c2e1', skipped: false, runs: true });
	});
	it('only an older build deployed: not reached', () => {
		const r = placeReach([d('88c0e51', 1), d('88c0e51', 3)], contained, own);
		expect(r).toMatchObject({ reached: false, at: null, via: null, runs: false, left: false });
	});
	it('rolled back to an older build: it reached the place, then left it', () => {
		const r = placeReach([d('88c0e51', 1), d('9d1f7a3', 7), d('88c0e51', 9)], contained, own);
		expect(r).toMatchObject({ reached: true, at: 7, via: '9d1f7a3', skipped: true, runs: false, left: true, leftAt: 9 });
	});
	it('a failed deploy of a containing build does not reach; the later good one does', () => {
		const r = placeReach([d('88c0e51', 1), d('9d1f7a3', 4, { failed: true }), d('9d1f7a3', 6)], contained, own);
		expect(r).toMatchObject({ reached: true, at: 6, runs: true });
		expect(placeReach([d('9d1f7a3', 4, { failed: true })], contained, own).reached).toBe(false);
	});
	it('a Custom build on the line\'s sha never counts', () => {
		expect(placeReach([d('9d1f7a3', 4, { onLine: false })], contained, own).reached).toBe(false);
	});
	it('no deploys: not reached', () => expect(placeReach([], contained, own).reached).toBe(false));
});

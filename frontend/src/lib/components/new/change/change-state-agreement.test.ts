import { describe, it, expect } from 'vitest';
import { changes, placeHolds, type PlaceHold } from '../data';
import { stagesOf } from '../stages/stages-model';
import { appKeyOf, changeKeyOf, stageKeyOf } from '$lib/view-models/app-state-word';
import type { HomeState } from '../data';

/**
 * Same build, one state (changes-r6): the change page's pill and strip words read `changeKeyOf` (view-models/app-state-word.ts), the /apps
 * page reads `appKeyOf`. They are the same function over the same places; they differ in exactly one case, named here: a place that ALREADY runs
 * the change's build and holds a NEWER one (checkout-api: ap-southeast-2 / us-east-1 run 4.42.0-42 and wait for 4.45.0-45). That hold is the newer
 * build's, so the change reads CHECKING while its last wave bakes, and the app reads HELD.
 */
const SC: HomeState[] = ['incident', 'calm', 'quiet'];
const stagePlaces = (c: unknown, sc: HomeState) => stagesOf({ kind: 'change', change: c as never }, sc).lanes.flatMap((l) => l.cells.flatMap((x) => x?.places ?? []));
const items = (sc: HomeState) => (changes(sc) as unknown as { items: { apps: string[]; title: string }[] }).items;

describe('change key and app key are one function', () => {
	it('stage spellings map onto the product spellings', () => {
		expect(stageKeyOf('held')).toBe('held');
		expect(stageKeyOf('approval')).toBe('approval');
		expect(stageKeyOf('paused')).toBe('paused');
		expect(stageKeyOf('notreached')).toBeNull();
		expect(stageKeyOf('replaced')).toBeNull();
		expect(changeKeyOf(['deployed', 'checking'])).toBe('checking');
		expect(changeKeyOf(['deployed', 'held', 'checking'])).toBe('held');
		expect(changeKeyOf(['notreached'])).toBeNull();
	});
	it('checkout-api: the app is HELD, its build is CHECKING, and the only reason is a place holding a NEWER build', () => {
		const ch = items('incident').find((i) => i.apps.length === 1 && i.apps[0] === 'checkout-api')!;
		const sp = stagePlaces(ch, 'incident');
		const app = placeHolds('checkout-api', 'incident');
		expect(appKeyOf(app)).toBe('held');
		expect(changeKeyOf(sp.map((p) => p.state))).toBe('checking');
		const heldHere = app.filter((p) => p.state === 'held-by-rule' && sp.some((s) => s.href === p.href && s.state === 'deployed'));
		expect(heldHere.length).toBeGreaterThan(0);
	});
	it('every single-app change: its key is the app key over the places that still owe THIS build', () => {
		let n = 0;
		for (const sc of SC)
			for (const ch of items(sc).filter((i) => i.apps.length === 1)) {
				const sp = stagePlaces(ch, sc);
				const app = placeHolds(ch.apps[0], sc);
				const owed: PlaceHold[] = app.filter((p) => {
					const s = sp.find((x) => x.href === p.href);
					return !!s && stageKeyOf(s.state) !== null && !(s.state === 'deployed' && (p.state === 'held-by-rule' || p.state === 'awaiting-approval'));
				});
				const want = owed.length ? appKeyOf(owed) : null;
				const got = changeKeyOf(sp.map((p) => p.state));
				if (!want || !got) continue;
				n++;
				/* a rolled-back app place is the app's word; the change reads the build's own */
				if (want === 'rolledBack' || got === 'rolledBack') continue;
				expect(got, `${sc} ${ch.title}`).toBe(want);
			}
		expect(n).toBeGreaterThan(0);
	});
});

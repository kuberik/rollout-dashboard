import { it, expect, describe } from 'vitest';
import { r6Page, activeView, viewQuery, toggleView, CHIPS, r6Text, selectedKey, moveSel, previewTrack, parseR6, r6Params, CAP, listItems, offsetsOf, virtualRange, GROUP_H, r6Defs, r6LabelMenu } from './r6-model';
import { labelUniverse } from '$lib/labels/labels';
import { EMPTY_QUERY } from '$lib/components/filter/filter-model';
import { NOW } from '../data';

const now = NOW.getTime();
for (const hs of ['incident', 'calm'] as const) {
	it(`${hs}: view counts agree with the rows the view lists`, () => {
		const P = r6Page(hs, now, EMPTY_QUERY);
		expect(P.views.map((v) => v.id)).toEqual(CHIPS);
		for (const v of P.views) {
			const R = r6Page(hs, now, viewQuery(v.id));
			expect(R.matched, v.id).toBe(v.count);
			expect(R.views.find((x) => x.active)?.id).toBe(v.id);
		}
	});
}
it('every saved view is a real token in the bar, and the URL round-trips it', () => {
	expect(viewQuery('failing').clauses[0]).toEqual({ key: 'state', op: 'is', values: ['failing'] });
	expect(viewQuery('held').clauses[0].key).toBe('state');
	expect(viewQuery('needs').clauses[0]).toEqual({ key: 'needs', op: 'is', values: ['you'] });
	expect(viewQuery('mine').clauses[0]).toEqual({ key: 'by', op: 'is', values: ['me'] });
	for (const id of ['needs', 'failing', 'mine', 'held'] as const) {
		const back = parseR6(r6Params(new URLSearchParams(), viewQuery(id)));
		expect(activeView(back)).toBe(id);
	}
	expect(activeView({ q: 'x', clauses: viewQuery('held').clauses })).toBeNull();
	expect(activeView(EMPTY_QUERY)).toBe('all');
});
it('selection: URL key when listed, else first; arrows clamp', () => {
	const rows = r6Page('incident', now, EMPTY_QUERY).rows;
	expect(selectedKey(rows, 'nope')).toBe(rows[0].key);
	expect(selectedKey(rows, rows[1].key)).toBe(rows[1].key);
	expect(moveSel(rows, rows[0].key, -1)).toBe(rows[0].key);
	expect(moveSel(rows, rows[0].key, 1)).toBe(rows[1].key);
	expect(moveSel(rows, null, 1)).toBe(rows[0].key);
});
it('cap: never more than CAP rows unless expanded', () => {
	const P = r6Page('incident', now, EMPTY_QUERY);
	expect(P.rows.length).toBeLessThanOrEqual(CAP + 2);
});
it('preview track marks this rollout tier as here', () => {
	const P = r6Page('incident', now, EMPTY_QUERY);
	for (const i of P.rows) { const t = previewTrack('incident', i); if (i.state === 'waiting' || i.state === 'held') expect(t.gateAfter).not.toBeNull(); else expect(t.stops.find((s) => s.tier === i.tier)?.kind).toBe('here'); }
});
it('Needs you is Home\'s asks: same count, same rollouts', async () => {
	const { asksOf } = await import('../home-page');
	for (const hs of ['incident', 'calm'] as const) {
		const P = r6Page(hs, now, viewQuery('needs'));
		const asks = new Set(asksOf(hs).map((a) => a.row.href));
		expect(P.matched).toBe(asks.size);
		expect(new Set(P.rows.map((r) => r.href))).toEqual(asks);
	}
});
it('Held counts exactly the rows drawn with the held mark (a held ask files under Waiting with the ask mark)', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const P = r6Page(hs, now, viewQuery('held'));
		expect(P.rows.every((r) => r.mark === 'held')).toBe(true);
		expect(P.matched).toBe(P.all.filter((i) => i.mark === 'held').length);
	}
});

import { r6Base, r6Filter, r6Matches, wordsOf, placesOf, stateWord, reasonOf, causeOf, headOf } from './r6-model';
it('free text is word-AND over name, env and region', () => {
	const B = r6Base('incident', now);
	const withPlace = B.all.find((i) => i.place && i.tier === 'prod') ?? B.all.find((i) => i.place)!;
	expect(withPlace, 'fixture has a rollout with a region').toBeTruthy();
	const both = `${withPlace.name} ${withPlace.place}`;
	const R = r6Filter(B, { q: both, clauses: [] });
	expect(R.rows.some((r) => r.key === withPlace.key)).toBe(true);
	expect(R.rows.every((r) => r6Matches(r, { q: both, clauses: [] }, B.defs))).toBe(true);
	const tierQ = `${withPlace.name.slice(0, 5)} ${withPlace.tier}`;
	expect(r6Filter(B, { q: tierQ, clauses: [] }).rows.some((r) => r.key === withPlace.key)).toBe(true);
	expect(r6Filter(B, { q: `${withPlace.name} zzzz-nope`, clauses: [] }).matched).toBe(0);
	expect(wordsOf('  checkout-api   us-east-1 ')).toEqual(['checkout-api', 'us-east-1']);
});
it('words match the literal spec cases on a synthetic item', () => {
	const B = r6Base('incident', now);
	const base = B.all[0]!;
	const it1 = { ...base, name: 'checkout-api', tier: 'prod', place: 'us-east-1', ns: 'shop', version: 'v1' };
	for (const q of ['checkout-api us-east-1', 'checkout prod', 'prod checkout', 'US-EAST-1 checkout-api']) expect(r6Matches(it1, { q, clauses: [] }, B.defs), q).toBe(true);
	expect(r6Matches(it1, { q: 'checkout staging', clauses: [] }, B.defs)).toBe(false);
});
it('sel beyond the cap raises the limit to include it', () => {
	const B = r6Base('incident', now);
	if (B.all.length <= CAP + 3) return; // fixture too small to need a cap
	const far = r6Filter(B, EMPTY_QUERY, 10000).rows[CAP + 1]!; // a row past the cap in the list's own order
	const R = r6Filter(B, EMPTY_QUERY, CAP, far.key);
	expect(R.rows.some((r) => r.key === far.key)).toBe(true);
	expect(r6Filter(B, EMPTY_QUERY, CAP, null).rows.some((r) => r.key === far.key)).toBe(false);
});
it('sel beyond the cap, built from a long synthetic list', () => {
	const B0 = r6Base('incident', now);
	const many = Array.from({ length: 200 }, (_, i) => ({ ...B0.all[0]!, key: `k${i}`, name: `app-${i}` }));
	const B = { ...B0, all: many, order: { state: many, recent: many, name: many, env: many } };
	expect(r6Filter(B, EMPTY_QUERY, CAP, null).rows).toHaveLength(CAP);
	const far = r6Filter(B, EMPTY_QUERY, 1000).rows[120]!.key;
	const R = r6Filter(B, EMPTY_QUERY, CAP, far);
	expect(R.rows).toHaveLength(121);
	expect(R.rows.at(-1)!.key).toBe(far);
	expect(R.more).toBe(79);
});
it('preselect: the top needs-you row, else the first', () => {
	const rows = r6Page('incident', now, EMPTY_QUERY).rows;
	const asks = new Set([rows[2]!.href]);
	expect(selectedKey(rows, null, asks)).toBe(rows[2]!.key);
	expect(selectedKey(rows, null, new Set())).toBe(rows[0]!.key);
});
it('state word is one word; reason for failing / waiting / held / paused only', () => {
	for (const i of r6Page('incident', now, EMPTY_QUERY).rows) {
		if (i.state === 'held') expect(stateWord(i)).toBe('Held');
		expect(stateWord(i)).not.toContain(' · ');
		if (!['failing', 'waiting', 'held'].includes(i.state)) expect(reasonOf(i)).toBe('');
		if (i.state === 'held') expect(reasonOf(i)).not.toMatch(/^Held/);
	}
});
it('places: ONE dot (the counted state), k of N regions on the newest, a title naming every state', () => {
	const node = (state: string, wave: number | null) => ({ state, card: { wave } });
	const w = placesOf({ byTier: { prod: [node('newest', 1), node('newest', 1), node('behind', 2), node('none', 3), node('checking', 3), node('newest', 3)] } }, 'prod')!;
	expect(w.mark.slices).toHaveLength(1);
	expect(w.mark.slices[0]!.kind).toBe('done');
	expect(w.n).toBe(6);
	expect(w.k).toBe(3);
	expect(w.title).toBe('3 of 6 prod regions on the newest build · 1 checking · 1 behind · 1 not affected');
	expect(placesOf({ byTier: {} }, 'dev')).toBeNull();
	expect(placesOf({ byTier: { dev: [node('newest', null)] } }, 'dev')).toBeNull();
});
it('virtual range: only the window plus overscan; groups are items', () => {
	const rows = r6Page('incident', now, EMPTY_QUERY).rows;
	const items = listItems(rows, (i) => (i.state === 'failing' ? 'attention' : 'rest'));
	expect(items.length).toBeGreaterThan(rows.length);
	const o = offsetsOf(items, 44);
	expect(o[items.length]).toBe(items.filter((x) => x.kind === 'row').length * 44 + items.filter((x) => x.kind === 'group').length * GROUP_H);
	const r = virtualRange(o, 0, 400, 0);
	expect(r.from).toBe(0);
	expect(o[r.to - 1]!).toBeLessThan(400);
	expect(o[r.to]!).toBeGreaterThanOrEqual(400);
	const far = virtualRange(o, 1000, 400, 100);
	expect(o[far.from + 1]!).toBeGreaterThan(900);
	expect(o[far.from]!).toBeLessThanOrEqual(900);
	expect(virtualRange(o, 1e9, 400)).toEqual({ from: items.length, to: items.length });
	expect(virtualRange([0], 0, 400)).toEqual({ from: 0, to: 0 });
});

it('?cluster= round-trips and the bar always has the cluster facet', () => {
	const f = parseR6(new URLSearchParams('cluster=x'));
	expect(f.clauses).toEqual([{ key: 'cluster', op: 'is', values: ['x'] }]);
	expect(r6Params(new URLSearchParams(), f).get('cluster')).toBe('x');
	expect(r6Base('calm', now).defs.some((d) => d.key === 'cluster')).toBe(true);
});

import { GROUPS, groupOf, sortOf, withSort, coreOf } from './r6-model';
import { byRecent, byName, byTier } from './dir-model';
it('default order: groups in order, inside a group by name, then dev -> test -> staging -> prod, then region', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const B = r6Base(hs, now);
		const P = r6Filter(B, EMPTY_QUERY, 10000);
		expect(P.grouped).toBe(true);
		const order = GROUPS.map((g) => g.id);
		const gs = P.rows.map((r) => groupOf(r, B.asks));
		expect(gs.map((g) => order.indexOf(g))).toEqual([...gs.map((g) => order.indexOf(g))].sort((a, b) => a - b));
		for (let i = 1; i < P.rows.length; i++) if (gs[i] === gs[i - 1]) expect(byName(P.rows[i - 1]!, P.rows[i]!)).toBeLessThan(0);
		expect(Object.values(P.groupCounts).reduce((a, b) => a + b, 0)).toBe(P.matched);
	}
});
it('sort is a token that orders and never filters; it round-trips via the URL', () => {
	const B = r6Base('incident', now);
	const base = r6Filter(B, EMPTY_QUERY, 10000);
	for (const s of ['recent', 'name', 'env'] as const) {
		const f = withSort(EMPTY_QUERY, s);
		const R = r6Filter(B, f, 10000);
		expect(R.matched).toBe(base.matched);
		expect(R.grouped).toBe(false);
		expect(R.views.some((v) => v.active)).toBe(false);
		const back = parseR6(r6Params(new URLSearchParams(), f));
		expect(sortOf(back)).toBe(s);
	}
	expect(withSort(withSort(EMPTY_QUERY, 'name'), 'state').clauses).toEqual([]);
	const names = r6Filter(B, withSort(EMPTY_QUERY, 'name'), 10000).rows.map((r) => r.name);
	expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
	const envs = r6Filter(B, withSort(EMPTY_QUERY, 'env'), 10000).rows;
	const rank = ['dev', 'test', 'staging', 'prod'];
	expect(envs.map((r) => rank.indexOf(r.tier)).filter((x) => x >= 0)).toEqual(envs.map((r) => rank.indexOf(r.tier)).filter((x) => x >= 0).sort((a, b) => a - b));
	expect(coreOf(withSort({ q: 'x', clauses: viewQuery('held').clauses }, 'name')).clauses).toEqual(viewQuery('held').clauses);
});
it('search keeps the groups and the in-group order (name, pipeline, region)', () => {
	const B = r6Base('incident', now);
	const R = r6Filter(B, { q: 'a', clauses: [] }, 10000);
	expect(R.grouped).toBe(true);
	const order = GROUPS.map((g) => g.id);
	const gs = R.rows.map((r) => order.indexOf(groupOf(r, B.asks)));
	expect(gs).toEqual([...gs].sort((a, b) => a - b));
	for (let i = 1; i < R.rows.length; i++) if (gs[i] === gs[i - 1]) expect(byName(R.rows[i - 1]!, R.rows[i]!)).toBeLessThan(0);
});
it('waiting rows say Waiting with the approval as the reason; the cause line drops Held', () => {
	const B = r6Base('incident', now);
	const base = B.all.find((i) => i.state === 'waiting')!;
	const w = { ...base, word: 'Waiting for approval', detail: '' };
	expect(stateWord(w)).toBe('Waiting');
	expect(reasonOf(w)).toBe('for approval');
	expect(reasonOf({ ...base, state: 'held', word: 'Held by Business hours', detail: '' })).toBe('Business hours');
	expect(headOf({ ...base, state: 'held', word: 'Held by Business hours', detail: '' })).toBe('Held by Business hours');
	expect(reasonOf({ ...base, state: 'progress', word: 'Paused at staging', detail: '' })).toBe('staging');
	expect(causeOf({ ...base, state: 'failing', detail: 'Held by Business hours' })).toBe('Business hours');
});

/* Luka 2026-12-05 21:08: "within state it's still random ordering where it should probably be by name, and then by environment (dev -> test -> staging -> prod)" */
const synth = (name: string, tier: string, place = '', age = '1h', key = `${name}@${tier}${place ? '-' + place : ''}`) => ({ key, href: '/rollouts/' + key, name, tier, place, cluster: '', ns: '', state: 'held', mark: 'held', recovered: false, word: 'Held', detail: '', version: '', age, yours: false, change: null, spark: [], act: null, src: { kind: 'rest' } }) as never;
it('byName: name A-Z, then dev -> test -> staging -> prod -> other tiers, then region; a total, stable order', () => {
	const items = [synth('b-api', 'prod', 'us-east-1'), synth('a-api', 'prod'), synth('b-api', 'dev'), synth('b-api', 'prod', 'eu-west-1'), synth('b-api', 'qa'), synth('b-api', 'staging'), synth('b-api', 'test'), synth('a-api', 'dev')];
	const want = ['a-api@dev', 'a-api@prod', 'b-api@dev', 'b-api@test', 'b-api@staging', 'b-api@prod-eu-west-1', 'b-api@prod-us-east-1', 'b-api@qa'];
	expect([...items].sort(byName).map((i: { key: string }) => i.key)).toEqual(want);
	expect([...items].reverse().sort(byName).map((i: { key: string }) => i.key)).toEqual(want);
});
it('sort:state uses the name order inside a group, whatever the ages; recent breaks age ties by name; env = pipeline then name', () => {
	const B0 = r6Base('incident', now);
	const many = [synth('zeta', 'dev', '', '1m'), synth('alpha', 'prod', 'b', '9h'), synth('alpha', 'prod', 'a', '2m'), synth('alpha', 'dev', '', '5h'), synth('mid', 'staging', '', '1m')];
	const group = new Map(many.map((i) => [i, 'held' as const]));
	const sorted = (cmp: (a: never, b: never) => number) => [...many].sort(cmp);
	const B = { ...B0, all: many, group, order: { state: sorted(byName), recent: sorted(byRecent), name: sorted(byName), env: sorted((a, b) => byTier(a, b) || byName(a, b)) } };
	const keys = (s: string) => r6Filter(B as never, withSort(EMPTY_QUERY, s as never), 10000).rows.map((r) => r.key);
	expect(keys('state')).toEqual(['alpha@dev', 'alpha@prod-a', 'alpha@prod-b', 'mid@staging', 'zeta@dev']);
	expect(keys('recent')).toEqual(['mid@staging', 'zeta@dev', 'alpha@prod-a', 'alpha@dev', 'alpha@prod-b']);
	expect(keys('env')).toEqual(['alpha@dev', 'zeta@dev', 'mid@staging', 'alpha@prod-a', 'alpha@prod-b']);
	expect(keys('name')).toEqual(keys('state'));
});
it('the real fleet: inside every state group the rows are name, then pipeline, then region', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const B = r6Base(hs, now);
		const rows = r6Filter(B, EMPTY_QUERY, 10000).rows;
		for (let i = 1; i < rows.length; i++) {
			const [a, b] = [rows[i - 1]!, rows[i]!];
			if (groupOf(a, B.asks) !== groupOf(b, B.asks)) continue;
			expect(a.name.localeCompare(b.name) < 0 || (a.name === b.name && byTier(a, b) <= 0), `${a.key} before ${b.key}`).toBe(true);
		}
	}
});

it('R4-DES-1 / R4-UX-04: one fixed chip set; a chip is lit while its token is in the query and counts what a press shows', () => {
	const f = { q: '', clauses: [{ key: 'env', op: 'is' as const, values: ['prod'] }] };
	const P = r6Page('incident', now, f);
	expect(P.views.map((v) => v.id)).toEqual(CHIPS);
	for (const v of P.views) {
		const on = toggleView(v.id, f);
		const R = r6Page('incident', now, on);
		expect(R.matched, v.id).toBe(v.count);
		expect(R.views.find((x) => x.id === v.id)?.active, v.id).toBe(true);
		/* a press keeps the env token; a second press takes only its own token out */
		expect(on.clauses.some((c) => c.key === 'env')).toBe(true);
		expect(toggleView(v.id, on).clauses.filter((c) => c.values.length)).toEqual(f.clauses);
	}
	/* zzzz: every chip is still there, at 0 */
	const Z = r6Page('incident', now, { q: 'zzzz', clauses: [] });
	expect(Z.views.map((v) => v.id)).toEqual(CHIPS);
	expect(Z.views.every((v) => v.count === 0)).toBe(true);
});
it('R4-UX-03: free text matches the state words a row prints; an unknown token keeps nothing and offers the real values', () => {
	const held = r6Page('incident', now, viewQuery('held'));
	const T = r6Page('incident', now, { q: 'held', clauses: [] });
	for (const r of held.rows) expect(T.rows.map((x) => x.key)).toContain(r.key);
	expect(held.rows.every((r) => r6Text(r).some((t) => t.toLowerCase().includes('held')))).toBe(true);
	const U = r6Page('incident', now, { q: '', clauses: [{ key: 'state', op: 'is', values: ['stuck'] }] });
	expect(U.matched).toBe(0);
	expect(U.unknown[0]?.value).toBe('stuck');
	expect(U.unknown[0]?.valid.map((v) => v.value)).toContain('held');
});
it('R5-DES-5 / R5-UX-5: the approval state is "Needs you" in the group and the filter; waiting / attention / needs-you are the same filter', () => {
	const P = r6Page('incident', now, EMPTY_QUERY);
	expect(GROUPS.find((g) => g.id === 'attention')?.label).toBe('Needs you');
	expect(P.defs.find((d) => d.key === 'state')?.word?.('waiting')).toBe('Needs you');
	const W = r6Page('incident', now, { q: '', clauses: [{ key: 'state', op: 'is', values: ['waiting'] }] });
	for (const alias of ['attention', 'needs-you', 'Needs']) {
		const A = r6Page('incident', now, { q: '', clauses: [{ key: 'state', op: 'is', values: [alias] }] });
		expect(A.unknown, alias).toEqual([]);
		expect(A.rows.map((r) => r.key), alias).toEqual(W.rows.map((r) => r.key));
	}
	expect(parseR6(new URLSearchParams('state=attention')).clauses[0]?.values).toEqual(['waiting']);
	expect(r6Page('incident', now, { q: 'needs you', clauses: [] }).matched).toBeGreaterThanOrEqual(W.matched);
});
it('R5-DES-6 / R5-UX-6: one Held count: the chip, state:held and the Held group agree', () => {
	for (const hs of ['incident', 'calm'] as const) {
		const P = r6Page(hs, now, EMPTY_QUERY);
		const chip = P.views.find((v) => v.id === 'held')!.count;
		expect(chip, hs).toBe(P.groupCounts.held);
		expect(r6Page(hs, now, viewQuery('held')).matched, hs).toBe(chip);
	}
});

/* Luka 2026-12-10: a row under the "Needs you" divider showed only its orange mark, because its word equalled the divider's and it had no reason */
it('an approvable row always prints a word the divider does not already say, or a reason', async () => {
	const { dirItems } = await import('./dir-model');
	const { rowWord, approvable } = await import('./r6-facts');
	const { reasonOf } = await import('./r6-model');
	let seen = 0;
	for (const hs of ['incident', 'calm'] as const) {
		for (const it of dirItems(hs, now).filter(approvable)) {
			seen++;
			const word = rowWord(it), reason = reasonOf(it);
			expect(word !== 'Needs you' || !!reason, it.key).toBe(true);
			if (!reason) expect(word, it.key).toBe('Needs your approval');
		}
	}
	expect(seen).toBeGreaterThan(0);
});

it('label filters: a token key round-trips through ?label.<key>, and a colliding key keeps its own facet', () => {
	const p = parseR6(new URLSearchParams('label.team=payments,search&label.tier!=data&env=prod&label.env=blue'));
	expect(p.clauses).toEqual([
		{ key: 'env', op: 'is', values: ['prod'] },
		{ key: 'team', op: 'is', values: ['payments', 'search'] },
		{ key: 'tier', op: 'not', values: ['data'] },
		{ key: 'label.env', op: 'is', values: ['blue'] }
	]);
	const out = r6Params(new URLSearchParams('q=x'), p);
	expect(out.get('label.team')).toBe('payments,search');
	expect(out.get('label.tier!')).toBe('data');
	expect(out.get('label.env')).toBe('blue');
	expect(out.get('env')).toBe('prod');
	expect(out.has('team')).toBe(false);
	expect(parseR6(out)).toEqual(p);
});
it('listItems: label groups are string dividers, one before each run', () => {
	const rows = [{ key: 'a' }, { key: 'b' }, { key: 'c' }] as never[];
	const g: Record<string, string> = { a: 'l:x', b: 'l:x', c: 'l:' };
	const items = listItems(rows, (i) => g[(i as { key: string }).key]!);
	expect(items.map((x) => (x.kind === 'group' ? `#${x.group}` : (x.item as { key: string }).key))).toEqual(['#l:x', 'a', 'b', '#l:', 'c']);
});

/* R1-UX-1: "grouped Rollouts drops the smallest groups". The list is virtual (only the window around the viewer is in the DOM), so a reader who looked at the
   DOM before scrolling saw only the biggest groups. Pinned here: grouping keeps EVERY row and EVERY group, and scrolling the virtual window to the end reaches the last group's divider. */
it('grouped by a label: every group and every row is kept, and the window reaches the last group', () => {
	const B0 = r6Base('incident', now);
	const names = ['checkout', 'search', 'platform', 'payments'];
	const labels = new Map<string, Record<string, string>>(B0.all.map((i, n): [string, Record<string, string>] => [i.href, n % 5 === 4 ? {} : { team: names[n % names.length]! }]));
	const universe = labelUniverse(B0.all, (i) => labels.get(i.href));
	const P = r6Filter({ ...B0, labels, universe }, EMPTY_QUERY, Infinity, null, 'team');
	expect(P.groupKey).toBe('team');
	expect(P.rows.length).toBe(B0.all.length);
	expect(P.labelGroups.map((g) => g.count).reduce((a, b) => a + b, 0)).toBe(B0.all.length);
	expect(P.labelGroups.at(-1)!.title).toBe('No team');
	const items = listItems(P.rows, (i) => P.labelGroupOf.get(i)!);
	expect(items.filter((x) => x.kind === 'group').map((x) => (x as { group: string }).group)).toEqual(P.labelGroups.map((g) => g.id));
	const offsets = offsetsOf(items, 44);
	const total = offsets[items.length]!;
	const seen = new Set<number>();
	for (let top = 0; top <= total; top += 300) { const r = virtualRange(offsets, top, 800, 1200); for (let k = r.from; k < r.to; k++) seen.add(k); }
	expect(seen.size).toBe(items.length);
});

/* R1-UX-6: one typo among known values must not blank the list */
it('an unknown label value keeps the known ones; only an all-unknown clause empties the list', () => {
	const B0 = r6Base('incident', now);
	const labels = new Map<string, Record<string, string>>(B0.all.map((i, n): [string, Record<string, string>] => [i.href, { team: n % 2 ? 'payments' : 'search' }]));
	const universe = labelUniverse(B0.all, (i) => labels.get(i.href));
	const B = { ...B0, labels, universe, defs: r6Defs(B0.all, { asks: B0.asks, mine: new Set(), labels, universe }) };
	const only = r6Filter(B, parseR6(new URLSearchParams('label.team=payments')));
	const mixed = r6Filter(B, parseR6(new URLSearchParams('label.team=payments,nomatch')));
	expect(mixed.matched).toBe(only.matched);
	expect(mixed.matched).toBeGreaterThan(0);
	expect(mixed.unknown.map((u) => u.value)).toEqual(['nomatch']);
	const bad = r6Filter(B, parseR6(new URLSearchParams('label.team=nomatch')));
	expect(bad.matched).toBe(0);
	expect(bad.unknown.map((u) => u.value)).toEqual(['nomatch']);
	/* R2-UX-6: the chips count by the same rule as the list */
	const cnt = (r: typeof only) => r.views.map((v) => [v.id, v.count]);
	expect(cnt(mixed)).toEqual(cnt(only));
	expect(bad.views.every((v) => v.count === 0)).toBe(true);
});

/* R4-UX-1: the Label menu counts what the list draws once a value is picked (every clause but the label ones applies) */
it('the label menu counts the rows kept by everything except the label clauses', () => {
	const B0 = r6Base('incident', now);
	const labels = new Map<string, Record<string, string>>(B0.all.map((i, n): [string, Record<string, string>] => [i.href, { team: n % 2 ? 'payments' : 'search' }]));
	const universe = labelUniverse(B0.all, (i) => labels.get(i.href));
	const B = { ...B0, labels, universe, defs: r6Defs(B0.all, { asks: B0.asks, mine: new Set(), labels, universe }) };
	const count = (k: ReturnType<typeof r6LabelMenu>, v: string) => k.find((x) => x.key === 'team')!.values.find((x) => x.value === v)?.rows ?? 0;
	const all = r6LabelMenu(B, EMPTY_QUERY);
	expect(count(all, 'payments') + count(all, 'search')).toBe(B0.all.length);
	const f = parseR6(new URLSearchParams('state=failing'));
	const menu = r6LabelMenu(B, f);
	const picked = r6Filter(B, parseR6(new URLSearchParams('state=failing&label.team=payments')));
	expect(count(menu, 'payments')).toBe(picked.matched);
	expect(count(menu, 'payments')).toBeLessThan(count(all, 'payments'));
	/* a label clause itself does not shrink the menu: the other values of the picked key stay offered */
	expect(count(r6LabelMenu(B, parseR6(new URLSearchParams('state=failing&label.team=payments'))), 'search')).toBe(count(menu, 'search'));
});

/* R5-QA-1 / R5-QA-2 / R5-UX-1 */
describe('label menu on Rollouts (R5)', () => {
	const B0 = r6Base('incident', now);
	const labels = new Map<string, Record<string, string>>(B0.all.map((i, n): [string, Record<string, string>] => [i.href, { team: n % 2 ? 'payments' : 'search', tier: n % 3 ? 'backend' : 'frontend' }]));
	const universe = labelUniverse(B0.all, (i) => labels.get(i.href));
	const B = { ...B0, labels, universe, defs: r6Defs(B0.all, { asks: B0.asks, mine: new Set(), labels, universe }) };
	const row = (k: ReturnType<typeof r6LabelMenu>, key: string, v: string) => k.find((x) => x.key === key)!.values.find((x) => x.value === v)!.rows;
	it('keys and values never vanish when the other filters keep zero rows; counts are 0', () => {
		const m = r6LabelMenu(B, parseR6(new URLSearchParams('q=zzznomatchzzz')));
		expect(m.map((k) => k.key).sort()).toEqual(universe.map((k) => k.key).sort());
		expect(row(m, 'team', 'payments')).toBe(0);
	});
	it('a label clause of ANOTHER key narrows the counts, its own key does not', () => {
		const all = r6LabelMenu(B, EMPTY_QUERY);
		const m = r6LabelMenu(B, parseR6(new URLSearchParams('label.team=payments')));
		expect(row(m, 'team', 'search')).toBe(row(all, 'team', 'search'));
		expect(row(m, 'tier', 'frontend')).toBe(r6Filter(B, parseR6(new URLSearchParams('label.team=payments&label.tier=frontend'))).matched);
		expect(row(m, 'tier', 'frontend')).toBeLessThan(row(all, 'tier', 'frontend'));
	});
	it('one group equal to the filter draws no label divider', () => {
		expect(r6Filter(B, parseR6(new URLSearchParams('label.team=payments')), 100, null, 'team').groupKey).toBe('');
		expect(r6Filter(B, EMPTY_QUERY, 100, null, 'team').groupKey).toBe('team');
	});
});

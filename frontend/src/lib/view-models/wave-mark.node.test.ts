import { describe, expect, it } from 'vitest';
import { nodeMark, siteDots, waveOptOf, worstSiteIndex, DOTS_CAP, type MarkSiteState } from './wave-mark';
import { severityRank } from './severity';

/* ?opt=wavemark | wavedots | wavebar (Luka 2026-12-04): a strip node with several sites draws ONE mark object. The mark is the node's most
   urgent site, ranked by THE severity order (severity.ts), and the count says how many sites are in that state, out of how many. */
const s = (...xs: MarkSiteState[]) => xs.map((state) => ({ state }));

describe('worst-state selection', () => {
	it('picks the most urgent site by the product severity order, whatever the topology order', () => {
		expect(worstSiteIndex(s('done', 'checking', 'deploying'))).toBe(2);
		expect(worstSiteIndex(s('done', 'held', 'failed', 'deploying'))).toBe(2);
		expect(worstSiteIndex(s('checking', 'held'))).toBe(1);
		expect(worstSiteIndex(s('rolledBack', 'done'))).toBe(0);
		expect(worstSiteIndex(s('notreached', 'done'))).toBe(1);
		expect(worstSiteIndex([])).toBe(-1);
	});
	it('an approval the viewer can give wins its slot; otherwise the first in topology order', () => {
		expect(worstSiteIndex(s('approval', 'approval-yours'))).toBe(1);
		expect(worstSiteIndex(s('deploying', 'deploying'))).toBe(0);
	});
	it('agrees with severityRank on every pair of states', () => {
		const ALL: MarkSiteState[] = ['failed', 'stuck', 'approval', 'held', 'deploying', 'checking', 'rolledBack', 'done', 'notreached'];
		const word: Record<string, string> = { rolledBack: 'rolled-back', done: 'healthy', notreached: 'none' };
		for (const a of ALL) for (const b of ALL) {
			const w = ALL.indexOf(a) <= ALL.indexOf(b) ? a : b;
			if (severityRank(word[a] ?? a) === severityRank(word[b] ?? b)) continue;
			expect(s(a, b)[worstSiteIndex(s(a, b))].state, `${a} vs ${b}`).toBe(w);
		}
	});
	it('the mark is that site\'s own single state (one shape, never a pie)', () => {
		const m = nodeMark(s('done', 'checking', 'deploying'), 'prod')!;
		expect(m.kind).toBe('deploying');
		expect(m.mark.slices).toHaveLength(1);
		expect(m.mark.mixed).toBe(false);
		/* the accessible name still lists every site */
		expect(m.mark.label).toBe('prod: 1 deployed, 1 checking, 1 deploying');
	});
	it('a failed site that recovered ranks as failed and draws the recovered ring', () => {
		const m = nodeMark([{ state: 'done' }, { state: 'failed', recovered: true }])!;
		expect(m.kind).toBe('recovered');
	});
});

describe('the count states a true fact', () => {
	it('"k of N": k sites are in the shown state, N sites in the node', () => {
		expect(nodeMark(s('deploying', 'checking', 'done'))!.countText).toBe('1 of 3');
		expect(nodeMark(s('held', 'held', 'done'))!.countText).toBe('2 of 3');
		expect(nodeMark(s('failed', 'deploying', 'checking', 'held', 'done', 'done'))!.countText).toBe('1 of 6');
		expect(nodeMark(s('done', 'done'))!.countText).toBe('');
	});
	it('the count carries its noun, the shown state', () => {
		expect(nodeMark(s('failed', 'done', 'done'))!.noun).toBe('failing');
		expect(nodeMark(s('held', 'done'))!.noun).toBe('held');
		expect(nodeMark(s('deploying', 'done'))!.noun).toBe('deploying');
	});
	it('an approval outranks a rule hold and is counted on its own, as "waiting", drawn with the approval mark', () => {
		const m = nodeMark(s('held', 'approval', 'done'))!;
		expect(m.approval).toBe(true);
		expect(m.countText).toBe('1 of 3');
		expect(m.noun).toBe('waiting');
		expect(nodeMark(s('approval', 'approval-yours', 'done'))!.yours).toBe(true);
		const h = nodeMark(s('held', 'held', 'done'))!;
		expect(h.approval).toBe(false);
		expect(h.countText).toBe('2 of 3');
	});
	it('k always equals the number of sites whose own mark is the shown mark', () => {
		const pool: MarkSiteState[] = ['failed', 'deploying', 'checking', 'held', 'done', 'paused', 'stuck', 'rolledBack'];
		for (let seed = 1; seed < 200; seed++) {
			const n = 1 + (seed % 9);
			const sites = Array.from({ length: n }, (_, i) => ({ state: pool[(seed * 7 + i * 13) % pool.length] }));
			const m = nodeMark(sites)!;
			const k = sites.filter((x) => nodeMark([x])!.kind === m.kind).length;
			expect(m.count).toBe(k);
			expect(m.total).toBe(n);
			expect(m.countText).toBe(k < n ? `${k} of ${n}` : '');
		}
	});
	it('one site, or every site in one state, prints no count; the slot reserves the widest count', () => {
		expect(nodeMark(s('deploying'))!.countText).toBe('');
		expect(nodeMark(s('done', 'done', 'done', 'done', 'done', 'done', 'done', 'done', 'done', 'done', 'done', 'done'))!.countSlot).toBe('12 of 12');
	});
});

describe('wavedots: at most 5 dots, a failing site is never the one left out', () => {
	it('keeps every site at or under the cap, in topology order', () => {
		const d = siteDots(s('done', 'failed', 'done'));
		expect(d.shown.map((x) => x.state)).toEqual(['done', 'failed', 'done']);
		expect(d.more).toBe(0);
	});
	it('past the cap keeps the most urgent, still in topology order, and counts the rest', () => {
		const sites = s('done', 'done', 'done', 'done', 'done', 'held', 'done', 'failed');
		const d = siteDots(sites);
		expect(d.shown).toHaveLength(DOTS_CAP);
		expect(d.more).toBe(sites.length - DOTS_CAP);
		expect(d.shown.map((x) => x.state)).toEqual(['done', 'done', 'done', 'held', 'failed']);
	});
});

describe('the option flag', () => {
	it('reads ?opt=wavemark, a comma list and a repeated opt; anything else is today', () => {
		expect(waveOptOf(new URLSearchParams('opt=wavemark'))).toBe('wavemark');
		expect(waveOptOf(new URLSearchParams('opt=f3c,wavebar'))).toBe('wavebar');
		expect(waveOptOf(new URLSearchParams('opt=why&opt=wavedots'))).toBe('wavedots');
		expect(waveOptOf(new URLSearchParams('opt=why'))).toBeNull();
		expect(waveOptOf(null)).toBeNull();
	});
});

describe('wavemark AD r3: an approval is named "waiting" in the label', () => {
	it('never "held"', () => {
		const m = nodeMark([{ state: 'approval-yours' }], 'staging')!;
		expect(m.mark.label).toBe('staging: 1 waiting (you can approve)');
		const n = nodeMark([{ state: 'approval' }, { state: 'done' }, { state: 'held' }], 'prod')!;
		expect(n.mark.label).toBe('prod: 1 deployed, 1 held, 1 waiting');
	});
});

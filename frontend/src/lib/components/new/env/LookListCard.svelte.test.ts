import { describe, test, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/svelte';
import LookListCard from './LookListCard.svelte';
import { environmentsPipeline } from './pipeline';
import { lookRows, splitRows } from './film3-model';

/**
 * envs-r8 round 2: e2's compact list. Rows of one state sit under one group label instead of repeating the word; nothing failing, held or
 * rolled back is folded; every failing and held row still names its cause; a row in several places says "N places".
 */
describe('LookListCard compact (?opt=e2)', () => {
	const P = environmentsPipeline('incident');
	const rows = lookRows(P);
	const never = splitRows(rows).shown.filter((r) => r.line.look !== 'moving');

	test('every failing, held and rolled-back app has its row', () => {
		const { container } = render(LookListCard, { P, hs: 'incident', compact: true });
		const shown = [...container.querySelectorAll('[data-look-row]')].map((e) => e.getAttribute('data-look-row'));
		for (const r of never) expect(shown).toContain(r.app);
	});
	test('one group label per state run, and no per-row state word', () => {
		const { container } = render(LookListCard, { P, hs: 'incident', compact: true });
		expect(container.querySelectorAll('[data-word]').length).toBe(0);
		const labels = [...container.querySelectorAll('[data-look-group]')].map((e) => e.textContent?.trim());
		expect(labels.length).toBe(new Set(never.map((r) => r.line.word)).size + (splitRows(rows).shown.some((r) => r.line.look === 'moving') ? 1 : 0));
		expect(new Set(labels).size).toBe(labels.length);
		expect(labels).toContain('Failing');
	});
	test('every failing and held row names its cause', () => {
		const { container } = render(LookListCard, { P, hs: 'incident', compact: true });
		for (const li of container.querySelectorAll('[data-look-row]')) {
			const k = li.getAttribute('data-state-key');
			if (k === 'failed' || k === 'held' || k === 'approval') expect(li.querySelector('[data-cause]'), li.getAttribute('data-look-row')!).not.toBeNull();
		}
	});
	test('several places fold to "N places" whose title names them', () => {
		const { container } = render(LookListCard, { P, hs: 'incident', compact: true });
		for (const el of container.querySelectorAll('[data-look-places]')) {
			const n = +el.getAttribute('data-look-places')!;
			expect(el.textContent?.trim()).toBe(`${n} places`);
			expect(el.getAttribute('title')!.split(', ').length).toBe(n);
		}
	});
	test('the default list (e1) keeps its words and rollup', () => {
		const { container } = render(LookListCard, { P, hs: 'incident' });
		expect(container.querySelectorAll('[data-word]').length).toBeGreaterThan(0);
		expect(container.querySelectorAll('[data-look-group]').length).toBe(0);
	});
});

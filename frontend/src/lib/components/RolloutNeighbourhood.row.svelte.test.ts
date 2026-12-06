import { describe, test, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, fireEvent } from '@testing-library/svelte';
import RolloutNeighbourhood from './RolloutNeighbourhood.svelte';
import type { GraphNode } from '$lib/view-models/dependency-graph';
import type { RolloutNeighbourhood as Hood } from '$lib/view-models/rollout-neighbourhood';

/** Gates tab, one compact row per gate (Luka 2026-12-06, the film's row height): glyph, name, the one action, state word, mark. */
const focus = { id: 'c/ns/app', cluster: 'c', namespace: 'ns', name: 'app', env: 'prod', envRank: 0, unresolved: false, build: 'b', candidateCount: 0, waiting: false, blocked: false, holds: [] } as unknown as GraphNode;
const heldBox = {
	key: 'schedule:w', kind: 'schedule', state: 'blocked', title: 'Business hours', kindWord: 'Deploy window', phrase: 'holding b2', held: ['b2'],
	mark: { kind: 'schedule', clears: 'clock' }, gates: ['w'],
	window: { action: 'Allow', timezone: 'UTC', rules: [{}], active: false, when: 'Mon 09:00 UTC' }
};
const hood = (heldBuilds: string[]) =>
	({ focus, upstream: [], downstream: [], gates: [heldBox], heldLinks: 0, total: 1, holding: 1, heldBuilds }) as unknown as Hood;
const skipState = () => ({ kind: 'offer', target: { gates: ['w'], title: 'Business hours' } }) as never;

describe('Gates tab rows', () => {
	test('a held gate is one row: Skip once inline, the state word, the sentence behind it', async () => {
		const { container } = render(RolloutNeighbourhood, { props: { hood: hood(['b2']), skipState, onSkipRule: () => {} } });
		const tile = container.querySelector('[data-hood-link="upstream"]')!;
		const row = tile.querySelector('.gh-row')!;
		expect(row.querySelector('[data-skip-rule]')).not.toBeNull();
		expect(row.querySelector('[data-gate-word]')?.textContent?.trim()).toBe('Held');
		expect(tile.className).not.toContain('border-held-line');
		const line = tile.querySelector('[data-gate-release]') as HTMLElement;
		expect(line).toHaveAttribute('hidden');
		await fireEvent.click(row.querySelector('[data-gate-word]')!);
		expect(line).not.toHaveAttribute('hidden');
	});

	test('the focus card spells out the builds beyond two, never "+N"', () => {
		const { container } = render(RolloutNeighbourhood, { props: { hood: hood(['a1', 'b2', 'c3', 'd4', 'e5']) } });
		const t = container.querySelector('[data-focus-held]')?.textContent?.replace(/\s+/g, ' ').trim();
		expect(t).toBe('a1, b2, 3 more held here');
		expect(t).not.toMatch(/\+\d/);
	});
});

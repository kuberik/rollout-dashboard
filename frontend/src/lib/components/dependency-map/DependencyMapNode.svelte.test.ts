import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import DependencyMapNode from './DependencyMapNode.svelte';
import type { DepsNode } from './model';

/* exp/overview-film-deps r3 (landing thread 2026-11-29): a healthy service on the map carries the film's small green dot
   (film5.js mark 'dot': 6px, --f-ok = --k-success-solid), never a check disc; held keeps the held mark. */
const node = (word: DepsNode['word']): DepsNode => ({ id: 'checkout-api', name: 'checkout-api', depth: 1, cells: [], held: word === 'Held', heldN: word === 'Held' ? 1 : 0, failed: false, version: '4.45.0', word });
const P = { x: 0, y: 0, w: 248, h: 84 };

describe('DependencyMapNode marks', () => {
	it('healthy (Deployed) draws the 6px success dot and nothing else', () => {
		const { container } = render(DependencyMapNode, { node: node('Deployed'), p: P });
		const mark = container.querySelector('.dmn-mark')!;
		const dot = mark.querySelector('span.rounded-full');
		expect(dot?.className).toMatch(/\bh-1\.5\b/);
		expect(dot?.className).toMatch(/\bw-1\.5\b/);
		expect(dot?.className).toMatch(/\bbg-success-solid\b/);
		expect(mark.querySelector('svg')).toBeNull();
	});
	it('held does not draw the healthy dot', () => {
		const { container } = render(DependencyMapNode, { node: node('Held'), p: P });
		expect(container.querySelector('.dmn-mark .bg-success-solid')).toBeNull();
	});
});

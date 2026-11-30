import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, fireEvent } from '@testing-library/svelte';
import Stages from './Stages.svelte';
import { filmScale, FILM, type Stages as TStages, type StagePlace, type RailItem } from './stages-model';

// overview-film/progress: the Progress card is the film's Environments chapter. These pin the behaviour that drawing changed:
// no release rail and no release line (the release is picked from the rollup), one state word per row (no ages, no step counts,
// no build where the word says "Not reached"), and the held gate on the connector into a tier.
const place = (name: string, tier: 'dev' | 'staging' | 'prod', state: StagePlace['state'], extra: Partial<StagePlace> = {}): StagePlace => ({
	href: `/rollouts/${tier}/x-${name}/x`, app: 'x', tier, name, leader: true, state, word: state === 'deployed' ? 'Deployed' : state === 'held' ? 'Held' : state === 'notreached' ? 'Not reached' : 'Checking',
	cause: null, progress: state === 'checking' ? '1 of 2' : null, age: '5m', build: null, here: false, current: null, lag: '', ahead: false, recovered: false, live: false, yours: false, ...extra
});
const stages = (prodState: StagePlace['state']): TStages => ({
	columns: [
		{ key: 'dev:1', tier: 'dev', wave: 1, label: 'dev', multi: false },
		{ key: 'staging:1', tier: 'staging', wave: 1, label: 'staging', multi: false },
		{ key: 'prod:1', tier: 'prod', wave: 1, label: 'prod', multi: true },
		{ key: 'prod:2', tier: 'prod', wave: 2, label: 'prod', multi: true }
	],
	lanes: [{ app: 'x', cells: [
		{ places: [place('dev', 'dev', 'deployed')] },
		{ places: [place('staging', 'staging', 'deployed')] },
		{ places: [place('us-east-1', 'prod', prodState)] },
		{ places: [place('eu-west-1', 'prod', 'notreached', { build: '4.40.0' })] }
	] }],
	rollup: { text: '2 of 4 places on 4.46.0 · 1 held', parts: [{ text: '2 of 4 places on 4.46.0', ink: 'muted' }, { text: '1 held', ink: 'held' }] },
	release: '4.46.0'
});
const rail: RailItem[] = [
	{ build: '4.45.0', title: 'Fix the tax calculation for every EU region that bills in a second currency', author: 'Sam Oliver', oldest: true, tiers: [] },
	{ build: '4.46.0', title: 'Add saved payment methods', author: 'Nora Hayes', oldest: false, tiers: [] }
];

describe("Progress card: the film's canvas", () => {
	it('draws no release rail and no release line; the rollup names the release as the picker', () => {
		const { container } = render(Stages, { stages: stages('held'), rail, release: { build: '4.46.0', title: 'Add saved payment methods', author: 'Nora Hayes', built: '2h ago', href: null } });
		expect(container.querySelector('[data-release-rail]')).toBeNull();
		expect(container.querySelector('[data-stages-release]')).toBeNull();
		expect(container.textContent).not.toContain('2h ago');
		const pick = container.querySelector('[data-release-picker]');
		expect(pick?.textContent).toContain('4.46.0');
		expect(pick?.getAttribute('aria-expanded')).toBe('false');
	});
	it('the picker opens the releases in flight on press only, every title whole, and Escape closes it', async () => {
		const { container } = render(Stages, { stages: stages('held'), rail });
		expect(container.querySelector('[data-release-picker-list]')).toBeNull();
		await fireEvent.click(container.querySelector('[data-release-picker]')!);
		const list = container.querySelector('[data-release-picker-list]');
		expect(list).toBeTruthy();
		expect([...list!.querySelectorAll('[data-release-row]')].map((r) => r.getAttribute('data-release-row'))).toEqual(['4.45.0', '4.46.0']);
		expect(list!.querySelector('[data-release-selected]')?.getAttribute('data-release-row')).toBe('4.46.0');
		expect(list!.textContent).toContain('Fix the tax calculation for every EU region that bills in a second currency');
		expect(list!.querySelector('.truncate')).toBeNull();
		await fireEvent.keyDown(window, { key: 'Escape' });
		expect(container.querySelector('[data-release-picker-list]')).toBeNull();
	});
	it('with one release in flight (the selected one) there is nothing to pick: plain text', () => {
		const { container } = render(Stages, { stages: stages('held'), rail: [rail[1]] });
		expect(container.querySelector('[data-release-picker]')).toBeNull();
		expect(container.querySelector('[data-stages-rollup]')?.textContent).toContain('4.46.0');
	});
	it('a row is the mark, the name and one state word: no ages, no step counts, no build beside "Not reached"', () => {
		const { container } = render(Stages, { stages: stages('checking'), rail });
		const rows = [...container.querySelectorAll('[data-stage-row]')].map((r) => r.textContent?.replace(/\s+/g, ' ').trim());
		expect(rows).toContain('dev Deployed');
		expect(rows).toContain('us-east-1 Checking');
		expect(rows).toContain('eu-west-1 Not reached');
		expect(container.textContent).not.toContain('5m');
		expect(container.textContent).not.toContain('1 of 2');
	});
	it('the held gate sits on the connector into a tier only while its first place is held by a rule', () => {
		expect(render(Stages, { stages: stages('held'), rail }).container.querySelectorAll('[data-stage-gate]').length).toBe(1);
		expect(render(Stages, { stages: stages('checking'), rail }).container.querySelectorAll('[data-stage-gate]').length).toBe(0);
	});
});

describe('the film scale: decided by width and column count only', () => {
	const need = 5 * FILM.tile + 2 * FILM.gapTier + 2 * FILM.gapWave + 2 * FILM.pad;
	it('is the shown film scale where the block fits, and never above it', () => {
		expect(filmScale(need, 5, 2, 2)).toBe(FILM.maxScale);
		expect(filmScale(2 * need, 5, 2, 2)).toBe(FILM.maxScale);
	});
	it('shrinks every size by one factor below that', () => {
		expect(filmScale(need * 0.7, 5, 2, 2)).toBeCloseTo(0.7, 5);
	});
	it('fewer columns fit the film size in a narrower canvas', () => {
		expect(filmScale(need * 0.8, 3, 2, 0)).toBe(FILM.maxScale);
	});
	it('the graph gives way to the stacked list below the minimum scale', () => {
		expect(filmScale(need * (FILM.minScale - 0.01), 5, 2, 2)).toBeLessThan(FILM.minScale);
	});
});

describe('the gate rings once when a hold arrives live, never at rest', () => {
	it('no pulse on first render, even with the gate holding', () => {
		const { container } = render(Stages, { stages: stages('held'), rail });
		expect(container.querySelector('[data-stage-gate]')).toBeTruthy();
		expect(container.querySelector('[data-gate-pulse]')).toBeNull();
	});
	it('one pulse when the hold arrives on a watched page; a gate that clears forgets it', async () => {
		const { container, rerender } = render(Stages, { stages: stages('checking'), rail });
		expect(container.querySelector('[data-stage-gate]')).toBeNull();
		await rerender({ stages: stages('held'), rail });
		expect(container.querySelectorAll('[data-gate-pulse]').length).toBe(1);
		await rerender({ stages: stages('checking'), rail });
		expect(container.querySelector('[data-stage-gate]')).toBeNull();
	});
	it('the ring runs once and is off under reduced motion', () => {
		const src = readFileSync('src/lib/components/new/stages/Stages.svelte', 'utf8');
		expect(src).toMatch(/\.stg-gate-pulse::after \{[^}]*animation: stg-gate-ring 900ms ease-out 1 both;/);
		expect(src).toContain('@media (prefers-reduced-motion: reduce) { .stg-gate-pulse::after { animation: none; } }');
		expect(src).not.toMatch(/\.stg-gate \{[^}]*box-shadow/);
	});
});

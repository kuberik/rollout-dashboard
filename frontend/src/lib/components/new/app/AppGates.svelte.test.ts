import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import AppGates from './AppGates.svelte';
import type { HoldRow } from './app-model';

/** The health row's mark and dot: failed place with checks OK again is the ring, one failing now the solid disc. */
const row = (recovered?: boolean): HoldRow => ({ key: 'health', kind: 'health', name: 'Health checks', holding: true, places: ['eu-west'], held: ['a11c808'], sentence: 'x', href: '/x/gates', ...(recovered ? { recovered } : {}) });
const parts = (recovered?: boolean) => {
	const { container } = render(AppGates, { rows: [row(recovered)] });
	return { chip: container.querySelector('span.rounded-full.ring-inset')!.className, dot: container.querySelector('p span.h-1\\.5')!.className };
};

describe('AppGates health row', () => {
	it('recovered: ring mark and ring dot', () => {
		const p = parts(true);
		expect(p.chip).toContain('ring-[1.5px]');
		expect(p.chip).not.toContain('bg-danger-solid');
		expect(p.dot).toContain('st-recovered');
		expect(p.dot).not.toContain('bg-danger-solid');
	});
	it('failing now: the solid disc and dot', () => {
		const p = parts(false);
		expect(p.chip).toContain('bg-danger-solid');
		expect(p.dot).toContain('bg-danger-solid');
	});
});

describe('AppGates earns its place', () => {
	it('renders no card when nothing holds', () => {
		const { container } = render(AppGates, { rows: [{ ...row(), holding: false }] });
		expect(container.textContent).not.toContain('Holding');
		expect(container.textContent).not.toContain('Nothing held');
	});
	it('renders the card with its count when something holds', () => {
		const { container } = render(AppGates, { rows: [row()] });
		expect(container.textContent).toContain('1 holding');
	});
});

describe('AppGates film line (AD r4): a long hold name is never truncated', () => {
	const long: HoldRow = { key: 'appr', kind: 'approval', name: 'Change advisory board approval for production payment regions', holding: true, places: ['ap-southeast-2'], held: ['5.34.0'], sentence: 'x', href: '/x/gates' };
	it('the cause carries no truncate or nowrap; it may wrap', () => {
		const { container } = render(AppGates, { rows: [long], film: true });
		const cause = container.querySelector('[data-hold-cause]')!;
		expect(cause.textContent).toContain(long.name);
		expect(cause.className).not.toContain('truncate');
		expect(cause.className).not.toContain('whitespace-nowrap');
		expect(cause.className).toContain('break-words');
	});
	it('the row grows with a wrapped cause (min height, not a fixed one)', () => {
		const { container } = render(AppGates, { rows: [long], film: true });
		const r = container.querySelector('[data-hold-row]')!;
		expect(r.className).toContain('min-h-12');
		expect(r.className).not.toContain('py-2');
		expect(r.className).not.toMatch(/(^|\s)h-12(\s|$)/);
	});
});

describe('AppGates film rollup (r5, Luka 2026-12-04)', () => {
	const one: HoldRow = { key: 'a', kind: 'approval', name: 'Release approval', holding: true, places: ['ap-southeast-2'], held: ['3.24.0'], sentence: 'x', href: '/x/gates' };
	const two: HoldRow = { ...one, key: 'b', name: 'Change board' };
	it('one hold: no "1 holding" over its one line', () => {
		const { container } = render(AppGates, { rows: [one], film: true });
		expect(container.querySelector('[data-holding-count]')).toBeNull();
		expect(container.textContent).not.toContain('1 holding');
	});
	it('two holds: the count shows', () => {
		const { container } = render(AppGates, { rows: [one, two], film: true });
		expect(container.querySelector('[data-holding-count]')?.textContent).toBe('2 holding');
	});
});

describe('AppGates film approval mark (AD r4 B2, Luka 2026-12-04: one drawing per approval)', () => {
	const one: HoldRow = { key: 'a', kind: 'approval', name: 'Release approval', holding: true, places: ['ap-southeast-2'], held: ['3.24.0'], sentence: 'x', href: '/x/gates' };
	it('an approval nobody here can give is the ledger\'s neutral person glyph', () => {
		const { container } = render(AppGates, { rows: [one], film: true });
		expect(container.querySelector('[data-hold-row] .sm-ask-neutral')).not.toBeNull();
	});
	it('an approval the viewer can give is the amber glyph with the viewer\'s ring', () => {
		const { container } = render(AppGates, { rows: [one], film: true, approveOf: () => ({ target: null, href: '/x' }) });
		expect(container.querySelector('[data-hold-row] .sm-ask-yours')).not.toBeNull();
	});
});

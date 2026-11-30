import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

// jsdom has no layout: this pins the rules that stop PlaceRow clipping (landing, 2026-11-10); the measured result is in the PR screenshots.
const src = readFileSync('src/lib/components/new/app/PlaceRow.svelte', 'utf8');
describe('PlaceRow never clips', () => {
	// overview-film (builds lane, 2026-11-29): one row form at every width, as the landing film draws it: mark | chip | state word. On a phone the
	// word is right-aligned on the chip's line and WRAPS there (never ellipsised); from 560 the word has its own >= 200px track.
	it('a phone row is one line: chip, then the right-aligned word that wraps rather than clips', () => {
		expect(src).toContain('.pl-mid { display: grid; grid-template-columns: auto minmax(0, 1fr);');
		expect(src).toContain('.pl-word { white-space: normal; overflow: visible; text-overflow: clip; text-align: right; }');
		expect(src).not.toContain('pl-mid--long');
	});
	it('the state word + wave fact wraps instead of ellipsising, in a track at least 200px wide', () => {
		expect(src).not.toContain('text-overflow: ellipsis');
		expect(src).not.toMatch(/pl-word[^"]*truncate/);
		expect(src).toContain('168px minmax(200px, max-content) minmax(0, 1fr)');
		/* ship lane "apps" 2026-11-30: from a 760px card the word's track starts at the card's midpoint (never under 284px) */
		expect(src).toContain('max(284px, calc(50cqw - 76px)) minmax(200px, max-content) minmax(0, 1fr)');
	});
	it('the place note (the tab disagrees with the build row) shows on a phone, on its own line, and only when it carries a note', () => {
		expect(src).toContain('.pl-note { grid-column: 1 / -1; white-space: normal; text-align: right; }');
		expect(src).toContain('.pl-note:empty { display: none; }');
	});
	it('phone rows are a 44px pitch (every row owns a 44px tap target); the >= 560 form keeps 32px', () => {
		expect(src).toMatch(/\.pl \{ display: grid; grid-template-columns: 16px minmax\(0, 1fr\) auto auto; column-gap: 6px; align-items: center; min-height: 44px;/);
		expect(src).toContain('padding-block: 2px; min-height: 32px; padding-left: 44px;');
		expect(src).not.toMatch(/\.tap-link\)?::after \{ inset: -/);
	});
	it('a healthy place is a small filled green mark (the film), never the grey rest dot', () => {
		expect(src).toContain('data-place-healthy');
		expect(src).toContain('.pl-ok { width: 5px; height: 5px; background: var(--k-success-solid); }');
	});
});

describe('PlaceRow states a pinned place as held (batch4)', () => {
	// The pin is a hold on every surface: /rollouts lists the pinned place as held-by-rule. The app page's row used to carry the raw state
	// (rolled-back) in data-truth-state, so the truth checker and anything reading the attribute saw a rolled-back place while the row said "Held by the pin".
	it('data-truth-state is the pin-aware state (placeStateWithPin), the helper every count of held places reads', () => {
		expect(src).toMatch(/placeStateWithPin/);
		expect(src).toMatch(/data-truth-state=\{placeStateWithPin\(row\.state, pinned\)\}/);
	});
});

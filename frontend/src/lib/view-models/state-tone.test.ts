import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { TONE, HUE_INK, toneOf, toneInk, hueInk, type ToneState } from './state-tone';

const ROOT = join(__dirname, '..');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const SOURCES = [...walk(ROOT), ...walk(join(ROOT, '../routes'))].filter((f) => /\.(svelte|ts)$/.test(f) && !/\.test\.|\.svelte\.test\./.test(f) && !f.includes('/paraglide/'));
const src = (f: string) => readFileSync(f, 'utf8');
const rel = (f: string) => relative(ROOT, f);
const SKIP = (f: string) => f.includes('/paraglide/');

const STATES = Object.keys(TONE) as ToneState[];

describe('the state-tone table', () => {
	it('gives every state one hue, one ink and one chip', () => {
		for (const s of STATES) {
			expect(TONE[s].solid).toMatch(/^var\(--k-/);
			expect(TONE[s].ink).toMatch(/^text-/);
			expect(TONE[s].chip.length).toBeGreaterThan(0);
		}
	});
	it('approval and held are one orange; stuck is warning; failed is danger; healthy is a calm green', () => {
		expect(TONE.approval.solid).toBe(TONE.held.solid);
		expect(TONE['approval-yours'].solid).toBe(TONE.approval.solid);
		expect(TONE['approval-yours'].ring).not.toBeNull();
		expect(TONE.approval.ring).toBeNull();
		expect(TONE.stuck.hue).toBe('warning');
		expect(TONE.failed.hue).toBe('danger');
		expect(TONE.done.solid).toBe('var(--k-success-solid)');
		expect(TONE.notreached.shape).toBe('ring');
	});
	it('folds the product spellings into the keys and knows nothing else', () => {
		expect(toneOf('failing')).toBe('failed');
		expect(toneOf('awaiting-approval')).toBe('approval');
		expect(toneOf('approval-yours')).toBe('approval-yours');
		expect(toneOf('deployed')).toBe('done');
		expect(toneOf('baking')).toBe('checking');
		expect(toneOf('mystery')).toBeNull();
		expect(toneInk('mystery')).toBe('text-fg-muted');
		expect(toneInk('deploying')).toBe('text-fg-muted');
		expect(toneInk('checking')).toBe('text-fg-muted');
		expect(hueInk('danger')).toBe('text-fg');
	});
});

describe('the strand dots (.st-*) read the table', () => {
	const css = readFileSync(join(ROOT, '../styles/language.css'), 'utf8') + readFileSync(join(ROOT, 'components/new/MiniPipeline.svelte'), 'utf8');
	const rule = (name: string) => new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
	it.each([
		['st-done', TONE.done.solid],
		['st-todo', TONE.notreached.solid],
		['st-active', TONE.deploying.solid],
		['st-check', TONE.checking.solid],
		['st-hold', TONE.held.solid],
		['st-fail', TONE.failed.solid],
		['st-recovered', TONE.recovered.solid],
		// the rollouts-list strand (MiniPipeline) draws done / not-started / approval with its own classes
		['mp-done', TONE.done.solid],
		['mp-ring-off', TONE.notreached.solid],
		['mp-ask', TONE.approval.solid]
	])('.%s paints with the table colour', (name, solid) => {
		expect(rule(name)).toContain(solid);
	});
});

describe('the recovered tone: the failed disc with its fill taken out', () => {
	const css = readFileSync(join(ROOT, '../styles/language.css'), 'utf8');
	it('.st-recovered is a transparent dot with an inset 1.5px ring in the failed solid', () => {
		const r = new RegExp('\\.st-recovered\\s*\\{([^}]*)\\}').exec(css)?.[1] ?? '';
		expect(r).toContain('background-color: transparent');
		expect(r).toContain('inset 0 0 0 1.5px var(--k-danger-solid)');
	});
	it('same hue and solid as failed, outline shape, neutral word ink', () => {
		expect(TONE.recovered.solid).toBe(TONE.failed.solid);
		expect(TONE.recovered.shape).toBe('outline');
		expect(TONE.recovered.ink).toBe('text-fg-muted');
		expect(toneOf('recovered')).toBe('recovered');
		expect(toneOf('failing')).toBe('failed');
	});
});

describe('one table, no local maps', () => {
	// a map that spells the state inks out again; none is left outside state-tone.ts
	/* files still allowed to keep their own map: none (pass 4 moved the last eight onto HUE_INK / HUE_SOLID / TONE) */
	const PENDING = new Set<string>([
		// R6Preview: CSS-only override that repaints a mixed wave mark as one dot in its most urgent hue; CSS cannot read TONE, and the hue order mirrors TONE
		'components/new/rollouts-alt/R6Preview.svelte'
	]); // a new exception needs a reason here

	/* the hues now share two neutral inks, so a hand-written map is the four WORD hues spelled with their old colour utilities */
	const INKS = ['text-danger', 'text-held', 'text-success', 'text-progress', 'text-active'];
	it('no file outside state-tone.ts spells out 3 of the 4 state inks inside a 6-line window', () => {
		const bad: string[] = [];
		for (const f of SOURCES) {
			if (rel(f) === 'view-models/state-tone.ts' || PENDING.has(rel(f))) continue;
			const lines = src(f).split('\n');
			for (let i = 0; i < lines.length; i++) {
				const win = lines.slice(i, i + 6).join('\n');
				if (INKS.filter((k) => new RegExp(`['"\`]${k}['"\`]`).test(win)).length >= 3) { bad.push(`${rel(f)}:${i + 1}`); break; }
			}
		}
		expect(bad).toEqual([]);
	});
	it('no file outside state-tone.ts keeps a second map of the state SOLIDS (bg-*-solid / var(--k-*-solid)) inside a 6-line window', () => {
		const SOL = ['danger', 'progress', 'active', 'success', 'held', 'warning'];
		const bad: string[] = [];
		for (const f of SOURCES) {
			if (rel(f) === 'view-models/state-tone.ts' || PENDING.has(rel(f))) continue;
			const lines = src(f).split('\n');
			for (let i = 0; i < lines.length; i++) {
				const win = lines.slice(i, i + 6).join('\n');
				if (SOL.filter((k) => win.includes(`bg-${k}-solid`) || win.includes(`--k-${k}-solid`)).length >= 3) { bad.push(`${rel(f)}:${i + 1}`); break; }
			}
		}
		expect(bad).toEqual([]);
	});
	it('no file outside state-tone.ts keeps a second map of the state inks (text-*) over 2 of the hues in one switch/record', () => {
		const bad: string[] = [];
		for (const f of SOURCES) {
			if (rel(f) === 'view-models/state-tone.ts' || PENDING.has(rel(f))) continue;
			const lines = src(f).split('\n');
			for (let i = 0; i < lines.length; i++) {
				if (!/(switch \(|Record<|: \{$|= \{$)/.test(lines[i])) continue;
				const win = lines.slice(i, i + 12).join('\n');
				if (['danger', 'progress', 'active', 'success'].filter((k) => new RegExp(`['"\`](?:text|bg|ring)-${k}(?:-solid)?['"\`]`).test(win)).length >= 2) { bad.push(`${rel(f)}:${i + 1}`); break; }
			}
		}
		expect(bad).toEqual([]);
	});
	it('no strip surface imports StatusMark (icons never sit in a strip box)', () => {
		for (const f of ['components/EnvRow.svelte', 'components/ChangeDot.svelte', 'components/SiteMark.svelte', 'components/PromotionLane.svelte', 'components/RepoCells.svelte', 'components/EnvSitePicker.svelte']) {
			expect(src(join(ROOT, f)), f).not.toMatch(/import StatusMark|<StatusMark/);
		}
	});
	it('the palette change row and the strip surfaces draw WaveMark', () => {
		expect(src(join(ROOT, 'CommandPalette.svelte'))).toMatch(/<WaveMark/);
		expect(src(join(ROOT, 'components/EnvRow.svelte'))).toMatch(/<WaveMark/);
		expect(src(join(ROOT, 'components/ChangeDot.svelte'))).toMatch(/<WaveMark/);
		expect(src(join(ROOT, 'components/SiteMark.svelte'))).toMatch(/<WaveMark/);
	});
});

describe('neutral ink (Luka 2026-12-03: "i\'m more not liking the colored text")', () => {
	it('no hue spells its word in a colour: adverse and held read text-fg, calm hues text-fg-muted', () => {
		for (const [h, ink] of Object.entries(HUE_INK)) expect(ink, h).toMatch(/^text-fg(-muted|-subtle)?$/);
		for (const h of ['danger', 'held', 'warning'] as const) expect(HUE_INK[h]).toBe('text-fg');
		for (const h of ['active', 'progress', 'success'] as const) expect(HUE_INK[h]).toBe('text-fg-muted');
	});
	it('every TONE word ink is neutral; the mark classes (disc, chip, bg) keep the colour', () => {
		for (const [k, t] of Object.entries(TONE)) expect(t.ink, k).toMatch(/^text-fg(-muted|-subtle)?$/);
	});
});

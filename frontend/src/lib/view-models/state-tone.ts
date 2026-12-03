/**
 * THE ONE STATE TONE TABLE (owner 2026-11-13: "we aren't using the same component. where else did we copy instead?").
 * ROLE: what a state LOOKS like, once. Every mark and every state word reads it: WaveMark (strip dots and pies), SiteMark (the site
 * picker), StatusMark (the icon mark OUTSIDE strips: banners, rows), the `.st-*` strand dots (language.css, pinned by
 * state-tone.test.ts), EnvStateBar, and every "state -> text colour" map that used to be copied per page (`toneInk`).
 * So "healthy", "stuck", "not reached", "approval", "held" and "failed" are one colour and one shape on every page, and the site
 * you clicked in a strip is drawn in the picker with the same tone.
 *
 * ONE KEY SET: `ToneState`. The product's other spellings (failing, awaiting-approval, approval-yours, baking, deployed, ...) fold
 * into it via `toneOf`; a state this table does not know is `null` and takes the caller's quiet default (never a guessed hue).
 *
 *   done        success   a calm green dot            held       held orange      failed   danger (the one solid disc)
 *   checking    progress  yellow, breathes           approval   held orange      stuck    warning amber
 *   approval-yours  the SAME orange, plus the viewer's ring (`ring`): "you can approve this", against "someone else must" (approval)
 *   recovered   danger outline (the failed disc, fill taken out: failed, every check OK again)
 *   deploying   active    blue, sweeps               notreached dashed subtle ring (WaveMark's ring)   notaffected  dim subtle dot
 */
import type { NodeState } from './promotion-lanes';

export type ToneState = 'done' | 'checking' | 'deploying' | 'held' | 'approval' | 'approval-yours' | 'failed' | 'recovered' | 'stuck' | 'notreached' | 'notaffected';
export type ToneHue = 'success' | 'progress' | 'active' | 'held' | 'danger' | 'warning' | 'subtle';

export type Tone = {
	hue: ToneHue;
	/** the mark's fill / line colour, a CSS value (strip dots, pies, strand dots) */
	solid: string;
	/** the state's tint and line (a ring-mark's disc and edge) */
	tint: string;
	line: string;
	/** the state word's text colour, a Tailwind class (written out in full so the scanner sees it) */
	ink: string;
	/** the solid as a Tailwind background class (a corner dot, a legend swatch) */
	bg: string;
	/** a step disc's tint + glyph ink (StepDisc: the pipeline tab, the tray, the strand) */
	disc: string;
	/** StatusMark's chip (disc + edge + glyph colour), Tailwind classes */
	chip: string;
	/** 'disc' = filled; 'ring' = the hollow dashed not-reached ring; 'dim' = a quiet dot at reduced opacity; 'outline' = the failed disc with its fill taken out: a 1.5px ring in the solid */
	shape: 'disc' | 'ring' | 'dim' | 'outline';
	/** does the mark move (only these two ever animate) */
	moves: boolean;
	/** the viewer's own ask (the product marks "needs you" with the held line: `.ch-yours`, the yours bead, the field ring): a thin ring round the mark, null for every other state */
	ring: string | null;
};

/** the word ink of a HUE (a rollup that names a hue, not a state: "danger", "held", "muted"); the state rows below read it too */
/**
 * NEUTRAL TEXT (Luka 2026-12-03: "i'm more not liking the colored text"): colour lives on the state MARK, the env badges and the app glyphs; no word is
 * ever coloured. A hue only picks the ink's weight: the adverse and held hues (failing, held, rolled back, stuck) read `text-fg`; the calm ones (moving, at rest) read
 * `text-fg-muted`. The key names stay (callers still say which hue a word belongs to), the colour is gone. e2e/ink-census.test.ts fails on any coloured text in <main>.
 */
export const HUE_INK = {
	danger: 'text-fg',
	held: 'text-fg',
	warning: 'text-fg',
	active: 'text-fg-muted',
	progress: 'text-fg-muted',
	success: 'text-fg-muted',
	muted: 'text-fg-muted',
	subtle: 'text-fg-subtle',
	fg: 'text-fg'
} as const;
export const hueInk = (h: keyof typeof HUE_INK | null | undefined, quiet: string = HUE_INK.muted): string => (h ? (HUE_INK[h] ?? quiet) : quiet);

/** the SOLID of a hue as a Tailwind background (a dot, a bar segment), written out in full so the scanner sees it; `subtle` is the quiet dot */
export const HUE_SOLID = {
	danger: 'bg-danger-solid',
	held: 'bg-held-solid',
	warning: 'bg-warning-solid',
	active: 'bg-active-solid',
	progress: 'bg-progress-solid',
	success: 'bg-success-solid',
	subtle: 'bg-fg-subtle'
} as const;
export const hueSolid = (h: keyof typeof HUE_SOLID | null | undefined, quiet: string = HUE_SOLID.subtle): string => (h ? (HUE_SOLID[h] ?? quiet) : quiet);

const hue = (h: Exclude<ToneHue, 'subtle'>) => ({ solid: `var(--k-${h}-solid)`, tint: `var(--k-${h}-tint)`, line: `var(--k-${h}-line)` });
const SUBTLE = { solid: 'var(--k-fg-subtle)', tint: 'var(--k-subtle)', line: 'var(--k-line-strong)' };

export const TONE: Record<ToneState, Tone> = {
	done: { hue: 'success', ...hue('success'), disc: 'bg-success-tint text-success', bg: 'bg-success-solid', ink: HUE_INK.muted, chip: 'bg-success-solid', shape: 'disc', moves: false, ring: null },
	checking: { hue: 'progress', ...hue('progress'), disc: 'bg-progress-tint text-progress', bg: 'bg-progress-solid', ink: HUE_INK.progress, chip: 'bg-progress-tint ring-progress-solid text-progress', shape: 'disc', moves: true, ring: null },
	deploying: { hue: 'active', ...hue('active'), disc: 'bg-active-tint text-active', bg: 'bg-active-solid', ink: HUE_INK.active, chip: 'bg-active-tint ring-active-line text-active', shape: 'disc', moves: true, ring: null },
	held: { hue: 'held', ...hue('held'), disc: 'bg-held-tint text-held', bg: 'bg-held-solid', ink: HUE_INK.held, chip: 'bg-held-tint ring-held-line text-held', shape: 'disc', moves: false, ring: null },
	approval: { hue: 'held', ...hue('held'), disc: 'bg-held-tint text-held', bg: 'bg-held-solid', ink: HUE_INK.held, chip: 'bg-held-tint ring-held-line text-held', shape: 'disc', moves: false, ring: null },
	'approval-yours': { hue: 'held', ...hue('held'), disc: 'bg-held-tint text-held', bg: 'bg-held-solid', ink: HUE_INK.held, chip: 'bg-held-tint ring-held-line text-held', shape: 'disc', moves: false, ring: 'var(--k-held-solid)' },
	// Failed is the ONE solid disc (palette AD r3): white "!" on danger-solid, 4.33:1 light, 3.40:1 dark.
	failed: { hue: 'danger', ...hue('danger'), disc: 'bg-danger-tint text-danger', bg: 'bg-danger-solid', ink: HUE_INK.danger, chip: 'bg-danger-solid ring-danger-solid text-white', shape: 'disc', moves: false, ring: null },
	// Recovered = failed, every check OK again, the rollout still Failed: the failed disc with its fill taken out (1.5px danger ring). The word is neutral ("failed"), so the ink is muted.
	recovered: { hue: 'danger', ...hue('danger'), disc: 'bg-danger-tint text-danger', bg: 'bg-transparent', ink: HUE_INK.muted, chip: 'bg-transparent ring-danger-solid text-danger', shape: 'outline', moves: false, ring: null },
	stuck: { hue: 'warning', ...hue('warning'), disc: 'bg-warning-tint text-warning', bg: 'bg-warning-solid', ink: HUE_INK.warning, chip: 'bg-warning-tint ring-warning-line text-warning', shape: 'disc', moves: false, ring: null },
	notreached: { hue: 'subtle', ...SUBTLE, disc: 'bg-subtle text-fg-subtle', bg: 'bg-fg-subtle', ink: HUE_INK.subtle, chip: 'bg-subtle ring-line text-fg-subtle', shape: 'ring', moves: false, ring: null },
	notaffected: { hue: 'subtle', ...SUBTLE, disc: 'bg-subtle text-fg-subtle', bg: 'bg-fg-subtle', ink: HUE_INK.subtle, chip: 'bg-subtle ring-line text-fg-subtle', shape: 'dim', moves: false, ring: null }
};

/** the product's other spellings of the same states */
const ALIAS_TABLE = {
	done: 'done', deployed: 'done', healthy: 'done', live: 'done', newest: 'done', landed: 'done',
	checking: 'checking', baking: 'checking', retrying: 'checking',
	deploying: 'deploying', current: 'deploying', promoting: 'deploying',
	held: 'held', hold: 'held', paused: 'held', 'held-by-rule': 'held',
	approval: 'approval', waiting: 'approval', 'awaiting-approval': 'approval', 'approval-yours': 'approval-yours',
	failed: 'failed', failing: 'failed', recovered: 'recovered',
	stuck: 'stuck',
	notreached: 'notreached', 'not-reached': 'notreached', none: 'notreached',
	notaffected: 'notaffected', 'not-affected': 'notaffected'
} as const satisfies Record<Exclude<NodeState, 'behind'>, ToneState> & Record<string, ToneState>;
/** a lane state with no tone of its own (`behind`) is the one deliberate gap; every other NodeState must have a spelling above */
const ALIAS: Record<string, ToneState> = ALIAS_TABLE;

export const toneOf = (s: string | null | undefined): ToneState | null => (s ? (ALIAS[s] ?? null) : null);
/** the Tone of a state spelling, or null */
export const tone = (s: string | null | undefined): Tone | null => { const k = toneOf(s); return k ? TONE[k] : null; };
/** the word ink of a state; `quiet` (default fg-muted) for a state the table does not know */
export const toneInk = (s: string | null | undefined, quiet = 'text-fg-muted'): string => tone(s)?.ink ?? quiet;
/** the fill colour of a state's mark (CSS value) */
export const toneBg = (s: string | null | undefined): string | undefined => tone(s)?.bg;
export const toneSolid = (s: string | null | undefined, quiet = 'var(--k-fg-subtle)'): string => tone(s)?.solid ?? quiet;

<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE APP GLYPH — which app, before you read its name. (Home v2,
	 * CRAFT-STUDY P5.)
	 *
	 * ROLE: the leading identity mark of an APP wherever apps are listed or
	 * named as subjects: Home's fleet rows and Needs-you rows, activity
	 * sentences ("… promoted [CA] checkout-api …"), the Promotion Map's
	 * packets. A lettered rounded square in the app's own hue
	 * (`app-identity.ts` has the hue rule: six hues clear of every status and
	 * environment hue, and a chroma cap below every status colour).
	 *
	 * WHY NOTHING EXISTING FITS: `StatusMark` is a STATE (a disc, a hue that
	 * means something), `Avatar` is a PERSON (round, neutral), `Chip
	 * role="env"` is an ENVIRONMENT (outlined name + dot). An app needed a
	 * fourth shape that cannot be mistaken for any of them: SQUARE (radius 6
	 * at 20, 4 at 16 — the button/input radius, a child of the 8px card),
	 * lettered, never a dot.
	 *
	 * Proportions: the 20px row lead is `Avatar`'s 20; 24 a header; 32 a tile
	 * (Linear's initiative glyph, Vercel's project mark). It is decoration in
	 * the a11y sense (`aria-hidden`): the app's NAME is always printed beside it.
	 */
	import { appIdentity, appHueIndex } from '$lib/app-identity';
	import { monogramFor } from '$lib/components/app-monogram.svelte';

	type Size = 16 | 20 | 24 | 32;
	let { name, size = 20, class: className = '' }: { name: string; size?: Size; class?: string } = $props();

	const id = $derived(appIdentity(name));
	const monogram = $derived(monogramFor(name));
	const hueIdx = $derived(appHueIndex(name));
	// r39 (owner 2026-11-08): coloured monograms again, 8 calm hues (language.css .app-glyph.id0-7); supersedes r34's neutral.
	// 11/600 at every size (landing thread 2026-11-29: the 11px floor holds for the monogram too). Two letters at 11 do not fit 16
	// ("CH" needs ~15px), so size 16 is retired at every caller (20 instead); 16 stays in the map at 11 only so the type stays total.
	const FONT: Record<Size, number> = { 16: 11, 20: 11, 24: 11, 32: 11 };
	const TRACK: Record<Size, string> = { 16: '-0.06em', 20: '-0.06em', 24: '0', 32: '0' };
	// R3-AD1-3: at 20 the widest pairs (CW, HW, MW) at 600 touched the edge; 500 there keeps >1.5px clear inside the line. The padding
	// on the right gives back the trailing letter-spacing (the last letter inks past its advance), so the pair sits on the centre.
	const WEIGHT: Record<Size, number> = { 16: 500, 20: 500, 24: 600, 32: 600 };
	const RADIUS: Record<Size, number> = { 16: 4, 20: 6, 24: 6, 32: 8 };
</script>

<!-- data-ink="glyph": the e2e ink census exempts an app glyph (identity colour, never state) -->
<span
	class="app-glyph id{hueIdx} inline-flex shrink-0 items-center justify-center select-none {className}"
	style="width: {size}px; height: {size}px; border-radius: {RADIUS[size]}px; font-size: {FONT[size]}px; letter-spacing: {TRACK[size]}; font-weight: {WEIGHT[size]}; padding-right: {TRACK[size] === '0' ? '0' : TRACK[size].slice(1)}"
	aria-hidden="true"
	data-ink="glyph"
	data-app-hue={id.hue}
	data-pending={monogram === null ? '' : undefined}>{monogram ?? ''}</span
>

<style>
	.app-glyph {
		font-family: var(--font-sans);
		line-height: 1;
		background: linear-gradient(180deg, var(--id-field-top), var(--id-field));
		color: var(--id-ink);
		box-shadow: inset 0 0 0 1px var(--id-edge);
	}
</style>

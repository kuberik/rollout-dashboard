<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGE ROW: ONE column grid for every list of changes (Luka 2026-12-04 on Home "Your changes": "you're not organizing row in any
	 * shape ... looks messy when it's all just displayed inline").
	 *
	 *   glyph 20 | title over meta (ChangeIdentity) | ENV tag | mark 16 | word | time (right)
	 *
	 * The row is a SUBGRID of its list: the list carries `class="change-rows"` (language.css, exp/identity), so the tag, the mark, the
	 * word and the time sit at one x down the whole list whatever a title's length. A list grouped by environment (its group head names
	 * the env) passes `tier={null}` and the tag column stays empty; a list with no state (Landed) passes no mark. Each fact once.
	 *
	 * ROLE: a change in a list (Home Your changes and the Needs you queue, /changes In flight and Landed). Why not ChangeLine/QueueRow/
	 * the plumb row: three private grids for one object were how the tags stopped aligning. Proportions: the film's 48 row with a 13 meta
	 * line (FILM-BAR §2), Linear's issue list (identifier column, title, right-aligned age).
	 */
	import type { Snippet } from 'svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import { envTheme } from '$lib/components/new/rollout-view';
	import ChangeIdentity from './ChangeIdentity.svelte';
	import type { ChangeRef } from './identity';
	let {
		app,
		title,
		href,
		ref = null,
		author = null,
		viewerAsYou = true,
		appInMeta = true,
		tier = null,
		tierLabel = null,
		mark,
		word = null,
		wordClass = '',
		wordTitle = null,
		age = null,
		ageTitle = null,
		appMore,
		tail,
		glyph = true,
		attrs = {},
		class: className = ''
	}: {
		/** the service (the glyph, and the meta line's first item) */
		app: string;
		title: string;
		href: string;
		ref?: ChangeRef | null;
		/** null in "Your changes" (the viewer) */
		author?: string | null;
		/** false in a list that mixes authors (/changes ?opt=all, Luka 2026-12-04 14:31): the viewer is spelled like anyone, as GitHub lists your own PRs */
		viewerAsYou?: boolean;
		appInMeta?: boolean;
		/** the env the state is about; null where the list's group head already names it */
		tier?: string | null;
		/** the tag's text when it is not the tier's own name ("released") */
		tierLabel?: string | null;
		/** the state mark (FilmMark / StatusMark, whichever the page draws) */
		mark?: Snippet;
		/** a state word beside the mark (neutral ink); null where the mark says it (Home) */
		word?: string | null;
		/** the word's ink when a list ranks it (failing now = fg, recovered = muted); neutral either way (FILM-BAR §5a) */
		wordClass?: string;
		/** what the word counts, on hover ("Not yet in ap-south-1"); the word is raised above the row's tap overlay so the hover reaches it */
		wordTitle?: string | null;
		age?: string | null;
		ageTitle?: string | null;
		/** "+N" after the app (a change that ships several services; identity.ts serviceOf) */
		appMore?: Snippet;
		tail?: Snippet;
		/** false in a list scoped to ONE app (its own History tab): the lead glyph would repeat the page's own app on every row (R3-DES-13) */
		glyph?: boolean;
		attrs?: Record<string, string | number | boolean | undefined>;
		class?: string;
	} = $props();
</script>

<li class="crow tap-zone {className}" data-change-row {...attrs}>
	{#if glyph}<span class="crow-glyph"><AppGlyph name={app} size={20} /></span>{/if}
	<ChangeIdentity {title} {href} tapLink app={appInMeta ? app : null} {appMore} {ref} {author} {viewerAsYou} {tail} class="crow-id" />
	<span class="crow-tag">{#if tier || tierLabel}<Chip role="env" theme={tier ? envTheme(tier) : undefined} label={tierLabel ?? tier ?? ''} wide />{/if}</span>
	<span class="crow-mark">{#if mark}{@render mark()}{/if}</span>
	<span class="crow-word {wordClass || 'text-fg-muted'}" class:crow-word-tip={!!wordTitle} title={wordTitle ?? undefined}>{#if word}{word}{/if}</span>
	<span class="crow-age" title={ageTitle ?? undefined}>{age ?? ''}</span>
</li>

<style>
	.crow { position: relative; display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 56px; padding: 8px 0; border-top: 1px solid var(--k-line-subtle); }
	.crow:first-child { border-top: 0; }
	.crow:hover { background: var(--k-hover); }
	.crow-glyph { grid-column: 2; display: inline-flex; }
	/* every cell names its track, so an empty or hidden cell never shifts the ones after it */
	.crow :global(.crow-id) { grid-column: 3; padding-left: 4px; }
	.crow-tag { grid-column: 4; display: inline-flex; justify-self: start; position: relative; z-index: 1; }
	.crow-mark { grid-column: 5; display: inline-flex; position: relative; z-index: 1; }
	.crow-word { grid-column: 6; font-size: 12px; font-weight: 500; white-space: nowrap; }
	.crow-word-tip { position: relative; z-index: 1; cursor: help; text-decoration: underline dotted var(--k-line-strong); text-underline-offset: 3px; }
	.crow-age { grid-column: 7; justify-self: end; padding-left: 4px; font-size: 12px; color: var(--k-fg-subtle); white-space: nowrap; font-variant-numeric: tabular-nums; }
	/* phone: a title may take two lines rather than lose its end */
	@media (max-width: 639.98px) {
		.crow :global(.cid-title) { white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; }
	}
</style>

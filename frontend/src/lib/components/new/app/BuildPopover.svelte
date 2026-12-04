<svelte:options runes={true} />

<script lang="ts" module>
	/** one place that runs the build, drawn as the ledger draws it (LedgerMark + env chip), a link to the place's tab */
	export type BuildPlace = { href: string; label: string; theme: ReturnType<typeof import('../rollout-view').envTheme>; mark: import('$lib/view-models/wave-mark').MarkSiteState; recovered: boolean; word: string };
</script>

<script lang="ts">
	/**
	 * THE BUILD CARD BEHIND A LEDGER ROW (app page `?opt=film`, Luka 2026-12-04: "it's weird how the build is expanded to show more
	 * details. the whole builds card is then weirdly animated, and the design of those extra details is not pretty at all").
	 *
	 * ROLE: the details of one build of the Builds ledger (AppBuilds): its change (`#PR title`, never truncated), who and when (Avatar,
	 * author, built age, how far behind the newest), the places that run it (the ledger's own LedgerMark + env chip, each a link to the
	 * place), and the build's actions (Deploy to the next place, where the default page offers it; Open change, when the build has a PR).
	 * It FLOATS (position fixed, clamped to the viewport) so opening it moves nothing: the card keeps its height, no row slides.
	 *
	 * WHY NOTHING FITS: the old in-card disclosure grew the card and pushed every row below it; EnvSitePicker is the right shell but its
	 * body is a list of sites (no change, author or action), and it is shared (not this lane's to widen). RulePopover renders in flow on a
	 * phone (it would push the page). So this borrows EnvSitePicker's CHROME and PLACEMENT exactly (radius 8, surface, 1px line,
	 * `--k-shadow-overlay`, 6px below the anchor, flipped above when it would leave the viewport, 16px phone gutter; outside click, Escape
	 * and focus leaving close it, Escape returns focus to the row) and its head (title t-ui-sm + aside t-meta). No new shape: marks are
	 * LedgerMark, places are the env Chip, the action is `.btn-secondary`, the link is `.nav-link`.
	 */
	import Avatar from '$lib/components/Avatar.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import LedgerMark from '$lib/components/LedgerMark.svelte';
	import { PlaySolid, ArrowRightOutline } from 'flowbite-svelte-icons';
	import { avatarSrc } from '../data';

	let {
		open = false,
		onclose,
		anchor,
		id,
		build,
		title,
		pr,
		author,
		age,
		lag,
		places,
		deploy = null,
		changeHref = null
	}: {
		open?: boolean;
		/** the owner closes it (one popover per card: AppBuilds holds which build is open) */
		onclose: () => void;
		anchor: HTMLElement | undefined;
		id: string;
		build: string;
		title: string | null;
		pr: number | null;
		author: string | null;
		/** "built 25m ago" */
		age: string;
		/** "1 build behind" / "Newest" / "" */
		lag: string;
		places: BuildPlace[];
		/** the Deploy the default page's disclosure offered (the build's first deploy target) */
		deploy?: { place: string; run: () => void } | null;
		/** the build's change page, when it has a PR */
		changeHref?: string | null;
	} = $props();

	let panel: HTMLElement | undefined = $state();

	function place() {
		if (!anchor || !panel) return;
		const r = anchor.getBoundingClientRect();
		const vw = document.body.clientWidth || document.documentElement.clientWidth;
		const m = vw < 640 ? 16 : 8;
		const vh = document.documentElement.clientHeight;
		const w = panel.offsetWidth, h = panel.offsetHeight;
		/* from 640: the panel's text (1px border + 12px inset) starts on the build id's column (x 44 of the row), never on the card's edge */
		const textLeft = r.left + (vw < 640 ? 0 : 31);
		const left = Math.min(Math.max(m, textLeft), Math.max(m, vw - w - m));
		const below = r.bottom + 6;
		const top = below + h > vh - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : below;
		panel.style.left = `${left}px`;
		panel.style.top = `${top}px`;
	}
	function close(refocus = false) {
		onclose();
		if (refocus) anchor?.focus();
	}
	$effect(() => {
		if (!open) return;
		place();
		const raf = requestAnimationFrame(place);
		const onDoc = (e: MouseEvent) => {
			const path = e.composedPath();
			if (panel && !path.includes(panel) && !(anchor && path.includes(anchor))) close(document.activeElement === document.body || !document.activeElement);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') close(true);
		};
		const onFocus = (e: FocusEvent) => {
			const t = e.target as Node | null;
			if (panel && t && !panel.contains(t) && !(anchor && anchor.contains(t))) close();
		};
		document.addEventListener('focusin', onFocus);
		document.addEventListener('click', onDoc, true);
		document.addEventListener('keydown', onKey);
		window.addEventListener('scroll', place, true);
		window.addEventListener('resize', place);
		return () => {
			cancelAnimationFrame(raf);
			document.removeEventListener('focusin', onFocus);
			document.removeEventListener('click', onDoc, true);
			document.removeEventListener('keydown', onKey);
			window.removeEventListener('scroll', place, true);
			window.removeEventListener('resize', place);
		};
	});
</script>

{#if open}
	<div bind:this={panel} {id} class="build-pop" style="position: fixed" role="dialog" aria-label="Build {build}" data-build-pop={build}>
		<div class="bp-head">
			<span class="t-ui min-w-0 text-fg" data-build-pop-title>{#if title}{#if pr}#{pr}{' '}{/if}{title}{:else}No change recorded{/if}</span>
			<span class="t-code-sm shrink-0 text-fg-subtle">{build}</span>
		</div>
		<div class="bp-meta t-meta tabular-nums text-fg-subtle" data-build-pop-facts>
			{#if author}<span class="inline-flex items-center gap-2 text-fg-muted"><Avatar name={author} src={avatarSrc(author)} size={16} />{author}</span>{/if}
			<span>{age}</span>
			{#if lag}<span>{lag}</span>{/if}
		</div>
		{#if places.length}
			<div class="bp-places" data-build-pop-places>
				{#each places as p (p.href)}
					<a href={p.href} class="bp-place" aria-label="{p.label}: {p.word}" title={p.word} onclick={() => close()}>
						<span class="bp-mk"><LedgerMark state={p.mark} recovered={p.recovered} label={p.word} /></span>
						<Chip role="env" theme={p.theme} label={p.label} wide />
					</a>
				{/each}
			</div>
		{/if}
		{#if deploy || changeHref}
			<div class="bp-acts">
				{#if deploy}<button type="button" class="btn btn-secondary btn-xs gap-2 max-sm:min-h-11 max-sm:px-3.5" aria-label="Deploy {build} to {deploy.place}" onclick={() => { const d = deploy; close(); d?.run(); }} data-build-pop-deploy><PlaySolid class="h-3.5 w-3.5" aria-hidden="true" />Deploy to {deploy.place}</button>{/if}
				{#if changeHref}<a href={changeHref} class="nav-link t-ui-sm ml-auto !py-0 max-sm:min-h-11" data-build-pop-change>Open change<ArrowRightOutline class="h-3 w-3" aria-hidden="true" /></a>{/if}
			</div>
		{/if}
	</div>
{/if}

<style>
	/* EnvSitePicker's chrome (radius 8, surface, 1px line, overlay shadow); 4px rhythm inside, 8/12 insets */
	.build-pop {
		z-index: 60;
		width: 340px;
		max-width: calc(100vw - 32px);
		padding: 4px 0;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background-color: var(--k-surface);
		box-shadow: var(--k-shadow-overlay);
	}
	.bp-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 12px 4px;
		overflow-wrap: anywhere;
	}
	.bp-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 12px;
		row-gap: 4px;
		padding: 0 12px 8px;
	}
	.bp-places {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		padding: 8px 12px;
		border-top: 1px solid var(--k-line-subtle, var(--k-line));
	}
	.bp-place {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 28px;
		padding: 0 4px;
		margin: 0 -4px;
		border-radius: 6px;
	}
	.bp-place:hover,
	.bp-place:focus-visible {
		background-color: var(--k-hover);
	}
	.bp-place:focus-visible {
		outline: 2px solid var(--k-line-strong);
		outline-offset: -2px;
	}
	.bp-mk {
		display: inline-flex;
		width: 16px;
		height: 16px;
		align-items: center;
		justify-content: center;
	}
	.bp-acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		padding: 8px 12px 4px;
		border-top: 1px solid var(--k-line-subtle, var(--k-line));
	}
	@media (max-width: 639.98px) {
		.bp-place { min-height: 44px; }
	}
</style>

<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE SITE PICKER (change-strip r1, owner 2026-11-12: "on prod box we couldn't select exact site"). New name, never used before.
	 *
	 * ROLE: the list behind an EnvRow box that holds several sites (prod's regions, in waves). It opens on a tap of the box and lists
	 * every site of that tier under its wave, each row a link to that site's rollout. Nothing else in the product picks one place out
	 * of an environment box: RulePopover is a rule record on a <details> whose phone form renders IN FLOW (it would push the page);
	 * this panel always floats (position fixed, clamped to the viewport), so opening it moves nothing.
	 *
	 * CHROME: RulePopover's / the overlay menus' (radius 8, surface, 1px line, `--k-shadow-overlay`). ROWS: the 16px status column
	 * (the strip's own marks), site name t-ui-sm, state word t-meta in the state's ink, aside t-meta subtle tabular. two-line rows >= 44px. Reference: GitHub's deployment-environment list, Vercel's environment switcher (one row per target, a dot + a word).
	 */
	import type { EnvSite } from './EnvRow.svelte';
	import SiteMark from './SiteMark.svelte';
	import LedgerMark from './LedgerMark.svelte';

	/** `ledgerMarks` (app page ?opt=film, Luka 2026-12-04: a waiting approval is ONE drawing everywhere): every row draws the ledger's
	 *  own mark (LedgerMark), not the strip's disc. Set by EnvRow on a `tally` box only. */
	let { sites, title, sub, anchor, open = $bindable(false), id, ledgerMarks = false }: { sites: EnvSite[]; title: string; sub: string; anchor: HTMLElement | undefined; open?: boolean; id: string; ledgerMarks?: boolean } = $props();

	let panel: HTMLElement | undefined = $state();
	const waves = $derived([...new Set(sites.map((s) => s.wave ?? 0))]);
	const multiWave = $derived(waves.length > 1);

	function place() {
		if (!anchor || !panel) return;
		const r = anchor.getBoundingClientRect();
		/* AD strip r2 (A8): the content box, not the root (scrollbar-gutter: stable paints a gutter inside documentElement), and the page's own gutter */
		const vw = document.body.clientWidth || document.documentElement.clientWidth;
		const m = vw < 640 ? 16 : 8;
		const vh = document.documentElement.clientHeight;
		/* wavemark AD r3 (N2): a 12-site panel ran 131px past the fold on a phone, under the tab bar. The panel never extends past the viewport
		   (less the phone tab bar): it caps its height there and scrolls inside. */
		const bar = document.querySelector<HTMLElement>('nav.safe-area-bottom.fixed');
		const floor = vh - 8 - (bar && getComputedStyle(bar).display !== 'none' ? bar.offsetHeight : 0);
		panel.style.maxHeight = '';
		const w = panel.offsetWidth, full = panel.offsetHeight;
		const left = Math.min(Math.max(m, r.left), Math.max(m, vw - w - m));
		const below = r.bottom + 6;
		const above = r.top - 6 - 8;
		const fitsBelow = below + full <= floor;
		const top = fitsBelow || above < full ? below : r.top - full - 6;
		panel.style.left = `${left}px`;
		panel.style.top = `${top}px`;
		if (top === below && !fitsBelow) panel.style.maxHeight = `${Math.max(160, floor - below)}px`;
	}
	function close(refocus = false) {
		open = false;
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
		/* QA strip r1 (8): focus leaving the panel (Tab past the last row) closes it */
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
	<div bind:this={panel} {id} class="site-picker" role="dialog" aria-label={title} data-site-picker>
		<div class="sp-head">
			<span class="t-ui-sm text-fg">{title}</span>
			<span class="t-meta tabular-nums text-fg-subtle">{sub}</span>
		</div>
		{#each waves as w (w)}
			{#if multiWave}<div class="sp-wave t-meta text-fg-subtle">Wave {w}</div>{/if}
			{#each sites.filter((s) => (s.wave ?? 0) === w) as s (s.key)}
				<a href={s.href} class="sp-row" class:sp-row--here={s.here} aria-current={s.here ? 'location' : undefined} onclick={() => close()} data-site-row={s.key}>
					<span class="sp-mk">{#if ledgerMarks}<LedgerMark state={s.state} recovered={s.recovered} label={s.name} />{:else}<SiteMark state={s.state} recovered={s.recovered} />{/if}</span>
					<span class="sp-name t-ui-sm text-fg">{s.name}{#if s.here}<span class="t-meta ml-2 text-fg-muted">This rollout</span>{/if}</span>
					{#if s.build}<span class="sp-build t-code-sm text-fg-subtle">{s.build}</span>{/if}
					<span class="sp-state t-meta"><span class={s.wordInk ?? 'text-fg-muted'}>{s.word}</span>{#if s.detail}<span class="text-fg-muted">{" · " + s.detail}</span>{/if}</span>
					{#if s.aside}<span class="sp-age t-meta tabular-nums text-fg-subtle">{s.aside}</span>{/if}
				</a>
			{/each}
		{/each}
	</div>
{/if}

<style>
	.site-picker {
		position: fixed;
		z-index: 60;
		width: 300px;
		max-width: calc(100vw - 32px);
		padding: 4px;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background-color: var(--k-surface);
		box-shadow: var(--k-shadow-overlay);
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	.sp-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 8px 6px;
	}
	.sp-wave {
		padding: 8px 8px 2px;
	}
	/* two lines: site + build, then the state in the tab's words + age (origin/main's "Where it runs" row, folded in here) */
	.sp-row {
		display: grid;
		grid-template-columns: 16px minmax(0, 1fr) auto;
		column-gap: 8px;
		row-gap: 2px;
		align-items: center;
		min-height: 44px;
		padding: 6px 8px;
		border-radius: 6px;
		white-space: nowrap;
	}
	.sp-row:hover {
		background-color: var(--k-hover);
	}
	.sp-row:focus-visible {
		background-color: var(--k-hover);
		outline: 2px solid var(--k-line-strong);
		outline-offset: -2px;
	}
	.sp-row--here {
		background-color: var(--k-subtle);
	}
	.sp-name { grid-row: 1; grid-column: 2; }
	.sp-build { grid-row: 1; grid-column: 3; justify-self: end; }
	.sp-state { grid-row: 2; grid-column: 2; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	.sp-age { grid-row: 2; grid-column: 3; justify-self: end; }
	.sp-mk {
		grid-row: 1;
		grid-column: 1;
		display: inline-flex;
		width: 16px;
		height: 16px;
		flex: none;
		align-items: center;
		justify-content: center;
	}
	.sp-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>

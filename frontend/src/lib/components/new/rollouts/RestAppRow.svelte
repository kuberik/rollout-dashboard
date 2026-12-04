<svelte:options runes={true} />

<script lang="ts">
	/**
	 * AN APP AT REST on /rollouts (exp/rollouts-improve, 2026-12-04). Role: the quiet At rest row, one per APP (it was one per place: edge-mesh alone
	 * printed 15 rows). Anatomy on the change row's columns: [rollback mark] · app (muted) · where it runs ("dev, staging, 6 prod regions", the
	 * disclosure to its places when there are several) · currency ("On the newest", "Up to 5 behind") + the build when every place runs one · age.
	 * The opened list is one quiet line per place (place · currency · build · age), the same facts the per-place rows printed. 40px, no colour.
	 */
	import WaveMark from '$lib/components/WaveMark.svelte';
	import { ChevronRightOutline } from 'flowbite-svelte-icons';
	import { waveMark } from '$lib/view-models/wave-mark';
	import type { AppRest } from './change-rows';

	let { app }: { app: AppRest } = $props();
	let open = $state(false);
	const uid = $props.id();
	const many = $derived(app.places.length > 1);
</script>

<li class="ra tap-zone" class:open data-key={app.key} data-rest-app={app.app} data-truth-kind="rest" data-truth-app={app.app} data-truth-href={app.href} data-truth-group="rest" data-truth-state="healthy">
	<div class="ra-in">
		<span class="ra-mk">{#if app.rolledBack}<WaveMark mark={waveMark([{ state: 'rolledBack' }], 'Rolled back')} />{/if}</span>
		<a href={app.href} class="tap-link ra-nm" aria-label="{app.app}, at rest in {app.where}">{app.app}</a>
		<span class="ra-wh t-meta">{#if many}<button type="button" class="ra-tg" aria-expanded={open} aria-controls="pl-{uid}" onclick={() => (open = !open)}>{app.where}<ChevronRightOutline class="ra-chev h-3 w-3" aria-hidden="true" /></button>{:else}{app.where}{/if}</span>
		<!-- open: the places speak, so the app line does not say their currency a second time (truth r1 minor: "Rolled back" twice) -->
		<p class="ra-sn" class:quiet={many && open}>{app.sentence}{#if app.code}<span class="ra-code t-code-sm">{app.code}</span>{/if}</p>
		<span class="ra-age t-meta">{app.age}</span>
	</div>
	{#if many && open}
		<ul class="ra-pl" id="pl-{uid}" data-rest-places>
			{#each app.places as p (p.key)}
				<li class="ra-p"><a href={p.href} class="ra-pa">{p.place}</a><span class="ra-ps">{p.sentence}<span class="t-code-sm ra-pc">{p.code}</span></span><span class="t-meta ra-pg">{p.age}</span></li>
			{/each}
		</ul>
	{/if}
</li>

<style>
	/* the change rows' SUBGRID (Rollouts.svelte `.rg`): mk | app name in the title column | where across app + places | currency + build in the
	   state column | age. The opened places sit on the SAME tracks (craft r1 major: one grid): place in the title column, currency + build in the
	   state column, age in the age column. 40px, no colour. */
	.ra { position: relative; padding: 0 16px; min-width: 0; }
	.ra:hover { background: var(--k-hover); }
	.ra-in { display: grid; align-items: center; min-height: 40px; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle); min-width: 0; }
	:global(.ra:first-child) .ra-in { border-top: 0; }
	.ra-mk { grid-column: mk; display: grid; place-items: center; width: 16px; }
	.ra-nm { grid-column: ref / app; font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; border-radius: 4px; justify-self: start; }
	.ra-nm:hover { color: var(--k-fg); text-decoration: underline; text-underline-offset: 2px; }
	.ra-wh { grid-column: app / sn; color: var(--k-fg-subtle); min-width: 0; }
	.ra-tg { position: relative; z-index: 1; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; text-align: left; display: inline-flex; align-items: center; gap: 4px; border-radius: 4px; }
	.ra-tg:hover { text-decoration: underline; text-underline-offset: 2px; }
	.ra-tg::after { content: ''; position: absolute; inset: -10px -4px; }
	.ra-tg:hover, .ra.open .ra-tg { color: var(--k-fg); }
	.ra.open .ra-tg :global(.ra-chev) { transform: rotate(90deg); }
	.ra-nm:focus-visible, .ra-tg:focus-visible, .ra-pa:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.ra-sn { grid-column: sn / who; margin: 0; font-size: 13px; line-height: 20px; color: var(--k-fg-subtle); min-width: 0; white-space: nowrap; }
	.ra-sn.quiet { visibility: hidden; }
	.ra-code, .ra-pc { margin-left: 8px; color: var(--k-fg-subtle); }
	.ra-age { grid-column: end; text-align: right; justify-self: end; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.ra-pl { list-style: none; margin: 0; padding: 0 0 8px; }
	.ra-p { display: grid; align-items: center; min-height: 32px; font-size: 13px; line-height: 20px; color: var(--k-fg-subtle); }
	.ra-pa { grid-column: ref / app; position: relative; z-index: 1; color: var(--k-fg-muted); padding-left: 12px; border-left: 1px solid var(--k-line); justify-self: start; border-radius: 0 4px 4px 0; }
	.ra-pa:hover { color: var(--k-fg); text-decoration: underline; text-underline-offset: 2px; }
	.ra-ps { grid-column: sn / who; white-space: nowrap; }
	.ra-pg { grid-column: end; justify-self: end; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; }
	@container (min-width: 720px) {
		.ra { padding: 0; }
		.ra, .ra-pl { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
		.ra-in, .ra-p { grid-column: 1 / -1; grid-template-columns: subgrid; }
	}
	/* below 1280 there is no #PR or author track: the name starts at the title column, the state runs to the age */
	@container (max-width: 1279px) {
		.ra-nm, .ra-pa { grid-column: ch / app; }
		.ra-sn, .ra-ps { grid-column: sn / end; }
	}
	@container (max-width: 719px) {
		.ra { padding: 0 12px; }
		.ra-in { grid-template-columns: [mk] 16px [ch] minmax(0, 1fr) [end] auto [x]; column-gap: 12px; row-gap: 4px; padding: 12px 0; align-items: start; }
		.ra-mk { grid-row: 1; padding-top: 2px; }
		.ra-nm { grid-column: ch; grid-row: 1; }
		.ra-age { grid-row: 1; }
		.ra-wh { grid-column: ch / x; grid-row: 2; }
		.ra-sn { grid-column: ch / x; grid-row: 3; white-space: normal; }
		/* the places keep their build and age at 390 (truth r1 #10): place · currency + build · age */
		.ra-pl { padding: 0 0 12px 28px; }
		.ra-p { grid-template-columns: [ch] minmax(0, max-content) [sn] minmax(0, 1fr) [end] auto; column-gap: 12px; }
		.ra-pa, .ra-ps, .ra-pg { grid-column: auto; }
		.ra-ps { white-space: normal; }
	}
</style>

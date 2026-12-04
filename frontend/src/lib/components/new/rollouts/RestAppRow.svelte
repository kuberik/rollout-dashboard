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
		<p class="ra-sn">{app.sentence}{#if app.code}<span class="ra-code t-code-sm">{app.code}</span>{/if}</p>
		<span class="ra-age t-meta">{app.age}</span>
		{#if many && open}
			<ul class="ra-pl" id="pl-{uid}" data-rest-places>
				{#each app.places as p (p.key)}
					<li><a href={p.href} class="ra-pa">{p.place}</a><span class="ra-ps">{p.sentence}</span><span class="t-code-sm ra-pc">{p.code}</span><span class="t-meta ra-pg">{p.age}</span></li>
				{/each}
			</ul>
		{/if}
	</div>
</li>

<style>
	.ra { position: relative; padding: 0 16px; min-width: 0; }
	.ra:hover { background: var(--k-hover); }
	/* the change row's columns (ChangeRowItem): the SAME tracks: mk | ch -> the app | app + pl -> where (spans both) | sn -> currency | age */
	.ra-in { display: grid; column-gap: 12px; align-items: center; min-height: 40px; padding: 6px 0; box-sizing: border-box; border-top: 1px solid var(--k-line-subtle);
		grid-template-columns: 16px minmax(0, 1.55fr) minmax(0, 1.4fr) minmax(0, 1fr) 3rem; grid-template-areas: 'mk nm wh sn age' '. pl pl pl pl'; }
	:global(.ra:first-child) .ra-in { border-top: 0; }
	.ra-mk { grid-area: mk; display: grid; place-items: center; width: 16px; }
	.ra-nm { grid-area: nm; font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg-muted); min-width: 0; overflow-wrap: anywhere; }
	.ra-nm:hover { color: var(--k-fg); text-decoration: underline; }
	.ra-wh { grid-area: wh; color: var(--k-fg-subtle); min-width: 0; }
	.ra-tg { position: relative; z-index: 1; padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; text-align: left; display: inline-flex; align-items: center; gap: 2px; }
	.ra-tg:hover { text-decoration: underline; text-underline-offset: 2px; }
	.ra-tg::after { content: ''; position: absolute; inset: -10px -4px; }
	.ra-tg:hover, .ra.open .ra-tg { color: var(--k-fg); }
	.ra.open .ra-tg :global(.ra-chev) { transform: rotate(90deg); }
	.ra-tg:focus-visible { outline: 2px solid var(--k-focus, currentColor); outline-offset: 2px; border-radius: 2px; }
	.ra-sn { grid-area: sn; margin: 0; font-size: 13px; line-height: 18px; color: var(--k-fg-subtle); min-width: 0; }
	.ra-code { margin-left: 8px; color: var(--k-fg-subtle); }
	.ra-age { grid-area: age; text-align: right; color: var(--k-fg-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.ra-pl { grid-area: pl; list-style: none; margin: 4px 0 4px; padding: 0 0 0 12px; border-left: 1px solid var(--k-line); display: grid; grid-template-columns: max-content max-content max-content auto; column-gap: 16px; justify-content: start; }
	.ra-pl li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; min-height: 28px; font-size: 13px; line-height: 18px; color: var(--k-fg-subtle); }
	.ra-pa { position: relative; z-index: 1; color: var(--k-fg-muted); }
	.ra-pa:hover { color: var(--k-fg); text-decoration: underline; }
	.ra-pc, .ra-pg { color: var(--k-fg-subtle); }
	@container (min-width: 1280px) {
		.ra-in { grid-template-columns: 16px minmax(0, 1.7fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 0.55fr) 3rem; grid-template-areas: 'mk nm wh sn . age' '. pl pl pl pl pl'; }
	}
	@container (max-width: 719px) {
		.ra { padding: 0 12px; }
		.ra-in { grid-template-columns: 16px minmax(0, 1fr) auto; grid-template-areas: 'mk nm age' '. wh wh' '. sn sn' '. pl pl'; row-gap: 2px; column-gap: 12px; padding: 10px 0; }
		.ra-pl { grid-template-columns: max-content 1fr; }
		.ra-pl li { grid-template-columns: subgrid; }
		.ra-pc, .ra-pg { display: none; }
	}
</style>

<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE KIND OF THING THAT HOLDS A PLACE (r5-envs-apps, AD r5 A3). Role: the small mark before a hold's cause ("by payments-svc",
	 * "Held by Business hours") on the /apps cards and the Environments rows, so a dependency and a deploy window never read alike.
	 * Why nothing fits: GateRecord's `gateMark` owns the kind → glyph table (calendar = a window, share-nodes = a dependency, shield = a
	 * check); this only draws it inline at text size. Ink is MUTED, never the held orange: orange is the state, the mark is structure.
	 */
	import { gateMark, gateKindWord } from '$lib/components/GateRecord.svelte';
	import type { HoldKind } from './apps/apps-index';

	let { kind }: { kind: HoldKind } = $props();
	const g = $derived({ kind, clears: kind === 'schedule' ? 'clock' : kind === 'dependency' ? 'upstream' : 'check', pending: false } as const);
	const Mark = $derived(gateMark(g));
</script>

<Mark class="hkm h-3.5 w-3.5" aria-hidden="true" data-hold-kind-mark={kind} /><span class="sr-only">{gateKindWord(g)}:</span>

<style>
	:global(.hkm) { display: inline-block; flex: none; vertical-align: -2px; margin-right: 4px; color: var(--k-fg-muted); }
</style>

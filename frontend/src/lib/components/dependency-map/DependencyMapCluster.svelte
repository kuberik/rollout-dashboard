<script lang="ts">
	/**
	 * DEPENDENCY MAP CLUSTER CARD (ported from the film restyle r3, opt1/Cluster.svelte, 2026-11-29). Role: the calm services of one
	 * layer of a big estate, folded into one card ("+6 services") so the held wires stand out. A tap opens it in place.
	 * Why not DependencyMapNode: a cluster has no name, version or places of its own, and must read as several cards: the node's exact
	 * box (radius 8, hairline, the two rows) plus one stacked sheet behind it. Row 2 says the folded services' one state in one word.
	 */
	import { ExpandOutline } from 'flowbite-svelte-icons';
	import StatusMark from '$lib/components/StatusMark.svelte';

	let {
		id,
		names,
		moving = false,
		p,
		compact = false,
		dim = false,
		onopen
	}: {
		id: string;
		/** the folded services' full names (title and accessible name) */
		names: readonly string[];
		/** one of them is deploying or checking */
		moving?: boolean;
		p: { x: number; y: number; w: number; h: number };
		compact?: boolean;
		dim?: boolean;
		onopen?: (id: string) => void;
	} = $props();
	const label = $derived(`${names.length} services folded: ${names.join(', ')}. Open`);
</script>

<button
	type="button"
	class="dmc"
	class:dmc-phone={compact}
	class:dmc-dim={dim}
	style="left:{p.x}px;top:{p.y}px;width:{p.w}px;height:{p.h}px"
	aria-label={label}
	title={names.join('\n')}
	data-map-node={id}
	data-map-cluster={names.length}
	onclick={() => onopen?.(id)}
>
	<span class="dmc-row dmc-head" aria-hidden="true">
		<span class="dmc-open"><ExpandOutline class="h-4 w-4" /></span>
		<span class="dmc-name">+{names.length} services</span>
	</span>
	<span class="dmc-row" aria-hidden="true">
		<span class="dmc-mark"><StatusMark state={moving ? 'deploying' : 'newest'} /></span>
		<span class="dmc-word">{moving ? 'Deploying' : 'Deployed'}</span>
	</span>
</button>

<style>
	.dmc {
		position: absolute;
		box-sizing: border-box;
		display: grid;
		grid-template-rows: 1fr 1fr;
		padding: 0 12px;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		color: var(--k-fg-muted);
		text-align: left;
		cursor: pointer;
		/* the stacked sheet: a second card peeking out under the bottom-right corner */
		box-shadow:
			5px 5px 0 -1px var(--k-surface),
			5px 5px 0 0 var(--k-line);
		transition:
			opacity 160ms ease,
			border-color 160ms ease;
	}
	.dmc:hover {
		border-color: var(--k-line-strong);
		color: var(--k-fg);
	}
	.dmc:focus-visible {
		outline: 2px solid var(--k-focus);
		outline-offset: 2px;
	}
	.dmc-dim {
		opacity: 0.38;
	}
	.dmc-row {
		display: flex;
		align-items: center;
		min-width: 0;
		white-space: nowrap;
	}
	.dmc-head {
		position: relative;
	}
	.dmc-head::after {
		content: '';
		position: absolute;
		left: -12px;
		right: -12px;
		bottom: 0;
		border-top: 1px solid var(--k-line);
	}
	.dmc-open {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		margin-right: 8px;
		border-radius: 6px;
		background: var(--k-subtle);
	}
	.dmc-name {
		font-size: 16px;
		line-height: 1.2;
		font-weight: 600;
	}
	.dmc-mark {
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		margin-right: 8px;
	}
	.dmc-word {
		font-size: 15px;
		line-height: 1.2;
		font-weight: 500;
	}
	.dmc-phone {
		padding: 0 8px;
	}
	.dmc-phone .dmc-head::after {
		left: -8px;
		right: -8px;
	}
	.dmc-phone .dmc-open {
		width: 20px;
		height: 20px;
		margin-right: 6px;
	}
	.dmc-phone .dmc-name {
		font-size: 13px;
	}
	.dmc-phone .dmc-word {
		font-size: 12px;
	}
</style>

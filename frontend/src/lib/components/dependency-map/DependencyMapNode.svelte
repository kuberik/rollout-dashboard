<script lang="ts">
	/**
	 * DEPENDENCY MAP SERVICE CARD (film Grow chapter, film5.js depMap node(); exp/overview-film-deps 2026-11-29).
	 * Role: one service on the dependency map. Two rows split by a hairline, edge to edge:
	 *   row 1  app glyph + the full name (16/600 world; 11/600 on a phone, drawn 1:1)
	 *   row 2  the state mark + the version (mono) ............ one state word (Deployed, Held, ...; phones drop the word)
	 * Why no existing component fits: Card is a region with a 47px header and a body; a map node is one fixed box at every zoom, placed
	 * in world coordinates. Borrows Card's 8px radius and hairline, StatusMark (the product's one state mark) and AppGlyph.
	 * A held card keeps its neutral face and says Held in the held ink; the held wire and its gate chip carry the rest (one fact, once).
	 * The name is never cut: geo.ts sizes the card for it. Nothing animates on first paint.
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import type { NodeState } from '$lib/view-models/promotion-lanes';
	import { toneInk } from '$lib/view-models/state-tone';
	import type { DepsNode, DepsWord } from './model';

	let {
		node,
		p,
		dim = false,
		selected = false,
		compact = false,
		onselect,
		onhover
	}: {
		node: DepsNode;
		p: { x: number; y: number; w: number; h: number };
		dim?: boolean;
		selected?: boolean;
		/** phones: no state word (the mark carries the state), smaller type */
		compact?: boolean;
		onselect?: (id: string) => void;
		onhover?: (id: string | null) => void;
	} = $props();

	const word: DepsWord = $derived(node.word ?? 'Deployed');
	const MARK: Record<DepsWord, NodeState> = { Deployed: 'newest', Deploying: 'deploying', Checking: 'checking', Held: 'held', Failed: 'failed', Waiting: 'none' };
	/** the word's ink from the one state-tone table (newest -> done -> muted; none -> muted) */
	const ink = $derived(toneInk(MARK[word]));
	const places = $derived(node.cells.map((c) => `${c.env}${c.held ? ' held' : ''}`).join(', '));
	const label = $derived(`${node.name}, ${node.version || 'no build'}, ${word}${places ? `; runs in ${places}` : ''}`);
</script>

<button
	type="button"
	class="dmn"
	class:dmn-phone={compact}
	class:dmn-dim={dim}
	class:dmn-sel={selected}
	class:dmn-held={word === 'Held'}
	class:dmn-bad={word === 'Failed'}
	style="left:{p.x}px;top:{p.y}px;width:{p.w}px;height:{p.h}px"
	aria-label={label}
	aria-pressed={selected}
	data-map-node={node.id}
	data-map-word={word}
	onclick={() => onselect?.(node.id)}
	onpointerenter={(e) => e.pointerType === 'mouse' && onhover?.(node.id)}
	onpointerleave={(e) => e.pointerType === 'mouse' && onhover?.(null)}
	onfocus={() => onhover?.(node.id)}
	onblur={() => onhover?.(null)}
>
	<span class="dmn-row dmn-head" aria-hidden="true">
		<span class="dmn-glyph"><AppGlyph name={node.name} size={compact ? 20 : 24} /></span>
		<span class="dmn-name">{node.name}</span>
	</span>
	<span class="dmn-row" aria-hidden="true">
		<span class="dmn-mark"><StatusMark state={MARK[word]} /></span>
		<span class="dmn-ver">{node.version || 'no build'}</span>
		{#if !compact}<span class="dmn-word {ink}">{word}</span>{/if}
	</span>
</button>

<style>
	.dmn {
		position: absolute;
		box-sizing: border-box;
		display: grid;
		grid-template-rows: 1fr 1fr;
		padding: 0 12px;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		color: var(--k-fg);
		text-align: left;
		cursor: pointer;
		transition:
			opacity 160ms ease,
			border-color 160ms ease,
			box-shadow 160ms ease;
	}
	.dmn:hover {
		border-color: var(--k-line-strong);
	}
	.dmn:focus-visible {
		outline: 2px solid var(--k-focus);
		outline-offset: 2px;
	}
	.dmn-sel {
		border-color: var(--k-fg-subtle);
		box-shadow: 0 0 0 1px var(--k-fg-subtle);
	}
	.dmn-dim {
		opacity: 0.38;
	}
	.dmn-row {
		display: flex;
		align-items: center;
		min-width: 0;
		white-space: nowrap;
	}
	/* the hairline between the rows, edge to edge (the film's node) */
	.dmn-head {
		position: relative;
	}
	.dmn-head::after {
		content: '';
		position: absolute;
		left: -12px;
		right: -12px;
		bottom: 0;
		border-top: 1px solid var(--k-line);
	}
	.dmn-glyph,
	.dmn-mark {
		flex: none;
		display: grid;
		place-items: center;
	}
	/* R3-AD1-2: the map draws the world at 0.75-1.6; the glyph (11px letters) and the state mark (the 6px healthy dot) never draw
	   smaller than their own size on screen: under 1:1 they counter-scale by 1/k. The glyph grows to the right into a slot geo.ts
	   reserves (24 / 0.75 = 32, so 8 more than its 24 before the 8px gap); the mark grows about its centre. */
	.dmn-glyph {
		margin-right: 16px;
		transform-origin: left center;
		scale: max(1, calc(1 / var(--map-k, 1)));
	}
	.dmn-mark {
		scale: max(1, calc(1 / var(--map-k, 1)));
	}
	.dmn-mark {
		width: 16px;
		height: 16px;
		margin-right: 8px;
	}
	.dmn-name {
		font-size: 16px;
		line-height: 1.2;
		font-weight: 600;
	}
	.dmn-ver {
		font-family: var(--font-mono);
		font-variant-ligatures: none;
		font-variant-numeric: tabular-nums;
		font-size: 15px;
		line-height: 1.2;
		font-weight: 500;
	}
	.dmn-word {
		margin-left: auto;
		padding-left: 16px;
		font-size: 15px;
		line-height: 1.2;
		font-weight: 500;
	}
	.dmn-phone {
		padding: 0 6px;
	}
	.dmn-phone .dmn-head::after {
		left: -6px;
		right: -6px;
	}
	.dmn-phone .dmn-glyph {
		margin-right: 6px;
	}
	.dmn-phone .dmn-mark {
		margin-right: 6px;
	}
	/* the film's phone node: 11/600 name, 11 mono version (the 11px floor; the phone map is drawn at 1:1) */
	.dmn-phone .dmn-name {
		font-size: 11px;
	}
	.dmn-phone .dmn-ver {
		font-size: 11px;
	}
</style>

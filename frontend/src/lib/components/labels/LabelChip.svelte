<svelte:options runes={true} />

<script lang="ts">
	/**
	 * LABEL CHIP (label-grouping r3, 2026-12-12; R3-DECISIONS s3, R2-UX-10). ROLE: an active label filter drawn outside a QueryBar (Apps, the Home
	 * Rollouts card), so one filter has ONE look everywhere. Reference: QueryBar's `.qb-tok` label token (24px at rest / 28px on a phone, 4px radius,
	 * `--qb-wash` fill, tag icon, muted `key:` then the strong value, a x button). Why no existing component fits: FilterChip is the 28px `.pill` of
	 * a toggle row (no tag icon, other geometry). On a phone the hit target is 44px through the remove button's ::after, not a taller pill.
	 * The key part shrinks with an ellipsis first; the value keeps ~6ch and the x is always visible (R3 s4).
	 */
	import { TagOutline, CloseOutline } from 'flowbite-svelte-icons';
	let { prop, not = false, value, title, unapplied = false, onclear }: {
		/** the label key as written ("team", "app.kubernetes.io/part-of") */
		prop: string;
		not?: boolean;
		/** the values, already joined ("payments, search") */
		value: string;
		title?: string;
		/** R3-UX-3: the key is on no rollout, so nothing is filtered: the value is marked the way the bar marks an unapplied word (wavy underline) */
		unapplied?: boolean;
		onclear: () => void;
	} = $props();
</script>

<span class="lchip" data-label-chip data-unapplied={unapplied || undefined} title={unapplied ? `${prop}: not applied, no rollout has this label` : (title ?? `${prop}${not ? ' is not' : ''}: ${value}`)}>
	<span class="lchip-b"><TagOutline class="lchip-tag" aria-hidden="true" /><span class="lchip-k"><span class="lchip-key">{prop}</span>{#if not}<span class="lchip-op">&nbsp;is not</span>{/if}<span class="lchip-colon">:</span></span><span class="lchip-v">{value}</span>{#if unapplied}<span class="lchip-na">not applied</span>{/if}</span>
	<button type="button" class="lchip-x" aria-label="Remove {prop} filter" onclick={onclear}><CloseOutline class="h-3 w-3" aria-hidden="true" /></button>
</span>

<style>
	.lchip { --w: color-mix(in oklab, var(--k-fg) 7%, var(--k-surface)); display: inline-flex; align-items: center; max-width: 100%; min-width: 0; height: 24px; border-radius: 4px; background: var(--w); white-space: nowrap; font-size: 12px; line-height: 24px; }
	:global(.dark) .lchip { --w: color-mix(in oklab, var(--k-fg) 11%, var(--k-surface)); }
	.lchip-b { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; overflow: hidden; padding: 0 2px 0 8px; }
	.lchip :global(.lchip-tag) { display: inline-block; flex: none; width: 12px; height: 12px; margin: 0 -1px 0 0; align-self: center; color: var(--k-fg-subtle); }
	.lchip-k { display: inline-flex; align-items: baseline; flex: 0 100 auto; min-width: 0; color: var(--k-fg-muted); font-weight: 400; }
	/* R4-UX-3: the key gives way first; the operator word and the colon never truncate */
	.lchip-key { flex: 0 1 auto; min-width: 2ch; overflow: hidden; text-overflow: ellipsis; }
	.lchip-op, .lchip-colon { flex: none; }
	/* R4-DES-3 / UX-2: a clause the one applied rule does not apply: struck value and the words, same as the bar's token */
	.lchip[data-unapplied] .lchip-v { text-decoration: line-through; text-decoration-thickness: 1px; font-weight: 400; color: var(--k-fg-muted); }
	.lchip-na { flex: none; color: var(--k-fg-muted); font-weight: 500; }
	.lchip-op { color: var(--k-fg); font-weight: 500; }
	/* R4-DES-1: as wide as its text, left-aligned; it only shrinks (ellipsis) once the key has given way */
	.lchip-v { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; text-align: left; color: var(--k-fg); font-weight: 500; }
	.lchip-x { position: relative; display: inline-grid; place-items: center; flex: none; width: 20px; height: 20px; margin-right: 2px; border-radius: 3px; color: var(--k-fg-subtle); cursor: pointer; }
	.lchip-x:hover { color: var(--k-fg); background: color-mix(in oklab, var(--k-fg) 8%, transparent); }
	.lchip-x:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 1px; }
	@media (max-width: 639.98px) {
		.lchip { height: 28px; font-size: 13px; line-height: 28px; }
		.lchip-x { width: 24px; height: 24px; }
		.lchip-x::after { content: ''; position: absolute; inset: -10px -6px; }
	}
</style>

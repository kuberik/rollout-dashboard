<script lang="ts">
	import SkeletonBar from '$lib/components/skeleton/SkeletonBar.svelte';
	/**
	 * r34 v2 r2 AD — THE HOLDING CARD OF AN APP ("Holding", rail of /apps/<name>): this app's OWN gates, approvals included,
	 * each once: its places, the builds it holds, who or what releases it. ROLE: answers "what is holding this app's builds and
	 * who clears it". WHY NOT HoldingCard: that card lists one cause per FLEET and by rule excludes approvals (an approval is a
	 * row with an Approve action on the list pages); an app's page is the one place a person asks about THIS app's approval gate,
	 * and HoldingCard's rows cannot carry held builds or the releaser. PROPORTIONS borrowed from HoldingCard (mark · linked title ·
	 * t-meta lines, py-3 rows on divide-line-subtle, 47px header with the rollup) and the Gates tab ("1 of 5 gates holding").
	 * The health hold (a failing check holds the newer builds behind a failed place) is the last row, so the header's
	 * "held by health checks in eu-west" and this card agree. Lineage: HoldingCard (r34), forked for the detail page.
	 */
	import { LockOutline, ArrowUpRightFromSquareOutline, ChevronDownOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import HeldGlyph from '$lib/components/HeldGlyph.svelte';
	import { plural } from '../rollout-view';
	import type { HoldRow } from './app-model';
	import GateLabel from '$lib/components/GateLabel.svelte';
	import ApproveButton from '../ApproveButton.svelte';

	let { rows, film = false, approveOf = null }: { rows: HoldRow[]; /** ?opt=film: ONE line per hold (FILM-BAR §2): mark · Held by <cause> · where, as a count · chevron */ film?: boolean; /** ?opt=film AD r3 B1: the Approve an approval hold carries on its line (the ledger row has no button) */ approveOf?: ((r: HoldRow) => { target: unknown; href: string } | null) | null } = $props();
	/* AA7: the card lists what HOLDS (a passing gate is the Gates tab's row, not this card's), so "N holding" is its row count; the held builds are counted ("holds 2 builds"), never listed: the Builds card lists them (AP13) */
	const holding = $derived(rows.filter((r) => r.holding));
	let shown = $state(new Set<string>());
	const flip = (k: string) => { const n = new Set(shown); if (n.has(k)) n.delete(k); else n.add(k); shown = n; };
	const DOCS = 'https://kuberik.com/docs/gates/approvals/';
	/**
	 * ?opt=film AD r4: a hold's cause is never truncated (FILM-BAR / lane rule "never truncate"). When the line cannot hold the cause on one
	 * line beside its side text ("1 place · 1 build"), the side text drops first (it repeats what the chevron lists); only a cause longer than
	 * the whole line then wraps. Measured on every resize, before paint (ResizeObserver), so nothing moves after first paint.
	 */
	function sideDrops(line: HTMLElement) {
		const fit = () => {
			const cause = line.querySelector<HTMLElement>('[data-hold-cause]');
			const meta = line.querySelector<HTMLElement>('[data-hold-meta]');
			if (!cause || !meta) return;
			meta.style.display = '';
			const gap = parseFloat(getComputedStyle(line).columnGap) || 0;
			const ws = cause.style.whiteSpace; cause.style.whiteSpace = 'nowrap';
			const act = line.querySelector<HTMLElement>('[data-hold-approve]');
			const need = cause.scrollWidth + gap + meta.offsetWidth + (act ? gap + act.offsetWidth : 0);
			cause.style.whiteSpace = ws;
			if (need > line.clientWidth) meta.style.display = 'none';
		};
		const ro = new ResizeObserver(fit); ro.observe(line); fit();
		return { destroy: () => ro.disconnect() };
	}
</script>

<!-- overview-film (builds lane, round 2): the rail card earns its place. Nothing held = no card (an empty "Nothing held" card said nothing the page does not) -->
{#if holding.length}
<Card icon={LockOutline} title="Holding" padded={false}>
	<!-- ?opt=film r5 (Luka 2026-12-04): "1 holding" only repeats the one line under it; the count shows from 2 -->
	{#snippet rollup()}{#if !(film && holding.length === 1)}<span class="t-ui-sm tabular-nums text-fg-subtle" data-holding-count>{holding.length} holding</span>{/if}{/snippet}
	{#if holding.length}
		<ul class="divide-y divide-line-subtle">
			{#each holding as r (r.key)}
				{@const isOpen = shown.has(r.key)}
				<li class="tap-zone px-4 hover:bg-hover {film ? 'py-0' : 'py-3'}" data-truth-kind="hold" data-truth-gate={r.name} data-truth-holding={r.holding} data-truth-places={r.places.join(',')} data-truth-held={r.held.join(',')}>
					<!-- owner §5: ONE entry = cause · where · what it holds (2 lines); the sentence and the way to approve are behind the chevron -->
					<div class="flex gap-3 {film ? 'min-h-12 items-center py-0.5' : 'items-start'}" data-hold-row={film ? '' : undefined}>
						<span class="flex h-5 w-4 shrink-0 items-center justify-center">
							{#if r.kind === 'approval'}<!-- ?opt=film AD r4 B2: the ledger's approval drawing exactly (neutral wash; amber + ring when the viewer can approve) --><StatusMark state="approval" yours={film && !!approveOf?.(r)} tone={film && !approveOf?.(r) ? 'neutral' : undefined} />{:else if r.kind === 'health'}<StatusMark state="failed" recovered={r.recovered} />{:else if r.kind === 'paused'}<StatusMark state="paused" />{:else}<HeldGlyph size={16} class="text-fg-muted" title="Held" />{/if}
						</span>
						{#if film}
							<div class="flex min-w-0 flex-1 items-center gap-3" data-hold-line use:sideDrops>
								<a href={r.href} class="tap-link t-ui min-w-0 break-words text-fg hover:underline" data-hold-cause>{#if r.label}Held by <GateLabel label={r.label} />{:else if r.kind === 'rule'}Held by {r.name}{:else}{r.name}{/if}</a>
								{#if r.pending}<span class="ml-auto shrink-0" data-held-pending aria-hidden="true"><SkeletonBar width="w-14" height="h-3.5" /></span>{:else}<span class="t-meta shrink-0 whitespace-nowrap tabular-nums text-fg-subtle" data-hold-meta>{plural(r.places.length, 'place')}{#if r.held.length}{' · '}{plural(r.held.length, 'build')}{/if}</span>{/if}
								{#if approveOf?.(r)}{@const a = approveOf(r)!}<span class="ml-auto shrink-0" data-hold-approve><ApproveButton target={a.target as never} fallbackHref={a.href} icon class="btn btn-secondary btn-xs gap-2 max-sm:min-h-11" /></span>{/if}
							</div>
						{:else}
						<div class="min-w-0 flex-1">
							<a href={r.href} class="tap-link t-ui break-words text-fg hover:underline">{#if r.label}Held by <GateLabel label={r.label} />{:else}{r.name}{/if}</a>
							<!-- apps-9 AQ9: places are a dot strip (one dot per place, state-tinted: P8 anchor), the builds it holds the figure at the right; names wait behind the chevron -->
							<p class="t-meta flex items-center gap-2 text-fg-subtle">
								<span class="h-1.5 w-1.5 shrink-0 rounded-full {r.kind === 'approval' || r.kind === 'paused' ? 'bg-held-solid' : r.kind === 'health' ? (r.recovered ? 'st-recovered' : 'bg-danger-solid') : 'bg-fg-subtle'}" aria-hidden="true"></span>
								<span class="whitespace-nowrap">{plural(r.places.length, 'place')}</span>
								{#if r.pending}<span class="ml-auto shrink-0" data-held-pending aria-hidden="true"><SkeletonBar width="w-14" height="h-3.5" /></span>{:else if r.held.length}<span class="ml-auto shrink-0 whitespace-nowrap tabular-nums text-fg-muted">{plural(r.held.length, 'build')}</span>{/if}
							</p>
						</div>
						{/if}
						<button type="button" class="relative z-[1] flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-subtle hover:bg-hover hover:text-fg max-sm:h-11" aria-expanded={isOpen} aria-label="{isOpen ? 'Hide' : 'Show'} details of {r.name}" onclick={() => flip(r.key)}><ChevronDownOutline class="h-4 w-4 transition-transform {isOpen ? 'rotate-180' : ''}" aria-hidden="true" /></button>
					</div>
					{#if isOpen}
						<div class="pl-7 {film ? 'pb-3' : 'mt-1'}">
							<p class="t-meta text-fg-subtle">{r.places.join(', ')}</p>
							<p class="t-meta mt-1 text-fg-subtle">{r.sentence}</p>
							{#if r.kind === 'approval'}<a href={DOCS} target="_blank" rel="noreferrer" class="btn btn-xs btn-secondary relative z-[1] mt-2 max-sm:min-h-11">How to approve<ArrowUpRightFromSquareOutline /></a>{/if}
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</Card>
{/if}

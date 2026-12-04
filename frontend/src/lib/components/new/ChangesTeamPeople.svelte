<svelte:options runes={true} />

<script lang="ts">
	/**
	 * CHANGES · Team as a people strip + the team list (/changes ?opt=team-people).
	 * ROLE: "what is the team shipping, and is anybody stuck?" One SectionHeader (reference: the Changes dot-title-count header with its rollup),
	 * one slim strip (avatar 20 · name · moving count · failing mark per person) that filters the list under it, and that list in the SAME grammar as
	 * Your changes (ChangesPlumbBefore: Card + 47px header + rollup, rows mark / glyph / title over "app #ref · person", state word over age; In flight
	 * grouped by environment, Landed beside it from ~1080px).
	 * WHY NEW: no reference region lists people. The strip is a filter, not cards: it borrows the FilterChip's proportions (6px radius, 1px line,
	 * 32px target) and a raised surface + ring for the selected state. Everything it prints comes from changes-people.ts (unit-tested) over the same
	 * teamP the Team rollup counts.
	 * Bounded: STOP_CAP rows per stop, LANDED_CAP landed, STRIP_CAP people; the rest fold as "N more at <stop>" / "N more".
	 */
	import { RocketOutline, CheckOutline, UsersGroupOutline } from 'flowbite-svelte-icons';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import SectionHeader from '$lib/components/SectionHeader.svelte';
	import Card from '$lib/components/Card.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { toneInk } from '$lib/view-models/state-tone';
	import { changesPage } from './changes-page';
	import { teamPeople, teamView, stripSplit, toggleLogin } from './changes-people';
	import type { PageProps } from './pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(changesPage(hs));
	const people = $derived(teamPeople(hs));
	const sel = $derived.by(() => { const v = page.url.searchParams.get('person'); return v && people.some((p) => p.login === v) ? v : null; });
	let open = $state<string[]>([]);
	let stripOpen = $state(false);
	const strip = $derived(stripSplit(people, sel));
	const stripShown = $derived(stripOpen ? people : strip.shown);
	const V = $derived(teamView(hs, sel, { open }));
	const selName = $derived(people.find((p) => p.login === sel)?.name ?? null);

	function pick(login: string) {
		const u = new URL(page.url);
		const next = toggleLogin(sel, login);
		if (next) u.searchParams.set('person', next); else u.searchParams.delete('person');
		void goto(u.pathname + u.search + u.hash, { replaceState: true, noScroll: true, keepFocus: true });
	}
	const unfold = (k: string) => { if (!open.includes(k)) open = [...open, k]; };

	const mark = (state: string, col: string, recovered: boolean): { state: 'failed' | 'held' | 'deploying' | 'checking' | 'approval' | 'none' | 'newest'; tone?: 'held' | 'neutral'; recovered?: boolean } =>
		col === 'merged' && state !== 'failed' ? { state: 'none' } : state === 'healthy' ? { state: 'newest' } : state === 'failed' ? { state: 'failed', recovered } : state === 'approval-yours' ? { state: 'approval', tone: 'held' } : state === 'approval' ? { state: 'approval', tone: 'neutral' } : { state: (['held', 'deploying', 'checking'].includes(state) ? state : 'checking') as 'checking' };
	const ink = (state: string, recovered: boolean, rest: boolean) => (rest || recovered || state === 'healthy' ? 'text-fg-muted' : toneInk(state));
</script>

<section id="team" data-section="team" data-team-opt="ChangesTeamPeople" data-state={hs}>
	<SectionHeader title="Team" icon={UsersGroupOutline} rollup={P.teamRollup} />
	{#if people.length}
		<div class="flex min-w-0 flex-col gap-3">
			<div class="tp-strip" role="group" aria-label="Filter the team's changes by person" data-people-strip>
				{#each stripShown as p (p.login)}
					<button type="button" class="tp-p tap-zone" class:sel={sel === p.login} aria-pressed={sel === p.login} data-person={p.login} onclick={() => pick(p.login)}>
						<Avatar name={p.name} src={p.src} size={20} />
						<span class="tp-name">{p.name}</span>
						{#if p.moving}<span class="tp-n t-ui-sm tabular-nums text-fg-subtle" title="{p.moving} moving">{p.moving}</span>{/if}
						{#if p.failing}<span class="tp-fail" title="{p.failing} failing"><StatusMark state="failed" /></span>{/if}
					</button>
				{/each}
				{#if !stripOpen && strip.more.length}
					<button type="button" class="btn btn-secondary tp-more" data-people-more onclick={() => (stripOpen = true)}>{strip.more.length} more</button>
				{/if}
			</div>

			<div class="tp-all" data-team-list>
				<div class="tp" data-layout="aside-fluid" data-layout-reason="Landed is a different list from In flight: what finished, beside what moves">
					<div class="tp-main" data-group="In flight">
						<Card icon={RocketOutline} title={selName ? `${selName}'s changes in flight` : 'In flight'} padded={false}>
							{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{V.moving} moving</span>{/snippet}
							{#if !V.stops.length}
								<p class="t-meta px-4 py-4 text-fg-subtle">Nothing in flight.</p>
							{/if}
							<ol class="tp-route">
								{#each V.stops as s (s.col)}
									<li class="tp-stop" data-stop={s.col}>
										<div class="tp-head"><span class="t-chip text-fg-muted">{s.col === 'merged' ? 'Released' : s.col}</span><span class="t-meta tabular-nums text-fg-subtle">{s.rows.length}</span></div>
										{#each s.shown as r (r.key)}
											<div class="tp-row tap-zone" data-state={r.state} data-key={r.key}>
												<span class="tp-mark"><StatusMark {...mark(r.state, r.col, r.recovered)} /></span>
												<span class="tp-glyph"><AppGlyph name={r.repo} size={20} /></span>
												<a href={r.href} class="tp-title tap-link t-ui text-fg">{r.title}</a>
												<span class="tp-word t-ui-sm {ink(r.state, r.recovered, r.rest)}">{r.word}</span>
												<span class="tp-sub t-meta text-fg-subtle"><span class="text-fg-muted">{r.repo}</span> <span class="t-code-sm">{r.ref}</span> <span class="tp-who"><Avatar name={r.name} src={r.src} size={16} /><span>{r.name}</span></span></span>
												<span class="tp-age t-meta tabular-nums text-fg-subtle">{r.age}</span>
											</div>
										{/each}
										{#if s.more}
											<div class="tp-foldrow"><button type="button" class="btn btn-secondary" data-stop-more={s.col} onclick={() => unfold(s.col)}>{s.more} more at {s.col === 'merged' ? 'released' : s.col}</button></div>
										{/if}
									</li>
								{/each}
							</ol>
						</Card>
					</div>
					<section class="tp-side" data-group="Landed">
						<Card icon={CheckOutline} title="Landed" padded={false}>
							{#snippet rollup()}<span class="t-card-rollup tabular-nums text-fg-subtle">{V.landed.length} {V.landed.length === 1 ? 'change' : 'changes'}</span>{/snippet}
							{#if V.landed.length}
								<ul class="tp-landed">
									{#each V.landedShown as l (l.key)}
										<li class="tp-l tap-zone">
											<AppGlyph name={l.repo} size={20} />
											<a href={l.href} class="tap-link t-ui text-fg">{l.title}</a>
											<span class="tp-l-sub t-meta text-fg-subtle"><span class="text-fg-muted">{l.repo}</span> <span class="t-code-sm">{l.ref}</span> <span class="tp-who"><Avatar name={l.name} src={l.src} size={16} /><span>{l.name}</span></span></span>
											<span class="tp-l-age t-meta tabular-nums text-fg-subtle">{l.age}</span>
										</li>
									{/each}
								</ul>
								{#if V.landedMore}<div class="tp-foldrow"><button type="button" class="btn btn-secondary" data-landed-more onclick={() => unfold('landed')}>{V.landedMore} more</button></div>{/if}
							{:else}
								<p class="t-meta px-4 py-4 text-fg-subtle">Nothing has landed yet.</p>
							{/if}
						</Card>
					</section>
				</div>
			</div>
		</div>
	{/if}
</section>

<style>
	section { scroll-margin-top: 16px; }
	.tp-strip { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-width: 0; }
	.tp-p { display: inline-flex; align-items: center; gap: 8px; min-height: 32px; max-width: 100%; padding: 0 12px 0 6px; border: 1px solid var(--k-line); border-radius: 6px; background: var(--k-surface); color: var(--k-fg); cursor: pointer; }
	.tp-p:hover { background: var(--k-hover); }
	.tp-p.sel { background: var(--k-raised); border-color: var(--k-line-strong); box-shadow: 0 0 0 1px var(--k-line-strong), 0 1px 2px oklch(0 0 0 / 0.08); }
	.tp-p:focus-visible, .tp-more:focus-visible, .tp-foldrow :global(.btn:focus-visible) { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.tp-name { font-size: 13px; line-height: 16px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
	.tp-fail { display: inline-flex; }
	.tp-all { container: tpall / inline-size; min-width: 0; }
	.tp { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; align-items: start; }
	@container tpall (min-width: 1080px) { .tp { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } .tp-side { position: sticky; top: 16px; } }
	.tp-main { container-type: inline-size; min-width: 0; }
	.tp-route { list-style: none; margin: 0; padding: 4px 0 8px; }
	.tp-stop + .tp-stop { margin-top: 4px; }
	.tp-head { display: flex; align-items: baseline; gap: 8px; min-height: 32px; padding: 12px 16px 4px; }
	.tp-row { display: grid; grid-template-columns: 16px 20px minmax(0, 1fr) auto; column-gap: 12px; row-gap: 2px; align-items: center; padding: 8px 16px; min-height: 56px; position: relative; }
	.tp-row:hover { background: var(--k-hover); }
	.tp-row > .tp-mark, .tp-glyph { grid-row: 1 / span 2; display: inline-flex; }
	.tp-title { grid-column: 3; grid-row: 1; min-width: 0; overflow-wrap: anywhere; }
	.tp-sub { grid-column: 3; grid-row: 2; line-height: 16px; min-width: 0; overflow-wrap: anywhere; }
	.tp-who { display: inline-flex; align-items: center; gap: 4px; vertical-align: middle; }
	.tp-word { grid-column: 4; grid-row: 1; justify-self: end; white-space: nowrap; }
	.tp-age { grid-column: 4; grid-row: 2; justify-self: end; line-height: 16px; }
	.tp-foldrow { padding: 4px 16px 8px; }
	.tp-landed { list-style: none; margin: 0; padding: 4px 0; }
	.tp-l { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; grid-template-rows: auto auto; column-gap: 12px; row-gap: 2px; align-items: center; padding: 8px 16px; min-height: 56px; }
	.tp-l:hover { background: var(--k-hover); }
	.tp-l > :global(.app-glyph) { grid-row: 1 / span 2; }
	.tp-l > a { grid-column: 2; grid-row: 1; min-width: 0; overflow-wrap: anywhere; }
	.tp-l-sub { grid-column: 2; grid-row: 2; overflow-wrap: anywhere; }
	.tp-l-age { grid-column: 3; grid-row: 1 / span 2; text-align: right; }
	@container (max-width: 560px) {
		.tp-head { padding-left: 12px; padding-right: 12px; }
		.tp-row { grid-template-columns: 16px minmax(0, 1fr) auto; padding: 10px 12px; row-gap: 4px; }
		.tp-glyph { display: none !important; }
		.tp-row > .tp-mark { grid-row: 1; align-self: start; padding-top: 2px; }
		.tp-title, .tp-sub { grid-column: 2; }
		.tp-word { grid-column: 3; align-self: start; }
		.tp-age { grid-column: 3; grid-row: 2; }
		.tp-foldrow { padding-left: 12px; }
	}
</style>

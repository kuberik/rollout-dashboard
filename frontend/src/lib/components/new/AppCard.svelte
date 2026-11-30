<script lang="ts" module>
	import type { Lane, LaneNode, NodeState } from '$lib/view-models/promotion-lanes';
	import type { MarkSiteState } from '$lib/view-models/wave-mark';
	import { severityRank } from '$lib/view-models/severity';
	import { stateKeyOf, STATE_WORD, appKeyOf } from '$lib/view-models/app-state-word';
	import { TIERS_WITH_OTHER } from '$lib/view-models/sites-waves';
	import { splitEnvName } from '$lib/env-badge';

	/** one environment of the card's strip: its name and its sites' marks, in topology order (wave, leader, name), never by state */
	export type CardEnv = { key: string; label: string; sites: { key: string; name: string; state: MarkSiteState; recovered: boolean }[] };
	/** the card's ONE state word and its source state (the most urgent place of the app) */
	export type CardWord = { word: string; state: NodeState | 'approval'; recovered: boolean };

	const SITE: Record<NodeState, MarkSiteState> = { failed: 'failed', stuck: 'stuck', deploying: 'deploying', checking: 'checking', paused: 'held', held: 'held', behind: 'done', newest: 'done', none: 'notaffected' };
	const isAsk = (n: LaneNode) => n.state === 'held' && n.card.heldCause === 'person';
	const siteName = (n: LaneNode) => (n.card.site && n.card.site !== 'default' ? n.card.site : n.tier === 'prod' ? (splitEnvName(n.env).place ?? n.env) : n.env);

	/** the strip: every tier the lane has, in promotion order; a tier is one name followed by one small mark per site */
	export function cardEnvs(lane: Lane, recovered: (n: LaneNode) => boolean, hrefOf: (n: LaneNode) => string): CardEnv[] {
		return ([...TIERS_WITH_OTHER] as (keyof Lane['byTier'])[])
			.filter((t) => lane.byTier[t]?.length)
			.map((t) => {
				const ns = lane.byTier[t]!;
				return {
					key: t,
					label: t === 'prod' ? 'prod' : ns.length === 1 ? ns[0].env : t,
					sites: [...ns]
						.sort((a, b) => (a.card.wave ?? 1) - (b.card.wave ?? 1) || Number(b.card.role === 'Leader') - Number(a.card.role === 'Leader') || siteName(a).localeCompare(siteName(b)))
						.map((n) => ({ key: hrefOf(n), name: siteName(n), state: isAsk(n) ? 'approval' : SITE[n.state], recovered: n.state === 'failed' && recovered(n) }))
				};
			});
	}

	const WORD = (s: NodeState): string => { const k = stateKeyOf(s); return k === 'rest' ? (s === 'none' ? 'Not deployed' : 'Deployed') : STATE_WORD[k]; };
	/** the card's word: the most urgent place's state, in the strip's own words ("Waiting" for an approval, "Failed" once a failure's checks recovered).
	 *  Held is never "Deployed": a held place outranks every healthy one. */
	export function cardWord(lane: Lane, recovered: (n: LaneNode) => boolean, rolledBack: (n: LaneNode) => boolean = () => false): CardWord {
		const all = [...lane.stages, ...lane.prod];
		const rb = (n: LaneNode) => rolledBack(n);
		const wk = appKeyOf(all.map((n) => ({ state: n.state, rolledBack: rb(n) })));
		/* a settled app the controller rolled back inside the last day reads "Rolled back" (amber), never "Deployed" */
		if (wk === 'rolledBack') return { word: STATE_WORD.rolledBack, state: 'held', recovered: false };
		const worst = all.filter((n) => stateKeyOf(n.state, false, rb(n)) === wk).reduce<LaneNode | null>((b, n) => (!b || severityRank(n.state) < severityRank(b.state) ? n : b), null);
		if (!worst) return { word: 'Not deployed', state: 'none', recovered: false };
		if (isAsk(worst)) return { word: 'Waiting', state: 'approval', recovered: false };
		const rec = worst.state === 'failed' && recovered(worst);
		if (worst.state === 'none' && worst.noReleases) return { word: 'No releases', state: 'none', recovered: false };
		return { word: worst.state === 'failed' && rec ? 'Failed' : WORD(worst.state), state: worst.state, recovered: rec };
	}
</script>

<script lang="ts">
	/**
	 * APP CARD — one app on the Apps index (ship lane "apps", 2026-11-30; the film's service card, film5.js depMap node()).
	 * Role: answers "is this app fine, and where does it run" for one app so a grid of apps reads at a glance. Two rows split by a hairline:
	 *   row 1  AppGlyph (the colour badge) + the full name
	 *   row 2  the env strip: each environment's name and one small mark per site (the app page strip's SiteMark) ...... ONE state word
	 * Everything else (failure, holds, builds, commits, people, actions) lives behind the card's link, on the app page.
	 * Why no existing component fits: DependencyMapNode is this anatomy but a button placed in map world coordinates with a version in
	 * row 2; Facia is the attention tile with its banner, actions and footer that this page retired. Borrows DependencyMapNode's
	 * proportions (8px radius, hairline edge to edge, 16/600 name) and SiteMark, the strip's one site mark. Nothing animates on first paint.
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import SiteMark from '$lib/components/SiteMark.svelte';
	import { toneInk } from '$lib/view-models/state-tone';

	let { app, href, envs, word }: { app: string; href: string; envs: CardEnv[]; word: CardWord } = $props();
	const ink = $derived(word.state === 'failed' && word.recovered ? toneInk('recovered') : word.state === 'behind' || word.state === 'newest' || word.state === 'none' ? 'text-fg-muted' : toneInk(word.state));
	const envWords = (e: CardEnv) => (e.sites.length > 1 ? e.label + ' ' + e.sites.length + ' sites' : e.label);
	const label = $derived(app + ': ' + word.word + '. ' + envs.map(envWords).join(', '));
</script>

<li class="apc-li">
	<a class="apc" {href} aria-label={label} data-app-card={app} data-app-word={word.word}>
		<span class="apc-row apc-head">
			<AppGlyph name={app} size={24} />
			<span class="apc-name">{app}</span>
		</span>
		<span class="apc-row apc-foot">
			<span class="apc-strip" aria-hidden="true">
				{#each envs as e, i (e.key)}
					<span class="apc-env" class:apc-env-many={e.sites.length > 3} title={e.sites.length > 1 ? e.sites.map((s) => s.name).join(', ') : undefined}>
						{#if i}<span class="apc-wire"></span>{/if}
						<span class="apc-env-name">{e.label}</span>
						<span class="apc-marks">{#each e.sites as s (s.key)}<SiteMark state={s.state} recovered={s.recovered} />{/each}</span>
					</span>
				{/each}
			</span>
			<span class="apc-word {ink}" data-app-card-word>{word.word}</span>
		</span>
	</a>
</li>

<style>
	.apc-li { list-style: none; min-width: 0; display: flex; }
	.apc {
		flex: 1 1 auto;
		min-width: 0;
		display: grid;
		grid-template-rows: 44px auto;
		align-content: start;
		padding: 0 16px;
		border: 1px solid var(--k-line);
		border-radius: 8px;
		background: var(--k-surface);
		color: var(--k-fg);
		text-decoration: none;
		transition: border-color 160ms ease;
	}
	.apc:hover { border-color: var(--k-line-strong); }
	.apc:focus-visible { outline: 2px solid var(--k-focus); outline-offset: 2px; }
	.apc-row { display: flex; align-items: center; min-width: 0; gap: 12px; }
	/* the hairline between the rows, edge to edge (the film's node) */
	.apc-head { position: relative; }
	.apc-head::after { content: ''; position: absolute; left: -16px; right: -16px; bottom: 0; border-top: 1px solid var(--k-line); }
	.apc-name { min-width: 0; font-size: 16px; line-height: 1.25; font-weight: 600; overflow-wrap: anywhere; }
	/* the strip's first line and the word sit on one line at the same y on every card (a wrap adds height BELOW it) */
	.apc-foot { justify-content: space-between; align-items: flex-start; gap: 16px; padding: 14px 0; }
	/* never clipped: a long strip (four environments, a nine-region prod) wraps between environments and the card grows */
	.apc-strip { display: flex; align-items: flex-start; min-width: 0; flex-wrap: wrap; row-gap: 8px; }
	/* an environment wraps INSIDE its marks first (a twelve-region prod runs on under itself), so no environment is left alone on a line */
	.apc-env { display: inline-flex; align-items: flex-start; gap: 4px; flex: 0 1 auto; min-width: 0; }
	/* a many-site environment takes the line's remaining room (flex-basis 72px: a flex line breaks on the basis, so it stays beside its
	   neighbours and its marks wrap under themselves instead of the whole environment dropping to a line of its own) */
	.apc-env-many { flex: 1 1 72px; }
	.apc-env-name { flex: none; font-size: 13px; line-height: 16px; font-weight: 500; color: var(--k-fg-muted); }
	.apc-marks { display: inline-flex; align-items: center; flex-wrap: wrap; min-width: 0; row-gap: 4px; }
	/* the site marks on a 14px pitch: 4px between two dots, separate sites rather than a bead chain */
	.apc-marks > :global(span) { width: 14px; height: 16px; }
	/* the film strip's wire between two environments; it leads its environment, so a wrapped line starts on a wire (a continuation), never ends on one */
	.apc-wire { flex: none; width: 12px; height: 1px; margin: 8px 2px 0 6px; background: var(--k-line-strong); }
	.apc-word { flex: none; font-size: 13px; line-height: 16px; font-weight: 500; }
</style>

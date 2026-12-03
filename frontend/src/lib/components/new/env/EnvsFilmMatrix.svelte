<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ENVIRONMENTS, THE MATRIX (?opt=film, exp/envs-film). Role: answer "where along Dev → Test → Staging → Prod (and its waves) does anything
	 * need a look, and why?" as ONE card holding ONE grid: a row per app that needs a look, a column per environment/wave, a cell = the
	 * app's mark and ONE word there (healthy = a quiet mark), and a last column saying why (the hold's cause, the failing check).
	 * Why no existing component fits: the default page draws a column of EnvAppRows per column (uneven heights, wrapped waves); no region
	 * crosses apps with environments on shared tracks. Borrows: Card (47px header, rollup), the landing film's Progress frame (env tag on a
	 * hairline, "Wave N" labels, mark + name + one coloured state line), EnvAppRow's mark and ink, the rollout ledger's 44px rows.
	 * Every row is one height and every column one x down the card: the head and the rows share one `--cols` template.
	 * Under 1000px of CARD width (a phone, a narrow window) the grid cannot hold 8 tracks: a stage list (one row per column: label · what
	 * needs a look · healthy) and then one block per app, each place on its own line, marks at one x.
	 * Truth: matrixOf(environmentsPipeline(hs)) (film-model.ts, unit-tested); words from app-state-word via AppLine.word, never "Deployed" for a hold.
	 */
	import { ChevronDoubleRightOutline, PauseOutline, UndoOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import Chip from '$lib/components/Chip.svelte';
	import StatusMark from '$lib/components/StatusMark.svelte';
	import { href as hrefOf } from '$lib/paths';
	import { envTheme } from '../rollout-view';
	import HoldKindMark from '../HoldKindMark.svelte';
	import { environmentsPipeline, MARK_OF, type AppLine } from './pipeline';
	import { matrixOf, foldRows, colLabel, type MCell, type MRow } from './film-model';
	import type { PageProps } from '../pages';

	let { state: hs }: PageProps = $props();
	const P = $derived(environmentsPipeline(hs));
	const M = $derived(matrixOf(P));
	const N = $derived(M.cols.length);
	const S = $derived(foldRows(M.rows));
	let open = $state(false);
	const cols = $derived(`minmax(0,2fr) repeat(${N}, minmax(0,1fr)) minmax(0,3fr)`);
	const INK = { danger: 'text-danger', held: 'text-held' } as const;
	const LOOK_INK: Record<AppLine['look'], string> = { failing: 'text-danger', held: 'text-held', moving: 'text-fg-muted', healthy: 'text-fg-subtle' };
	const ink = (l: AppLine) => (l.key === 'rolledBack' ? 'text-warning' : l.look === 'failing' && l.recovered ? 'text-fg-muted' : LOOK_INK[l.look]);
	const adverse = (c: { counts: { text: string; ink: 'danger' | 'held' | null }[] }) => c.counts.filter((x) => !/ healthy$/.test(x.text));
	/** the phone block's lines: the row's needing cells, with the why on the first cell of the row's worst look */
	const places = (r: MRow) => {
		const whyAt = r.cells.findIndex((c) => c?.need && c.line.look === r.worst.look);
		return r.cells.flatMap((c, i) => (c?.need ? [{ c: c as NonNullable<MCell>, col: M.cols[i], why: i === whyAt ? r.why : null }] : []));
	};
</script>

{#snippet mark(l: AppLine)}
	{#if l.key === 'paused'}<span class="own own-paused" role="img" aria-label={l.word}><PauseOutline class="h-3 w-3" aria-hidden="true" /></span>
	{:else if l.key === 'rolledBack'}<span class="own own-rb" role="img" aria-label={l.word}><UndoOutline class="h-2.5 w-2.5" aria-hidden="true" /></span>
	{:else}<StatusMark state={MARK_OF[l.key]} recovered={l.recovered} label={l.word} />{/if}
{/snippet}

{#snippet whyText(w: NonNullable<MRow['why']>)}
	<span class="mx-why t-ui-sm text-fg-muted" title={w.title} data-why={w.kind}>{#if w.holdKind}<HoldKindMark kind={w.holdKind} />{/if}{w.text}</span>
{/snippet}

<div class="w-full px-4 py-6 sm:px-6" data-environments-page data-held-amber data-opt="EnvironmentsFilm">
	<h1 class="sr-only">Environments</h1>
	{#if P.empty}
		<p class="t-ui text-fg">No environments yet</p>
	{:else}
		<Card icon={ChevronDoubleRightOutline} title="Needs a look" padded={false}>
			{#snippet rollup()}
				{#if P.rollup.length}
					<span class="t-meta tabular-nums" data-film-rollup>
						{#each P.rollup as part, j (part.text)}{#if j}<span class="text-fg-subtle">{' · '}</span>{/if}<span class={part.ink ? INK[part.ink] : ''}>{part.text}</span>{/each}
					</span>
				{/if}
			{/snippet}
			<div class="mx" style="--cols:{cols}" data-matrix>
				<!-- WIDE: the stage line, the wave labels and the healthy counts share the rows' tracks -->
				<div class="mx-wide">
					<!-- the film's stage line: ONE hairline through every stage tag; each tag sits centred over its first column (Prod over Wave 1), on the axis its marks share -->
					<div class="mx-grid mx-h1">
						<span class="mx-line" style="grid-column: 2 / {M.cols.length + 2}" aria-hidden="true"></span>
						{#each M.cols as c, i (c.key)}
							{#if c.first}
								<a href={hrefOf(`/envs/${c.tier}`)} aria-label="Open {c.tier}" class="mx-chip" style="grid-column: {i + 2}"><Chip role="env" theme={envTheme(c.tier)} label={c.tier} wide /></a>
							{/if}
						{/each}
					</div>
					{#if M.waves}
						<div class="mx-grid mx-h2">
							{#each M.cols as c, i (c.key)}<span class="t-ui-sm text-fg-muted" style="grid-column: {i + 2}">{c.wave ? `Wave ${c.wave}` : ''}</span>{/each}
						</div>
					{/if}
					<div class="mx-grid mx-h3">
						{#each M.cols as c, i (c.key)}
							<span class="t-meta tabular-nums text-fg-muted mx-count" style="grid-column: {i + 2}" data-col-healthy={c.key}>
								{#if c.healthy}<span>{c.healthy} healthy</span>{:else}<span aria-label="Nothing runs here">—</span>{/if}
							</span>
						{/each}
					</div>
					{#if M.rows.length}
						<ul class="mx-rows" data-matrix-rows>
							{#each (open ? M.rows : S.shown) as r (r.app)}
								<li class="mx-grid mx-row" data-matrix-row={r.app} data-look={r.worst.look}>
									<a class="mx-name t-ui" href={hrefOf(r.href)} title={r.app}><span class="mx-app">{r.app}</span>{#if r.version}<span class="mx-ver t-code-sm text-fg-subtle">{r.version}</span>{/if}</a>
									{#each r.cells as c, i (M.cols[i].key)}
										<div class="mx-cell" style="grid-column: {i + 2}" data-cell={M.cols[i].key}>
											{#if c}
												<a class="mx-link" href={hrefOf(c.line.href)} title="{colLabel(M.cols[i])}: {c.need ? c.line.word : 'Deployed'}" aria-label="{colLabel(M.cols[i])}: {c.need ? c.line.word : 'Deployed'}">{@render mark(c.line)}</a>
											{/if}
										</div>
									{/each}
									<div class="mx-state" style="grid-column: {N + 2}">
										<span class="t-ui-sm {ink(r.worst)}" data-word>{r.worst.word}</span>{#if r.why}{@render whyText(r.why)}{/if}
									</div>
								</li>
							{/each}
							{#if S.folded.length}
								<li class="mx-fold"><button type="button" class="mx-fold-btn t-ui-sm text-fg-muted" aria-expanded={open} onclick={() => (open = !open)} data-fold>{open ? 'Fewer' : `+${S.folded.length} in progress`}</button></li>
							{/if}
						</ul>
					{/if}
				</div>

				<!-- NARROW: the stage list, then one block per app -->
				<div class="mx-narrow">
					<ul class="mx-stages" data-matrix-stages>
						{#each M.cols as c (c.key)}
							<li class="mx-st">
								<a class="mx-st-label" href={hrefOf(`/envs/${c.tier}`)} aria-label="Open {colLabel(c)}"><Chip role="env" theme={envTheme(c.tier)} label={c.tier} wide />{#if c.wave}<span class="t-ui-sm text-fg-muted">Wave {c.wave}</span>{/if}</a>
								<span class="t-meta tabular-nums mx-st-bad">{#each adverse(c).slice(0, 1) as part (part.text)}<span class={part.ink ? INK[part.ink] : 'text-fg-muted'}>{part.text}</span>{#if adverse(c).length > 1}<span class="text-fg-subtle">{' +'}{adverse(c).slice(1).reduce((n, x) => n + (parseInt(x.text) || 0), 0)}</span>{/if}{/each}</span>
								<span class="t-meta tabular-nums text-fg-muted mx-count mx-st-ok">{#if c.healthy}<StatusMark state="newest" /><span>{c.healthy} healthy</span>{:else}<span>—</span>{/if}</span>
							</li>
						{/each}
					</ul>
					{#if M.rows.length}
						<ul class="mx-apps" data-matrix-apps>
							{#each (open ? M.rows : S.shown) as r (r.app)}
								<li class="mx-ap" data-matrix-app={r.app}>
									<a class="mx-ap-name t-ui" href={hrefOf(r.href)}><span class="mx-ap-text">{r.app}</span>{#if r.version}<span class="t-code-sm text-fg-subtle">{r.version}</span>{/if}</a>
									{#each places(r) as p (p.col.key)}
										<a class="mx-pl" href={hrefOf(p.c.line.href)} data-place={p.col.key}>
											{@render mark(p.c.line)}
											<span class="t-ui-sm"><span class="text-fg-muted">{colLabel(p.col)}</span> <span class="text-fg-subtle">·</span> <span class={ink(p.c.line)}>{p.c.line.word}</span>{#if p.why}<span class="text-fg-subtle">{' · '}</span>{@render whyText(p.why)}{/if}</span>
										</a>
									{/each}
								</li>
							{/each}
						{#if S.folded.length}
								<li class="mx-ap mx-fold-n"><button type="button" class="mx-fold-btn t-ui-sm text-fg-muted" aria-expanded={open} onclick={() => (open = !open)}>{open ? 'Fewer' : `+${S.folded.length} in progress`}</button></li>
							{/if}
						</ul>
					{/if}
				</div>
				{#if !M.rows.length}<p class="mx-none t-ui-sm text-fg-muted">Nothing needs a look</p>{/if}
			</div>
		</Card>
	{/if}
</div>

<style>
	.mx { container: mx / inline-size; }
	.mx-wide { display: none; }
	.mx-narrow { display: block; }
	.mx-none { padding: 12px 16px; border-top: 1px solid var(--k-line-subtle); }
	.mx-count { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }

	/* narrow: stage list */
	.mx-stages { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 12px; padding: 4px 16px; list-style: none; margin: 0; }
	.mx-st { display: contents; }
	.mx-st > * { min-height: 44px; display: flex; align-items: center; }
	.mx-st-label { gap: 8px; color: var(--k-fg); }
	.mx-st-bad { flex-wrap: wrap; row-gap: 0; padding: 4px 0; }
	.mx-st-ok { justify-content: flex-end; }
	/* narrow: one block per app, marks at one x */
	.mx-apps { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--k-line-subtle); }
	.mx-ap { padding: 4px 16px; }
	.mx-ap + .mx-ap { border-top: 1px solid var(--k-line-subtle); }
	.mx-ap-name { display: flex; gap: 8px; min-height: 44px; align-items: center; color: var(--k-fg); }
	.mx-ap-text { min-width: 0; overflow-wrap: anywhere; }
	.mx-pl { display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 8px; align-items: center; min-height: 44px; padding: 4px 0; color: var(--k-fg); }
	.mx-pl > span { overflow-wrap: anywhere; }

	/* wide: one template for head and rows */
	.mx-grid { display: grid; grid-template-columns: var(--cols); column-gap: 12px; padding: 0 16px; align-items: center; }
	.mx-h1 { padding-top: 12px; }
	.mx-h2 { padding-top: 8px; }
	.mx-h2 > span, .mx-h3 > span { justify-self: center; }
	.mx-h3 { padding-top: 8px; padding-bottom: 12px; }
	.mx-h1 > * { grid-row: 1; }
	.mx-line { height: 1px; background: var(--k-line); }
	.mx-chip { position: relative; display: inline-flex; justify-self: center; padding: 0 8px; background: var(--k-surface); border-radius: 4px; }
	.mx-chip::after { content: ''; position: absolute; inset: -12px 0; }
	.mx-rows { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--k-line-subtle); }
	.mx-row + .mx-row { border-top: 1px solid var(--k-line-subtle); }
	.mx-row:hover { background: var(--k-hover); }
	.mx-name { grid-column: 1; display: flex; gap: 8px; min-width: 0; min-height: 44px; align-items: center; color: var(--k-fg); }
	.mx-app { min-width: 0; overflow-wrap: anywhere; }
	.mx-ver { flex: none; }
	.mx-cell { min-width: 0; min-height: 44px; display: flex; align-items: center; justify-content: center; }
	.mx-state { min-width: 0; display: flex; align-items: center; gap: 8px; min-height: 44px; }
	.mx-state [data-word] { flex: none; }
	.mx-fold { border-top: 1px solid var(--k-line-subtle); padding: 0 16px; }
	.mx-fold-btn { min-height: 44px; }
	.mx-link { display: flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px; color: var(--k-fg); }
	.mx-word { flex: none; white-space: nowrap; }
	.mx-why { min-width: 0; overflow-wrap: anywhere; }
	.mx-pl :global(.mx-why) { white-space: normal; }
	.mx-link:focus-visible, .mx-name:focus-visible, .mx-pl:focus-visible, .mx-ap-name:focus-visible { outline: 2px solid var(--focus-ring-color); outline-offset: -2px; }

	@container mx (min-width: 1000px) {
		.mx-wide { display: block; }
		.mx-narrow { display: none; }
	}
	@container mx (max-width: 1099px) { .mx-ver { display: none; } }

	/* the marks StatusMark does not own (EnvAppRow's): the same 16px circle, a 1px line and a glyph */
	.own { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 999px; border: 1px solid var(--k-fg-subtle); color: var(--k-fg-muted); }
	.own-rb { border-color: var(--k-warning-line); color: var(--k-warning-fg); background: var(--k-warning-tint); }
</style>

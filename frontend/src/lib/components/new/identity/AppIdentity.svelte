<svelte:options runes={true} />

<script lang="ts">
	/**
	 * APP IDENTITY: a service is spelled ONE way on every page (Luka 2026-12-04: "we don't have a consistent choice whether to display
	 * ... repo name for that service ... very weird for user to identify what's what"). AppGlyph + the app name, always; the repo only
	 * where it is not the app (or on the change page: `repo="always"`).
	 *
	 * ROLE: the name of a service wherever a page names one as a subject (a row lead, a table cell, a header meta line). Why not a bare
	 * AppGlyph + span at each call site: that is how five pages drifted (glyph on some, repo instead of app on others, 600 here, 500
	 * there). Proportions: the Fleet row's glyph 20 + name 14/500 (Home), the film's row object name (14/500).
	 */
	import AppGlyph from '$lib/components/AppGlyph.svelte';
	import { repoDiffers, repoName, repoPath } from './identity';
	let {
		name,
		href = null,
		repo = null,
		showRepo = 'differs',
		size = 20,
		tone = 'fg',
		heading = false,
		class: className = ''
	}: {
		name: string;
		/** the app's page; the name is the link (a `tap-link` when the host row is a tap zone: pass `tapLink`) */
		href?: string | null;
		repo?: string | null;
		/** 'differs': print the repo only when it is not the app (the default everywhere); 'always': the change page */
		showRepo?: 'differs' | 'always' | 'never';
		size?: 16 | 20 | 24 | 32;
		/** 'fg' as a row lead; 'muted' inside a meta line */
		tone?: 'fg' | 'muted';
		/** a detail page's own title (Luka 2026-12-06): the name is the page's h1 in the page-title role (t-title, 24/600), glyph beside it */
		heading?: boolean;
		class?: string;
	} = $props();
	/* 'always' (the change page) prints owner/repo, so it is never the app's own name twice; 'differs' prints the repo's name */
	const repoText = $derived(!repo ? '' : showRepo === 'always' ? (repoPath(repo) ?? repoName(repo)) : repoName(repo));
	const repoShown = $derived(!!repoText && repoText !== name && (showRepo === 'always' || (showRepo === 'differs' && repoDiffers(name, repo))));
</script>

<span class="aid {className}" class:aid-muted={tone === 'muted'} data-app-identity={name}>
	<AppGlyph {name} {size} />
	{#if heading}<h1 class="t-title min-w-0 break-words text-fg" data-app-title>{name}</h1>{:else if href}<a {href} class="aid-name aid-link">{name}</a>{:else}<span class="aid-name">{name}</span>{/if}
	{#if repoShown && !heading}<span class="aid-repo" data-app-repo>{repoText}</span>{/if}
</span>

<style>
	.aid { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
	.aid-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; line-height: 20px; font-weight: 500; color: var(--k-fg); }
	.aid-muted .aid-name { font-size: 13px; font-weight: 400; color: var(--k-fg-muted); }
	.aid-link { position: relative; z-index: 1; }
	.aid-link:hover { text-decoration: underline; }
	.aid-repo { flex: none; font-size: 13px; color: var(--k-fg-subtle); white-space: nowrap; }
	.aid-repo::before { content: '·'; margin-right: 6px; color: var(--k-fg-disabled); }
</style>

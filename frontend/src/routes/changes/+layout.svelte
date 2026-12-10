<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE CHANGES TAB STRIP (deploy-history r1): "In flight" (the page as it was) and "History" (the ledger of what reached prod, everyone's; the app page's tab for the same object has the same name, R2-DES-13).
	 * Drawn by the same `SectionTabs`, published into the shell chrome like the app page's strip. Only the two list routes get a strip: a change's
	 * own page (/changes/github.com/...) keeps none.
	 */
	import { page } from '$app/state';
	import { ChevronDoubleRightOutline, ClockArrowOutline } from 'flowbite-svelte-icons';
	import type { Snippet } from 'svelte';
	import { getShellChrome } from '$lib/shell-chrome.svelte';
	import SectionTabs from '$lib/components/SectionTabs.svelte';

	let { children }: { children: Snippet } = $props();
	const path = $derived(page.url.pathname.replace(/\/$/, ''));
	const listRoute = $derived(path === '/changes' || path === '/changes/shipped');
	const tabs = [
		{ label: 'In flight', href: '/changes', icon: ChevronDoubleRightOutline, state: 'active' as const },
		{ label: 'History', href: '/changes/shipped', icon: ClockArrowOutline, state: 'active' as const }
	];
	const isActive = (href: string) => path === href;
	const shellChrome = getShellChrome();
	$effect(() => {
		shellChrome.tabStrip = listRoute ? tabStripSnippet : null;
		return () => { if (shellChrome.tabStrip === tabStripSnippet) shellChrome.tabStrip = null; };
	});
</script>

{@render children()}

{#snippet tabStripSnippet()}
	<SectionTabs {tabs} label="Changes sections" {isActive} inset="sm:px-6" />
{/snippet}

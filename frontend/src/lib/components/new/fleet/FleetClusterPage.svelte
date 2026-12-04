<script lang="ts">
	/** PLACEHOLDER: /fleet/clusters/<name>. Owned by a later builder. */
	import { ServerOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import { createFleet } from './fleet-source.svelte';
	let { name }: { name: string } = $props();
	const src = createFleet();
	const c = $derived(src.fleet?.clusters.find((x) => x.name === name) ?? null);
</script>

<div class="w-full px-4 py-6 sm:px-6" data-fleet-page>
	<h1 class="sr-only">{name}</h1>
	{#if c}<Card title={c.name} icon={ServerOutline}><span class="t-ui">{c.role}</span></Card>{/if}
</div>

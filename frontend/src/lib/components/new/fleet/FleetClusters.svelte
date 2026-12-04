<script lang="ts">
	/** PLACEHOLDER (v2 clusters). Owned by its builder after B0. */
	import { ServerOutline } from 'flowbite-svelte-icons';
	import Card from '$lib/components/Card.svelte';
	import type { Fleet } from './fleet-model';
	let { fleet }: { fleet: Fleet } = $props();
</script>

<Card title="Fleet" icon={ServerOutline}>
	<ul>
		{#each fleet.clusters as c (c.name)}<li class="t-ui">{c.name}</li>{/each}
	</ul>
</Card>

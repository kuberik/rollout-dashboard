<svelte:options runes={true} />
<script lang="ts">
	import { QueryClient, QueryClientProvider } from '@tanstack/svelte-query';
	import AppDetail from './AppDetail.svelte';
	let { name, film = true }: { name: string; film?: boolean } = $props();
	const client = new QueryClient();
</script>

<QueryClientProvider {client}><AppDetail state="incident" {name} {film} /></QueryClientProvider>

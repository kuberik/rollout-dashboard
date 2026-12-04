<script lang="ts">
	/** /changes ?opt=team-people: people strip + team list (stub; builder fills it) */
	import type { PageProps } from './pages';
	let { state: hs }: PageProps = $props();
</script>

<section data-section="team" data-team-opt="ChangesTeamPeople" data-state={hs}></section>

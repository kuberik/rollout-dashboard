<script lang="ts">
	/** /changes ?opt=team-list: one Changes list with a Mine / Team / All scope (stub; builder fills it) */
	import type { PageProps } from './pages';
	let { state: hs }: PageProps = $props();
</script>

<section data-section="team" data-team-opt="ChangesTeamList" data-state={hs}></section>

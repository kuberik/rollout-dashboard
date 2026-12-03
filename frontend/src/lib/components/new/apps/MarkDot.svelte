<svelte:options runes={true} />

<script lang="ts">
	/**
	 * THE SECTION MARK (round 7, /apps ?opt=f*). Role: the one small filled mark that leads a section header or a Card header on the Apps
	 * options, in the section's state hue, sitting in the 16px slot a Card's icon takes, so a page-surface header and the f3 Failing Card
	 * read as one header form (AD r7 R7-AD-7). Why not SectionHeader's dot: that dot lives inside SectionHeader's 16/600 dialect; a Card's
	 * `icon` slot takes a component. Proportions: SectionHeader's 6px dot centred in Card's 16px icon box.
	 */
	import { HUE_SOLID } from '$lib/view-models/state-tone';
	let { tone = 'danger', class: cls = '' }: { tone?: keyof typeof HUE_SOLID; class?: string } = $props();
</script>

<span class="md {cls}" aria-hidden="true" data-section-mark={tone}><span class="md-dot {HUE_SOLID[tone]}"></span></span>

<style>
	.md { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; }
	.md-dot { width: 6px; height: 6px; border-radius: 9999px; }
</style>

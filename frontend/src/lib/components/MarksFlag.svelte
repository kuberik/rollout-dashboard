<svelte:options runes={true} />

<script lang="ts">
	/**
	 * ?marks=film (coordinator ruling 2026-12-04, for Luka to decide): film-matched failed and deploying marks, OPT-IN only. ROLE: puts
	 * `data-marks="film"` on <html> while the address asks for it, so language.css can restyle the shared marks in one place. WHY NEW: the
	 * film draws failed as a red tint + red ring + red "!" and deploying with the dim active line; the product draws failed as the solid disc.
	 * The default stays as is until Luka decides. Renders nothing.
	 */
	import { page } from '$app/state';
	$effect(() => {
		const on = page.url.searchParams.getAll('marks').some((v) => v.split(',').includes('film'));
		if (on) document.documentElement.dataset.marks = 'film';
		else delete document.documentElement.dataset.marks;
	});
</script>

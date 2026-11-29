<script lang="ts">
	/**
	 * DEPENDENCY MAP CANVAS (ported from the film restyle r3, opt1/Viewport.svelte, 2026-11-29). Role: the Railway-style dotted ground the
	 * map is drawn on, edge to edge under the top bar, as the film's Grow chapter. Why not a plain pan/zoom: it needs touch PINCH, a phone
	 * gesture split (one finger up/down scrolls the PAGE; sideways or two fingers move the map), a click that is not a drag (a tap focuses
	 * a service) and plain-wheel pan on a desktop pointer. Children draw in WORLD coordinates.
	 *
	 * `glide`: animate the next camera change (a button press, a tap that focuses a service). Off for a drag, a pinch, a wheel and the
	 * fit on load, so the first paint is settled.
	 */
	import type { Snippet } from 'svelte';
	import { cameraCss, panBy, zoomAt, type Camera } from './camera';

	let {
		camera = $bindable({ x: 0, y: 0, k: 1 }),
		size = $bindable({ w: 0, h: 0 }),
		glide = false,
		interactive = true,
		limits = { min: 0.12, max: 1.6 },
		height = null,
		onuser,
		onbackground,
		onescape,
		children,
		overlay
	}: {
		camera?: Camera;
		size?: { w: number; h: number };
		glide?: boolean;
		interactive?: boolean;
		/** the zoom range a person's wheel / pinch may reach */
		limits?: { min: number; max: number };
		/** a fixed height (phones: the whole top-down drawing, so the page scroll is the vertical pan); null = the CSS height */
		height?: number | null;
		onuser?: () => void;
		onbackground?: () => void;
		onescape?: () => void;
		children: Snippet;
		overlay?: Snippet;
	} = $props();

	const LIM = $derived(limits);
	let box = $state<HTMLDivElement>();
	const pts = new Map<number, { x: number; y: number }>();
	let travel = 0;
	let dragging = $state(false);
	let pinchPrev: { d: number; mx: number; my: number } | null = null;

	const local = (e: PointerEvent | WheelEvent) => {
		const r = box!.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	};
	function pinchOf() {
		const [a, b] = [...pts.values()];
		return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
	}
	function down(e: PointerEvent) {
		if (!interactive || (e.pointerType === 'mouse' && e.button !== 0)) return;
		if ((e.target as Element).closest('[data-map-overlay]')) return;
		pts.set(e.pointerId, local(e));
		travel = 0;
		pinchPrev = pts.size === 2 ? pinchOf() : null;
	}
	function move(e: PointerEvent) {
		const prev = pts.get(e.pointerId);
		if (!prev) return;
		const p = local(e);
		pts.set(e.pointerId, p);
		if (pts.size >= 2) {
			const now = pinchOf();
			if (pinchPrev) camera = zoomAt(panBy(camera, now.mx - pinchPrev.mx, now.my - pinchPrev.my), { x: now.mx, y: now.my }, now.d / pinchPrev.d, LIM);
			pinchPrev = now;
			travel = 99;
			onuser?.();
			return;
		}
		const dx = p.x - prev.x;
		const dy = p.y - prev.y;
		travel += Math.abs(dx) + Math.abs(dy);
		if (travel < 5) return;
		if (!dragging) {
			dragging = true;
			box?.setPointerCapture(e.pointerId);
		}
		camera = panBy(camera, dx, dy);
		onuser?.();
	}
	function up(e: PointerEvent) {
		if (!pts.has(e.pointerId)) return;
		pts.delete(e.pointerId);
		pinchPrev = pts.size === 2 ? pinchOf() : null;
		if (e.type === 'pointerup' && travel < 5 && !(e.target as Element).closest('[data-map-node]')) onbackground?.();
		if (!pts.size) dragging = false;
	}
	$effect(() => {
		const el = box;
		if (!el) return;
		const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
		const wheel = (e: WheelEvent) => {
			if (!interactive) return;
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault();
				camera = zoomAt(camera, local(e), Math.exp(-e.deltaY * 0.0025), LIM);
				onuser?.();
			} else if (fine) {
				e.preventDefault();
				camera = panBy(camera, -e.deltaX, -e.deltaY);
				onuser?.();
			}
		};
		el.addEventListener('wheel', wheel, { passive: false });
		return () => el.removeEventListener('wheel', wheel);
	});
</script>

<!-- the canvas is a pan/zoom application surface: it takes pointer, wheel and Escape -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	bind:this={box}
	bind:clientWidth={size.w}
	bind:clientHeight={size.h}
	class="vp"
	class:vp-live={interactive}
	class:vp-drag={dragging}
	role="application"
	tabindex="0"
	aria-label="Dependency map: drag to move, pinch or Ctrl and scroll to zoom"
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={up}
	onkeydown={(e) => e.key === 'Escape' && onescape?.()}
	style:background-position="{camera.x}px {camera.y}px"
	style:height={height ? `${height}px` : null}
	data-deps-canvas
	data-map-k={camera.k.toFixed(3)}
>
	<div class="vp-world" data-map-world class:vp-glide={glide} style:transform={cameraCss(camera)} style:--map-k={camera.k}>{@render children()}</div>
	{#if overlay}<div class="vp-overlay">{@render overlay()}</div>{/if}
</div>

<style>
	.vp {
		position: relative;
		overflow: hidden;
		/* the host sizes the canvas (the page gives it the viewport under the top bar) */
		height: 100%;
		/* one finger up/down is the page's; sideways and two fingers are the map's */
		touch-action: pan-y;
		background-color: var(--k-ground);
		background-image: radial-gradient(circle, var(--k-line) 1px, transparent 1.2px);
		background-size: 24px 24px;
		user-select: none;
		-webkit-user-select: none;
	}
	.vp-live {
		cursor: grab;
	}
	.vp-drag {
		cursor: grabbing;
	}
	.vp-world {
		position: absolute;
		left: 0;
		top: 0;
		transform-origin: 0 0;
		will-change: transform;
	}
	.vp-glide {
		transition: transform 700ms cubic-bezier(0.45, 0, 0.55, 1);
	}
	.vp-overlay {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.vp-overlay > :global(*) {
		pointer-events: auto;
	}
	@media (prefers-reduced-motion: reduce) {
		.vp-glide {
			transition: none;
		}
	}
</style>

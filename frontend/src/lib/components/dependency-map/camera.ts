/**
 * DEPENDENCY MAP CAMERA (ported from the film restyle r3, shared/camera.ts + layout.ts boundsOf). Pure functions: the fit on load, the
 * Fit button and a tap's focus share one rule. A camera is {x, y, k}: screen = world * k + (x, y).
 */
export type Camera = { x: number; y: number; k: number };
export type Bounds = { x: number; y: number; w: number; h: number };
export type Size = { w: number; h: number };
type Box = { x: number; y: number; w: number; h: number };

export type FitOpts = { padding?: number; minZoom?: number; maxZoom?: number };

/** the camera that shows `b` whole, centred, inside `view`; never past `maxZoom` (1: a small graph is not blown up) nor under `minZoom` */
export function fitView(b: Bounds, view: Size, o: FitOpts = {}): Camera {
	const pad = o.padding ?? 32;
	const minZoom = o.minZoom ?? 0.18;
	const maxZoom = o.maxZoom ?? 1;
	if (b.w <= 0 || b.h <= 0 || view.w <= 0 || view.h <= 0) return { x: 0, y: 0, k: 1 };
	const k = Math.min(maxZoom, Math.max(minZoom, Math.min((view.w - pad * 2) / b.w, (view.h - pad * 2) / b.h)));
	return { k, x: (view.w - b.w * k) / 2 - b.x * k, y: (view.h - b.h * k) / 2 - b.y * k };
}

/** zoom about a screen point (wheel, pinch, the zoom buttons) */
export function zoomAt(c: Camera, at: { x: number; y: number }, factor: number, lim: { min?: number; max?: number } = {}): Camera {
	const k = Math.min(lim.max ?? 2, Math.max(lim.min ?? 0.12, c.k * factor));
	const r = k / c.k;
	return { k, x: at.x - (at.x - c.x) * r, y: at.y - (at.y - c.y) * r };
}

export const panBy = (c: Camera, dx: number, dy: number): Camera => ({ ...c, x: c.x + dx, y: c.y + dy });

export const cameraCss = (c: Camera) => `translate(${c.x}px, ${c.y}px) scale(${c.k})`;

/** bounds of the placed boxes in `ids` */
export function boundsOf(nodes: ReadonlyMap<string, Box>, ids: Iterable<string>): Bounds {
	const ps = [...ids].map((id) => nodes.get(id)).filter((p): p is Box => !!p);
	if (!ps.length) return { x: 0, y: 0, w: 0, h: 0 };
	const x0 = Math.min(...ps.map((p) => p.x));
	const y0 = Math.min(...ps.map((p) => p.y));
	return { x: x0, y: y0, w: Math.max(...ps.map((p) => p.x + p.w)) - x0, h: Math.max(...ps.map((p) => p.y + p.h)) - y0 };
}

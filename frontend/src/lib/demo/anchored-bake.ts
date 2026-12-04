/**
 * ANCHORED BAKE START (exp/home-h3, SPEC-R3 item 1). Mock fixtures used `ago(2)` for a running bake, so every request restarted the bake and
 * every place counted "3m" to its end, identical across rollouts. This returns a WALL-CLOCK-anchored start instead: the latest instant of
 * the form k * bakeMin + offset(key) that is not in the future. The bake end (start + bakeMin) is therefore always in (now, now + bakeMin],
 * a reload 60 s later reads 60 s lower, and different `key`s (a namespace) get different offsets. When the cycle wraps, the bake restarts.
 */
function hash(s: string): number { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
export function anchoredBakeStart(key: string, bakeMin: number, now = Date.now()): string {
	const C = bakeMin * 60_000, off = hash(key) % C;
	return new Date(Math.floor((now - off) / C) * C + off).toISOString();
}

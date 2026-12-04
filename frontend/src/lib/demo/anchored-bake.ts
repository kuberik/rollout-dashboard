/**
 * ANCHORED BAKE (exp/home-h3, SPEC-R4). Mock fixtures stamped a running bake `ago(2)` per request, so every load restarted it. Now each
 * namespace has a seeded, long bake (60-120 min, `anchoredBakeMinutes`) and a WALL-CLOCK-anchored start (`anchoredBakeStart`): the latest
 * instant of the form k * D + offset(key) that is not in the future. The end (start + D) is in (now, now + D], ends are spread across
 * namespaces, a reload 60 s later reads 60 s lower, and nothing re-arms within an hour (D >= 60). The fixture must also set
 * spec.bakeTime to `anchoredBakeTime(key)`, because `bakeEnd` reads the rollout's own bake time.
 */
function hash(s: string): number { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h; }
export const anchoredBakeMinutes = (key: string): number => 60 + (hash(`d|${key}`) % 61);
export const anchoredBakeTime = (key: string): string => `${anchoredBakeMinutes(key)}m`;
export function anchoredBakeStart(key: string, now = Date.now()): string {
	const C = anchoredBakeMinutes(key) * 60_000, off = hash(`o|${key}`) % C;
	return new Date(Math.floor((now - off) / C) * C + off).toISOString();
}

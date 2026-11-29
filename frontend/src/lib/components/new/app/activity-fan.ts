/**
 * overview-film (builds lane, round 2, coordinator 2026-11-29): Recent activity collapses a release's FAN-OUT into one row with one time.
 * "Promoted 4.44.0 -> 4.45.0" in five prod places within minutes is one act, so it is one row: [PROD | 5 regions] (the header's own joined chip, env-badge splitEnvName) 4.44.0 -> 4.45.0, at the
 * newest of its times. Rows merge only when they say the same thing (kind, tier, from, to, the same person or none) and sit next to each other
 * in time order within FAN_MS of the group's newest row; a failure never merges (each failed place is its own fact).
 */
export const FAN_MS = 15 * 60_000;
type Fannable = { ts: string; kind: string; env: string; from: string | null; to: string; current: boolean; recovered: boolean; actor: { kind: string; name?: string }; n: number };
const who = (a: Fannable['actor']) => (a.kind === 'person' ? `p:${a.name ?? ''}` : a.kind);
const same = (a: Fannable, b: Fannable) => a.kind === b.kind && a.env === b.env && a.from === b.from && a.to === b.to && who(a.actor) === who(b.actor);
const failure = (k: string) => k === 'failed' || k === 'failedHealthCheck';

/** `rows` newest first; returns newest first, each group as its newest row with `n` = the places it stands for */
export function fanIn<T extends Fannable>(rows: T[]): T[] {
	const out: T[] = [];
	for (const r of rows) {
		const g = out[out.length - 1];
		if (g && !failure(r.kind) && same(g, r) && Date.parse(g.ts) - Date.parse(r.ts) <= FAN_MS) {
			out[out.length - 1] = { ...g, n: g.n + r.n, current: g.current || r.current, recovered: g.recovered || r.recovered };
		} else out.push({ ...r });
	}
	return out;
}

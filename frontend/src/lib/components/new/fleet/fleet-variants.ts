/**
 * FLEET VARIANTS MODEL (Luka 14:35 "i don't even like fleet page ... give me new ideas and few variants"; coordinator set: f-list, f-bands,
 * f-regions, upkeep). ONE derivation every variant reads, so the four concepts differ in drawing only, never in what a cluster's state,
 * problems or versions are. Pure. Built on fleet-model (counts from the same entries /rollouts filters) and fleet-canvas's one state rule.
 */
import { laneOf, nodeState, behindOf, type NodeTone } from './fleet-canvas';
import type { Fleet, FleetCluster } from './fleet-model';

export const TIERS = ['dev', 'test', 'staging', 'prod'] as const;
/** the three conventional cloud macro-regions (af-/me- are EMEA, sa-/ca- are Americas; fleet r1 R1-DES-8: af-south-1 was filed under "EU") */
export type RegionGroup = 'EMEA' | 'Americas' | 'APAC';
export const REGION_GROUPS: RegionGroup[] = ['EMEA', 'Americas', 'APAC'];
export const regionGroupOf = (region: string | null | undefined): RegionGroup => (/^(us|sa|ca)-/.test(region ?? '') ? 'Americas' : /^ap-/.test(region ?? '') ? 'APAC' : 'EMEA');

export type Problem = { state: 'failed' | 'held'; text: string; detail: string | null; mono?: boolean };
export type ClusterRow = {
	c: FleetCluster;
	name: string;
	href: string;
	tier: string;
	region: string;
	group: RegionGroup;
	tone: NodeTone;
	word: string;
	apps: number;
	/** 0 = deploys stop (failing, disconnected, Flux suspended, slow), 1 = upkeep (behind), 2 = moving / held / waiting, 3 = healthy */
	rank: number;
	problems: Problem[];
	stale: string | null;
	behind: string | null;
};

/** "1 minor behind", "2 patches behind": the distance between two versions, by the first part that differs */
export function drift(from: string, to: string): string | null {
	const a = from.replace(/^v/, '').split('.').map(Number), b = to.replace(/^v/, '').split('.').map(Number);
	for (let i = 0; i < 3; i++) {
		const d = (b[i] ?? 0) - (a[i] ?? 0);
		if (d > 0) return `${d} ${['major', 'minor', 'patch'][i]}${d > 1 ? (i === 2 ? 'es' : 's') : ''} behind`;
		if (d < 0) return null;
	}
	return null;
}

export function problemsOf(c: FleetCluster): Problem[] {
	const out: Problem[] = [];
	if (c.reach === 'unreachable') out.push({ state: 'failed', text: 'Disconnected', detail: c.lastSeen });
	if (c.reach === 'slow') out.push({ state: 'held', text: 'Slow to answer', detail: c.lastSeen });
	if (c.named.failing.length) out.push({ state: 'failed', text: c.named.failing.length === 1 ? `${c.named.failing[0]} failing` : `${c.named.failing.length} apps failing`, detail: null });
	if (c.facts?.fluxSuspended) out.push({ state: 'held', text: 'Flux suspended', detail: null });
	const b = behindOf(c);
	if (b && c.facts) out.push({ state: 'held', text: 'Controller behind', detail: `${b} → ${c.facts.kuberikLatest}`, mono: true });
	return out;
}

export function clusterRows(fleet: Fleet): ClusterRow[] {
	return fleet.clusters.map((c) => {
		const st = nodeState(c);
		const behind = behindOf(c);
		const rank = st.halo ? 0 : behind ? 1 : st.tone === 'done' || st.tone === 'notreached' ? 3 : 2;
		const lane = laneOf(c);
		return {
			c,
			name: c.name,
			href: c.href,
			tier: lane === 'hub' ? 'hub' : lane,
			region: c.facts?.region ?? '',
			group: regionGroupOf(c.facts?.region),
			tone: st.tone,
			/* "Behind" on Rollouts means app versions; the platform fact gets its own word (fleet r2 R2-DES-3) */
			word: behind && st.tone === 'done' ? 'Controller behind' : st.word,
			apps: c.apps,
			rank,
			problems: problemsOf(c),
			stale: c.reach !== 'ok' ? c.lastSeen : null,
			behind
		};
	});
}
/** problems first, then by tier in promotion order, then by name */
export const byTrouble = (a: ClusterRow, b: ClusterRow): number => a.rank - b.rank || TIERS.indexOf(a.tier as never) - TIERS.indexOf(b.tier as never) || a.name.localeCompare(b.name);
/** the dot a row draws: the node's state; behind (upkeep, not a stop) is the quiet hollow ring so amber keeps to held / suspended (fleet r1 R1-DES-4) */
export const rowDot = (r: ClusterRow): NodeTone => (r.rank === 1 && r.tone === 'done' ? 'notreached' : r.tone);

/** the newest k8s minor in the fleet: drift of a cluster's Kubernetes is measured against it (there is no "latest k8s" in the data) */
export const newestK8s = (fleet: Fleet): string | null => {
	const vs = fleet.clusters.map((c) => c.facts?.k8s).filter((v): v is string => !!v);
	return vs.sort((a, b) => (drift(a, b) ? -1 : drift(b, a) ? 1 : 0)).at(-1) ?? null;
};

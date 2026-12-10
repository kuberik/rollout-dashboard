/* TEST FIXTURE ONLY (not shipped): a deterministic fake ledger for the view-model tests in components/new/shipped-ledger.test.ts. The page reads recordedFromFleet. */
import { HOUR, DAY, type Recorded, type ShipRow, type ShipState, type ShipEnv } from '$lib/components/new/shipped-ledger';

export type FleetApp = { app: string; repo: string };
const PEOPLE = ['Sam Oliver', 'Paul Stevens', 'Emma Clarke', 'Nina Hart', 'Owen Brooks', 'Laura Bennett'];
export const YOU = 'danielreed';
export const PROD_REGIONS = ['eu-west-1', 'us-east-1', 'ap-south-1'];
const partReach = () => ({ names: PROD_REGIONS.slice(0, 2), missing: PROD_REGIONS.slice(2), of: PROD_REGIONS.length });
const HOTFIXES = ['Raise checkout timeout to 5s', 'Pin the base image digest', 'Revert the cache TTL to 30s', 'Scale workers to 6 replicas'];
const TITLES = [
	'Fix decimal rounding in order totals', 'Add retry budget to payment client', 'Bump the shared platform-telemetry client to v3',
	'Cache region config at startup', 'Add /metrics endpoint for prometheus scraping', 'Cache product lookups for 60s and halve p99',
	'Bump base image to node:20-alpine and tune GC settings', 'Drop the legacy v1 cart endpoint', 'Stream search results instead of buffering',
	'Retry webhook delivery with jitter', 'Move feature flags to the new config service', 'Tighten readiness probe to 2s',
	'Log request ids on every 5xx', 'Split checkout worker queue by region', 'Upgrade grpc-go to 1.68', 'Add idempotency keys to refunds',
	'Lower connection pool to 40 per pod', 'Paginate the orders export', 'Translate checkout errors to German', 'Pin TLS min version to 1.3'
];
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** a deterministic long history for the fleet's apps; `recordedDays` is how long ago recording began */
export function mockRecorded(fleet: FleetApp[], now: number, recordedDays = 19): Recorded {
	/* on a fixed clock grid (recording began at 08:42 that day), so the history does not slide with every page load */
	const since = startOfDay(now) - recordedDays * DAY + 8 * HOUR + 42 * 60_000;
	const byRepo = new Map<string, string[]>();
	for (const f of fleet) byRepo.set(f.repo, [...(byRepo.get(f.repo) ?? []), f.app]);
	const rows: ShipRow[] = [];
	let n = 0;
	for (const [repo, apps] of [...byRepo].sort((a, b) => a[0].localeCompare(b[0]))) {
		const r = rng(repo.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7));
		let pr = 20 + Math.floor(r() * 40);
		const perDay = 0.4 + r() * 0.7;
		for (let t = since; t < now; ) {
			t += (DAY / perDay) * (0.4 + r() * 1.2);
			if (t >= now) break;
			const hour = new Date(t).getHours();
			if (hour < 6 && r() < 0.6) continue;
			pr += 1 + Math.floor(r() * 3);
			const age = now - t;
			let state: ShipState = 'prod'; let far: ShipEnv = 'prod'; let regions: ShipRow['regions'] = null;
			const x = r();
			if (age < 5 * HOUR && x < 0.35) { far = 'dev'; state = 'deploying'; }
			else if (age < 10 * HOUR && x < 0.4) { far = 'staging'; state = 'waiting'; }
			else if (age < 12 * HOUR && x < 0.15 && apps.length > 1) { state = 'partial'; regions = partReach(); }
			else if (x > 0.975) state = 'rolledback';
			const you = r() < 0.28;
			rows.push({
				id: `${repo}#${pr}`, kind: 'change', pr, sha: null, title: TITLES[n++ % TITLES.length], repo, author: you ? YOU : PEOPLE[Math.floor(r() * PEOPLE.length)], you,
				apps, far, state, regions, at: Math.round(t), mergedAt: Math.round(t - (0.5 + r() * 7) * HOUR), href: `/changes/github.com/${repo}/pull/${pr}`
			});
		}
	}
	rows.sort((a, b) => b.at - a.at);
	/* the fake store always holds every state the page draws: one deploying, one waiting, one part-way through its prod regions, two rolled back */
	const reset = (r: ShipRow) => { r.far = 'prod'; r.state = 'prod'; r.regions = null; };
	const [a, b] = rows;
	if (a) { a.far = 'dev'; a.state = 'deploying'; a.regions = null; }
	if (b && b.repo !== a?.repo) { b.far = 'staging'; b.state = 'waiting'; b.regions = null; }
	const part = rows.find((r) => r.apps.length > 1 && r.state === "prod");
	if (part) { part.state = 'partial'; part.regions = partReach(); }
	/* the incident anchor the review shots use (yesterday 16:20): a rolled-back change and a manual deploy inside its 6 hours, so the cut
	   always shows every kind of prod deploy */
	const anchor = startOfDay(now) - DAY + 16 * HOUR + 20 * 60_000;
	const repos = [...byRepo.keys()].sort();
	const rolled = repos.filter((_, i) => i % 3 === 0).map((repo) => rows.filter((x) => x.repo === repo && x.state === 'prod' && now - x.at > 5 * HOUR)[2]).filter(Boolean) as ShipRow[];
	const hw = rows.filter((x) => x.apps.includes('hello-world') && x.state === 'prod' && now - x.at > 5 * HOUR)[2];
	if (hw && !rolled.includes(hw)) rolled.push(hw);
	const nearCut = rows.find((x) => x.state === 'prod' && x.at < anchor - 100 * 60_000 && x.at > anchor - 5 * HOUR && !rolled.includes(x));
	if (nearCut) rolled.push(nearCut);
	for (const r of rolled) { reset(r); r.state = 'rolledback'; }
	const partCut = rows.filter((x) => x.state === 'prod' && x.at < anchor - 2 * HOUR && x.at > anchor - 6 * HOUR && !rolled.includes(x))[0];
	if (partCut) { partCut.state = 'partial'; partCut.regions = partReach(); }
	/* prod deploy events with no PR of their own: the rollback of each rolled-back change (automatic), and a manual deploy (a direct commit)
	   now and then, one of them inside the last day so the incident cut always holds one */
	const events: ShipRow[] = [];
	for (const r of rolled) {
		events.push({ ...r, id: `rb:${r.id}`, kind: 'rollback', title: r.title, author: null, you: false,
			apps: [r.apps[0]], far: 'prod', state: 'rolledback', regions: null, at: r.at + 24 * 60_000, mergedAt: r.at + 24 * 60_000 });
	}
	const g = rng(42);
	const byApp = [...new Set(rows.map((r) => r.apps[0]))].sort();
	const manualAt: [string, number][] = [];
	byApp.forEach((app, i) => { for (let t = now - (1 + g() * 4) * DAY; t > since; t -= (5 + g() * 5) * DAY) manualAt.push([app, t]); });
	if (byApp.length) manualAt.push([byApp[byApp.length - 1], anchor - 55 * 60_000]);
	for (const [k, [app, t]] of manualAt.entries()) {
		const r = rows.find((x) => x.apps[0] === app);
		if (!r || t >= now) continue;
		const sha = Math.floor(g() * 0xfffffff).toString(16).padStart(7, '0');
		events.push({ ...r, id: `m:${sha}`, kind: 'manual', pr: null, sha, title: HOTFIXES[k % HOTFIXES.length], author: PEOPLE[k % PEOPLE.length], you: false,
			apps: [r.apps[0]], far: 'prod', state: 'prod', regions: null, at: Math.round(t), mergedAt: Math.round(t - 20 * 60_000), href: `https://github.com/${r.repo}/commit/${sha}` });
	}
	rows.push(...events);
	rows.sort((a, b) => b.at - a.at);
	return { rows, since, now };
}

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

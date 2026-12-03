import { describe, it, expect, afterEach } from 'vitest';
import { rollouts, apps, placeHolds, gatesOf, heldCauses, appHolds, holdLead, approvalTarget, type TRow } from './data';
import { sentenceOf } from './rollouts-page';
import { holdRows, pinnedPlaces } from './app/app-model';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { homePage } from './home-page';
import { source, resetHomeModel } from '$lib/components/home/sketch/home-data';

/**
 * One predicate per fact, every surface reads it: the same app or place never says two things. These pin the
 * cross-surface agreements for a deploy window (named one way), a pin (a hold on the Holding card as on the place row),
 * the Apps list lead (never wrapped twice).
 */
afterEach(() => { installLiveSource(null); resetHomeModel(); });

type G = { name: string; kind?: string; displayName?: string; passing?: boolean; allowedVersions?: string[] | null };
type R = { metadata: { name: string; namespace: string }; status: { gates?: G[] } };
const prodRs = () => (source().rollouts as unknown as R[]).filter((r) => r.metadata.name === 'payments-core' && /prod-(us-east|us-west|eu-west|ap-south|sa-east)$/.test(r.metadata.namespace));
const withGates = (gates: G[], run: () => void) => {
	const rs = prodRs();
	rs.forEach((r) => r.status.gates!.push(...gates.map((g) => ({ ...g }))));
	resetHomeModel();
	try { run(); } finally { rs.forEach((r) => { r.status.gates = r.status.gates!.filter((g) => !gates.some((x) => x.name === g.name)); }); resetHomeModel(); }
};
const prodRow = (): TRow => rollouts('incident').rows.find((r) => r.app === 'payments-core' && r.tier === 'prod')!;

describe('a deploy window is named one way on every surface', () => {
	const window_ = (displayName?: string): G => ({ name: 'schedule-gate-qqqqq', kind: 'schedule', passing: false, allowedVersions: null, ...(displayName ? { displayName } : {}) });
	it('named: the row, the held causes, the app banner and the Holding card all say "Business Hours Only"', () => {
		withGates([window_('Business Hours Only')], () => {
			const row = prodRow();
			expect(sentenceOf(row, 'incident')[0]).toBe('Held by Business Hours Only · also needs your approval');
			const hc = heldCauses('incident').find((c) => c.rows.some((r) => r.href === row.href));
			expect(hc?.cause, 'the held cause (banner, /environments) reads the row\'s own wording').toBe('Held by Business Hours Only');
			expect(appHolds({ app: 'payments-core', holdCauses: [] }, 'incident').some((h) => h.text.startsWith('Held by Business Hours Only in ')), 'the app banner').toBe(true);
			const g = gatesOf('payments-core', 'incident').find((x) => x.kind === 'schedule');
			expect(g?.name, 'the Holding card names the window the same way').toBe('Business Hours Only');
		});
	});
	it('unnamed: the row, the held causes and the banner say "Held by the deploy window", never "Held by Gate" or "Held by a rule"', () => {
		withGates([window_()], () => {
			const row = prodRow();
			const s = sentenceOf(row, 'incident')[0];
			expect(s).toMatch(/^Held by the deploy window/);
			expect(s).not.toMatch(/Held by (Gate|a rule)/);
			expect(heldCauses('incident').find((c) => c.rows.some((r) => r.href === row.href))?.cause).toBe('Held by the deploy window');
			expect(appHolds({ app: 'payments-core', holdCauses: [] }, 'incident').some((h) => /^Held by the deploy window in /.test(h.text))).toBe(true);
			expect(gatesOf('payments-core', 'incident').find((x) => x.kind === 'schedule')?.name).toBe('Deploy window');
		});
	});
	it('one Holding row per window, however many places carry its gate (each place has its own gate object)', () => {
		const rs = prodRs();
		const added = rs.map((r, i) => { const g: G = { name: `schedule-gate-p${i}`, kind: 'schedule', passing: false, allowedVersions: null, displayName: 'Business Hours Only' }; r.status.gates!.push(g); return [r, g] as const; });
		resetHomeModel();
		try {
			const rows = gatesOf('payments-core', 'incident').filter((g) => g.kind === 'schedule');
			expect(rows.map((g) => g.name)).toEqual(['Business Hours Only']);
			expect(rows[0].places.length, 'it lists every place the window holds').toBeGreaterThan(1);
		} finally { added.forEach(([r, g]) => { r.status.gates = r.status.gates!.filter((x) => x !== g); }); resetHomeModel(); }
	});
	it('the window is named even when the schedule is not joined and the gate carries only its kind', () => {
		withGates([window_()], () => {
			installLiveSource({ ...(source() as object), schedules: null } as never);
			const hc = heldCauses('incident').find((c) => c.rows.some((r) => r.href === prodRow().href));
			expect(hc?.cause).not.toMatch(/Held by a rule|Gate|check/);
		});
	});
});

describe('one window rule is one name on Home, /rollouts, /environments and the app page', () => {
	const window_ = (displayName: string): G => ({ name: 'schedule-gate-qqqqq', kind: 'schedule', passing: false, allowedVersions: null, displayName });
	/* the same ClusterRolloutSchedule "Business hours", with the schedule join present or absent: the name comes from the gate's own display name either way, "the deploy window" only when it has none */
	for (const joined of [true, false]) {
		it(`named gate, schedule ${joined ? 'joined' : 'not joined'}: every surface says "Held by Business hours"`, () => {
			withGates([window_('Business hours')], () => {
				if (!joined) installLiveSource({ ...(source() as object), schedules: null } as never);
				const row = prodRow();
				const hc = heldCauses('incident').find((c) => c.rows.some((r) => r.href === row.href));
				expect(hc?.cause, '/environments + banner (held causes)').toBe('Held by Business hours');
				expect(sentenceOf(row, 'incident')[0], '/rollouts row').toMatch(/^Held by Business hours/);
				expect(appHolds({ app: 'payments-core', holdCauses: [] }, 'incident').some((h) => /^Held by Business hours in /.test(h.text)), 'app page banner').toBe(true);
				const fleet = homePage('incident').fleet.trouble.filter((t) => t.app === 'payments-core' && t.mark === 'held');
				for (const t of fleet) expect(t.word, 'Home Fleet').not.toMatch(/deploy window/);
			});
		});
	}
});

describe('a joined schedule with no name of its own does not rename the rule its gate names', () => {
	it('the place\'s gate says "Business hours" and the schedule join only has a generic label: every surface says Business hours, never "the deploy window"', () => {
		const g: G = { name: 'schedule-gate-qqqqq', kind: 'schedule', passing: false, allowedVersions: null, displayName: 'Business hours' };
		withGates([g], () => {
			const src = source() as unknown as { schedules?: Map<string, unknown> };
			const cluster = prodRow().href.split('/')[2];
			src.schedules = new Map([[cluster, { clusterRolloutSchedules: { items: [{ metadata: {}, spec: { action: 'Allow' }, status: { active: false, nextTransition: '2026-11-12T09:00:00Z', managedGates: [g.name] } }] } }]]);
			resetHomeModel();
			const hc = heldCauses('incident').find((c) => c.rows.some((r) => r.href === prodRow().href));
			expect(hc?.cause).toBe('Held by Business hours');
			expect(sentenceOf(prodRow(), 'incident')[0]).toMatch(/^Held by Business hours/);
			for (const t of homePage('incident').fleet.trouble) expect(t.word).not.toMatch(/the deploy window/);
		});
	});
});

describe('the Apps list lead', () => {
	it('is the hold in its own words, never wrapped in "Waiting on" again', () => {
		expect(holdLead('Held by payments-svc in 2 prod regions')).toBe('Held by payments-svc');
		expect(holdLead('Held by Business Hours Only in dev')).toBe('Held by Business Hours Only');
		expect(holdLead('Held by Business Hours Only in eu-west and us-east · opens Mon 09:00 UTC')).toBe('Held by Business Hours Only');
		expect(holdLead('Held by the deploy window in prod')).toBe('Held by the deploy window');
		expect(holdLead('Integration tests in staging')).toBe('Waiting on Integration tests');
	});
});

describe('a pin is a hold on every page of the app', () => {
	it('checkout-api: the place row says held by the pin, so the Holding card lists the pin (never "Nothing held" beside it)', () => {
		const places = placeHolds('checkout-api', 'incident');
		const item = apps('incident').items.find((a) => a.app === 'checkout-api')!;
		const pins = pinnedPlaces(item.holds);
		expect(pins.size, 'the fixture app is pinned').toBeGreaterThan(0);
		const rows = holdRows(gatesOf('checkout-api', 'incident'), places, null, 'checkout-api', pins);
		const pin = rows.find((r) => r.kind === 'pin');
		expect(pin?.holding).toBe(true);
		expect(pin?.places).toEqual([...pins].map((p) => places.find((x) => x.place === p)!.place));
		expect(holdRows(gatesOf('checkout-api', 'incident'), places, null, 'checkout-api').some((r) => r.kind === 'pin'), 'without the pins argument there is no pin row (the defect)').toBe(false);
	});
});

void approvalTarget;

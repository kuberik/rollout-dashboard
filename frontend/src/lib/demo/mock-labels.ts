/**
 * MOCK LABELS (label-grouping, 2026-12-12). ROLE: every Rollout the mock `/api/rollouts` serves carries varied, deterministic labels, so
 * the label control and grouping have something to group by in EVERY MOCK_SCENARIO: `team` (some apps carry none, so a "No team" group exists),
 * `tier`, `app.kubernetes.io/part-of` on some, plus tool-written noise (Helm, Flux, kubernetes.io) that the pickers must hide.
 * One choke point (respond.ts list route); labels a fixture already carries are kept. Keyed by the APP (the rollout name without its
 * environment suffix), so one app's dev/staging/prod rollouts agree, as a real team label would.
 */
type Labelled = { metadata?: { name?: string; namespace?: string; labels?: Record<string, string> } };

const TEAMS = ['payments', 'search', 'checkout', 'platform', 'payments', 'search', '', '', 'checkout'];
const TIERS = ['frontend', 'backend', 'backend', 'data', 'frontend', 'backend'];
const PART_OF = ['shop', 'shop', 'storefront', '', '', 'shop'];

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** the app a rollout belongs to: its name without a trailing environment / region part */
export const appOfName = (name: string): string => name.replace(/-(dev|test|staging|prod)(-[a-z0-9-]+)?$/, '') || name;

export function mockLabelsOf(name: string, namespace: string): Record<string, string> {
	const app = appOfName(name);
	const h = hash(app);
	const out: Record<string, string> = {};
	const team = TEAMS[h % TEAMS.length]!;
	if (team) out.team = team;
	out.tier = TIERS[(h >>> 4) % TIERS.length]!;
	const partOf = PART_OF[(h >>> 8) % PART_OF.length]!;
	if (partOf) out['app.kubernetes.io/part-of'] = partOf;
	/* tool noise (must never show in a picker) */
	out['app.kubernetes.io/managed-by'] = 'Helm';
	out['helm.sh/chart'] = `${app}-1.${(h >>> 12) % 9}.0`;
	out['kustomize.toolkit.fluxcd.io/name'] = 'apps';
	out['kustomize.toolkit.fluxcd.io/namespace'] = 'flux-system';
	out['toolkit.fluxcd.io/tenant'] = team || 'platform';
	out['kubernetes.io/metadata.name'] = namespace;
	return out;
}

/** the rollout with the mock labels under its own (a fixture's label wins) */
export function withMockLabels<T extends Labelled>(r: T): T {
	const name = r.metadata?.name, ns = r.metadata?.namespace;
	if (!name) return r;
	return { ...r, metadata: { ...r.metadata, labels: { ...mockLabelsOf(name, ns ?? ''), ...(r.metadata?.labels ?? {}) } } };
}

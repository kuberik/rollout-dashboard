/**
 * ONE phrasing for "where is this held": the change banner, History's held event, the app page's banner and every
 * held-scope sentence call `whereWords`. Environments are named the way their tags show them ("prod", "staging",
 * "prod-us-east"), never the long form ("production"); a tier with several places is counted ("3 prod regions").
 */
export function envFull(tier: string, label: string): string {
	const l = (label ?? '').trim();
	/* QA strip r1 (5): a site literally called "production" in prod is the tier itself, never "prod-production" */
	if (!l || l === tier || l === 'production' || l.startsWith(`${tier}-`)) return l === 'production' ? tier : l || tier;
	return `${tier}-${l}`;
}
const join = (xs: string[]) => (xs.length <= 3 ? xs.join(xs.length === 2 ? ' and ' : ', ').replace(/, ([^,]+)$/, ' and $1') : `${xs.length} places`);
export function whereWords(ps: { tier: string; label: string }[]): string {
	if (ps.length === 1) return envFull(ps[0].tier, ps[0].label);
	const tiers = [...new Set(ps.map((p) => p.tier))];
	const one = tiers.length === 1;
	/* one tier: its count; several tiers: each tier by its place ("staging") or its count ("3 prod regions") */
	const seg = (t: string) => {
		const of = ps.filter((p) => p.tier === t);
		if (of.length === 1) return envFull(t, of[0].label);
		return t === 'prod' ? `${of.length} prod regions` : one ? `${of.length} places` : `${of.length} ${t} places`;
	};
	return join(tiers.map(seg));
}

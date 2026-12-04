/**
 * ATTENTION MODEL (changes-improve r1, N1). Pure: groups identical asks so five atlas-deep approvals read as one row plus "4 more for atlas-deep".
 * Identical = the same app, the same tier and the same word ("Needs your approval" / "Failing" / "Failed"). The FIRST of them (the changes-page
 * order: failing first, then the oldest ask) is the row; the others fold under it.
 */
import type { AttentionItem } from './changes-page';

export type AttentionGroup = { key: string; head: AttentionItem; more: AttentionItem[] };

export const askKeyOf = (a: AttentionItem): string => `${a.id.name}|${a.model.tier}|${a.model.state}|${a.model.recovered ? 'recovered' : ''}`;

export function groupAsks(items: readonly AttentionItem[]): AttentionGroup[] {
	const by = new Map<string, AttentionGroup>();
	for (const a of items) {
		const k = askKeyOf(a);
		const g = by.get(k);
		if (g) g.more.push(a);
		else by.set(k, { key: k, head: a, more: [] });
	}
	return [...by.values()];
}

/** "N to approve · N failing" in neutral ink (zero parts left out); a recovered failure reads "failed" */
export function attentionRollupWords(items: readonly AttentionItem[]): string {
	/* r2 D3: count ASKS (one rollout row each, as Home's Needs you does), not the changes riding them */
	const asks = [...new Map(items.map((a) => [a.ask ?? a.key, a])).values()];
	const failing = asks.filter((a) => a.model.state === 'failed' && !a.model.recovered).length;
	const failed = asks.filter((a) => a.model.state === 'failed' && a.model.recovered).length;
	const ask = asks.filter((a) => a.model.state !== 'failed').length;
	return [ask && `${ask} to approve`, failing && `${failing} failing`, failed && `${failed} failed`].filter(Boolean).join(' · ');
}

/** "1 of 9 regions" for a prod approval that spans regions (small subtle text after the tag), else null */
export function regionRatio(a: AttentionItem): string | null {
	const f = a.model.figure;
	return f && f.kind === 'ratio' && a.model.state !== 'failed' ? `${f.value} ${f.unit} regions` : null;
}

/** the check a failing item names (neutral text after the word): the check's name, else the metric's name */
export function checkName(a: AttentionItem): string | null {
	if (a.model.state !== 'failed') return null;
	return a.model.fact?.name ?? a.model.figure?.label ?? null;
}

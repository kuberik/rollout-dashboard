/**
 * ⭐ THE ONE GATE COUNT (film Gates chapter, coordinator 2026-11-29: "the environment before it … holds the build"). Every number the
 * Gates tab states about this rollout's gates comes from here, so none can disagree:
 *   - the canvas head "Gated by · N"            -> `total` (one per tile drawn in the Gated by column);
 *   - the header line "N of M gates holding"    -> `holding` of `total` (`gateFact`);
 *   - the card rollup "x/y passed"              -> `passed` of `total`.
 *
 * WHAT COUNTS: every upstream tile — a rule box on the focus, a dependency link AND the promote-from environment (the chain
 * predecessor), green or holding, exactly as the film draws "STAGING" among the gates. A downstream link is a gate on ANOTHER
 * rollout and never counts.
 *
 * STATE: a box or a non-chain link holds when `blocked`, passed when `clear` (an unread `unknown` is neither). The promote-from
 * environment holds while the build waits on it (its link is `blocked`, or it is the stage `waitsFor` names) and has passed otherwise.
 */
export type GateCountLink = { state: 'blocked' | 'clear' | 'unknown'; chainPredecessor?: boolean; node: { env: string } };
export type GateCountBox = { state: 'blocked' | 'clear' | 'unknown' };
export type GateCount = { total: number; holding: number; passed: number };

export function gateCount(
	h: { upstream: readonly GateCountLink[]; gates: readonly GateCountBox[] },
	/** the stage this rollout's build is waiting on (the typed `waitsFor` stage), or null */
	waitingOnStage: string | null = null
): GateCount {
	let holding = 0;
	let passed = 0;
	for (const l of h.upstream) {
		const holds = l.state === 'blocked' || (!!l.chainPredecessor && !!waitingOnStage && l.node.env === waitingOnStage);
		if (holds) holding++;
		else if (l.state === 'clear') passed++;
	}
	for (const g of h.gates) {
		if (g.state === 'blocked') holding++;
		else if (g.state === 'clear') passed++;
	}
	return { total: h.upstream.length + h.gates.length, holding, passed };
}

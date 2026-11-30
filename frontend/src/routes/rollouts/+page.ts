/** /rollouts?state= is a FILTER (failing, progress, waiting, held, rest: the list's own groups; see rollouts-filter.ts). Since the ship lane (2026-11-30)
 *  dropped the Attention cards, `failing` is the list's "Also failing" group too, so no state word redirects any more. */
export const load = (_: { url: URL }) => {
	void _;
};

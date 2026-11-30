/**
 * r5-home (Home ?opt=1, design review 2026-11-30: "ragged empty grid cells"): how many columns an even grid of `n` cells takes in `width` px
 * when a cell is at least `min` px: as many as fit, then evened out so the rows are as full as they can be (10 cells that fit 7 a row lay out
 * 5 + 5, not 7 + 3). 0 width (not measured yet) = as many as fit at 1440 would be unknowable, so 1.
 */
export function balancedColumns(n: number, width: number, min: number): number {
	if (n <= 0 || width <= 0 || min <= 0) return 1;
	const fit = Math.max(1, Math.min(n, Math.floor(width / min)));
	const rows = Math.ceil(n / fit);
	return Math.ceil(n / rows);
}

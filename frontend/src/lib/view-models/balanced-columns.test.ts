import { it, expect } from 'vitest';
import { balancedColumns } from './balanced-columns';

it('evens the rows out: 10 cells that fit 7 a row lay out 5 + 5', () => {
	expect(balancedColumns(10, 2265, 320)).toBe(5);
	expect(balancedColumns(10, 3545, 320)).toBe(10);
	expect(balancedColumns(3, 2265, 480)).toBe(3);
	expect(balancedColumns(7, 1000, 320)).toBe(3); /* 3 fit: rows 3, cols ceil(7/3)=3 */
	expect(balancedColumns(4, 1000, 320)).toBe(2); /* 3 fit would leave 3 + 1 */
});
it('never more columns than cells, never fewer than one', () => {
	expect(balancedColumns(1, 4000, 320)).toBe(1);
	expect(balancedColumns(0, 4000, 320)).toBe(1);
	expect(balancedColumns(5, 0, 320)).toBe(1);
	expect(balancedColumns(5, 200, 320)).toBe(1);
});

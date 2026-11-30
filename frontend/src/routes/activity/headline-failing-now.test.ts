/** /activity draws no failure banner; the shared DeployBars (History) still marks a recovered failure neutral. */
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const page = readFileSync(resolve(__dirname, '+page.svelte'), 'utf8');
const bars = readFileSync(resolve(__dirname, '../../lib/components/charts/DeployBars.svelte'), 'utf8');

it('the shared DeployBars (History): a recovered live failure draws neutral; the pill, line and on-series dot draw the neutral ink', () => {
	expect(page).not.toMatch(/<Banner/);
	expect(bars.match(/m\.resolved \|\| m\.recovered \? 'resolved'/g)?.length).toBe(2);
	expect(bars).toMatch(/bad\.resolved \|\| bad\.recovered \? 'resolved'/);
});

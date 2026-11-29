/** Gates tab, the film's Gates frame (film5.js gatesPanel, 2026-11-29): the card is its header ("N/M passed") and its graph, no lead sentence. */
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const page = readFileSync(resolve(__dirname, '../routes/rollouts/[cluster]/[namespace]/[name]/gates/+page.svelte'), 'utf8');

it('the Gates card rollup is "<passed>/<total> passed" over the same gates the header counts, green only when every gate passed', () => {
	expect(page).toContain('>{gatesPassed}/{realGateTotal} passed</span');
	expect(page).toMatch(/gatesPassed === realGateTotal \? 'text-success' : 'text-fg-muted'/);
	// passed = cleared upstream links that are real gates (never the chain predecessor) + cleared gate boxes, capped at the total
	expect(page).toMatch(/!l\.chainPredecessor && l\.state === 'clear'/);
	expect(page).toMatch(/hood\.gates\.filter\(\(g\) => g\.state === 'clear'\)/);
});

it('no lead sentence above the canvas: the canvas sits in the card body with the film padding (12 phone, 20 from sm)', () => {
	expect(page).not.toContain('Nothing is holding this rollout.');
	expect(page).not.toContain('leadSentence');
	expect(page).toMatch(/<div class="p-3 sm:p-5">\s*<RolloutNeighbourhood/);
});

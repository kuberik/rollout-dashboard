/** Gates tab, recovered head: the focus node draws the recovered ring (not the quiet green dot) and the sentence is the true one, not "Nothing is holding". */
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const page = readFileSync(resolve(__dirname, '../routes/rollouts/[cluster]/[namespace]/[name]/gates/+page.svelte'), 'utf8');
const hood = readFileSync(resolve(__dirname, 'components/RolloutNeighbourhood.svelte'), 'utf8');

it('the focus node takes the recovered ring from the page', () => {
	expect(page).toMatch(/focusRecovered=\{headRecovered\}/);
	expect(hood).toMatch(/<StatusMark state=\{focusRecovered \? 'failed' : focusHeldBuilds\.length > 0 \? 'held' : 'newest'\} recovered=\{focusRecovered\} \/>/);
});
it('a recovered head says what releases it, on the focus card (film Gates chapter: no lead sentence above the canvas)', () => {
	expect(page).toContain('focusWaitsFor={headRecovered ? checkHoldSentence(true) : focusWaitsFor}');
	expect(page).not.toContain('Nothing is holding this rollout.');
});

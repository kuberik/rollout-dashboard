import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = readFileSync(new URL('./+page.svelte', import.meta.url), 'utf8');

describe('Activity facts row', () => {
	it('is one quiet row in the card-header style, wrapping by the dot list (no KPI grid, no big figures)', () => {
		expect(src).not.toMatch(/<KpiTile|class="act-kpis|class="t-stat/);
		expect(src).toMatch(/data-act-facts/);
		expect(src).toMatch(/class="dot-list block"[\s\S]*dot-list-row flex flex-wrap/);
	});
	it('the filter strip groups wrap instead of shrink-0', () => {
		const strip = /data-activity-strip[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/.exec(src)?.[0] ?? '';
		expect(strip).not.toMatch(/flex shrink-0 items-center gap-1\.5/);
	});
});

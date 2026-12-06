/** The Deployment pipeline card header carries the Card's outline ClockOutline icon, never a state disc; failed / recovered is told in the rollup, in neutral ink. */
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const s = readFileSync(resolve(__dirname, 'DeploymentPipelineCard.svelte'), 'utf8');
const header = s.slice(s.indexOf('<ClockOutline class="h-4 w-4'), s.indexOf('<h2 class="t-card-title text-fg">Deployment pipeline</h2>'));
const rollup = s.slice(s.lastIndexOf('<span', s.indexOf('data-pipeline-rollup')), s.indexOf('steps</span>', s.indexOf('data-pipeline-rollup')));

it('the header icon is the outline ClockOutline, no state mark', () => {
	expect(s).toMatch(/headerRecovered = \$derived\(bakeIsFailed && healthChecks\.length > 0 && allHCHealthy && !hcUnknown\)/);
	expect(header).toMatch(/^<ClockOutline class="h-4 w-4 shrink-0 text-fg-subtle" \/>/);
	expect(s).not.toMatch(/data-header-mark/);
});
it('the rollup still tells failed vs recovered, in neutral ink', () => {
	expect(rollup).toMatch(/headerRecovered \? 'Recovered' : 'Failed'/);
	expect(rollup).toMatch(/text-fg-subtle/);
});

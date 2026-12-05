/**
 * A recovered failure leads with Retry on every surface that offers an action for a failed place; a failure still failing keeps
 * Roll back first. The order is decided once (view-models/failure-actions.ts); each surface must route its actions through it.
 */
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { respond } from '../../demo/respond';
import { resetDemoState } from '../../demo/state';
import { install } from '../../demo/health-failures-fixtures';
import { installLiveSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { rolloutsPage, bannerOf } from './rollouts-page';

const src = (f: string) => readFileSync(resolve(__dirname, '..', '..', f), 'utf8');

describe('the banner and card models carry the recovered flag the action order reads', () => {
	beforeAll(() => install(true));
	afterEach(() => installLiveSource(null));
	it('bannerOf and the failed attention cards agree with the row', () => {
		resetDemoState('calm');
		const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
		const gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
		const hc = JSON.parse(respond('GET', '/api/health-checks').body ?? 'null');
		installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: hc?.rolloutHealthChecks?.items ?? null, github: { configured: true, connected: true, login: 'demo' }, me: 'demo', now: new Date() } as never);
		const failed = rolloutsPage('calm').attention.filter((a) => a.model.state === 'failed');
		expect(failed.some((a) => a.model.recovered)).toBe(true);
		expect(failed.some((a) => !a.model.recovered)).toBe(true);
		for (const a of failed) expect(bannerOf(a.row).recovered).toBe(!!a.row.failure?.recovered);
	});
});

describe('every surface routes its failure actions through the one order', () => {
	it.each([
		['components/new/app/AppDetail.svelte', /failureActs<Act>\(failureRecovered\(/],
		['components/new/change/ChangeDetail.svelte', /failureActs<Act>\(!!lead\?\.row\?\.failure\?\.recovered/],
		['components/new/FailureBanner.svelte', /failureActs<Act>\(!!b\.recovered/],
		['components/new/Facia.svelte', /failureActs<Act>\(recoveredFail/],
		['CommandPalette.svelte', /failedRowAction\(failureRecovered\(/]
	])('%s', (f, re) => {
		expect(src(f)).toMatch(re);
	});
	it('AttentionCard offers Retry only for a recovered failure, as a secondary after Roll back; its set comes from cardActs', () => {
		const s = src('components/AttentionCard.svelte');
		expect(s).toMatch(/retryLead = \$derived\(failed && model\.recovered && !!retryHref\)/);
		expect(s).toMatch(/cardActs\(/);
		expect(s.indexOf('data-action="rollback"')).toBeGreaterThan(0);
		expect(s.indexOf('data-action="rollback"')).toBeLessThan(s.indexOf('data-action="retry"'));
		expect(s).toMatch(/class="btn btn-secondary" data-action="retry"/);
		expect(s).not.toMatch(/btn-primary" data-action="retry"/);
	});
	it('every AttentionCard caller hands it the rollout Retry goes to', () => {
		/* /rollouts has no AttentionCard since the ship lane (2026-11-30); its failing rows' Retry is pinned in rollouts-list.test.ts.
		   /changes (changes-improve 2026-12-04) draws Attention as rows (ChangesAttention): a recovered failure leads with Retry to the rollout. */
		for (const f of ['components/new/ChangesBefore.svelte']) expect(src(f), f).toMatch(/retryHref=\{a\.(href|retryHref)\}/);
		expect(src('components/new/ChangesAttention.svelte')).toMatch(/a\.model\.recovered && a\.retryHref[\s\S]*href=\{a\.retryHref\}[^>]*data-action="retry"/);
	});
	it('the History and Gates tab header prints Roll back, then Retry, as the Overview banner does', () => {
		const s = src('components/RolloutTabHeader.svelte');
		expect(s).toMatch(/const recovered = \$derived\(isFailed && \(recoveredIn \?\? failureRecovered\(/);
		const desk = s.slice(s.indexOf('{#if inlineRollback && isFailed && rollbackNow}'));
		expect(desk.indexOf('Roll back to {rollbackDisplay}')).toBeLessThan(desk.indexOf('data-desktop-only data-action="retry"'));
	});
	it('History, Gates and Logs hand the header the head failure\'s own recovered reading, so a direct load leads with Retry too', () => {
		for (const t of ['history', 'gates', 'logs']) {
			const page = readFileSync(resolve(__dirname, `../../../routes/rollouts/[cluster]/[namespace]/[name]/${t}/+page.svelte`), 'utf8');
			expect(page, t).toMatch(/recovered(=\{|\}| )/);
			expect(page, t).toMatch(/headRecovered/);
		}
	});
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import { respond } from '$lib/demo/respond';
import { resetDemoState } from '$lib/demo/state';
import { install as installRb } from '$lib/demo/auto-rollback-fixtures';
import { install as installFilm } from '$lib/demo/film-app-fixtures';
import { install as installStress } from '$lib/demo/change-stress-fixtures';
import { installLiveSource, type FleetSource } from '$lib/components/home/sketch/fleet-source.svelte';
import { findChange, statOf, spineOf, classified } from './detail-model';
import { whereOf } from './where-model';
import { prRefOf } from './pr-ref';
import { stagesOf, prodTally } from '../stages/stages-model';
import ChangeDetail from './ChangeDetail.svelte';

let gh: { changes: { repo: string; htmlUrl: string; title?: string }[] };
beforeAll(() => {
	installRb(true); installFilm(true); installStress(true);
	resetDemoState();
	const l = JSON.parse(respond('GET', '/api/rollouts').body ?? '{}');
	gh = JSON.parse(respond('GET', '/api/github/changes?days=365').body!);
	installLiveSource({ rollouts: l.rollouts.items, environments: l.environments.items, rolloutDependencies: l.rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
});
afterAll(() => { installLiveSource(null); installStress(false); installFilm(false); installRb(false); resetDemoState(); });

/* PR numbers shift when a fixture app is added: find each case by repo + title */
const CASES: Record<string, [string, string]> = { multi: ['platform-telemetry', 'Bump the shared platform-telemetry client to v3'], held: ['checkout-api', 'Fix tax calculation for EU regions'], held2: ['payout-api', 'Add a sign-off step for payouts over the daily limit'], failed: ['search-indexer', 'Boost in-stock items in results'], rolledback: ['cart-service', 'Fix stale totals after a coupon is removed'], landed: ['orders-api', 'Fix decimal rounding in order totals'], stress: ['fleet-sdk', 'Bump the shared fleet SDK to v5'] };
const chg = (k: string) => {
	const [repo, title] = CASES[k];
	const c = gh.changes.find((x) => x.htmlUrl.includes(`/exampleco/${repo}/`) && x.title === title)!;
	return findChange('github.com/exampleco/' + c.htmlUrl.replace('https://github.com/exampleco/', '').replace('/commit/', '/'), 'incident')!;
};
const draw = (k: string, mode: 'default' | 'why' | 'better') => render(ChangeDetail, { props: { change: chg(k), scenario: 'incident', why: mode === 'why', better: mode === 'better' } as never });

describe('the PR reference, every version of the page', () => {
	/* exp/identity: default and ?opt=better carry the source in the ONE identity meta line (app with its repo · #PR / sha link · author);
	   ?opt=why keeps owner/repo#n beside the title */
	const refOf = (root: HTMLElement, mode: string) => (mode === 'why' ? root.querySelector('[data-pr-ref]') : root.querySelector('[data-meta-ref] a')) as HTMLAnchorElement;
	for (const mode of ['default', 'why', 'better'] as const) {
		it(`${mode}: a PR links its number to the PR beside its repo; a direct commit links its sha to the commit`, () => {
			const pr = draw('held', mode);
			const a = refOf(pr.container, mode);
			if (mode === 'why') expect(a.textContent!.trim()).toMatch(/^exampleco\/checkout-api#\d+$/);
			else { expect(a.textContent!.trim()).toMatch(/^#\d+$/); expect(pr.container.querySelector('[data-meta-app]')!.textContent).toContain('exampleco/checkout-api'); expect(pr.container.querySelector('[data-pr-ref]')).toBeNull(); }
			expect(a.getAttribute('href')).toBe(chg('held').prHref);
			expect(a.getAttribute('target')).toBe('_blank');
			expect(a.getAttribute('rel')).toContain('noopener');
			pr.unmount();
			const cm = draw('rolledback', mode);
			const b = refOf(cm.container, mode);
			if (mode === 'why') expect(b.textContent!.trim()).toMatch(/^cart-service@[0-9a-f]{7}$/);
			else expect(b.textContent!.trim()).toMatch(/^[0-9a-f]{7}$/);
			expect(b.getAttribute('href')).toBe(chg('rolledback').commitHref ?? chg('rolledback').prHref);
			cm.unmount();
		});
	}
	it('prRefOf: owner/repo#n for a PR, repo@7-char sha for a commit', () => {
		expect(prRefOf({ prHref: 'https://github.com/exampleco/checkout-api/pull/108', commitHref: null, prNumber: 108, refLabel: '#108' })?.text).toBe('exampleco/checkout-api#108');
		expect(prRefOf({ prHref: null, commitHref: 'https://github.com/exampleco/cart-service/commit/a10483e9b2c4d5e6f708192a3b4c5d6e7f8091a2', prNumber: null, refLabel: 'a10483e' })?.text).toBe('cart-service@a10483e');
	});
});

describe('?opt=better', () => {
	it('History is one 48px line per event, at most 6, then ONE fold row to /activity (stress fixture)', () => {
		const c = chg('stress');
		expect(spineOf(c, 'incident', classified(c, 'incident').places).length).toBeGreaterThan(6);
		const { container } = draw('stress', 'better');
		const h = container.querySelector('[data-history-compact]')!;
		expect(h.querySelectorAll('[data-ev-line]').length).toBe(6);
		const more = h.querySelectorAll('[data-history-more]');
		expect(more.length).toBe(1);
		expect(more[0].getAttribute('href')).toMatch(/\/activity$/);
		expect(h.querySelectorAll('li').length).toBe(7);
		expect(h.querySelector('[data-ev-delta], .cdh-l2, button')).toBeNull();
		expect(container.querySelector('.cdh')).toBeNull();
	});
	it('the header names the change author and History\'s Merged row names the same person', () => {
		for (const k of ['held', 'held2', 'failed', 'landed', 'multi']) {
			const c = chg(k);
			const { container, unmount } = draw(k, 'better');
			const merged = spineOf(c, 'incident', classified(c, 'incident').places).find((e) => e.kind === 'merged')!;
			const who = container.querySelector('[data-meta-author]')?.getAttribute('data-meta-author') ?? null;
			expect(who, k).toBeTruthy();
			if (who) { expect(who, k).toBe(c.author); expect(merged.who, k).toBe(who); }
			if (container.querySelector('[data-merged-by]')) expect(merged.who).not.toBe(c.author);
			unmount();
		}
	});
	it('the Change card prints the page\'s own diffstat (the PR\'s, statOf)', () => {
		const c = chg('held');
		const want = statOf(c, 'incident');
		const { container } = draw('held', 'better');
		const roll = container.querySelector('[data-change-rollup]')!.textContent!.replace(/\s+/g, ' ');
		/* statOf is the PR's own diffstat (null until GitHub answers, as in this test): the card never shows a different one */
		if (!want) expect(roll).not.toMatch(/[+]\d/);
		if (want) { expect(roll).toContain(`+${want.add} −${want.del}`); expect(roll).toContain(`${want.files} file`); }
		const card = container.querySelector('[data-commit-bare]');
		if (card && want) expect(card.textContent).toContain(`+${want.add}`);
	});
	it('Summary counts agree with the strip: same place counts, same production total', () => {
		for (const k of ['held', 'held2', 'failed', 'landed', 'multi', 'stress']) {
			const c = chg(k);
			const w = whereOf(c, 'incident');
			const prodPills = w.all.flatMap((a) => a.pills).filter((p) => p.tier === 'prod');
			const prodOf = prodPills.reduce((n, p) => n + p.places, 0);
			expect(w.counts.prod.of, k).toBe(prodOf);
			const { container, unmount } = draw(k, 'better');
			const prod = container.querySelector('[data-summary-prod] dd')?.textContent?.trim();
			if (prodOf > 1) expect(prod, k).toMatch(new RegExp(`^${w.counts.prod.n} of ${prodOf}( · \\d+ waves)?$`));
			const places = container.querySelector('[data-summary-places] dd')!.textContent!;
			expect(places, k).toContain(`${w.counts.run} of ${w.counts.of}`);
			/* a single-app change: the strip's rollup is the same pair */
			if (w.all.length === 1) expect(w.rollup).toContain(`${w.counts.run} of ${w.counts.of}`);
			unmount();
		}
	});
	it('the strip is one row per app, never two columns (r2: the default strip EnvRow boxes, one column, folds only deployed apps)', () => {
		for (const k of ['multi', 'stress', 'held']) {
			const { container, unmount } = draw(k, 'better');
			const rows = [...container.querySelectorAll('[data-better-strip] [data-env-lane]')];
			const apps = rows.map((r) => r.getAttribute('data-env-lane'));
			expect(new Set(apps).size, k).toBe(apps.length);
			expect(container.querySelector('[data-better-strip] .env-grid--rows'), k).not.toBeNull();
			expect(container.querySelector('[data-better-strip] .env-grid--pairs'), k).toBeNull();
			expect(container.querySelector('[data-better-strip]')!.closest('.card, [data-card]')).toBeNull();
			expect(container.querySelectorAll('[data-better-strip]').length).toBe(1);
			unmount();
		}
		const stress = draw('stress', 'better').container;
		expect(stress.querySelector('[data-better-strip] [data-where-more]')).not.toBeNull();
	});
	it('keeps the fluid aside marker and the default and why layouts', () => {
		expect(draw('held', 'better').container.querySelector('[data-layout="aside-fluid"]')).not.toBeNull();
		expect(draw('held', 'default').container.querySelector('[data-history-compact]')).toBeNull();
		expect(draw('held', 'why').container.querySelector('[data-where-bare]')).toBeNull();
	});
});

describe('truth (2026-12-04): one production tally, the PR\'s own author and diffstat', () => {
	it('the Summary\'s production count is the strip\'s model: n / of agree with whereOf, and the strip\'s wave marks are named when they differ ("0 of 5 · 3 waves")', () => {
		for (const k of Object.keys(CASES)) {
			const c = chg(k);
			const t = prodTally(stagesOf({ kind: 'change', change: c }, 'incident'));
			expect({ n: t.n, of: t.of }, k).toEqual(whereOf(c, 'incident').counts.prod);
		}
		const held = prodTally(stagesOf({ kind: 'change', change: chg('held') }, 'incident'));
		expect(held).toEqual({ n: 0, of: 5, marks: 3 });
		for (const mode of ['default', 'better'] as const) {
			const r = draw('held', mode);
			expect(r.container.querySelector('[data-summary-prod] dd')!.textContent!.trim(), mode).toBe('0 of 5 · 3 waves');
			if (mode === 'default') expect(r.container.querySelectorAll('[data-stage-row^="checkout-api|prod|wave"]').length).toBe(held.marks);
			r.unmount();
		}
	});
	it('every version names the PR\'s author (c.author), never the deploy range\'s; the range\'s own commit is by the same person', () => {
		const c = chg('held');
		expect(c.author).toBe('paul-stevens');
		for (const mode of ['default', 'why', 'better'] as const) {
			const r = draw('held', mode);
			expect(mode === 'why' ? r.container.querySelector('[data-people]')!.getAttribute('data-people-name') : r.container.querySelector('[data-meta-author]')!.getAttribute('data-meta-author'), mode).toBe('paul-stevens');
			expect(r.container.textContent, mode).not.toContain('sam-oliver');
			r.unmount();
		}
	});
	it('the PR fixture pins #108\'s diffstat (seeded by its merge commit, so a PR renumbering cannot move it): +24 −6, 1 file', () => {
		const c = chg('held');
		const n = c.prNumber;
		const pull = JSON.parse(respond('GET', `/api/github/pulls/exampleco/checkout-api/${n}`).body!);
		expect({ add: pull.additions, del: pull.deletions, files: pull.changedFiles, author: pull.author }).toEqual({ add: 24, del: 6, files: 1, author: 'paul-stevens' });
		installLiveSource(null);
		try { expect(statOf(c, 'incident')).toEqual({ add: 24, del: 6, files: 1 }); } finally {
			installLiveSource({ rollouts: JSON.parse(respond('GET', '/api/rollouts').body!).rollouts.items, environments: JSON.parse(respond('GET', '/api/rollouts').body!).environments.items, rolloutDependencies: JSON.parse(respond('GET', '/api/rollouts').body!).rolloutDependencies, kustomizations: [], kruiseRollouts: [], changes: gh.changes, changesState: 'ok', healthChecks: null, github: { configured: true, connected: true, login: 'danielreed' }, me: 'danielreed', now: new Date() } as unknown as FleetSource);
		}
	});

	it('review r2: a tier not reached draws one hollow ring per wave, the same count the Summary prints (held: prod 3 waves)', () => {
		const r = draw('held', 'better');
		const st = stagesOf({ kind: 'change', change: chg('held') }, 'incident');
		const prodPill = r.container.querySelector('[data-better-strip] [data-env-box][data-stage-tile$="|prod"]')!;
		expect(prodPill.querySelectorAll('[data-stage-row]').length).toBe(prodTally(st).marks);
		expect(r.container.querySelector('[data-summary-prod]')!.textContent).toContain(`${prodTally(st).marks} waves`);
		r.unmount();
	});
	it('review r2: the rolled-back change tells its rollback in History, with its place, newest first', () => {
		const r = draw('rolledback', 'better');
		const rows = [...r.container.querySelectorAll('[data-history-compact] [data-ev]')];
		expect(rows[0].getAttribute('data-ev')).toBe('rollback');
		expect(rows[0].textContent).toMatch(/Rolled back/);
		expect(rows[0].textContent).toMatch(/prod/i);
		const failed = rows.find((x) => x.getAttribute('data-ev') === 'failed')!;
		expect(failed.textContent).toMatch(/prod/i);
		r.unmount();
	});
	it('review r2: a place event says its env once (the chip), never "Held in staging" + STAGING', () => {
		const r = draw('held', 'better');
		const held = r.container.querySelector('[data-history-compact] [data-ev="held"], [data-history-compact] [data-ev="waiting"]')!;
		expect(held.querySelector('[data-ev-verb]')!.textContent!.trim()).toBe('Held');
		expect(held.textContent!.match(/staging/gi)?.length).toBe(1);
		r.unmount();
	});
	it('review r2: the tier is "prod" in the Summary (never "production")', () => {
		for (const k of ['held', 'multi', 'rolledback']) {
			const r = draw(k, 'better');
			expect(r.container.querySelector('[data-summary-better]')!.textContent).not.toMatch(/production/i);
			r.unmount();
		}
	});
});


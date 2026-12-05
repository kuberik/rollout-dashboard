import { describe, expect, it } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import AppBuilds from './AppBuilds.svelte';

/** overview-film (builds lane): the build row as the landing film draws it. mark · id · title #PR · author · NEW (exp/identity: the change's one spelling); the lag and the age live in the
 *  stop's disclosure, never as columns on the row. */
const stop = (build: string, index: number, title: string, pr: number) => ({ key: build, build, title, author: 'Mark Collins', created: null, age: '2h', ageLabel: 'built 2h ago', pr, sha: null, index, custom: false, places: [], deployTo: [] });
const props = () => ({ stops: [stop('4.46.0', 0, 'Add Apple Pay to checkout', 112), stop('4.45.0', 1, 'Show saved cards first', 108)], places: [], view: () => ({}) as never, onDeploy: () => {} });

describe('AppBuilds build rows (film)', () => {
	it('the newest build no place runs carries the NEW chip after its change: the title, then #PR · author (exp/identity)', () => {
		const { container } = render(AppBuilds, { props: props() });
		const rows = container.querySelectorAll('button.stop');
		expect(rows[0].classList.contains('newest')).toBe(true);
		expect(rows[0].querySelector('.s-ttl .cid-title')?.textContent).toBe('Add Apple Pay to checkout');
		expect(rows[0].querySelector('.s-ttl [data-meta-ref]')?.textContent).toBe('#112');
		expect(rows[0].querySelector('.s-ttl [data-meta-author]')?.textContent).toContain('Mark Collins');
		expect(rows[0].textContent).toMatch(/new/i);
		expect(rows[1].classList.contains('newest')).toBe(false);
		expect(rows[1].textContent).not.toMatch(/\bnew\b/i);
	});
	it('no lag word and no age on the row itself', () => {
		const { container } = render(AppBuilds, { props: props() });
		for (const b of container.querySelectorAll('button.stop')) {
			expect(b.textContent).not.toMatch(/Newest|behind|built 2h ago/);
		}
	});
	it('the disclosure says the age and the lag', async () => {
		const { container } = render(AppBuilds, { props: props() });
		await fireEvent.click(container.querySelectorAll('button.stop')[1]);
		expect(container.querySelector('[data-stop-facts]')?.textContent).toBe('built 2h ago · 1 build behind');
	});
});

describe('AppBuilds ledger (film round 3)', () => {
	it('a build no place runs is id only on the row (its title stays in the disclosure) and carries no film rollup failing part', async () => {
		const { container } = render(AppBuilds, { props: { ...props(), film: true } });
		const rows = container.querySelectorAll('button.stop');
		expect(rows[1].classList.contains('empty')).toBe(true);
		expect(rows[1].querySelector('.s-ttl')).not.toBeNull(); // hidden by CSS at every width (.stop.empty:not(.newest) .s-ttl)
		expect(container.querySelector('[data-failing-part]')).toBeNull();
		expect(container.querySelector('[data-builds-rollup]')?.textContent).toBe('0 of 0 on the newest'); // r6: the phone's words at every width (text budget)
		await fireEvent.click(rows[1]);
		/* 2026-12-04: film opens a floating popover, never an in-card disclosure (AppBuilds.popover.svelte.test.ts) */
		/* exp/identity: the head is the change's one spelling, title over #PR · author */
		expect(container.querySelector('[data-build-pop-title] .cid-title')?.textContent).toBe('Show saved cards first');
		expect(container.querySelector('[data-build-pop-title] [data-meta-ref]')?.textContent).toBe('#108');
		expect(container.querySelector('[data-build-pop-facts] [data-build-pop-who]')).toBeNull();
		/* r5c phone B3: no version beside the change title; the build id leads the facts line */
		expect(container.querySelector('.bp-head')?.textContent).not.toContain('4.45.0');
		expect(container.querySelector('[data-build-pop-facts] [data-build-pop-id]')?.textContent).toBe('4.45.0');
	});
	it('every ledger row ends in one 28px slot (source pin)', async () => {
		const { readFileSync } = await import('node:fs');
		const b = readFileSync('src/lib/components/new/app/AppBuilds.svelte', 'utf8');
		const p = readFileSync('src/lib/components/new/app/PlaceRow.svelte', 'utf8');
		expect(b).toContain('.ledger.film .stop { grid-template-columns: 16px minmax(0, 1fr) 28px;');
		expect(b).toContain('.ledger.film .fold-row { grid-template-columns: 16px minmax(0, 1fr) auto 28px;');
		expect(p).toContain('.pl.film { grid-template-columns: 16px minmax(0, 1fr) auto auto 28px;');
		expect(p).toContain('.pl.film .pl-word { grid-column: 4; text-align: right; white-space: nowrap; }');
	});
});

describe('AppBuilds titles (film r5, Luka 2026-12-04: "show PR titles only on builds that are not settled everywhere")', () => {
	const pl = (href: string, label: string) => ({ state: 'healthy', holdReason: null, heldBuilds: [], upstreamFailed: null, place: label, label, env: 'production', tier: 'production', href }) as never;
	const row = (group: string, href: string, label: string) => ({ group, state: group === 'rest' ? 'healthy' : 'checking', tier: 'production', app: 'shipping-api', href, env: 'production', label }) as never;
	const a = pl('/a', 'us-east-1'), b = pl('/b', 'dev');
	const groups: Record<string, string> = { '/a': 'rest', '/b': 'flight' };
	const view = (p: { href: string; label: string }) => ({ row: row(groups[p.href], p.href, p.label), pinned: false, approve: null, slipAction: null, toggle: null, open: false });
	const stops = [{ ...stop('3.28.0', 0, 'Add tracking links', 41), places: [b] }, { ...stop('3.26.0', 2, 'Quote rates in parallel', 38), places: [a] }];
	it('a build every place runs at rest is id only; a build with a place still moving keeps its title', () => {
		const { container } = render(AppBuilds, { props: { stops, places: [a, b], view, onDeploy: () => {}, film: true } as never });
		const rows = container.querySelectorAll('button.stop');
		expect(rows[0].querySelector('.s-ttl')?.textContent).toContain('Add tracking links');
		expect(rows[1].querySelector('.s-ttl')).toBeNull();
	});
	it('the default page keeps every title', () => {
		const { container } = render(AppBuilds, { props: { stops, places: [a, b], view, onDeploy: () => {} } as never });
		expect(container.querySelectorAll('button.stop')[1].querySelector('.s-ttl')?.textContent).toContain('Quote rates in parallel');
	});
});


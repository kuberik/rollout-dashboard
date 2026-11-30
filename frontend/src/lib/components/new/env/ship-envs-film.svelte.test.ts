/* ship-envs 2026-11-30 (film treatment): the env pages spend one primary, draw no filler line, and never truncate a gangway title. */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import AttentionCard from '../../AttentionCard.svelte';
import { attentionModel } from '$lib/view-models/attention';
import EnvTile from '../EnvTile.svelte';
import GangwayTile from './GangwayTile.svelte';
import type { EnvTile as Tile } from '../environments-page';

describe('AttentionCard quiet', () => {
	const rb = (quiet: boolean) => {
		const model = attentionModel({ state: 'failed', age: '5h', tier: 'prod', title: 'x' });
		return render(AttentionCard, { props: { model, href: '/x', id: { name: 'orders-hub' }, rollbackHref: '/x/rollback', openHref: '/x', quiet } as never }).container.querySelector('[data-action="rollback"]')!.className;
	};
	it('Roll back is the blue primary by default', () => expect(rb(false)).toContain('btn-primary'));
	it('on a page whose banner owns the primary, Roll back is outlined', () => {
		expect(rb(true)).toContain('btn-secondary');
		expect(rb(true)).not.toContain('btn-primary');
	});
});

describe('environment tile', () => {
	const tile = (builds: number) => ({
		key: 'dev', name: 'Dev', href: '/envs/dev', places: 2, apps: 2, failing: 0, waiting: 0, yours: 0, moving: 0, rest: 2,
		mark: 'healthy', lead: { text: 'All healthy', ink: 'muted' }, parts: [], calm: true, label: 'dev',
		arriving: { builds, apps: builds ? ['orders-api'] : [] }, last: null, regions: null
	}) as unknown as Tile;
	it('nothing arriving draws no line', () => {
		const { container } = render(EnvTile, { tile: tile(0) });
		expect(container.querySelector('[data-arriving]')).toBeNull();
		expect(container.textContent).not.toContain('Nothing arriving');
	});
	it('arriving builds read as a count', () => {
		const { container } = render(EnvTile, { tile: tile(2) });
		expect(container.querySelector('[data-arriving]')?.textContent).toContain('2 arriving');
	});
});

describe('gangway tile footer', () => {
	it('prints the whole commit title, no truncation', () => {
		const title = 'Bump base image to node:20-alpine and tune GC settings for the worker pool';
		const tile = { app: 'hello-world', href: '/apps/hello-world', count: '1 change', hold: null, cells: [], foot: { title, ref: '#40', age: '29m', ageLabel: 'since merge', ageTitle: '' } };
		const { container } = render(GangwayTile, { tile: tile as never });
		const foot = container.querySelector('[data-gangway-foot]')!;
		expect(foot.textContent).toContain(title);
		expect(foot.querySelector('.truncate')).toBeNull();
	});
});

describe('environments review fixes (ship-envs AD r1)', () => {
	const tile = { key: 'prod', name: 'Production', href: '/envs/prod', places: 2, apps: 2, failing: 0, waiting: 0, yours: 0, moving: 0, rest: 2,
		mark: 'rest', lead: { text: 'All 2 healthy', ink: 'muted' }, parts: [], calm: true, label: 'prod', arriving: { builds: 0, apps: [] },
		last: { app: 'a-very-long-application-name-that-must-wrap', build: 'abc', age: '4m', word: null, you: false, author: null, href: '/x' },
		regions: { cells: [], healthy: 12, held: null, waiting: { regions: 4, because: 'waiting for us-east-1' } } } as unknown as Tile;
	it('the waiting fold comes before the healthy fold, and the footer names itself to a reader only', () => {
		const { container } = render(EnvTile, { tile });
		const folds = [...container.querySelectorAll('.et-region.more')].map((e) => e.textContent ?? '');
		expect(folds[0]).toContain('waiting');
		expect(folds[1]).toContain('healthy');
		expect(container.querySelector('.et-ft .sr-only')?.textContent).toBe('Last deploy');
		expect(container.querySelector('.et-ft [aria-hidden="true"]')).not.toBeNull();
	});
});

describe('env page review fixes (ship-envs AD r1)', () => {
	it('appLead: the card leads with the app at name size, the commit title under it, whole', () => {
		const model = attentionModel({ state: 'failed', age: '5h', tier: 'prod', title: 'Fix stale totals after a coupon is removed from the basket page' });
		const { container } = render(AttentionCard, { props: { model, href: '/x', id: { name: 'catalog-sync' }, appLead: true } as never });
		expect(container.querySelector('[data-app-lead]')?.textContent).toContain('catalog-sync');
		expect(container.querySelector('.ac-title')).toBeNull();
		expect(container.textContent).toContain('Fix stale totals after a coupon is removed from the basket page');
	});
	it('without appLead the card keeps the commit title as its headline', () => {
		const model = attentionModel({ state: 'failed', age: '5h', tier: 'prod', title: 'Fix it' });
		const { container } = render(AttentionCard, { props: { model, href: '/x', id: { name: 'catalog-sync' } } as never });
		expect(container.querySelector('[data-app-lead]')).toBeNull();
		expect(container.querySelector('.ac-title')?.textContent).toBe('Fix it');
	});
});

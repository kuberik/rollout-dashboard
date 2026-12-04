import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';

/* ?opt=film&build=b resolves a build's change page from the identity /changes prints; the unit fixture names one PR build */
vi.mock('../data', async (orig) => ({
	...(await orig<typeof import('../data')>()),
	buildIdentity: (b: string | null | undefined) => (b === '4.46.0' || b === '4.44.0' ? { pr: 112, title: 'Add Apple Pay to checkout', author: 'Mark Collins', href: 'https://github.com/acme/shop/pull/112', repo: 'shop' } : null),
	rangeOfBuild: (_h: string, b: string) => (b === '4.46.0' ? { commits: Array.from({ length: 7 }, (_, i) => ({ sha: `abc123${i}`, title: `Commit ${i}`, author: 'Mark Collins' })) } : null)
}));
const { default: AppBuilds } = await import('./AppBuilds.svelte');

/** app page ?opt=film, Luka 2026-12-04: "it's weird how the build is expanded to show more details. the whole builds card is then weirdly
 *  animated". No in-card accordion: (a) a floating popover, (b) the row links to its change page. */
const stop = (build: string, index: number, title: string | null, pr: number | null, deployTo: unknown[] = []) => ({ key: build, build, title, author: 'Mark Collins', created: null, age: '2h', ageLabel: 'built 2h ago', pr, index, custom: false, places: [], deployTo });
const target = { href: '/rollouts/hub/shop-staging/shop', place: 'staging', label: 'staging', state: 'healthy', heldBuilds: [] };
const props = (buildOpen: 'a' | 'b' = 'a', onDeploy = () => {}) => ({
	film: true,
	buildOpen,
	stops: [stop('4.46.0', 0, 'Add Apple Pay to checkout', 112, [target]), stop('4.45.0', 1, 'Show saved cards first', null)],
	places: [{ href: '/rollouts/hub/shop-dev/shop', state: 'healthy', heldBuilds: [] }] as never,
	view: () => ({}) as never,
	onDeploy
});
/** the card's in-flow DOM with the floating popover taken out and the toggle's own state attribute ignored */
const flow = (root: Element) => {
	const c = root.querySelector('[data-ledger]')!.cloneNode(true) as Element;
	c.querySelectorAll('[data-build-pop]').forEach((n) => n.remove());
	c.querySelectorAll('[aria-expanded]').forEach((n) => n.removeAttribute('aria-expanded'));
	return c.innerHTML.replace(/<!---->/g, '');
};

describe('AppBuilds build details, option a (popover)', () => {
	it('opening a build changes nothing in the card: no in-flow element is added, removed or resized; the popover floats', async () => {
		const { container } = render(AppBuilds, { props: props('a') as never });
		const before = flow(container);
		const row = container.querySelectorAll<HTMLButtonElement>('button.stop')[1];
		await fireEvent.click(row);
		const pop = container.querySelector<HTMLElement>('[data-build-pop]')!;
		expect(pop).not.toBeNull();
		expect(pop.style.position).toBe('fixed');
		expect(flow(container)).toBe(before);
		expect(container.querySelector('.disc')).toBeNull();
		/* no card-height or chevron animation in film */
		for (const cv of container.querySelectorAll('.s-cv')) expect(cv.getAttribute('class')).not.toMatch(/transition|rotate/);
		expect(row.getAttribute('aria-expanded')).toBe('true');
		expect(row.getAttribute('aria-haspopup')).toBe('dialog');
	});
	it('shows the build as structured facts: author, age, lag; Deploy and Open change where they exist; no head repeating the row\'s #PR title (r5b)', async () => {
		const { container } = render(AppBuilds, { props: props('a') as never });
		const row = container.querySelectorAll('button.stop')[0];
		/* exp/identity: the row spells the change once, title then #PR · author */
		expect(row.querySelector('.s-ttl .cid-title')?.textContent).toBe('Add Apple Pay to checkout');
		expect(row.querySelector('.s-ttl [data-meta-ref]')?.textContent).toBe('#112');
		await fireEvent.click(row);
		const pop = container.querySelector('[data-build-pop]')!;
		expect(pop.querySelector('[data-build-pop-title]')).toBeNull();
		expect(pop.textContent).not.toContain('Add Apple Pay to checkout');
		expect(pop.querySelector('[data-build-pop-facts]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('built 2h ago Newest'); // the author is on the row's meta line (each fact once)
		expect(pop.querySelector('[data-build-pop-deploy]')?.textContent).toBe('Deploy'); // CLAUDE.md (e): the bare verb; the place is the aria-label/title
		expect(pop.querySelector('[data-build-pop-deploy]')?.getAttribute('aria-label')).toContain('to staging');
		expect(pop.querySelector('[data-build-pop-change]')?.getAttribute('href')).toMatch(/\/changes\/github\.com\/acme\/shop\/pull\/112$/);
	});
	it('Escape closes it and returns focus to the build row; one popover at a time', async () => {
		const { container } = render(AppBuilds, { props: props('a') as never });
		const [r0, r1] = container.querySelectorAll<HTMLButtonElement>('button.stop');
		await fireEvent.click(r0);
		await fireEvent.click(r1);
		expect(container.querySelectorAll('[data-build-pop]').length).toBe(1);
		expect(container.querySelector('[data-build-pop]')?.getAttribute('data-build-pop')).toBe('4.45.0');
		await fireEvent.keyDown(document, { key: 'Escape' });
		expect(container.querySelector('[data-build-pop]')).toBeNull();
		expect(document.activeElement).toBe(r1);
		expect(r1.getAttribute('aria-expanded')).toBe('false');
	});
	it('Deploy hands the build and its target to the page and closes the popover', async () => {
		const onDeploy = vi.fn();
		const { container } = render(AppBuilds, { props: props('a', onDeploy) as never });
		await fireEvent.click(container.querySelectorAll('button.stop')[0]);
		await fireEvent.click(container.querySelector('[data-build-pop-deploy]')!);
		expect(onDeploy).toHaveBeenCalledWith(target, '4.46.0');
		expect(container.querySelector('[data-build-pop]')).toBeNull();
	});
});

describe('AppBuilds build details, option b (navigate)', () => {
	it('a build with a PR is a link to its change page, as the Changes pages link it', () => {
		const { container } = render(AppBuilds, { props: props('b') as never });
		const link = container.querySelector<HTMLAnchorElement>('li[data-truth-build="4.46.0"] > a.stop')!;
		expect(link).not.toBeNull();
		expect(link.getAttribute('href')).toMatch(/\/changes\/github\.com\/acme\/shop\/pull\/112$/);
		expect(link.getAttribute('aria-label')).toBe('4.46.0, Newest, #112 Add Apple Pay to checkout, open its change');
	});
	it('a build without a PR keeps the popover (no change page to go to)', async () => {
		const { container } = render(AppBuilds, { props: props('b') as never });
		const row = container.querySelector<HTMLButtonElement>('li[data-truth-build="4.45.0"] > button.stop')!;
		expect(row).not.toBeNull();
		await fireEvent.click(row);
		expect(container.querySelector('[data-build-pop]')?.getAttribute('data-build-pop')).toBe('4.45.0');
	});
});

const foldProps = (buildOpen: 'a' | 'b' = 'a') => {
	const p = props(buildOpen);
	/* four builds no place runs between the newest and the last: foldLedger folds them into one row */
	const mid = ['4.44.0', '4.43.0', '4.42.0', '4.41.0'].map((b, i) => stop(b, i + 1, `Change ${b}`, i === 0 ? 112 : null));
	return { ...p, stops: [p.stops[0], ...mid, stop('4.40.0', 5, 'Old', null)] };
};

describe('AppBuilds popover content', () => {
	it('has no places list (the ledger draws them under the row); commits render, five then "+N more"', async () => {
		const { container } = render(AppBuilds, { props: props('a') as never });
		await fireEvent.click(container.querySelectorAll('button.stop')[0]);
		const pop = container.querySelector('[data-build-pop]')!;
		expect(pop.querySelector('[data-build-pop-places]')).toBeNull();
		expect(pop.querySelector('.bp-places')).toBeNull();
		expect(pop.querySelectorAll('[data-commit-row]').length).toBe(5);
		expect(pop.querySelector('[data-build-pop-more]')?.textContent).toBe('+2 more');
	});
	it('a build whose range is unknown shows no commits block', async () => {
		const { container } = render(AppBuilds, { props: props('a') as never });
		await fireEvent.click(container.querySelectorAll('button.stop')[1]);
		expect(container.querySelector('[data-build-pop-commits]')).toBeNull();
	});
});

describe('AppBuilds fold, film', () => {
	it('opens a popover listing the folded builds and adds nothing to the card flow', async () => {
		const { container } = render(AppBuilds, { props: foldProps('a') as never });
		const fold = container.querySelector<HTMLButtonElement>('.fold-row')!;
		expect(fold.textContent).toContain('4 builds not running anywhere');
		const before = flow(container);
		await fireEvent.click(fold);
		const pop = container.querySelector('[data-build-pop="fold"]')!;
		expect(pop).not.toBeNull();
		expect(pop.querySelectorAll('[data-fold-row]').length).toBe(4);
		expect(flow(container)).toBe(before);
		expect(fold.getAttribute('aria-haspopup')).toBe('dialog');
		expect(fold.getAttribute('aria-expanded')).toBe('true');
		/* a build with a PR links to its change page, one without is plain */
		expect(pop.querySelector('a[data-fold-row]')?.getAttribute('href')).toMatch(/pull\/112$/);
		expect(pop.querySelectorAll('a[data-fold-row]').length).toBe(1);
		/* r5b AD B3: one line per row (the title truncates, whole title in its tooltip), title then #PR, and no "+N more" */
		for (const r of pop.querySelectorAll('[data-fold-row]')) expect(r.classList.contains('bp-one')).toBe(true);
		const linked = pop.querySelector('a[data-fold-row]')!;
		expect(linked.querySelector('.bp-ttl')?.getAttribute('title')).toBe('Change 4.44.0');
		expect(linked.textContent).toMatch(/Change 4\.44\.0\s*#112/);
		expect(pop.querySelector('[data-build-pop-more]')).toBeNull();
		/* r5c phone B3 (identity): a fold row is a build row and carries its author */
		expect(linked.querySelector('[data-fold-who]')?.getAttribute('title')).toBe('Mark Collins');
		await fireEvent.keyDown(document, { key: 'Escape' });
		expect(container.querySelector('[data-build-pop]')).toBeNull();
		expect(document.activeElement).toBe(fold);
	});
});

/* the sheet leaves with its fly-out transition; closed state = the row no longer reports expanded */
const popKeyClosed = () => document.body.querySelector('button.stop[aria-expanded="true"]') === null;

describe('AppBuilds phone sheet', () => {
	it('below 640px the popover is a bottom sheet in the product shell: scrim and close button close it, focus returns to the row', async () => {
		const prev = window.innerWidth;
		const prevMq = window.matchMedia;
		/* jsdom has no Web Animations: the sheet's fly/fade transitions need a stub */
		(Element.prototype as never as { animate: unknown }).animate = () => ({ onfinish: null, cancel() {}, finished: Promise.resolve() });
		window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as never;
		Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
		try {
			const { container } = render(AppBuilds, { props: props('a') as never });
			const row = container.querySelectorAll<HTMLButtonElement>('button.stop')[0];
			await fireEvent.click(row);
			const sheet = document.body.querySelector<HTMLElement>('[data-build-sheet]')!;
			expect(sheet).not.toBeNull();
			expect(sheet.getAttribute('aria-modal')).toBe('true');
			expect(sheet.className).toMatch(/inset-x-2 bottom-2/);
			expect(sheet.className).toMatch(/bg-overlay/);
			expect(document.body.querySelector('[data-build-pop-scrim]')).not.toBeNull();
			await fireEvent.click(document.body.querySelector('[data-build-pop-scrim]')!);
			expect(popKeyClosed()).toBe(true);
			expect(document.activeElement).toBe(row);
		} finally {
			Object.defineProperty(window, 'innerWidth', { value: prev, configurable: true });
			window.matchMedia = prevMq;
		}
	});
});

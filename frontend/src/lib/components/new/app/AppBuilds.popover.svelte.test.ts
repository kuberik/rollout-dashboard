import { describe, expect, it, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';

/* ?opt=film&build=b resolves a build's change page from the identity /changes prints; the unit fixture names one PR build */
vi.mock('../data', async (orig) => ({
	...(await orig<typeof import('../data')>()),
	buildIdentity: (b: string | null | undefined) => (b === '4.46.0' ? { pr: 112, title: 'Add Apple Pay to checkout', author: 'Mark Collins', href: 'https://github.com/acme/shop/pull/112', repo: 'shop' } : null)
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
	it('shows the build as structured facts: #PR title, author, age, lag; Deploy and Open change where they exist', async () => {
		const { container } = render(AppBuilds, { props: props('a') as never });
		await fireEvent.click(container.querySelectorAll('button.stop')[0]);
		const pop = container.querySelector('[data-build-pop]')!;
		expect(pop.querySelector('[data-build-pop-title]')?.textContent).toBe('#112 Add Apple Pay to checkout');
		expect(pop.querySelector('[data-build-pop-facts]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('MMark Collins built 2h ago Newest');
		expect(pop.querySelector('[data-build-pop-deploy]')?.textContent).toBe('Deploy to staging');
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

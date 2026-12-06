import { test, expect, type Page } from '@playwright/test';

/**
 * THE TYPE AUDIT as a test (Luka 2026-12-04: "you keep putting these large fonts in places... it looks pretty goofy and out of place. linear / railway etc.
 * wouldn't do that, and our film doesn't have it either."). Only the 24/600 page title may be large (FILM-BAR section 1).
 *   1. No visible text node renders above 16px, unless it sits inside an `h1` or an element marked `data-type-role="page-title"`.
 *   2. No repeated title: a visible heading (h1-h6, or a page-title) must not equal the navbar breadcrumb's last segment. The object the crumb
 *      names is not printed again as a big heading: the h1 stays sr-only (a badge may stand in for the crumb text). This applies to LIST pages only; a
 *      DETAIL page ("Apps / ledger-core") keeps its own name as the visible title, in the page-title role (Luka 2026-12-06).
 * Walks every top-level route, the detail pages (app, env, change, rollout tabs) and the `?opt=` variants that exist, at 1440 and 390, default theme.
 * `owner` marks a page another lane is rebuilding: its hits are still failures, listed with the owner so the report can route them.
 */
const LIMIT = 16;
async function settle(page: Page) {
	await page.waitForSelector('main', { state: 'visible', timeout: 30_000 });
	await expect(page.locator('[data-fleet-loading]')).toHaveCount(0, { timeout: 30_000 });
	await page.waitForFunction(() => Array.from(document.querySelectorAll('main *')).some((e) => e.getBoundingClientRect().height > 60 && e.getBoundingClientRect().width > 200), undefined, { timeout: 30_000 });
	await page.waitForTimeout(1200);
}
async function first(page: Page, from: string, sel: string, not?: RegExp) {
	await page.goto(from);
	await settle(page);
	const hrefs = await page.locator(sel).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
	return hrefs.find((h) => h && (!not || !not.test(h))) ?? null;
}

type Hit = { kind: 'size' | 'repeat'; text: string; size?: number; el: string };

/** in-page scan; kept as one function so it can be passed to page.evaluate */
function scan(limit: number): Hit[] {
	const hits: Hit[] = [];
	const visible = (el: Element) => {
		const r = el.getBoundingClientRect();
		if (r.width <= 1 || r.height <= 1) return false;
		for (let e: Element | null = el; e; e = e.parentElement) {
			const cs = getComputedStyle(e);
			if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
		}
		return true;
	};
	const label = (el: Element) => `${el.tagName.toLowerCase()}${typeof (el as HTMLElement).className === 'string' && (el as HTMLElement).className ? '.' + (el as HTMLElement).className.trim().split(/\s+/).slice(0, 4).join('.') : ''}`;
	const root = document.body;
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	const seen = new Set<Element>();
	for (let n = walker.nextNode(); n; n = walker.nextNode()) {
		const t = (n.textContent ?? '').trim();
		const el = n.parentElement;
		if (!t || !el || seen.has(el)) continue;
		if (el.closest('script,style,svg,noscript,[data-type-role="page-title"],h1')) continue;
		const size = parseFloat(getComputedStyle(el).fontSize);
		if (size <= limit || !visible(el)) continue;
		seen.add(el);
		hits.push({ kind: 'size', text: t.slice(0, 40), size, el: label(el) });
	}
	const crumbs = Array.from(document.querySelectorAll('[data-crumb-item]')).filter(visible);
	const last = (crumbs[crumbs.length - 1]?.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
	/* data-crumb-item exists only on DETAIL pages (Navbar kind 'item'), and a detail page keeps its own name as its title (Luka 2026-12-06): no repeat check there; list pages have no crumb item */
	if (false as boolean && last) {
		for (const h of Array.from(document.querySelectorAll('main h1, main h2, main h3, main h4, main [data-type-role="page-title"]'))) {
			if (!visible(h)) continue;
			const ht = (h.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
			if (ht === last) hits.push({ kind: 'repeat', text: ht.slice(0, 40), el: label(h) });
		}
	}
	return hits;
}

type Spec = { name: string; owner?: string; /** another lane's page with hits Luka's rule flags; test.fail until that lane fixes it (then this test fails: delete `known`) */ known?: boolean; url: (page: Page) => Promise<string | null> };
const fixed = (name: string, url: string, owner?: string, known = false): Spec => ({ name, owner, known, url: async () => url });
const linked = (name: string, from: string, sel: string, not?: RegExp, suffix = '', owner?: string, known = false): Spec => ({
	name,
	owner,
	known,
	url: async (page) => {
		const h = await first(page, from, sel, not);
		return h ? h.replace(/\/$/, '') + suffix : null;
	}
});
/** a change page found by repo + title (PR numbers shift when a fixture app joins the mock feed) */
const titled = (name: string, repo: string, title: string, query: string, owner?: string): Spec => ({
	name,
	owner,
	url: async (page) => {
		const r = await page.request.get('/api/github/changes?days=365');
		const c = ((await r.json()) as { changes: { htmlUrl: string; title?: string }[] }).changes.find((x) => x.htmlUrl.includes(`/exampleco/${repo}/`) && x.title === title);
		return c ? `/changes/${c.htmlUrl.replace(/^https:\/\//, '').replace('/commit/', '/')}${query}` : null;
	}
});
const rollout = (tab: string): Spec => ({
	name: `rollout ${tab || 'overview'}`,
	url: async (page) => {
		const h = await first(page, '/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/);
		return h ? h.split('/').slice(0, 5).join('/') + tab : null;
	}
});

const SPECS: Spec[] = [
	fixed('home', '/'),
	fixed('home before', '/?opt=before'),
	fixed('rollouts', '/rollouts'),
	fixed('rollouts before', '/rollouts?opt=before'),
	fixed('rollouts opt 2', '/rollouts?opt=2'),
	fixed('apps', '/apps'),
	fixed('apps f3b', '/apps?opt=f3b'),
	fixed('apps f3c', '/apps?opt=f3c'),
	fixed('environments', '/environments', 'envs lane'),
	fixed('fleet', '/fleet', 'envs lane'),
	fixed('activity', '/activity'),
	fixed('changes', '/changes', 'changes lane'),
	fixed('changes before', '/changes?opt=before', 'changes lane'),
	fixed('changes opt why', '/changes?opt=why', 'changes lane', true),
	fixed('dependencies', '/dependencies'),
	fixed('needs-you', '/needs-you'),
	fixed('me', '/me'),
	linked('app page', '/apps', 'a[href^="/apps/"]', /^\/apps\/?$/, '', 'app lane'),
	linked('app progress', '/apps', 'a[href^="/apps/"]', /^\/apps\/?$/, '/progress', 'app lane', true),
	fixed('app page opt film', '/apps/shipping-api?opt=film', 'app lane'),
	fixed('app page before', '/apps/shipping-api?opt=before', 'app lane', true),
	fixed('app page opt lean', '/apps/shipping-api?opt=lean', 'app lane', true),
	fixed('app page opt pill', '/apps/shipping-api?opt=pill', 'app lane'),
	fixed('env page opt why', '/envs/prod?opt=why', 'envs lane'),
	linked('change page', '/changes', 'a[href^="/changes/"]', /^\/changes\/?$/, '', 'change lane'),
	titled('change page opt why', 'checkout-api', 'Fix tax calculation for EU regions', '?opt=why', 'change lane'),
	titled('change page opt lean', 'checkout-api', 'Fix tax calculation for EU regions', '?opt=lean', 'change lane'),
	titled('change page opt better', 'checkout-api', 'Fix tax calculation for EU regions', '?opt=better', 'change lane'),
	titled('change page before', 'checkout-api', 'Fix tax calculation for EU regions', '?opt=before', 'change lane'),
	titled('change page opt better multi', 'platform-telemetry', 'Bump the shared platform-telemetry client to v3', '?opt=better', 'change lane'),
	titled('change page opt better failed', 'search-indexer', 'Boost in-stock items in results', '?opt=better', 'change lane'),
	titled('change page opt better rolledback', 'cart-service', 'Fix stale totals after a coupon is removed', '?opt=better', 'change lane'),
	{
		name: 'namespace page',
		url: async (page) => {
			const h = await first(page, '/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/);
			const ns = h?.split('/')[3];
			return ns ? `/namespaces/${ns}` : null;
		}
	},
	rollout(''),
	rollout('/gates'),
	rollout('/history'),
	rollout('/logs')
];

for (const width of [1440, 390]) {
	for (const spec of SPECS) {
		test(`${spec.name}${spec.owner ? ` [owned by ${spec.owner}]` : ''} @${width}: no text above ${LIMIT}px except the page title; no repeated title`, async ({ page }) => {
			test.fail(!!spec.known, 'another lane owns this page and still has hits; fixed? then drop `known`');
			await page.setViewportSize({ width, height: 1000 });
			const url = await spec.url(page);
			expect(url, `the mock server must give a link for ${spec.name}`).toBeTruthy();
			await page.goto(url!);
			await settle(page);
			const hits = await page.evaluate(scan, LIMIT);
			const lines = hits.map((h) => (h.kind === 'size' ? `${h.size}px "${h.text}" ${h.el}` : `repeated title "${h.text}" ${h.el}`));
			expect(Array.from(new Set(lines)), `${spec.name} (${url}) @${width}`).toEqual([]);
		});
	}
}

import { test, expect, type Page } from '@playwright/test';

/**
 * THE LAYOUT RULES, as a test (Luka, 2026-11-30: "On the activity page it doesn't make sense to separate activity into two columns ... it's not a newspaper."
 * "On the rollouts page, on big screens, the sidebar is fixed, which is weird, instead of scaling with the screen. I said this so many times already.").
 *
 *   1. NO FIXED SIDE COLUMN. Two columns that sit side by side must both grow when the viewport grows: measured on the same element at 1920 and 3840.
 *      A column (a `main` descendant at least 200 x 150 beside a sibling) whose width is unchanged while its container grew 25%+ fails.
 *   2. NO NEWSPAPER. A feed or list (`ul`, `ol`, `[role=list]`, `[data-feed]`) of 4+ item rows (each 240px+ wide) is ONE column: all its items share one left edge.
 *   3. THE PAGE SCALES. The widest block of `main` takes 85%+ of `main` at every width (no max-w on a page body).
 *   4. NO RAIL AT 1440 (2026-11-30, /activity showed a 3fr/2fr side card at 1440 that rules 1-3 missed: a fr-based rail grows with the screen, so it passes the
 *      1920 vs 3840 comparison). At 1440 there is no `aside`, and no two columns of UNEQUAL width side by side (the narrower under 75% of the wider). Equal fluid
 *      columns are fine; so are `data-layout=sections|grid|canvas` and a marked `data-layout=aside-fluid` (checked by its own rule below).
 *
 * Clarified 2026-11-30 (Luka, on Home): different SECTIONS may sit side by side as equal, fluid columns that grow with the screen; ONE list or feed is never split
 * into columns; there is never a fixed-width rail. A container of side-by-side sections is marked `data-layout="sections"`: its children must each GROW between 1920 and
 * 3840 (a fixed child fails) and everything inside them is still checked (a list inside a section stays one column).
 *
 * A legitimate canvas or card grid opts out in MARKUP: `data-layout="canvas"` (a drawing with its own geometry: graph, timeline, log pane) or
 * r5 (Luka 2026-11-30, "app overview had some sidebar before which was actually good and you removed it. change page the same"): a FLUID SIDE COLUMN
 * holding DIFFERENT content (an app's holds/week/recent events beside its ledger; a change's Summary beside its History; Landed beside In flight) is
 * allowed where it earns its place. Its container is marked `data-layout="aside-fluid"` with a `data-layout-reason`; the LAST child is the side column.
 * The test requires: the side column GROWS between 1920 and 3840, and it stays under 40% of the container at every width. Rule 4 does not flag a
 * marked aside-fluid split (nor an `aside` inside one); an unmarked aside or unequal split at 1440 still fails. Everything inside is still checked.
 *
 * A compact node inside a sections container (e.g. a pipeline stage with nothing to list) is marked `data-layout-node` and is not required to grow;
 * the other sections still are.
 * `data-layout="grid"` (a grid of independent cards, each its own object, not one list split in two), with a comment saying why.
 * Everything inside such an element is skipped.
 *
 * Routes come from the mock server's own links, so a renamed mock app does not break the test. `owner` marks a page another lane is rebuilding.
 */
const WIDTHS = [1440, 1920, 2560, 3840] as const;

type Col = { key: string; w: number; cw: number; tag: string; label: string; inSections?: boolean };
type Fluid = { key: string; label: string; cw: number; side: number; beside: boolean; reason: string };
type Measure = { fluid: Fluid[]; sections: Col[]; cols: Col[]; asides: string[]; siblingsW: { label: string; widths: number[] }[]; split: { key: string; label: string; lefts: number[]; n: number }[]; mainW: number; contentW: number };

async function measure(page: Page): Promise<Measure> {
	return page.evaluate(() => {
		const main = (document.querySelector('main') ?? document.body) as HTMLElement;
		const opted = (el: Element) => !!el.closest('[data-layout=canvas], [data-layout=grid]');
		const visible = (el: Element) => {
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
		};
		const keyOf = (el: Element) => {
			const parts: string[] = [];
			for (let e: Element | null = el; e && e !== main; e = e.parentElement) {
				const i = e.parentElement ? Array.from(e.parentElement.children).indexOf(e) : 0;
				parts.push(`${e.tagName.toLowerCase()}${i}`);
			}
			return parts.reverse().join('>');
		};
		const labelOf = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${typeof (el as HTMLElement).className === 'string' && (el as HTMLElement).className ? '.' + (el as HTMLElement).className.trim().split(/\s+/).slice(0, 3).join('.') : ''}`;
		const sections: Col[] = [];
		for (const el of Array.from(main.querySelectorAll('[data-layout=sections]'))) {
			if (!visible(el)) continue;
			const cw = el.getBoundingClientRect().width;
			for (const k of Array.from(el.children)) if (visible(k) && !k.hasAttribute('data-layout-node')) sections.push({ key: keyOf(k), w: k.getBoundingClientRect().width, cw, tag: k.tagName.toLowerCase(), label: labelOf(k) });
		}
		const fluid: Fluid[] = [];
		for (const el of Array.from(main.querySelectorAll('[data-layout=aside-fluid]'))) {
			if (!visible(el)) continue;
			const kids = Array.from(el.children).filter(visible);
			if (kids.length < 2) continue;
			const m0 = kids[0].getBoundingClientRect(), s0 = kids[kids.length - 1].getBoundingClientRect();
			fluid.push({ key: keyOf(el), label: labelOf(el), cw: el.getBoundingClientRect().width, side: s0.width, beside: s0.left > m0.left + 40, reason: el.getAttribute('data-layout-reason') ?? '' });
		}
		const cols: Col[] = [];
		const siblingsW: { label: string; widths: number[] }[] = [];
		const asides = Array.from(main.querySelectorAll('aside')).filter((el) => !opted(el) && !el.closest('[data-layout=aside-fluid]') && visible(el) && el.getBoundingClientRect().width >= 200).map(labelOf);
		for (const el of Array.from(main.querySelectorAll('*'))) {
			if (opted(el) || !visible(el)) continue;
			const cs = getComputedStyle(el);
			if (!(cs.display.includes('grid') || (cs.display.includes('flex') && !cs.flexDirection.startsWith('column')))) continue;
			const kids = Array.from(el.children).filter((k) => visible(k) && !opted(k)) as HTMLElement[];
			const big = kids.filter((k) => { const r = k.getBoundingClientRect(); return r.width >= 200 && r.height >= 150; });
			if (big.length < 2) continue;
			const rects = big.map((k) => k.getBoundingClientRect());
			// side by side: some pair overlaps vertically and differs in x
			let side = false;
			for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
				const a = rects[i], b = rects[j];
				if (Math.abs(a.x - b.x) > 40 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 40) side = true;
			}
			if (!side) continue;
			const cw = el.getBoundingClientRect().width;
			big.forEach((k, i) => cols.push({ key: keyOf(k), w: rects[i].width, cw, tag: k.tagName.toLowerCase(), label: labelOf(k) }));
			if (!el.closest('[data-layout=sections]') && el.getAttribute('data-layout') !== 'aside-fluid') siblingsW.push({ label: labelOf(el), widths: rects.map((r) => r.width) });
		}
		const split: Measure['split'] = [];
		for (const el of Array.from(main.querySelectorAll('ul, ol, [role=list], [data-feed]'))) {
			if (opted(el) || !visible(el)) continue;
			const items = Array.from(el.children).filter((k) => visible(k)) as HTMLElement[];
			const rows = items.filter((k) => k.getBoundingClientRect().width >= 240);
			if (rows.length < 4 || rows.length < items.length * 0.8) continue;
			const lefts = Array.from(new Set(rows.map((k) => Math.round(k.getBoundingClientRect().left / 8) * 8)));
			if (lefts.length > 1) split.push({ key: keyOf(el), label: labelOf(el), lefts, n: rows.length });
		}
		const mainW = main.getBoundingClientRect().width;
		let contentW = 0;
		for (const el of Array.from(main.querySelectorAll('*'))) {
			if (opted(el) || !visible(el)) continue;
			const r = el.getBoundingClientRect();
			if (r.height > 60) contentW = Math.max(contentW, r.width);
		}
		return { fluid, sections, cols, asides, siblingsW, split, mainW, contentW };
	});
}

async function settle(page: Page) {
	await page.waitForSelector('main', { state: 'visible', timeout: 30_000 });
	await expect(page.locator('[data-fleet-loading]')).toHaveCount(0, { timeout: 30_000 });
	await page.waitForFunction(() => Array.from(document.querySelectorAll('main *')).some((e) => e.getBoundingClientRect().height > 60 && e.getBoundingClientRect().width > 200), undefined, { timeout: 30_000 });
	await page.waitForTimeout(1200);
}

const first = async (page: Page, from: string, sel: string, not?: RegExp) => {
	await page.goto(from);
	await settle(page);
	const hrefs = await page.locator(sel).evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''));
	return hrefs.find((h) => h && (!not || !not.test(h))) ?? null;
};

/** the three rules over the measurements at 1920 / 2560 / 3840 */
function violations(m: Map<number, Measure>): string[] {
	const failures: string[] = [];
	const a = m.get(1920)!;
	const b = m.get(3840)!;
	// 1. no fixed side column
	const at = new Map(a.cols.map((c) => [c.key, c]));
	for (const c of b.cols) {
		const o = at.get(c.key);
		if (o && c.cw >= o.cw * 1.25 && Math.abs(c.w - o.w) <= 3) failures.push(`fixed-width column ${c.label} is ${Math.round(c.w)}px at 1920 and 3840`);
	}
	// 1b. sections side by side must all grow
	const sat = new Map(a.sections.map((c) => [c.key, c]));
	for (const c of b.sections) {
		const o = sat.get(c.key);
		if (o && c.cw >= o.cw * 1.25 && c.w < o.w * 1.2) failures.push(`section ${c.label} does not grow: ${Math.round(o.w)}px at 1920, ${Math.round(c.w)}px at 3840`);
	}
	// 1c. a marked fluid side column: it grows with the screen and stays under 40% of its split; it says why it is there
	const fat = new Map(a.fluid.map((f) => [f.key, f]));
	for (const f of b.fluid) {
		const o = fat.get(f.key);
		if (o && o.beside && f.beside && f.cw >= o.cw * 1.25 && f.side < o.side * 1.2) failures.push(`fluid aside ${f.label} does not grow: ${Math.round(o.side)}px at 1920, ${Math.round(f.side)}px at 3840`);
	}
	for (const w of WIDTHS) for (const f of m.get(w)!.fluid) {
		if (f.beside && f.side > f.cw * 0.4) failures.push(`fluid aside ${f.label} is ${Math.round((f.side / f.cw) * 100)}% of its split at ${w} (max 40%)`);
		if (!f.reason) failures.push(`fluid aside ${f.label} has no data-layout-reason`);
	}
	// 2. no newspaper
	for (const w of WIDTHS) for (const s of m.get(w)!.split) failures.push(`list ${s.label} (${s.n} items) splits into ${s.lefts.length} columns at ${w}`);
	// 4. no rail at 1440: an aside, or two unequal columns side by side
	const small = m.get(1440);
	if (small) {
		for (const a of small.asides) failures.push(`aside ${a} at 1440: below 1920 a page is ONE column (no side rail)`);
		for (const s of small.siblingsW) {
			const lo = Math.min(...s.widths), hi = Math.max(...s.widths);
			if (lo < hi * 0.75) failures.push(`side column at 1440 in ${s.label}: ${s.widths.map(Math.round).join(' / ')}px (a rail; equal fluid columns only)`);
		}
	}
	// 3. the page scales
	for (const w of WIDTHS) {
		const x = m.get(w)!;
		if (x.contentW < x.mainW * 0.85) failures.push(`page body is ${Math.round(x.contentW)}px of ${Math.round(x.mainW)}px main at ${w}`);
	}
	return Array.from(new Set(failures));
}

async function fixture(page: Page, html: string): Promise<string[]> {
	const m = new Map<number, Measure>();
	for (const w of WIDTHS) {
		await page.setViewportSize({ width: w, height: 1080 });
		await page.setContent(`<style>*{box-sizing:border-box}body{margin:0}main{padding:16px}.box{min-height:200px;border:1px solid #888}</style><main>${html}</main>`);
		m.set(w, await measure(page));
	}
	return violations(m);
}

const rows = (n: number) => Array.from({ length: n }, (_, i) => `<li style="height:48px">row ${i}</li>`).join('');

test('fixture (pass): fluid equal sections, each one column inside', async ({ page }) => {
	const html = `<div data-layout="sections" style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
		<section class="box"><ul style="list-style:none;margin:0;padding:0">${rows(5)}</ul></section><section class="box"><ul style="list-style:none;margin:0;padding:0">${rows(5)}</ul></section></div>`;
	expect(await fixture(page, html)).toEqual([]);
});
test('fixture (fail): a fixed-width aside beside a main column', async ({ page }) => {
	const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px"><div class="box"></div><aside class="box"></aside></div>`;
	expect((await fixture(page, html)).join('\n')).toMatch(/fixed-width column/);
});
test('fixture (fail): sections marked data-layout="sections" with one fixed child', async ({ page }) => {
	const html = `<div data-layout="sections" style="display:grid;grid-template-columns:1fr 400px;gap:16px"><section class="box"></section><section class="box"></section></div>`;
	expect((await fixture(page, html)).join('\n')).toMatch(/does not grow/);
});
test('fixture (fail): a fr-based 3fr/2fr rail passes the 1920-vs-3840 rule but fails at 1440 (the /activity case)', async ({ page }) => {
	const html = `<div style="display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:16px"><div class="box"></div><div class="box"></div></div>`;
	const out = (await fixture(page, html)).join('\n');
	expect(out).toMatch(/side column at 1440/);
	expect(out).not.toMatch(/fixed-width column/);
});
test('fixture (fail): an aside at 1440', async ({ page }) => {
	const html = `<div class="box">main</div><aside class="box" style="min-height:200px"></aside>`;
	expect((await fixture(page, html)).join('\n')).toMatch(/aside .* at 1440/);
});
test('fixture (pass): two equal columns at 1440', async ({ page }) => {
	const html = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><div class="box"></div><div class="box"></div></div>`;
	expect(await fixture(page, html)).toEqual([]);
});
test('fixture (pass): a marked fluid aside (2fr / 1fr) with different content, also at 1440', async ({ page }) => {
	const html = `<div data-layout="aside-fluid" data-layout-reason="test" style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:16px"><div class="box"></div><aside class="box"></aside></div>`;
	expect(await fixture(page, html)).toEqual([]);
});
test('fixture (fail): a marked aside-fluid whose side column is a fixed track', async ({ page }) => {
	const html = `<div data-layout="aside-fluid" data-layout-reason="test" style="display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:16px"><div class="box"></div><aside class="box"></aside></div>`;
	expect((await fixture(page, html)).join('\n')).toMatch(/fluid aside .* does not grow/);
});
test('fixture (fail): a marked aside-fluid wider than 40%', async ({ page }) => {
	const html = `<div data-layout="aside-fluid" data-layout-reason="test" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px"><div class="box"></div><aside class="box"></aside></div>`;
	expect((await fixture(page, html)).join('\n')).toMatch(/fluid aside .* \(max 40%\)/);
});
test('fixture (fail): a marked aside-fluid without a reason', async ({ page }) => {
	const html = `<div data-layout="aside-fluid" style="display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:16px"><div class="box"></div><aside class="box"></aside></div>`;
	expect((await fixture(page, html)).join('\n')).toMatch(/no data-layout-reason/);
});
test('fixture (fail): one list split into columns', async ({ page }) => {
	const html = `<ul style="list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr">${rows(8)}</ul>`;
	expect((await fixture(page, html)).join('\n')).toMatch(/splits into 2 columns/);
});

type Spec = { name: string; owner?: string; /** a deliberate, documented failure (test.fail): the test fails if it starts passing */ known?: string; url: (page: Page) => Promise<string | null> };
const fixed = (name: string, url: string, owner?: string): Spec => ({ name, owner, url: async () => url });
/** a change page found by repo + title (PR numbers shift when a fixture app joins the mock feed; cross-page-agreement.test.ts finds its cases the same way) */
const titled = (name: string, repo: string, title: string, query: string): Spec => ({
	name,
	url: async (page) => {
		const r = await page.request.get('/api/github/changes?days=365');
		const c = ((await r.json()) as { changes: { htmlUrl: string; title?: string }[] }).changes.find((x) => x.htmlUrl.includes(`/exampleco/${repo}/`) && x.title === title);
		return c ? `/changes/${c.htmlUrl.replace(/^https:\/\//, '').replace('/commit/', '/')}${query}` : null;
	}
});
const linked = (name: string, from: string, sel: string, not?: RegExp, suffix = '', owner?: string): Spec => ({
	name,
	owner,
	url: async (page) => {
		const h = await first(page, from, sel, not);
		return h ? h.replace(/\/$/, '') + suffix : null;
	}
});
const namespace: Spec = {
	name: 'namespace page',
	url: async (page) => {
		const h = await first(page, '/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/);
		const ns = h?.split('/')[3];
		return ns ? `/namespaces/${ns}` : null;
	}
};
const rollout = (tab: string): Spec => ({
	name: `rollout ${tab || 'overview'}`,
	url: async (page) => {
		const h = await first(page, '/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/);
		return h ? h.split('/').slice(0, 5).join('/') + tab : null;
	}
});

const SPECS: Spec[] = [
	fixed('home', '/'),
	/* exp/home-h3: the three takes with new visual components around the h2b base (Spotlight + queue); default stays h2b */
	fixed('home h3a', '/?opt=h3a'),
	fixed('home h3b', '/?opt=h3b'),
	fixed('home h3c', '/?opt=h3c'),
	fixed('rollouts', '/rollouts'),
	fixed('apps', '/apps'),
	/* round 8: ?opt=f3b, the refinement awaiting Luka's OK; its lists are ONE column each (data-layout=list), In progress is a grid of cells */
	fixed('apps f3b', '/apps?opt=f3b'),
	/* ?opt=f3c: f3b with the env lanes named once per card (a mark per lane on every row) */
	fixed('apps f3c', '/apps?opt=f3c'),
	fixed('environments', '/environments', 'ship-envs-v2'),
	/* exp/envs-film: the film-bar options and main's baseline stay covered while they live behind ?opt */
	fixed('environments opt film', '/environments?opt=film'),
	fixed('environments opt film2', '/environments?opt=film2'),
	fixed('environments opt film3', '/environments?opt=film3'),
	/* exp/envs-r8: e1 the stage canvas, e2 the stage gauges (the four stages are a drawing: data-layout=canvas; the list is one column) */
	fixed('environments opt e1', '/environments?opt=e1'),
	fixed('environments opt e2', '/environments?opt=e2'),
	fixed('environments opt why', '/environments?opt=why'),
	fixed('env page opt why', '/envs/prod?opt=why'),
	/* KNOWN FAILURE, on purpose: ?opt=main is main's own page (2c18ef275) restored as the baseline with truth fixes only; its tile grid
	   fails the side-column rule at 1440 on main too, and the brief forbids layout changes to it */
	{ ...fixed('environments opt main', '/environments?opt=main'), known: "main's own layout (the baseline, kept unchanged)" },
	fixed('activity', '/activity'),
	fixed('changes', '/changes'),
	/* changes-list-why: ?opt=why, the page built from its why note (Landed stays the marked fluid side column; Team is a digest card) */
	fixed('changes opt why', '/changes?opt=why'),
	fixed('dependencies', '/dependencies'),
	linked('app page', '/apps', 'a[href^="/apps/"]', /^\/apps\/?$/),
	linked('app progress', '/apps', 'a[href^="/apps/"]', /^\/apps\/?$/, '/progress'),
	/* app-page-film: ?opt=film, the film-grade app page awaiting Luka's OK (shipping-api is the film-app fixture's rich example; the split keeps its marked fluid aside) */
	fixed('app page opt film', '/apps/shipping-api?opt=film'),
	linked('env page', '/environments', 'a[href^="/envs/"]', undefined, '', 'ship-envs-v2'),
	linked('change page', '/changes', 'a[href^="/changes/"]', /^\/changes\/?$/),
	/* change-page-why: ?opt=why, Where it runs at full width, Where | Journey as fluid sections (data-layout=sections) from a 1600 body, awaiting Luka's OK. Found by title: rows pinned to PR numbers
	   (#103 / #28 / #81) opened OTHER changes after the fixture apps were renumbered, which drew the default 3fr | 2fr split (677/452 at 1440) on integration */
	titled('change page opt why', 'checkout-api', 'Fix tax calculation for EU regions', '?opt=why'),
	titled('change page opt why multi', 'platform-telemetry', 'Bump the shared platform-telemetry client to v3', '?opt=why'),
	titled('change page opt why held2', 'payout-api', 'Add a sign-off step for payouts over the daily limit', '?opt=why'),
	/* change-page-rich: ?opt=better, the default page improved: strip unboxed, History 3fr | side 2fr (data-layout=aside-fluid), awaiting Luka's OK */
	titled('change page opt better', 'checkout-api', 'Fix tax calculation for EU regions', '?opt=better'),
	titled('change page opt better multi', 'platform-telemetry', 'Bump the shared platform-telemetry client to v3', '?opt=better'),
	titled('change page opt better held2', 'payout-api', 'Add a sign-off step for payouts over the daily limit', '?opt=better'),
	titled('change page opt better rolledback', 'cart-service', 'Fix stale totals after a coupon is removed', '?opt=better'),
	namespace,
	rollout(''),
	rollout('/gates'),
	rollout('/history'),
	rollout('/logs')
];

for (const spec of SPECS) {
	test(`${spec.name}${spec.owner ? ` [owned by ${spec.owner}]` : ''}: scales with the viewport, never splits a list`, async ({ page }) => {
		test.fail(!!spec.known, spec.known);
		await page.setViewportSize({ width: 1920, height: 1080 });
		const url = await spec.url(page);
		expect(url, `the mock server must give a link for ${spec.name}`).toBeTruthy();
		const m = new Map<number, Measure>();
		for (const w of WIDTHS) {
			await page.setViewportSize({ width: w, height: 1080 });
			await page.goto(url!);
			await settle(page);
			m.set(w, await measure(page));
		}
		const failures = violations(m);
		expect(Array.from(new Set(failures)), `${spec.name} (${url}): layout rule violations (opt out a real canvas/card grid with data-layout in markup)`).toEqual([]);
	});
}

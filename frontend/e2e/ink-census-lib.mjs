/**
 * INK CENSUS (Luka 2026-12-03: "i'm more not liking the colored text"). No coloured text on any page: state words, causes and reasons are
 * neutral ink; colour lives only on the small state mark, env badges and app glyphs. This walks every text node in the header and <main>
 * and reports each whose computed colour has OKLCH chroma above THRESHOLD, with the class that gave it the colour.
 * An element (or ancestor) marked data-ink="badge" | "glyph" is an allowed exception; the attribute value is the reason.
 */
export const THRESHOLD = 0.03;

/** runs in the page; returns [{text, cls, chroma, color, exempt}] */
export function censusInPage(threshold) {
	const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
	const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
	const chromaOf = (css) => {
		cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = css; cv.fillRect(0, 0, 1, 1);
		const d = cv.getImageData(0, 0, 1, 1).data;
		if (d[3] === 0) return 0;
		const [r, g, b] = [lin(d[0]), lin(d[1]), lin(d[2])];
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
		const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
		return Math.hypot(A, B);
	};
	const roots = [document.querySelector('header, nav'), document.querySelector('main')].filter(Boolean);
	const out = [];
	const seen = new Set();
	for (const root of roots) {
		const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		for (let n = w.nextNode(); n; n = w.nextNode()) {
			const text = (n.textContent || '').trim();
			if (!text) continue;
			const el = n.parentElement;
			if (!el || seen.has(n)) continue;
			seen.add(n);
			const r = el.getBoundingClientRect();
			const cs = getComputedStyle(el);
			if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
			if (el.closest('script,style,noscript')) continue;
			const css = cs.color;
			const chroma = chromaOf(css);
			if (chroma <= threshold) continue;
			// which element gave it the colour: the topmost ancestor with the same computed colour
			let src = el;
			while (src.parentElement && getComputedStyle(src.parentElement).color === css) src = src.parentElement;
			const cls = (typeof src.className === 'string' ? src.className : src.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).filter((c) => /text-|ink|tone|word|state|chip|badge/.test(c)).slice(0, 4).join(' ') || (typeof src.className === 'string' ? src.className.trim().split(/\s+/).slice(0, 3).join(' ') : '') || src.tagName.toLowerCase();
			const ex = el.closest('[data-ink]');
			out.push({ text: text.slice(0, 48), cls: `${src.tagName.toLowerCase()}.${cls}`, chroma: +chroma.toFixed(3), color: css, exempt: ex ? ex.getAttribute('data-ink') : null });
		}
	}
	return out;
}

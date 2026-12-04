import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdHeight } from './smooth-height';

/** A ResizeObserver whose callback the test drives by hand. */
let fire: (h: number) => void = () => {};
class FakeRO {
	constructor(cb: ResizeObserverCallback) {
		fire = (h) => cb([{ borderBoxSize: [{ blockSize: h }] } as unknown as ResizeObserverEntry], this as never);
	}
	observe() {}
	disconnect() {}
}

describe('holdHeight', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('ResizeObserver', FakeRO);
		vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 1440 }));
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('keeps the tallest height across live updates, and drops it on a width change', () => {
		const node = { style: { minHeight: '' }, offsetHeight: 0 } as unknown as HTMLElement;
		const a = holdHeight(node);
		fire(80);
		fire(60); // live data made the row shorter: held
		expect(node.style.minHeight).toBe('80px');

		// A height-only resize (mobile URL bar) keeps it.
		window.dispatchEvent(new Event('resize'));
		vi.advanceTimersByTime(200);
		expect(node.style.minHeight).toBe('80px');

		// A width change (resize / rotation) releases it after the debounce.
		(window as unknown as { innerWidth: number }).innerWidth = 390;
		window.dispatchEvent(new Event('resize'));
		vi.advanceTimersByTime(100);
		expect(node.style.minHeight).toBe('80px');
		vi.advanceTimersByTime(100);
		expect(node.style.minHeight).toBe('');

		// It re-measures from scratch at the new width.
		fire(120);
		fire(100);
		expect(node.style.minHeight).toBe('120px');
		a.destroy?.();
	});

	it('releases when the reset key changes', () => {
		const node = { style: { minHeight: '' }, offsetHeight: 0 } as unknown as HTMLElement;
		const a = holdHeight(node, 'x');
		fire(80);
		a.update?.('y');
		expect(node.style.minHeight).toBe('');
	});
});

import { smoothHeight } from './smooth-height';

describe('smoothHeight: user folds snap, live data glides', () => {
	beforeEach(() => {
		vi.stubGlobal('ResizeObserver', FakeRO);
		vi.stubGlobal('matchMedia', () => ({ matches: false }));
		vi.stubGlobal('window', new EventTarget());
		vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
		vi.stubGlobal('cancelAnimationFrame', () => {});
	});
	afterEach(() => vi.unstubAllGlobals());
	const mk = () => {
		const node = {
			style: { height: '', overflow: '', transition: '' },
			firstElementChild: { offsetHeight: 0, offsetWidth: 300 },
			addEventListener() {},
			removeEventListener() {}
		} as unknown as HTMLElement;
		const a = smoothHeight(node, { settleMs: 0 });
		fire(100); // initial report
		return { node, a };
	};

	it('a fold click produces no height transition', async () => {
		const { node, a } = mk();
		window.dispatchEvent(new Event('click'));
		fire(300); // the fold opened
		await new Promise((r) => requestAnimationFrame(r));
		expect(node.style.transition).toBe('');
		expect(node.style.height).toBe('');
		a.destroy?.();
	});

	it('live growth with no gesture still glides', async () => {
		const { node, a } = mk();
		await new Promise((r) => setTimeout(r, 1100)); // gesture window long past
		fire(300);
		await new Promise((r) => requestAnimationFrame(r));
		expect(node.style.transition).toContain('height 300ms');
		a.destroy?.();
	});
});

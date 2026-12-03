import { describe, test, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';

// Clock pinned at 13:05 on 2026-11-10.
vi.mock('$lib/stores/time', async () => {
	const { readable } = await import('svelte/store');
	return { now: readable(new Date('2026-11-10T13:05:00Z')) };
});
import AppPulse from './AppPulse.svelte';

const entry = (id: number, timestamp: string, bakeStatus: string, bakeEndTime?: string) => ({ id, version: `1.0.${id}`, timestamp, bakeStatus, ...(bakeEndTime ? { bakeEndTime } : {}) });
const place = (history: unknown[]) => ({ status: { history } }) as never;
const printed = () => (screen.getByText('Last failure').parentElement?.textContent ?? '').replace('Last failure', '').trim();

describe('AppPulse: Last failure on the app Summary', () => {
	test('a deploy that started 12:35 and failed 12:45 prints 20m ago', () => {
		render(AppPulse, { days: 7, rollouts: [place([entry(1, '2026-11-10T12:35:00Z', 'Failed', '2026-11-10T12:45:00Z')])] });
		expect(printed()).toBe('20m ago');
	});
	test('with two failures the newer one wins', () => {
		render(AppPulse, {
			days: 7,
			rollouts: [place([entry(2, '2026-11-10T12:35:00Z', 'Failed', '2026-11-10T12:45:00Z'), entry(1, '2026-11-10T11:00:00Z', 'Failed', '2026-11-10T11:10:00Z')])]
		});
		expect(printed()).toBe('20m ago');
	});
	test('a failure older than the 7-day window is not printed: with nothing else in range the card is not rendered (overview-film round 2)', () => {
		const { container } = render(AppPulse, { days: 7, rollouts: [place([entry(1, '2026-10-20T12:35:00Z', 'Failed', '2026-10-20T12:45:00Z')])] });
		expect(container.textContent).not.toContain('Last failure');
		expect(container.textContent).not.toContain('none in range');
	});
});

describe('AppPulse: the Failed count of a recovered failure', () => {
	const open = () => [place([entry(2, '2026-11-10T12:35:00Z', 'Failed', '2026-11-10T12:45:00Z'), entry(1, '2026-11-09T11:00:00Z', 'Succeeded', '2026-11-09T11:10:00Z')])];
	test('failing now: the count is in danger ink', () => {
		const { container } = render(AppPulse, { days: 7, rollouts: open() });
		const v = container.querySelector('[data-summary-failed]')!;
		expect(v.textContent).toBe('1');
		expect(v.className).toMatch(/(?:^|\s)text-fg(?:\s|$)/);
	});
	test('recovered (every check OK again): the count reads neutral, nothing in danger ink', () => {
		const { container } = render(AppPulse, { days: 7, rollouts: open(), recoveredOf: () => true });
		expect(container.querySelector('[data-summary-failed]')!.className).not.toMatch(/(?:^|\s)text-fg(?:\s|$)/);
		expect(container.textContent).toContain('Failed');
	});
});

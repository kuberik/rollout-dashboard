import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, fireEvent } from '@testing-library/svelte';
import DeploymentPipelineCard from './DeploymentPipelineCard.svelte';
vi.mock('$lib/stores/time', async () => {
	const { readable } = await import('svelte/store');
	const t = readable(new Date('2026-11-30T12:54:30Z'));
	return { now: t, nowSecond: t };
});
import { setDisplayTimeZone } from '$lib/timezone.svelte';

/* Luka, 2026-11-30: the Started pane said "Deployment initiated at 30/11/2026, 12:10:41 CET." It is now one muted line with the full date in a tooltip, and
   "Jump to check" is not offered once the pipeline is complete. */
const props = (bakeStatus: string, timestamp: string) => ({
	rollout: { metadata: { name: 'r', namespace: 'ns' }, spec: {}, status: { history: [{ bakeStatus, timestamp }] } } as any,
	latestEntry: { bakeStatus, timestamp, version: { tag: 't' } },
	pipelineValidRollouts: [], pipelineValidTests: [], healthChecks: [], canUpdate: false, namespace: 'ns', name: 'r', onContinue: () => {}
});

describe('DeploymentPipelineCard Started pane time', () => {
	beforeEach(() => {
		setDisplayTimeZone('utc');
	});
	afterEach(() => {
		setDisplayTimeZone('local');
	});

	test('one muted line, no seconds, no numeric date, the full stamp in the tooltip', async () => {
		const { container } = render(DeploymentPipelineCard, { props: props('Succeeded', '2026-11-30T12:10:41Z') as any });
		await fireEvent.click(container.querySelector('[data-step="started"]')!);
		const pane = container.querySelector('[data-pane="started"]') as HTMLElement;
		const line = pane.querySelector('[data-started-line]') as HTMLElement;
		expect(line.textContent?.trim()).toBe('Started 43m ago · 12:10');
		expect(line.getAttribute('title')).toBe('Nov 30, 2026, 12:10 UTC');
		expect(pane.textContent).not.toMatch(/initiated/i);
		expect(pane.textContent).not.toMatch(/\d{1,2}[/.]\d{1,2}[/.]\d{2,4}/);
		expect(pane.textContent).not.toMatch(/\d{1,2}:\d{2}:\d{2}/);
		expect(pane.querySelector("h3")).toBeNull();
		expect(pane.textContent).not.toMatch(/Deployment started/);
	});

	test('Jump to check is hidden once the pipeline is complete (2/2)', async () => {
		const { container } = render(DeploymentPipelineCard, { props: props('Succeeded', '2026-11-30T12:10:41Z') as any });
		await fireEvent.click(container.querySelector('[data-step="started"]')!);
		expect(container.querySelector('[data-pipeline-rollup]')?.textContent).toContain('2 of 2 steps done');
		expect(container.querySelector('[data-jump-active]')).toBeNull();
	});

	test('while the pipeline is still going, leaving the active step offers the way back', async () => {
		const { container } = render(DeploymentPipelineCard, { props: props('InProgress', '2026-11-30T12:10:41Z') as any });
		await fireEvent.click(container.querySelector('[data-step="started"]')!);
		expect(container.querySelector('[data-jump-active]')).not.toBeNull();
	});
});

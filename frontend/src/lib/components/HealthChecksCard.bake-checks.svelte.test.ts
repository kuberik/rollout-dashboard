import { describe, test, expect } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/svelte';
import HealthChecksCard from './HealthChecksCard.svelte';

const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
/** a check as the API returns it: status plus the bake health history; the Rollout's cutoff is `deployedAgo` seconds back */
const hc = (name: string, cls: string, status: Record<string, unknown>, bake?: Record<string, string>) => ({
	metadata: { name, namespace: 'ns' },
	spec: { class: cls, ...(bake ? { bake } : {}) },
	status: { message: 'm', lastChangeTime: ago(1), lastEvaluatedTime: ago(1), ...status }
});
const rollout = (deployedAgo = 600) => ({ status: { history: [{ attempt: 1, timestamp: ago(deployedAgo) }] } });

describe('HealthChecksCard with the bake read off the checks', () => {
	test('a kstatus check is named Kubernetes resources', () => {
		render(HealthChecksCard, { props: { healthChecks: [hc('pods', 'kstatus', { status: 'Healthy' })] } as never });
		expect(screen.getByText('Kubernetes resources')).toBeInTheDocument();
	});
	test('a baking check draws its counted time against its length', () => {
		const checks = [hc('pods', 'kstatus', { status: 'Healthy', healthySince: ago(60) }, { time: '2m30s' })];
		render(HealthChecksCard, { props: { healthChecks: checks, bake: rollout() } as never });
		expect(screen.getByTestId('bake-meter').textContent).toMatch(/1m 0s.*2m 30s/);
	});
	test('a Pending check keeps counting and says what the timeout counts down to', () => {
		// Healthy for 2m, Pending for the last 60s: 2m counted of 5m, the clock did not stop
		const checks = [hc('pods', 'kstatus', { status: 'Pending', healthySince: ago(120), lastChangeTime: ago(60) }, { time: '5m', timeout: '15m' })];
		render(HealthChecksCard, { props: { healthChecks: checks, bake: rollout() } as never });
		const meter = screen.getByTestId('bake-meter');
		expect(meter.textContent).toMatch(/2m 0s.*5m/);
		expect(meter.getAttribute('title')).toMatch(/^Fails in \d+m \d+s if still unhealthy$/);
	});
	test('a check that failed says why in words, not a figure', () => {
		const checks = [hc('pods', 'kstatus', { status: 'Unhealthy', lastErrorTime: ago(30) }, { time: '10m' })];
		render(HealthChecksCard, { props: { healthChecks: checks, bake: rollout() } as never });
		expect(screen.getByTestId('hc-bake').textContent).toContain('Bake failed');
		expect(screen.getByTestId('hc-bake').textContent).toContain('unhealthy');
		expect(screen.queryByTestId('bake-meter')).toBeNull();
	});
	test('a check that stayed Pending too long says so', () => {
		const checks = [hc('pods', 'kstatus', { status: 'Pending', healthySince: ago(300), lastChangeTime: ago(200) }, { time: '10s', timeout: '10s' })];
		render(HealthChecksCard, { props: { healthChecks: checks, bake: rollout() } as never });
		expect(screen.getByTestId('hc-bake').textContent).toContain('did not finish its bake in time');
	});
	test('a waiting check adds nothing to the row', () => {
		const checks = [hc('pods', 'kstatus', { status: 'Pending' }, { time: '1m' })];
		render(HealthChecksCard, { props: { healthChecks: checks, bake: rollout() } as never });
		expect(screen.queryByTestId('hc-bake')).toBeNull();
	});
	test('without a Rollout the card draws no bake at all', () => {
		render(HealthChecksCard, { props: { healthChecks: [hc('pods', 'kstatus', { status: 'Healthy', healthySince: ago(60) }, { time: '2m' })] } as never });
		expect(screen.queryByTestId('hc-bake')).toBeNull();
	});
});

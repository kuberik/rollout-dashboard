import { describe, expect, it } from 'vitest';
import { envOfHref } from './data';
import { SOURCE_CLUSTER_ANNOTATION } from '$lib/source-dashboard';
import type { Environment } from '../../../types';

const env = (cluster: string | null, wave: number) =>
	({
		metadata: { namespace: 'flux-deployments', name: 'storage-gateway', annotations: cluster ? { [SOURCE_CLUSTER_ANNOTATION]: cluster } : {} },
		spec: { environment: 'prod', rolloutRef: { name: 'storage-gateway' }, wave }
	}) as unknown as Environment;

describe('envOfHref', () => {
	const h = (cluster: string) => ({ cluster, ns: 'flux-deployments', name: 'storage-gateway' });

	it('picks the Environment of the href cluster when two clusters share namespace/name', () => {
		const us = env('prod', 1), eu = env('prod-eu-1', 2);
		expect(envOfHref([us, eu], h('prod-eu-1'))).toBe(eu);
		expect(envOfHref([us, eu], h('prod'))).toBe(us);
	});

	it('falls back to an un-annotated Environment, never to another cluster', () => {
		const plain = env(null, 1);
		expect(envOfHref([plain], h('prod'))).toBe(plain);
		expect(envOfHref([env('prod', 1)], h('prod-eu-1'))).toBeUndefined();
	});
});

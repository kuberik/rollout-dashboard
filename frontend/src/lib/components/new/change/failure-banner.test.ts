import { describe, it, expect } from 'vitest';
import { changes, type HomeState, type TChange } from '../data';
import { classified, failureBannerOf } from './detail-model';

/** The failing banner's line 2 read "payments-gateway-kustomization-health-check · 1 of 9 resources unhealthy": the raw resource name and the controller's message.
 *  It now reads as the rollout Overview's banner does (bannerEvidence): the check's display name, its figure, and "N health checks failing". */
describe('failure banner lines', () => {
	it('a failed place with a health pool is worded by bannerEvidence, never by its raw resource name', () => {
		let n = 0;
		for (const sc of ['incident', 'calm', 'quiet'] as HomeState[])
			for (const c of (changes(sc) as unknown as { items: TChange[] }).items) {
				for (const p of classified(c, sc).places.filter((x) => x.kind === 'failed')) {
					const f = p.row?.failure;
					if (!f?.pool?.length) continue;
					const b = failureBannerOf(f as never)!;
					n++;
					expect(b.ev, `${sc} ${p.label}`).not.toBeNull();
					expect(b.message).toMatch(/health checks? failing|Recovered/);
					expect(`${b.check.name} ${b.check.message ?? ''}`).not.toMatch(/resources unhealthy|-kustomization-health-check/);
				}
			}
		expect(n).toBeGreaterThan(0);
	});
	it('a raw resource name reads as its class, with the first clause of the message', () => {
		const b = failureBannerOf({ check: 'payments-gateway-kustomization-health-check', line: 'x', message: '1 of 9 resources unhealthy; payments-gateway/api not ready' })!;
		expect(b.check.name).toBe('Kustomization health check');
		expect(b.check.name).not.toMatch(/payments-gateway/);
		expect(failureBannerOf({ check: 'api-helmrelease-health-check', message: 'm' })!.check.name).toBe('HelmRelease health check');
	});
	it('without a pool the row\'s own check and first message clause remain', () => {
		const b = failureBannerOf({ check: 'api-health', line: 'x', message: 'timeout; second' })!;
		expect(b.ev).toBeNull();
		expect(b.check).toEqual({ name: 'api-health', message: 'timeout' });
	});
});

import { describe, expect, it } from 'vitest';
import { fanIn, FAN_MS } from './activity-fan';

const at = (m: number) => new Date(Date.UTC(2026, 10, 29, 18, 0) - m * 60_000).toISOString();
const row = (m: number, over: Record<string, unknown> = {}) => ({ ts: at(m), kind: 'promoted', env: 'prod', from: '4.44.0', to: '4.45.0', current: false, recovered: false, actor: { kind: 'system' }, n: 1, ...over });

describe('fanIn: a release fan-out is one row', () => {
	it('five prod promotions of one release within minutes are one row at the newest time', () => {
		const out = fanIn([row(0), row(1), row(1), row(2), row(3)]);
		expect(out).toHaveLength(1);
		expect(out[0].n).toBe(5);
		expect(out[0].ts).toBe(at(0));
	});
	it('another tier, another release or another person stays its own row', () => {
		expect(fanIn([row(0), row(1, { env: 'staging' })])).toHaveLength(2);
		expect(fanIn([row(0), row(1, { to: '4.46.0' })])).toHaveLength(2);
		expect(fanIn([row(0, { actor: { kind: 'person', name: 'Mark Collins' } }), row(1, { actor: { kind: 'person', name: 'Anna Price' } })])).toHaveLength(2);
	});
	it('rows further apart than the window do not merge', () => {
		expect(fanIn([row(0), row(FAN_MS / 60_000 + 1)])).toHaveLength(2);
	});
	it('failures never merge', () => {
		expect(fanIn([row(0, { kind: 'failed' }), row(1, { kind: 'failed' })])).toHaveLength(2);
	});
});

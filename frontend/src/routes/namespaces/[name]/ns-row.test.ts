import { describe, it, expect } from 'vitest';
import { nsRowWord } from './ns-row';

describe('nsRowWord', () => {
	it('a held rollout whose last deploy succeeded is Held, never Deployed', () => {
		expect(nsRowWord('Succeeded', { held: true }).word).toBe('Held');
	});
	it('failing and in-motion outrank held', () => {
		expect(nsRowWord('Failed', { held: true }).word).toBe('Failing');
		expect(nsRowWord('Deploying', { held: true }).word).toBe('Deploying');
		expect(nsRowWord('InProgress').word).toBe('Checking');
	});
	it('at rest is Deployed; rolled back and pinned have their own word', () => {
		expect(nsRowWord('Succeeded').word).toBe('Deployed');
		expect(nsRowWord('Succeeded', { rolledBack: true }).word).toBe('Rolled back');
		expect(nsRowWord('Succeeded', { pinned: true }).word).toBe('Pinned');
		expect(nsRowWord('None', { hasVersion: false }).word).toBe('Not deployed');
	});
});

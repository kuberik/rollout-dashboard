import { describe, expect, test } from 'vitest';
import { feedMark, feedMarkLabel, feedWord, feedWordKind } from './feed-row-state';
import { STATE_WORD } from './app-state-word';
import type { ActivityKind } from './activity-verb';

const KINDS: ActivityKind[] = ['deployed', 'promoted', 'rolledBack', 'failed', 'failedHealthCheck', 'deploying', 'checking', 'paused', 'held', 'approved', 'pinned'];

describe('feed row state (round 5: neutral word, the mark carries the colour)', () => {
	test('every word is one or two words, capitalised, never a clause', () => {
		for (const k of KINDS) {
			const w = feedWord(k);
			expect(w).toMatch(/^[A-Z][a-z]+( [a-z]+)?$/);
			expect(w).not.toMatch(/^(is|was) /);
		}
	});

	test('in-flight, held and rolled-back words come from app-state-word', () => {
		expect(feedWord('deploying')).toBe(STATE_WORD.deploying);
		expect(feedWord('checking')).toBe(STATE_WORD.checking);
		expect(feedWord('paused')).toBe(STATE_WORD.paused);
		expect(feedWord('held')).toBe(STATE_WORD.held);
		expect(feedWord('rolledBack')).toBe(STATE_WORD.rolledBack);
	});

	test('a failure reads "Failed" plus its kind as a neutral second word; nothing else has one', () => {
		expect(feedWord('failedHealthCheck')).toBe('Failed');
		expect(feedWordKind('failedHealthCheck')).toBe('health check');
		expect(feedWordKind('failed')).toBe('deploy');
		for (const k of KINDS.filter((k) => k !== 'failed' && k !== 'failedHealthCheck')) expect(feedWordKind(k)).toBeNull();
		expect(feedMarkLabel('failedHealthCheck')).toBe('Failed its health check');
		expect(feedMarkLabel('failed')).toBe('Failed to deploy');
	});

	test('failure ladder: failing now = failed disc, checks OK again = ring, superseded = resolved gray', () => {
		expect(feedMark('failedHealthCheck', { markLive: true, recovered: false })).toBe('failed');
		expect(feedMark('failed', { markLive: true, recovered: true })).toBe('recovered');
		expect(feedMark('failed', { markLive: false, recovered: false })).toBe('resolved');
	});

	test('settled deploys are the done dot; held and paused the held dot; rolled back its own amber dot', () => {
		for (const k of ['deployed', 'promoted', 'approved', 'pinned'] as const) expect(feedMark(k, { markLive: true, recovered: false })).toBe('done');
		for (const k of ['held', 'paused'] as const) expect(feedMark(k, { markLive: true, recovered: false })).toBe('held');
		expect(feedMark('rolledBack', { markLive: true, recovered: false })).toBe('rolledBack');
		expect(feedMark('deploying', { markLive: true, recovered: false })).toBe('deploying');
		expect(feedMark('checking', { markLive: true, recovered: false })).toBe('checking');
	});
});

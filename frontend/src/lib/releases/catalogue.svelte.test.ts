import { beforeEach, describe, expect, it } from 'vitest';
import {
	availableReleases,
	gatedReleaseCandidates,
	ingestReleaseSlices,
	releaseCandidates,
	releasesOf,
	removeReleaseSlice,
	resetReleaseCatalogue,
	upsertReleaseSlice
} from './registry.svelte';
import {
	catalogueKey,
	mergeSlices,
	releaseSourceRequiredMessage,
	rolloutCatalogueKey,
	rolloutSourceKind,
	sliceCatalogueKey,
	sourceKindLabel
} from './catalogue';
import { rel, rollout, slice } from './fixtures';

const K = catalogueKey('', 'ns', 'src', 'OCIReleaseSource');
const tags = (l: { tag: string }[] | undefined) => l?.map((v) => v.tag);

beforeEach(() => resetReleaseCatalogue());

describe('no old-field reads', () => {
	const old = {
		availableReleases: [{ tag: 'a' }],
		releaseCandidates: [{ tag: 'b' }],
		gatedReleaseCandidates: [{ tag: 'c' }]
	};
	const cond = {
		type: 'ReleasesUpdated',
		status: 'False',
		reason: 'ReleaseSourceRequired',
		message: 'Create a ReleaseSource.'
	};
	it('no ref: nothing, even when old fields and a catalogue exist; the controller message is surfaced', () => {
		ingestReleaseSlices([slice('s1', 'src', [rel('x', 1)])], [K]);
		const r = rollout({ status: { ...old, conditions: [cond] } });
		expect(availableReleases(r)).toBeUndefined();
		expect(releaseCandidates(r)).toBeUndefined();
		expect(gatedReleaseCandidates(r)).toBeUndefined();
		expect(releasesOf(r).state).toBe('source-required');
		expect(releaseSourceRequiredMessage(r)).toBe('Create a ReleaseSource.');
		expect(
			releaseSourceRequiredMessage(rollout({ ref: 'src', status: { conditions: [cond] } }))
		).toBeUndefined();
	});
	it('ref set but catalogue unknown: loading, never the old fields', () => {
		const r = rollout({ ref: 'src', status: old });
		expect(availableReleases(r)).toBeUndefined();
		expect(releaseCandidates(r)).toBeUndefined();
		expect(gatedReleaseCandidates(r)).toBeUndefined();
		expect(releasesOf(r).state).toBe('loading');
	});
	it("a ref'd Rollout with the old fields absent reads the newer counts and candidates from slices + status.candidates", () => {
		ingestReleaseSlices([slice('s1', 'src', [rel('v1', 1), rel('v2', 2), rel('v3', 3)])], [K]);
		const r = rollout({
			ref: 'src',
			status: {
				history: [{ version: { tag: 'v1' } }],
				candidates: [
					{ tag: 'v3', gated: true },
					{ tag: 'v2', gated: false }
				]
			}
		});
		expect(tags(availableReleases(r))).toEqual(['v1', 'v2', 'v3']);
		expect(tags(releaseCandidates(r))).toEqual(['v3', 'v2']);
		expect(tags(gatedReleaseCandidates(r))).toEqual(['v3']);
		expect(releasesOf(r).state).toBe('ready');
	});
	it('deployed tag left the catalogue: status.candidates, not old fields', () => {
		ingestReleaseSlices([slice('s1', 'src', [rel('v2', 2)])], [K]);
		const r = rollout({
			ref: 'src',
			status: {
				...old,
				history: [{ version: { tag: 'gone' } }],
				candidates: [{ tag: 'v2', gated: false }]
			}
		});
		expect(tags(releaseCandidates(r))).toEqual(['v2']);
	});
});

describe('slices path', () => {
	it('merges slices sorted by sequence, interleaved, with a duplicate tag and an empty slice', () => {
		ingestReleaseSlices(
			[
				slice('s2', 'src', [rel('v4', 4), rel('v2', 2), rel('dup', 3)]),
				slice('s1', 'src', [rel('v1', 1), rel('v3', 3, { digest: 'sha' }), rel('dup', 6)]),
				slice('s3', 'src', [])
			],
			[K]
		);
		const r = rollout({ ref: 'src', status: {} });
		expect(tags(availableReleases(r))).toEqual(['v1', 'v2', 'v3', 'v4', 'dup']);
		// the duplicate keeps its highest-sequence entry
		expect(
			mergeSlices([slice('a', 'src', [rel('dup', 3)]), slice('b', 'src', [rel('dup', 6)])])
		).toHaveLength(1);
	});
	it('known but empty catalogue is slices mode (empty list)', () => {
		ingestReleaseSlices([], [K]);
		const r = rollout({ ref: 'src', status: { availableReleases: [{ tag: 'OLD' }] } });
		expect(availableReleases(r)).toEqual([]);
	});
	it('maps entries field for field', () => {
		ingestReleaseSlices(
			[
				slice('s1', 'src', [
					rel('v1', 1, {
						digest: 'd',
						version: '1.0',
						revision: 'abc',
						requires: { a: '1' },
						metadataUnresolved: true
					})
				])
			],
			[K]
		);
		expect(availableReleases(rollout({ ref: 'src' }))).toEqual([
			{
				tag: 'v1',
				digest: 'd',
				version: '1.0',
				revision: 'abc',
				created: '2026-01-02T00:00:00Z',
				requires: { a: '1' },
				metadataUnresolved: true
			}
		]);
	});
});

describe('candidates', () => {
	const cat = [
		slice('s1', 'src', [rel('v1', 1), rel('v2', 2)]),
		slice('s2', 'src', [rel('v3', 3), rel('v4', 4)])
	];
	beforeEach(() => ingestReleaseSlices(cat, [K]));

	const hist = (tag: string) => [{ version: { tag } }];
	it('newer-than-deployed comes from the catalogue (uncapped), newest first; gated from status.candidates', () => {
		const r = rollout({
			ref: 'src',
			status: {
				history: hist('v1'),
				// the controller capped its working set at K = 2: v2 is beyond K
				candidates: [
					{ tag: 'v4', gated: false },
					{ tag: 'v3', gated: true, blockedBy: ['g'] }
				]
			}
		});
		expect(tags(releaseCandidates(r))).toEqual(['v4', 'v3', 'v2']);
		expect(tags(gatedReleaseCandidates(r))).toEqual(['v3']);
		expect(releaseCandidates(r)![0].created).toBe('2026-01-05T00:00:00Z'); // catalogue entries, not stubs
	});
	it('no history → every catalogue release; deployed newest → undefined (omitempty)', () => {
		expect(tags(releaseCandidates(rollout({ ref: 'src', status: {} })))).toEqual([
			'v4',
			'v3',
			'v2',
			'v1'
		]);
		const top = rollout({ ref: 'src', status: { history: hist('v4'), candidates: [] } });
		expect(releaseCandidates(top)).toBeUndefined();
		expect(gatedReleaseCandidates(top)).toBeUndefined();
	});
	it("deployed tag left the catalogue → the controller's own status.candidates, stubs in place", () => {
		const r = rollout({
			ref: 'src',
			status: {
				history: hist('gone'),
				candidates: [
					{ tag: 'ghost', created: '2026-12-01T00:00:00Z', gated: true },
					{ tag: 'v4', gated: false }
				]
			}
		});
		const out = releaseCandidates(r)!;
		expect(out[0]).toEqual({ tag: 'ghost', created: '2026-12-01T00:00:00Z' });
		expect(tags(out)).toEqual(['ghost', 'v4']);
		expect(tags(gatedReleaseCandidates(r))).toEqual(['ghost']);
		expect(
			releaseCandidates(rollout({ ref: 'src', status: { history: hist('gone') } }))
		).toBeUndefined();
	});
});

describe('cluster isolation', () => {
	it('same namespace and source on two clusters never mix', () => {
		ingestReleaseSlices(
			[
				slice('s', 'src', [rel('a1', 1)], { cluster: 'east' }),
				slice('s', 'src', [rel('b1', 1), rel('b2', 2)], { cluster: 'west' })
			],
			[catalogueKey('east', 'ns', 'src', 'OCIReleaseSource'), catalogueKey('west', 'ns', 'src', 'OCIReleaseSource')]
		);
		expect(tags(availableReleases(rollout({ ref: 'src', cluster: 'east' })))).toEqual(['a1']);
		expect(tags(availableReleases(rollout({ ref: 'src', cluster: 'west' })))).toEqual(['b1', 'b2']);
		// a rollout with no cluster annotation reads cluster '' → unknown catalogue → loading
		expect(availableReleases(rollout({ ref: 'src' }))).toBeUndefined();
		removeReleaseSlice('east', 'ns', 's');
		expect(availableReleases(rollout({ ref: 'src', cluster: 'east' }))).toEqual([]);
		expect(tags(availableReleases(rollout({ ref: 'src', cluster: 'west' })))).toEqual(['b1', 'b2']);
	});
});

describe('registry', () => {
	it('ingest replaces a source wholesale: a retention-deleted slice disappears', () => {
		ingestReleaseSlices(
			[slice('s1', 'src', [rel('v1', 1)]), slice('s2', 'src', [rel('v2', 2)])],
			[K]
		);
		const r = rollout({ ref: 'src' });
		expect(tags(availableReleases(r))).toEqual(['v1', 'v2']);
		ingestReleaseSlices([slice('s2', 'src', [rel('v2', 2)])], [K]);
		expect(tags(availableReleases(r))).toEqual(['v2']);
	});
	it('a source absent from an ingest is left untouched', () => {
		ingestReleaseSlices([slice('s1', 'src', [rel('v1', 1)])], [K]);
		ingestReleaseSlices([slice('o', 'other', [rel('x', 1)])], []);
		expect(tags(availableReleases(rollout({ ref: 'src' })))).toEqual(['v1']);
	});
	it('upsert adds and replaces; remove deletes', () => {
		upsertReleaseSlice(slice('s1', 'src', [rel('v1', 1)]));
		const r = rollout({ ref: 'src' });
		expect(tags(availableReleases(r))).toEqual(['v1']);
		upsertReleaseSlice(slice('s1', 'src', [rel('v1', 1), rel('v2', 2)]));
		upsertReleaseSlice(slice('s2', 'src', [rel('v3', 3)]));
		expect(tags(availableReleases(r))).toEqual(['v1', 'v2', 'v3']);
		removeReleaseSlice('', 'ns', 's1');
		expect(tags(availableReleases(r))).toEqual(['v3']);
	});
	it('is reactive: a $derived re-runs when slices change', async () => {
		const { flushSync } = await import('svelte');
		const seen: string[][] = [];
		const cleanup = $effect.root(() => {
			$effect(() => {
				seen.push(tags(availableReleases(rollout({ ref: 'src' }))) ?? []);
			});
		});
		flushSync();
		upsertReleaseSlice(slice('s1', 'src', [rel('v1', 1)]));
		flushSync();
		cleanup();
		expect(seen.at(-1)).toEqual(['v1']);
	});
});

describe('catalogues are keyed by source kind and name', () => {
	const HK = catalogueKey('', 'ns', 'api', 'HTTPReleaseSource');
	const OK = catalogueKey('', 'ns', 'api', 'OCIReleaseSource');

	it('two sources of one name in two kinds are two catalogues, each Rollout reads its own', () => {
		ingestReleaseSlices(
			[
				slice('api-o00000', 'api', [rel('o1', 1), rel('o2', 2)], { kind: 'OCIReleaseSource' }),
				slice('api-h00000', 'api', [rel('h1', 1)], { kind: 'HTTPReleaseSource' })
			],
			[OK, HK]
		);
		expect(tags(availableReleases(rollout({ ref: 'api' })))).toEqual(['o1', 'o2']);
		expect(tags(availableReleases(rollout({ ref: 'api', kind: 'OCIReleaseSource' })))).toEqual(['o1', 'o2']);
		expect(tags(availableReleases(rollout({ ref: 'api', kind: 'HTTPReleaseSource' })))).toEqual(['h1']);
	});

	it('a slice without a kind label belongs to the deprecated ReleaseSource', () => {
		const old = slice('api-00000', 'api', [rel('d1', 1)], { kind: 'ReleaseSource' });
		expect(old.metadata.labels?.['kuberik.com/release-source-kind']).toBeUndefined();
		expect(sliceCatalogueKey(old)).toBe(catalogueKey('', 'ns', 'api', 'ReleaseSource'));
		ingestReleaseSlices([old], []);
		// an OCI-defaulting Rollout does not see it ...
		expect(releasesOf(rollout({ ref: 'api' })).state).toBe('loading');
		// ... until the controller reports the fallback kind in status.releaseSource.kind
		const fallback = rollout({ ref: 'api', status: { releaseSource: { kind: 'ReleaseSource', name: 'api' } } });
		expect(rolloutSourceKind(fallback)).toBe('ReleaseSource');
		expect(rolloutCatalogueKey(fallback)).toBe(catalogueKey('', 'ns', 'api', 'ReleaseSource'));
		expect(tags(availableReleases(fallback))).toEqual(['d1']);
	});

	it('status.releaseSource.kind only counts for the source the ref names', () => {
		const r = rollout({ ref: 'api', kind: 'HTTPReleaseSource', status: { releaseSource: { kind: 'ReleaseSource', name: 'other' } } });
		expect(rolloutSourceKind(r)).toBe('HTTPReleaseSource');
	});

	it('only HTTP sources get a kind label', () => {
		expect(sourceKindLabel('HTTPReleaseSource', 'eks')).toBe('HTTP feed: eks');
		expect(sourceKindLabel('OCIReleaseSource', 'api')).toBeNull();
		expect(sourceKindLabel('ReleaseSource', 'api')).toBeNull();
	});
});

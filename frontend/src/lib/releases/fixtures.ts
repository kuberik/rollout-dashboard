/** Test helpers for the release catalogue (not imported by app code). */
import { SOURCE_CLUSTER_ANNOTATION } from '../source-dashboard';
import type { ReleaseSliceObject, SliceRelease, ReleaseSourceObject } from './catalogue';
import type { Rollout } from '../../types';

export const rel = (
	tag: string,
	sequence: number,
	extra: Partial<SliceRelease> = {}
): SliceRelease => ({
	tag,
	sequence,
	created: `2026-01-0${(sequence % 9) + 1}T00:00:00Z`,
	...extra
});

export const slice = (
	name: string,
	source: string,
	releases: SliceRelease[],
	o: {
		ns?: string;
		cluster?: string;
		sealed?: boolean;
		rv?: string;
		gen?: number;
		uid?: string;
		created?: string;
		/** the owning source's kind; default OCIReleaseSource. 'ReleaseSource' (deprecated) writes no kind label, like release-controller. */
		kind?: string;
	} = {}
): ReleaseSliceObject => ({
	metadata: {
		name,
		namespace: o.ns ?? 'ns',
		labels: {
			'kuberik.com/release-source': source,
			...((o.kind ?? 'OCIReleaseSource') === 'ReleaseSource'
				? {}
				: { 'kuberik.com/release-source-kind': o.kind ?? 'OCIReleaseSource' })
		},
		annotations: o.cluster === undefined ? null : { [SOURCE_CLUSTER_ANNOTATION]: o.cluster },
		resourceVersion: o.rv,
		generation: o.gen,
		uid: o.uid,
		creationTimestamp: o.created
	},
	source,
	sealed: o.sealed,
	releases
});

export const source = (
	name: string,
	o: { ns?: string; cluster?: string; kind?: string } = {}
): ReleaseSourceObject => ({
	kind: o.kind ?? 'OCIReleaseSource',
	metadata: {
		name,
		namespace: o.ns ?? 'ns',
		annotations: o.cluster === undefined ? null : { [SOURCE_CLUSTER_ANNOTATION]: o.cluster }
	}
});

export const rollout = (
	o: {
		ns?: string;
		cluster?: string;
		ref?: string;
		/** `spec.releaseSourceRef.kind`; omitted = the API default (OCIReleaseSource) */
		kind?: string;
		status?: Record<string, unknown>;
	} = {}
): Rollout =>
	({
		metadata: {
			name: 'app',
			namespace: o.ns ?? 'ns',
			annotations: o.cluster === undefined ? undefined : { [SOURCE_CLUSTER_ANNOTATION]: o.cluster }
		},
		spec: o.ref ? { releaseSourceRef: { ...(o.kind ? { kind: o.kind } : {}), name: o.ref } } : {},
		status: o.status ?? {}
	}) as unknown as Rollout;

/**
 * MOCK ONLY: one Rollout whose releases come from an HTTPReleaseSource (a JSON feed with no image).
 *
 * ROLE: `eks-prod` in namespace `platform` tracks the EKS Kubernetes minors through HTTPReleaseSource `eks`
 * (mock-slices.ts turns it into the source, its slices and `status.releaseSource`). It runs 1.36; 1.37 is the newer
 * release. Each release is a feed entry: version 1.x.0, created = the EKS release date, a URL to the AWS release
 * page and `metadata.endOfSupport`. No other mock rollout is an HTTP feed, so the "HTTP feed: eks" line shows
 * here only. Appended to the fleet list like the bypass demo's rollouts (respond.ts).
 */
import { sitedByApp } from './mock-data';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const EKS_NAMESPACE = 'platform';
export const EKS_ROLLOUT = 'eks-prod';

const RELEASES: { minor: string; created: string; endOfSupport: string }[] = [
	{ minor: '1.35', created: '2026-01-27T09:00:00Z', endOfSupport: '2027-03-27' },
	{ minor: '1.36', created: '2026-05-27T09:00:00Z', endOfSupport: '2027-07-27' },
	{ minor: '1.37', created: '2026-09-30T09:00:00Z', endOfSupport: '2027-11-30' }
];

const release = (r: (typeof RELEASES)[number]) => ({
	tag: r.minor,
	version: `${r.minor}.0`,
	created: r.created,
	url: `https://docs.aws.amazon.com/eks/latest/userguide/kubernetes-versions-standard.html#kubernetes-${r.minor}`,
	metadata: { endOfSupport: r.endOfSupport }
});

function build(): Obj {
	const live = RELEASES[1];
	const next = RELEASES[2];
	return {
		apiVersion: 'kuberik.com/v1alpha1',
		kind: 'Rollout',
		metadata: { name: EKS_ROLLOUT, namespace: EKS_NAMESPACE, labels: { environment: 'prod' }, annotations: {} },
		// pinned to the running minor: an EKS upgrade is a deliberate step, never an automatic promotion
		spec: { versionHistoryLimit: 10, minBakeTime: '5m', wantedVersion: live.minor },
		status: {
			wantedVersion: live.minor,
			currentVersion: live.minor,
			availableReleases: RELEASES.map(release),
			releaseCandidates: [{ tag: next.minor, created: next.created }],
			gatedReleaseCandidates: [],
			history: [
				{
					version: release(live),
					timestamp: '2026-06-02T09:00:00Z',
					triggeredBy: { kind: 'System', name: 'System' },
					bakeStatus: 'Succeeded',
					bakeStartTime: '2026-06-02T09:00:00Z',
					bakeEndTime: '2026-06-02T09:05:00Z'
				}
			],
			gates: []
		}
	};
}

let rollout: Obj | null = null;
export const getEksRollouts = (): Obj[] => [(rollout ??= build())];
export const isEksRollout = (namespace: string, name: string) => namespace === EKS_NAMESPACE && name === EKS_ROLLOUT;

export function getEksEnvironments(): Obj[] {
	const envs = [
		{
			apiVersion: 'environments.kuberik.com/v1alpha1',
			kind: 'Environment',
			metadata: { name: EKS_ROLLOUT, namespace: EKS_NAMESPACE },
			spec: { environment: 'prod', name: EKS_ROLLOUT, rolloutRef: { name: EKS_ROLLOUT } },
			status: { currentVersion: RELEASES[1].minor, lastStatusChangeTime: '2026-06-02T09:05:00Z' }
		}
	];
	return sitedByApp(envs as never, getEksRollouts() as never) as Obj[];
}

/**
 * /fleet/clusters/<name> REDIRECTS to /rollouts?cluster=<name> (coordinator ruling 2026-12-04: no separate cluster page; a cluster is a filter of
 * the real rollouts list with a slim cluster header above it, ClusterFilterHeader). FleetClusterPage stays in the tree, unreachable.
 */
import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params, url }) => {
	const sp = new URLSearchParams(url.search);
	sp.set('cluster', params.name);
	redirect(307, `${base}/rollouts?${sp.toString()}`);
};

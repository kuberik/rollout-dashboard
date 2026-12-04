/**
 * /fleet/clusters/<name> REDIRECTS to /rollouts?cluster=<name> (coordinator ruling 2026-12-04: no separate cluster page; a cluster is a filter of
 * the real rollouts list with a slim cluster header above it, ClusterFilterHeader). FleetClusterPage stays in the tree, unreachable.
 */
import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import type { PageLoad } from './$types';
import { rolloutsFilterHref } from '$lib/components/new/fleet/filter-head';

export const load: PageLoad = ({ params, url }) => {
	redirect(307, `${base}${rolloutsFilterHref('cluster', params.name, url.searchParams)}`);
};

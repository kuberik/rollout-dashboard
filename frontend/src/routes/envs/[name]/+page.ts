/**
 * /envs/<name> REDIRECTS to /rollouts?env=<tier> (coordinator ruling 2026-12-04, Luka 14:20: "we might want to just redirect to rollouts list").
 * An environment is a filter of the real rollouts list, with a slim env header above it (EnvFilterHeader); the old EnvPage stays in the tree,
 * unreachable. A production region (`prod-<region>`) lands on its tier: the list has no region facet. Other params (?scenario=, ?calm=) are kept.
 */
import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import type { PageLoad } from './$types';

const tierOfEnvName = (name: string): string => {
	const n = name.toLowerCase();
	return n === 'production' ? 'prod' : n.startsWith('prod-') ? 'prod' : n;
};

export const load: PageLoad = ({ params, url }) => {
	const sp = new URLSearchParams(url.search);
	sp.delete('opt');
	sp.set('env', tierOfEnvName(params.name));
	redirect(307, `${base}/rollouts?${sp.toString().replace(/%2C/gi, ',')}`);
};

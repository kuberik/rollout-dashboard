/** /environments REDIRECTS to /fleet (Luka 2026-12-05: the Environments nav item became Fleet). Query params are kept. */
import { redirect } from '@sveltejs/kit';
import { base } from '$app/paths';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	redirect(307, `${base}/fleet${url.search}`);
};

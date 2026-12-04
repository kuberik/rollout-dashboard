/** exp/home-film: the card-header rollups of the Home takes, one spelling each (neutral ink; FILM-BAR §5a). */
import { failedParts } from '$lib/components/new/state-words';
import type { HomeFilm } from './home-film';

/** "2 failing · 1 to approve"; calm: "All clear" */
export function needsRollup(F: Pick<HomeFilm, 'needs'>): string {
	const failing = F.needs.filter((n) => n.failed).length;
	const recovered = F.needs.filter((n) => n.failed && n.recovered).length;
	const approve = F.needs.length - failing;
	const parts = [...failedParts(failing, recovered), approve ? `${approve} to approve` : ''].filter(Boolean);
	return parts.length ? parts.join(' · ') : 'All clear';
}
/** "5 in flight"; while the changes load, nothing (the card draws a skeleton bar: a count before the data is a lie) */
export const tracksRollup = (F: Pick<HomeFilm, 'tracks'> & { loading?: boolean }): string => (F.loading ? '' : F.tracks.length ? `${F.tracks.length} in flight` : 'None in flight');

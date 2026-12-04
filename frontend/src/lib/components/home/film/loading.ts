/**
 * HOME LOADING (2026-12-04). FleetGate draws Home only once the fleet list answered, but the viewer's GitHub changes and the schedules arrive
 * later (about 7s on the stress estate). Until they do, a count or a "Nothing ..." sentence built from them is a lie: Home draws skeletons
 * (src/lib/components/skeleton) of the same size instead. Read from the installed FleetSource; no source (fixtures, tests) = loaded.
 */
import { liveSource } from '$lib/components/home/sketch/fleet-source.svelte';
export const changesLoading = (): boolean => liveSource()?.changesState === 'loading';
export const schedulesLoading = (): boolean => liveSource()?.schedulesState === 'loading';

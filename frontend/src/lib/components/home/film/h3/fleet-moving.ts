/**
 * The apps Fleet's "Moving" figure counts (h2b/fleet-summary.ts `fleetStates`: every app ONCE, on its worst state anywhere; moving = the
 * worst is moving). Same dedupe, same order, so `fleetMovingApps(P).length === fleetStates(P).moving` (tested).
 */
import { byLook, type Pipeline, type AppLine } from '$lib/components/new/env/pipeline';

export function fleetMovingApps(P: Pipeline): string[] {
	const by = new Map<string, AppLine>();
	for (const l of P.stages.flatMap((s) => s.cols.flatMap((c) => [...c.look, ...c.healthy])).sort(byLook)) if (!by.has(l.app)) by.set(l.app, l);
	return [...by.values()].filter((l) => l.look === 'moving').map((l) => l.app);
}

/**
 * FLEET LABELS (label-grouping r5, R4-QA-1 / R4-QA-2): the ONE "applied" rule, published once for every page.
 * RULE: a label clause is APPLIED iff its key is a visible (non-tool) key carried by at least one rollout of the UNFILTERED fleet. An unapplied clause never
 * filters, on any page, and every page marks it "not applied" by the same test. The always-mounted shell gate (FleetGate `keyOrder`) calls `publishFleet`
 * with the unfiltered rollout universe; pages and list sources read `appliedKeys()` / `fleetUniverse()` / `fleetReady()` (reactive).
 * It also owns the menus' key ORDER (`rememberKeyOrder`) and redoes neither unless the universe actually changed (R4-QA-5: a poll that brings the same labels
 * costs one signature compare).
 */
import { rememberKeyOrder, type LabelKey } from './labels';

let universe = $state.raw<readonly LabelKey[]>([]);
let applied = $state.raw<ReadonlySet<string>>(new Set());
let ready = $state(false);
let sig = '';
let orderSig = '';

/** the unfiltered fleet's visible keys with their values; `isReady` = the fleet list has answered with at least one rollout */
export function publishFleet(next: readonly LabelKey[], isReady: boolean): void {
	const s = JSON.stringify(next);
	if (s !== sig) {
		sig = s;
		universe = next;
		applied = new Set(next.map((k) => k.key));
	}
	if (ready !== isReady) ready = isReady;
	const o = next.map((k) => `${k.key}:${k.rows}`).join('|');
	if (o !== orderSig) { orderSig = o; rememberKeyOrder(next); }
}
export const appliedKeys = (): ReadonlySet<string> => applied;
export const fleetUniverse = (): readonly LabelKey[] => universe;
/** false while the list loads: nothing is marked "not applied" before the fleet is known */
export const fleetReady = (): boolean => ready;
/** tests: forget everything */
export function resetFleetLabels(): void { universe = []; applied = new Set(); ready = false; sig = ''; orderSig = ''; }

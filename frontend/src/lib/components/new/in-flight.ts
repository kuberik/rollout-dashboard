/**
 * THE ONE "IN FLIGHT" RULE (Home "N in flight" and /changes "N in flight" read this, never a copy; 2026-12-04, Home truth fix).
 * A change is in flight when it moves or is stopped on its way: it is NOT an ask Home carries under Needs you (counted as "to approve"),
 * and NOT resting at its stop (counted as "at rest"). Rows are changes-why.ts WhyRow (mark === done is "rest").
 */
export const isInFlight = (r: { ask: boolean; rest: boolean }): boolean => !r.ask && !r.rest;

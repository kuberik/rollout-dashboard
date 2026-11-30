import { availableReleases } from '$lib/releases/registry.svelte';
import type { Rollout, Kustomization, OCIRepository } from "../types";
import { BAKE_WORD } from './bake-status';
// ⛔ THIS IMPORT IS CIRCULAR, AND IT IS DELIBERATE — SEE THE NOTE ON
// `detectStuckBehind` BELOW. `view-models/promotion.ts` already imports
// `getDisplayVersion` FROM this file; this file imports only the pure
// gate-classification helper back. The existing `promotion.ts` <->
// `blocking-story.ts` cycle documents why this is safe under ESM (both
// sides are hoisted function declarations, and neither runs at the other
// module's top level) — verified by `npx vitest run`, which throws at
// import time if a cycle does not resolve.
import { promotionBlock, blockNeedsPerson } from './view-models/promotion';
import type { GateContext } from './view-models/blocking-story';
import { displayTimeZone } from './timezone.svelte';


export function formatDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: displayTimeZone()
    });
}

export function formatTimeAgo(start: string, end: Date = new Date()): string {
    return `${formatDuration(start, end)} ago`;
}

// For in-flight rollouts (checking/deploying), prepend the verb so the
// timestamp clearly reads as time-in-state — a rollout sitting at
// 'checking 2h' jumps out as stuck, while 'checking 30s' looks normal.
// THE VERBS COME FROM `bake-status.ts`'s ONE TABLE (2026-08-30): `baking`
// was this product's own word and is now `checking` everywhere at once.
// Returns just the timestamp for terminal states (timestamp alone is
// clear when there's no ongoing process).
export function formatStatusTime(
    bakeStatus: string,
    timestamp: string | null | undefined,
    now: Date = new Date()
): string {
    if (!timestamp) return '';
    const t = formatTimeAgoCompact(timestamp, now);
    if (bakeStatus === 'InProgress') return `${BAKE_WORD.InProgress} ${t}`;
    if (bakeStatus === 'Deploying') return `${BAKE_WORD.Deploying} ${t}`;
    return t;
}

// Compare two rollouts' current versions using their actual deploy history,
// not env-name tier ordering. Direction is derived from data: if my current
// version appears as a past entry in the other rollout's history, the other
// has already deployed and moved past my version → I'm behind. Conversely,
// if the other's current version appears as a past entry in my history,
// I've already deployed past it → I'm ahead. When the versions diverge
// without history overlap, returns 'divergent'.
export type RolloutRelation =
    | { kind: 'same' }
    | { kind: 'behind'; otherVersion: string; by: number | null }
    | { kind: 'ahead'; otherVersion: string; by: number | null }
    | { kind: 'divergent'; otherVersion: string };

export function compareRollouts(
    myRollout: Rollout | null | undefined,
    otherRollout: Rollout | null | undefined
): RolloutRelation | null {
    if (!myRollout || !otherRollout) return null;
    const myH = myRollout.status?.history ?? [];
    const otherH = otherRollout.status?.history ?? [];
    const myV = myH[0] ? getDisplayVersion(myH[0].version) : null;
    const otherV = otherH[0] ? getDisplayVersion(otherH[0].version) : null;
    if (!myV || !otherV) return null;
    if (myV === otherV) return { kind: 'same' };

    // ⛔ RELEASE ORDER FIRST, HISTORY CONTAINMENT ONLY AS THE FALLBACK.
    // (2026-09-05, operator walk on /revisions) `hello-multi-dev` was rolled
    // back through the UI to `6f9524e`, a build prod never ran. Prod's own
    // build (`064b655`) then sat in dev's PAST, prod's history held nothing
    // of dev's, and the containment test below read prod as `behind` dev by
    // four — so two environments on the newest release drew STUCK for a day.
    // History says where a build has BEEN, never which build is newer; the
    // rollout's own oldest-first `status.availableReleases` says that. When
    // either rollout's list places both versions, that order is the answer
    // and the number is the release distance (same denominator as
    // `env-rank.ts`'s `N behind`). Containment survives only for rollouts
    // that publish no list, or whose versions aged out of it.
    const byRelease = compareByReleaseOrder(myRollout, otherRollout, myV, otherV);
    if (byRelease) return byRelease;

    const myVInOtherPast = otherH.slice(1).some((h) => getDisplayVersion(h.version) === myV);
    const otherVInMyPast = myH.slice(1).some((h) => getDisplayVersion(h.version) === otherV);

    if (myVInOtherPast && !otherVInMyPast) {
        const distinct: string[] = [];
        for (const h of otherH) {
            const v = getDisplayVersion(h.version);
            if (distinct[distinct.length - 1] !== v) distinct.push(v);
            if (v === myV) break;
        }
        const idx = distinct.indexOf(myV);
        return { kind: 'behind', otherVersion: otherV, by: idx >= 0 ? idx : null };
    }
    if (otherVInMyPast && !myVInOtherPast) {
        const distinct: string[] = [];
        for (const h of myH) {
            const v = getDisplayVersion(h.version);
            if (distinct[distinct.length - 1] !== v) distinct.push(v);
            if (v === otherV) break;
        }
        const idx = distinct.indexOf(otherV);
        return { kind: 'ahead', otherVersion: otherV, by: idx >= 0 ? idx : null };
    }
    return { kind: 'divergent', otherVersion: otherV };
}

// Order two running versions by a rollout's own oldest-first release list.
// Tries `my` list first (the subject's own upgrade path), then the peer's.
// Returns null when neither list holds both versions.
function compareByReleaseOrder(
    myRollout: Rollout,
    otherRollout: Rollout,
    myV: string,
    otherV: string
): RolloutRelation | null {
    for (const r of [myRollout, otherRollout]) {
        const releases = availableReleases(r);
        if (!Array.isArray(releases) || releases.length === 0) continue;
        const myIdx = releases.findIndex((rel) => getDisplayVersion(rel) === myV);
        const otherIdx = releases.findIndex((rel) => getDisplayVersion(rel) === otherV);
        if (myIdx === -1 || otherIdx === -1) continue;
        if (myIdx === otherIdx) return { kind: 'same' };
        return myIdx < otherIdx
            ? { kind: 'behind', otherVersion: otherV, by: otherIdx - myIdx }
            : { kind: 'ahead', otherVersion: otherV, by: myIdx - otherIdx };
    }
    return null;
}

// 'Stuck' = a rollout that should be progressing but isn't. Two cases:
//   1. checking/deploying state has been running too long (default >1h)
//   2. (cross-env) this rollout is behind a peer for too long (default >24h)
// Returns null when not stuck so callers can `{#if isStuck(...)}` cleanly.
export type StuckReason =
    | { kind: 'baking'; durationMs: number }
    | { kind: 'deploying'; durationMs: number }
    | { kind: 'behind'; peerEnv: string; peerAdvancedMs: number; behindBy: number | null };

export function detectStuck(
    rollout: Rollout | null | undefined,
    options: { now?: Date; bakeThresholdMs?: number } = {}
): StuckReason | null {
    if (!rollout) return null;
    const now = options.now ?? new Date();
    const bakeThreshold = options.bakeThresholdMs ?? 60 * 60 * 1000; // 1h
    const latest = rollout.status?.history?.[0];
    if (!latest || !latest.timestamp) return null;
    const sinceLatest = now.getTime() - new Date(latest.timestamp).getTime();
    if (latest.bakeStatus === 'InProgress' && sinceLatest > bakeThreshold) {
        return { kind: 'baking', durationMs: sinceLatest };
    }
    if (latest.bakeStatus === 'Deploying' && sinceLatest > bakeThreshold) {
        return { kind: 'deploying', durationMs: sinceLatest };
    }
    return null;
}

// Stuck-against-peer detection: compare two rollouts. If `myRollout` is
// behind a peer AND the peer advanced more than `thresholdMs` ago, the
// promotion isn't flowing — return a 'behind' StuckReason. Used on /apps
// and /environments to flag specific cells that aren't being promoted.
//
// ⛔ B1, OPERATOR-WALK FINDING (2026-09-03): THIS COMPARED VERSIONS AND
// A CLOCK, NEVER A GATE. `/apps` rolled `hello-world-dev/hello-world-app`
// back one build through the UI and it landed schedule-held
// (`schedule-gate-fk44d passing:false`) — a hold with a published reopen
// time, the same kind `src/lib/CLAUDE.md`'s "a gate correctly refusing a
// candidate is not a stoppage" rule already protects on the promotion-count
// path (`detectStuckPromotion`). This function had no equivalent: it only
// asked "is a newer build sitting elsewhere for a day", so ANY rollout
// behind a peer for 24h read `stuck`, contract-held or schedule-held or
// genuinely wedged — same amber, same "no progress" sentence, no
// distinction. `blockNeedsPerson` is the exact predicate
// `detectStuckPromotion` already uses for this question (extracted to
// `view-models/promotion.ts` so both callers share one answer): a block
// only counts as stuck when SOME blocking gate classifies `person` or
// `unknown` — `clock` (a schedule) and `upstream` (environment order, a
// dependency contract) are HELD, never stuck, and stay `held: true` on the
// card via `promotionBlock(...).blocked` regardless of this predicate.
//
// ⚠️ `gateContext` defaults to none, same conservative-fallback shape as
// `detectStuckPromotion`: a schedule gate never publishes an allow-list, so
// even with NO join it classifies `check` (not `person`/`unknown`) and this
// guard correctly excuses it — the live B1 repro is fixed by every caller,
// unchanged. A gate that DOES publish an allow-list (the environment
// controller's promotion gate, a `RolloutDependency` contract) without a
// real `GateContext` falls back to `unknown` and STILL counts as stuck —
// callers that can build the same join `/apps` already assembles for
// `blockingStory` should pass it through here too, for the same reason
// `detectStuckPromotion`'s own doc comment gives.
export function detectStuckBehind(
    myRollout: Rollout | null | undefined,
    peerRollout: Rollout | null | undefined,
    peerEnvName: string,
    options: { now?: Date; thresholdMs?: number; gateContext?: GateContext } = {}
): StuckReason | null {
    if (!myRollout || !peerRollout) return null;
    if (myRollout.spec?.wantedVersion) return null; // pinned — by user choice
    const rel = compareRollouts(myRollout, peerRollout);
    if (!rel || rel.kind !== 'behind') return null;
    const block = promotionBlock(myRollout);
    if (block.blocked && !blockNeedsPerson(myRollout, block, options.gateContext)) {
        return null; // held by a clock/upstream gate — that is `held`, not `stuck`
    }
    const now = options.now ?? new Date();
    const threshold = options.thresholdMs ?? 24 * 60 * 60 * 1000; // 24h
    const peerTs = peerRollout.status?.history?.[0]?.timestamp;
    if (!peerTs) return null;
    const peerAdvancedMs = now.getTime() - new Date(peerTs).getTime();
    if (peerAdvancedMs < threshold) return null;
    return { kind: 'behind', peerEnv: peerEnvName, peerAdvancedMs, behindBy: rel.by };
}

// Classify a bakeStatusMessage / failure message into a short diagnostic
// category. The full message is too noisy for list cards; a category tag
// ("healthcheck", "image", "gate", "test", "timeout") gives the on-call
// user enough signal to triage without leaving the list view.
export function categorizeFailure(msg: string | null | undefined): string | null {
    if (!msg) return null;
    const m = msg.toLowerCase();
    if (/health.?check|liveness|readiness|alert|firing|error.?rate/.test(m)) return 'healthcheck';
    if (/image.?pull|cannot pull|registry|pullbackoff|errimagepull|imagepullbackoff/.test(m)) return 'image';
    if (/gate/.test(m)) return 'gate';
    if (/test/.test(m)) return 'test';
    if (/timeout|timed out|deadline/.test(m)) return 'timeout';
    if (/canary|kruise/.test(m)) return 'canary';
    if (/manifest|render|kustom|invalid yaml|invalid spec/.test(m)) return 'manifest';
    if (/permission|forbidden|unauthorized|rbac/.test(m)) return 'permission';
    if (/crashloop|oom|killed/.test(m)) return 'crash';
    if (/network|dial|connection refused|unreachable/.test(m)) return 'network';
    return 'failed';
}

/**
 * ⭐ THE ONE FAILURE PHRASE, EVERYWHERE A SURFACE SAYS A DEPLOY FAILED AS A
 * SENTENCE VERB. (qa11 B4, 2026-10-11.) `categorizeFailure`'s `'healthcheck'`
 * bucket is the single fork: a health-check failure reads "failed its
 * health check" on every surface, a genuine deploy failure reads "failed to
 * deploy" — never one on one page and the other on the next for the SAME
 * event. `activityVerb` (`view-models/activity-verb.ts`) builds its
 * `failed`/`failedHealthCheck` verbs from this, and any page-level banner
 * that states a failure as a sentence (`/environments`, `/envs/[name]`)
 * calls this directly instead of spelling the words itself. The two literal
 * strings below are the ONLY place they may appear in `frontend/src` outside
 * a test or the message catalogue — see `failure-phrase.test.ts`'s guard.
 */
export function failurePhrase(message: string | null | undefined, o: { healthCheck?: boolean } = {}): string {
    /* `healthCheck`: the entry recorded failed health checks (activity-kind.ts's own rule), whatever the message says */
    return o.healthCheck || failureKind(message) === 'healthcheck' ? 'failed its health check' : 'failed to deploy';
}

/**
 * `failurePhrase`'s decision as data: `'healthcheck'` or `'deploy'`. Callers
 * that word the failure themselves (Home, through paraglide) read this
 * instead of matching the English phrase.
 */
export function failureKind(message: string | null | undefined): 'healthcheck' | 'deploy' {
    return categorizeFailure(message) === 'healthcheck' ? 'healthcheck' : 'deploy';
}

/** A build's OWN age, labelled as such ("built 2h ago"): the Newer-builds rows print it beside a hold, where a bare "2h" read as the wait clock (waitClock). */
export function buildAge(created: string, now: Date = new Date()): string {
    return `built ${formatTimeAgoCompact(created, now)} ago`;
}

export function formatTimeAgoCompact(start: string, end: Date = new Date()): string {
    const date = new Date(start);
    // Clock skew (QA #18): an instant slightly in the future is "now", never "-4s".
    const s = Math.max(0, Math.floor((end.getTime() - date.getTime()) / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h`;
    const d = Math.floor(h / 24);
    // Stay in days out to ~3 months. On an ops dashboard "32d" and "24d" are
    // directly comparable at a glance; "1mo" vs "24d" makes an 8-day gap read
    // as far larger and a 32-day-stale production rollout read as merely
    // "a month-ish". Rounding away precision exactly where staleness starts to
    // matter is the wrong trade.
    if (d < 90) return `${d}d`;
    // Because days now run to 90, Math.floor(90/30) means the first month
    // value reachable here is 3 — `1mo` and `2mo` can never be emitted. If you
    // are tempted to "simplify" this, note that lowering the 90 above is what
    // would make them reachable, and that rounding is the bug this replaced.
    const mo = Math.floor(d / 30);
    if (mo < 12) return `${mo}mo`;
    return `${Math.floor(mo / 12)}y`;
}

/** The compact idiom with its "ago": `40s ago`, `1m ago`, `3h ago`. The rollout detail's cards (Health checks, Recent events) print it, so a view that already says `Since 25s` / `20m ago` never mixes in `40 seconds ago`. */
export function formatAgoCompact(start: string, end: Date = new Date()): string {
    return `${formatTimeAgoCompact(start, end)} ago`;
}

export function formatDuration(timestamp: string, now: Date = new Date()): string {
    const date = new Date(timestamp);
    return formatDurationMs(now.getTime() - date.getTime());
}

/**
 * The same long-form wording as `formatDuration`, from a raw millisecond
 * span rather than a timestamp.
 *
 * Exists because the stuck detectors already hand callers a `durationMs` /
 * `peerAdvancedMs` / `waitingMs` and every one of them was converting it
 * back into a fake timestamp (`new Date(Date.now() - ms).toISOString()`)
 * purely to get a phrase out. That round-trip re-reads the clock, so the
 * string could disagree with the number it was formatting. `formatDuration`
 * now delegates here, so there is exactly ONE set of unit boundaries and
 * the existing boundary tests still pin them.
 */
export function formatDurationMs(ms: number): string {
    // Clock skew (QA #18): clamp so no caller can print a negative age.
    const diffInSeconds = Math.max(0, Math.floor(ms / 1000));

    if (diffInSeconds < 60) {
        return `${diffInSeconds} second${diffInSeconds === 1 ? '' : 's'}`;
    }

    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) {
        return `${diffInMinutes} minute${diffInMinutes === 1 ? '' : 's'}`;
    }

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) {
        return `${diffInHours} hour${diffInHours === 1 ? '' : 's'}`;
    }

    const diffInDays = Math.floor(diffInHours / 24);
    // Matches formatTimeAgoCompact: stay in days out to ~3 months so "31 days"
    // and "23 days" stay directly comparable. "1 month" vs "23 days" makes an
    // 8-day gap read as far larger than it is, and it is the long form that
    // sits next to the compact one in the promotion UI.
    if (diffInDays < 90) {
        return `${diffInDays} day${diffInDays === 1 ? '' : 's'}`;
    }

    // Days run to 90 above, so Math.floor(90/30) makes 3 the smallest month
    // value reachable here: "1 month" and "2 months" cannot be produced, and a
    // `=== 1 ? '' : 's'` singular branch would be dead code. Always plural.
    // (The years branch below keeps its singular form — "1 year" IS reachable,
    // at diffInMonths 12..23.) Pinned by the boundary tests in utils.test.ts.
    const diffInMonths = Math.floor(diffInDays / 30);
    if (diffInMonths < 12) {
        return `${diffInMonths} months`;
    }

    const diffInYears = Math.floor(diffInMonths / 12);
    return `${diffInYears} year${diffInYears === 1 ? '' : 's'}`;
}

// Parses Go-style durations ("30m", "1h30m", "45s", "500ms", "1.5s") into
// milliseconds, with every unit time.ParseDuration accepts (ns, us/µs, ms, s,
// m, h). The multi-letter units are matched before "m"/"s", so "500ms" is
// half a second, not 500 minutes. Returns 0 for anything unparseable (callers
// treat a falsy result as "no/indeterminate duration").
const GO_DURATION_UNIT_MS: Record<string, number> = {
    ns: 1e-6,
    us: 1e-3,
    'µs': 1e-3,
    'μs': 1e-3,
    ms: 1,
    s: 1000,
    m: 60000,
    h: 3600000
};
export function parseGoDuration(d: string): number {
    if (!d) return 0;
    const re = /(\d+(?:\.\d+)?)(ns|us|µs|μs|ms|h|m|s)/g;
    let total = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(d))) total += parseFloat(m[1]) * GO_DURATION_UNIT_MS[m[2]];
    return total;
}

type StatusColor = 'yellow' | 'green' | 'red';

export function getRolloutStatus(deployment: Rollout): { color: StatusColor; text: string } {
    const readyCondition = deployment.status?.conditions?.find((c) => c.type === 'Ready');
    if (!readyCondition) {
        return { color: 'yellow', text: 'Unknown' };
    }
    return readyCondition.status === 'True'
        ? { color: 'green', text: 'Ready' }
        : { color: 'red', text: 'Error' };
}

/**
 * Parses the fieldsV1 YAML-like structure and checks if a specific field path is managed
 * @param fieldsV1 The fieldsV1 object from managedFields (already parsed from YAML)
 * @param fieldPath The field path to check (e.g., "spec.wantedVersion")
 * @returns true if the field path is managed, false otherwise
 */
export function isFieldManaged(fieldsV1: any, fieldPath: string): boolean {
    if (!fieldsV1 || typeof fieldsV1 !== 'object') {
        return false;
    }

    // Split the field path into parts
    const pathParts = fieldPath.split('.');

    // Navigate through the fieldsV1 object to check if the path exists
    let current = fieldsV1;
    for (const part of pathParts) {
        if (current && typeof current === 'object') {
            // Check for the field with 'f:' prefix
            const fieldKey = `f:${part}`;
            if (fieldKey in current) {
                current = current[fieldKey];
            } else {
                return false;
            }
        } else {
            return false;
        }
    }

    // If we reach here, the field path exists in the managed fields
    return true;
}

/**
 * Checks if a specific field is managed by a specific manager
 * @param managedFields Array of managed fields from metadata
 * @param managerName The name of the manager to check
 * @param fieldPath The field path to check (e.g., "spec.wantedVersion")
 * @returns true if the field is managed by the specified manager, false otherwise
 */
export function isFieldManagedByManager(
    managedFields: Array<{ manager?: string; fieldsV1?: any }>,
    managerName: string,
    fieldPath: string
): boolean {
    if (!managedFields || !Array.isArray(managedFields)) {
        return false;
    }

    for (const field of managedFields) {
        if (field.manager === managerName && field.fieldsV1) {
            if (isFieldManaged(field.fieldsV1, fieldPath)) {
                return true;
            }
        }
    }

    return false;
}

/**
 * Checks if any field is managed by managers other than the specified one
 * @param managedFields Array of managed fields from metadata
 * @param managerName The name of the manager to exclude from the check
 * @param fieldPath The field path to check (e.g., "spec.wantedVersion")
 * @returns true if the field is managed by another manager, false otherwise
 */
export function isFieldManagedByOtherManager(
    managedFields: Array<{ manager?: string; fieldsV1?: any }>,
    managerName: string,
    fieldPath: string
): boolean {
    if (!managedFields || !Array.isArray(managedFields)) {
        return false;
    }

    for (const field of managedFields) {
        if (field.manager && field.manager !== managerName && field.manager !== '' && field.fieldsV1) {
            if (isFieldManaged(field.fieldsV1, fieldPath)) {
                return true;
            }
        }
    }

    return false;
}

/**
 * Checks if a rollout has the force-deploy annotation and returns the version
 * @param rollout The rollout to check
 * @returns The version that is being force deployed, or null if no force deploy is set
 */
export function getForceDeployVersion(rollout: Rollout): string | null {
    return rollout.metadata?.annotations?.['rollout.kuberik.com/force-deploy'] || null;
}

/**
 * Checks if a rollout has the force-deploy annotation
 * @param rollout The rollout to check
 * @returns true if the force-deploy annotation exists
 */
export function hasForceDeployAnnotation(rollout?: Rollout): boolean {
    return rollout?.metadata?.annotations?.['rollout.kuberik.com/force-deploy'] !== undefined;
}

/**
 * Checks if a specific version is being force deployed
 * @param rollout The rollout to check
 * @param version The version to check
 * @returns true if the specified version is being force deployed
 */
export function isVersionForceDeploying(rollout: Rollout, version: string): boolean {
    const forceDeployVersion = getForceDeployVersion(rollout);
    return forceDeployVersion === version;
}

/**
 * Checks if a rollout has a failed bake status and needs to be resumed
 * @param rollout The rollout to check
 * @returns true if the rollout has a failed bake status
 */
export function hasFailedBakeStatus(rollout: Rollout): boolean {
    if (!rollout?.status?.history || rollout.status.history.length === 0) {
        return false;
    }

    const lastDeployment = rollout.status.history[0];
    return lastDeployment.bakeStatus === 'Failed';
}

/**
 * Checks if a rollout has the unblock-failed annotation
 * @param rollout The rollout to check
 * @returns true if the unblock-failed annotation exists
 */
export function hasUnblockFailedAnnotation(rollout: Rollout): boolean {
    return rollout.metadata?.annotations?.['rollout.kuberik.com/unblock-failed'] === 'true';
}

// Helper function to get display version from version object or annotations
export function getDisplayVersion(versionInfo: {
    version?: string;
    revision?: string;
    tag: string;
}): string {
    return versionInfo.version || versionInfo.revision || versionInfo.tag;
}

/**
 * A deploy message, as PLAIN TEXT.
 *
 * `Rollout.status.history[].message` is authored in Markdown by whatever
 * triggered the deploy, and the controller's own automatic promotions write
 * `*Automatic deployment*`. Every surface that printed it rendered the
 * asterisks literally — seven of them on one `/envs/*` screen — which reads as
 * a broken template rather than as emphasis.
 *
 * We strip rather than render. A deploy board is not a Markdown host: turning
 * an operator-authored string into HTML is a new injection surface for exactly
 * one visual effect (italics) that carries no information here. Stripping the
 * markers keeps the sentence and drops the noise.
 *
 * Handles the emphasis forms the controller and humans actually produce —
 * `**bold**`, `*italic*`, `_italic_`, `` `code` `` — and leaves anything else
 * (including a lone asterisk that is part of the prose) untouched.
 */
export function plainMessage(message: string | null | undefined): string {
    if (!message) return '';
    return message
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*\n]+)\*/g, '$1')
        .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1$2')
        .replace(/`([^`\n]+)`/g, '$1')
        .trim();
}

/**
 * Shorten long version strings for compact display in cells/badges.
 * - Full git SHA (40 hex chars) → first 7 chars (e.g. cf9292d)
 * - Tag with a long hex suffix after a dash (≥12 hex chars, e.g.
 *   main-1776963445-50ef792…) → keep prefix and shorten the hex tail to 7
 * Returns the input unchanged if it's already short or doesn't match.
 * The full version should still be exposed via a `title` attribute for
 * users who need to copy or read the full string.
 */
export function shortenVersion(version: string | null | undefined): string {
    if (!version) return version ?? '';
    if (/^[0-9a-f]{40}$/i.test(version)) return version.slice(0, 7);
    const m = version.match(/^(.+-)([0-9a-f]{12,})$/i);
    if (m) return m[1] + m[2].slice(0, 7);
    return version;
}

/**
 * Extracts URL from gateway or ingress API resources
 * @param resource The managed resource with object field
 * @param groupVersionKind The groupVersionKind string (e.g., "networking.k8s.io/v1/Ingress")
 * @returns The URL string or null if not found
 */
export function extractURLFromGatewayOrIngress(resource: any, groupVersionKind: string): string | null {
    if (!resource?.object) {
        return null;
    }

    const obj = resource.object;
    const kind = groupVersionKind?.split('/').pop() || '';

    // Handle Gateway API resources
    if (groupVersionKind?.includes('gateway.networking.k8s.io')) {
        // Gateway resource
        if (kind === 'Gateway') {
            // Check status.addresses for hostname
            if (obj.status?.addresses && Array.isArray(obj.status.addresses)) {
                for (const addr of obj.status.addresses) {
                    if (addr.type === 'Hostname' && addr.value) {
                        // Determine scheme from listeners
                        let scheme = 'https';
                        if (obj.spec?.listeners && Array.isArray(obj.spec.listeners)) {
                            const httpListener = obj.spec.listeners.find((l: any) => l.protocol === 'HTTP');
                            if (httpListener) {
                                scheme = 'http';
                            }
                        }
                        return `${scheme}://${addr.value}`;
                    }
                }
            }
            // Fallback: check spec.listeners for hostname
            if (obj.spec?.listeners && Array.isArray(obj.spec.listeners)) {
                for (const listener of obj.spec.listeners) {
                    if (listener.hostname) {
                        const scheme = listener.protocol === 'HTTP' ? 'http' : 'https';
                        return `${scheme}://${listener.hostname}`;
                    }
                }
            }
        }
        // HTTPRoute resource
        if (kind === 'HTTPRoute') {
            // Check spec.hostnames
            if (obj.spec?.hostnames && Array.isArray(obj.spec.hostnames) && obj.spec.hostnames.length > 0) {
                const hostname = obj.spec.hostnames[0];
                // Try to determine scheme from parent gateway or default to https
                return `https://${hostname}`;
            }
        }
    }

    // Handle Ingress resources (networking.k8s.io)
    if (groupVersionKind?.includes('networking.k8s.io') && kind === 'Ingress') {
        // Check status.loadBalancer.ingress for hostname or IP
        if (obj.status?.loadBalancer?.ingress && Array.isArray(obj.status.loadBalancer.ingress)) {
            for (const ingress of obj.status.loadBalancer.ingress) {
                const hostname = ingress.hostname || ingress.ip;
                if (hostname) {
                    // Determine scheme from TLS
                    const scheme = obj.spec?.tls && obj.spec.tls.length > 0 ? 'https' : 'http';
                    return `${scheme}://${hostname}`;
                }
            }
        }
        // Fallback: check spec.rules for hostname
        if (obj.spec?.rules && Array.isArray(obj.spec.rules)) {
            for (const rule of obj.spec.rules) {
                if (rule.host) {
                    const scheme = obj.spec?.tls && obj.spec.tls.length > 0 ? 'https' : 'http';
                    return `${scheme}://${rule.host}`;
                }
            }
        }
    }

    return null;
}

export interface DatadogInfo {
	service: string;
	env: string;
	version?: string;
}

export function extractDatadogInfoFromContainers(
	containers: { env?: { name: string; value?: string }[] }[]
): DatadogInfo | null {
	for (const container of containers) {
		let ddService: string | null = null;
		let ddEnv: string | null = null;
		let ddVersion: string | null = null;
		for (const envVar of container.env || []) {
			if (envVar.name === 'DD_SERVICE' && envVar.value) ddService = envVar.value;
			if (envVar.name === 'DD_ENV' && envVar.value) ddEnv = envVar.value;
			if (envVar.name === 'DD_VERSION' && envVar.value) ddVersion = envVar.value;
		}
		if (ddService && ddEnv) return { service: ddService, env: ddEnv, ...(ddVersion ? { version: ddVersion } : {}) };
	}
	return null;
}

export function buildDatadogTestRunsUrl(service: string, version: string): string {
	return `https://app.datadoghq.com/ci/test/runs?query=${encodeURIComponent(`test_level:test -@ci.provider.name:github @test.service:${service} @version:${version}`)}`;
}

export function buildDatadogLogsUrl(service: string, env: string): string {
	return `https://app.datadoghq.com/logs?query=${encodeURIComponent(`service:${service} env:${env}`)}&live=true`;
}

/**
 * Datadog APM trace search filtered to spans emitted by the rollout test.
 *
 * The rollout-test image (see `tests/rollout/src/instrumentation.ts` in the
 * application's own repo) wraps each Playwright test + step in custom APM
 * spans tagged `@rollout.test:true`. Pairing that marker with the standard
 * unified-service tags (`service`, `env`, `version`) narrows the result
 * to exactly the traces produced by the canary's rollout-test Job — the
 * service Deployment's regular APM traffic, which carries the same
 * `service`/`env`/`version` tags but lacks `@rollout.test:true`, is
 * excluded.
 *
 * Each Playwright test produces one trace (root: `rollout_test.test`,
 * children: `rollout_test.step` per `test.step()` call), so the search
 * returns one row per test (more on Job retries) and each row drills
 * into a step-level flame graph.
 */
export function buildDatadogTraceSearchUrl(service: string, env: string, version?: string): string {
	const filters = [`service:${service}`, `env:${env}`, '@rollout.test:true'];
	if (version) filters.splice(2, 0, `version:${version}`);
	return `https://app.datadoghq.com/apm/traces?query=${encodeURIComponent(filters.join(' '))}`;
}

/**
 * ⭐ ONE LINK ROW PER TEST, ONE ICON LANGUAGE. (2026-09-13, site review: the
 * rollout page's Stage 2 tests row.)
 *
 * A `RolloutTest` can name its links TWICE, in two unrelated ways, and the
 * pipeline card used to print both groups back to back on one line: the
 * `rollout.kuberik.com/link.*` annotations a team writes by hand (`Logs`,
 * `CI` — blue, plain text) AND the Datadog links this file DERIVES from the
 * job's own `DD_SERVICE`/`DD_ENV`/`DD_VERSION` (`Logs`, `CI`, `Trace` —
 * violet, each with the Datadog logo). On the demo's own `hello-world-test`
 * that is six links, `Logs` and `CI` printed twice each, and two icon
 * languages one line apart.
 *
 * The merge rule: an EXPLICIT link wins. A team that wrote
 * `link.Logs` pointed it somewhere on purpose, and a derived link that would
 * print the same word is a duplicate of a decision already made — so the
 * derived set only contributes labels the annotations did not claim. Match
 * is case-insensitive and trimmed, because `link.logs` and `link.Logs` are
 * the same intent.
 *
 * `kind` is what the row draws its mark from; it is a function of the LABEL,
 * not of the vendor, so a hand-written `Logs` and a derived `Logs` get the
 * same mark — which is the point.
 */
export type TestLinkKind = 'logs' | 'ci' | 'trace' | 'other';

export type TestLink = {
	label: string;
	url: string;
	kind: TestLinkKind;
	/** Names the destination for the accessible name and tooltip; the row
	 *  prints no vendor logo (see `DatadogLogo`'s own trademark note — a
	 *  brand mark may not be recoloured to fit a monochrome row). */
	vendor?: string;
};

/**
 * ⛔ TOKENS, NOT SUBSTRINGS. The first cut matched `includes('run')` and
 * classified a `Runbook` link as a CI one — and `includes('ci')` would do the
 * same to `Specification`. A label is matched word by word.
 */
const TRACE_WORDS = new Set(['trace', 'traces', 'span', 'spans', 'apm']);
const CI_WORDS = new Set([
	'ci',
	'test',
	'tests',
	'run',
	'runs',
	'build',
	'builds',
	'pipeline',
	'pipelines'
]);

export function testLinkKind(label: string): TestLinkKind {
	const words = label.toLowerCase().split(/[^a-z]+/).filter(Boolean);
	if (words.some((w) => w.startsWith('log'))) return 'logs';
	if (words.some((w) => TRACE_WORDS.has(w))) return 'trace';
	if (words.some((w) => CI_WORDS.has(w))) return 'ci';
	return 'other';
}

export function mergeTestLinks(
	annotations: Record<string, string> | undefined,
	datadog: DatadogInfo | null,
	fallbackVersion: string
): TestLink[] {
	const out: TestLink[] = parseLinkAnnotations(annotations).map((l) => ({
		label: l.label,
		url: l.url,
		kind: testLinkKind(l.label)
	}));
	const taken = new Set(out.map((l) => l.label.trim().toLowerCase()));
	if (!datadog) return out;
	const version = datadog.version || fallbackVersion;
	const derived: TestLink[] = [
		{
			label: 'Logs',
			url: buildDatadogLogsUrl(datadog.service, datadog.env),
			kind: 'logs',
			vendor: 'Datadog'
		},
		{
			label: 'CI',
			url: buildDatadogTestRunsUrl(datadog.service, version),
			kind: 'ci',
			vendor: 'Datadog'
		},
		{
			label: 'Trace',
			url: buildDatadogTraceSearchUrl(datadog.service, datadog.env, version),
			kind: 'trace',
			vendor: 'Datadog'
		}
	];
	for (const d of derived) if (!taken.has(d.label.toLowerCase())) out.push(d);
	return out;
}

export function getResourceStatus(resource: Kustomization | OCIRepository) {
	const readyCondition = resource.status?.conditions?.find((c) => c.type === 'Ready');
	if (!readyCondition) return { status: 'Unknown', color: 'gray' as const };

	if (readyCondition.status === 'True') return { status: 'Ready', color: 'green' as const };

	const reconcilingCondition = resource.status?.conditions?.find((c) => c.type === 'Reconciling');
	const isReconciling =
		reconcilingCondition?.status === 'True' ||
		readyCondition.status === 'Unknown' ||
		readyCondition.reason?.toLowerCase().includes('progress');
	if (isReconciling) return { status: 'Reconciling', color: 'yellow' as const };

	return { status: 'Failed', color: 'red' as const };
}

export function getLastTransitionTime(resource: Kustomization | OCIRepository) {
	const readyCondition = resource.status?.conditions?.find((c) => c.type === 'Ready');
	return readyCondition?.lastTransitionTime;
}

const LINK_ANNOTATION_PREFIX = 'rollout.kuberik.com/link.';

export function parseLinkAnnotations(
	annotations: Record<string, string> | undefined
): { label: string; url: string }[] {
	if (!annotations) return [];
	return Object.entries(annotations)
		.filter(([key]) => key.startsWith(LINK_ANNOTATION_PREFIX))
		.map(([key, url]) => ({
			label: key.slice(LINK_ANNOTATION_PREFIX.length),
			url
		}));
}

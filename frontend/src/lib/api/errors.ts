/**
 * ⛔ A REQUEST THAT HAS FAILED MUST NOT LOOK LIKE A REQUEST THAT IS LOADING.
 *
 * A live UX critique opened `/rollouts/prod/hello-world-prod/does-not-exist`
 * and watched it render five skeleton placeholders **forever**. Measured: the
 * API answered `500` with
 * `{"details":"failed to get rollout: rollouts.kuberik.com \"does-not-exist\"
 * not found"}` and the page fired the same request **15 times in 35 seconds**,
 * showed no message, offered no way back, and threw the server's own sentence
 * away. The same shape produced **16 consecutive 401s** on `/commits` — a
 * console flood and nothing at all on screen. It is also what the human hit in
 * person: a session expired and the dashboard became a blank shell.
 *
 * Three things were wrong and all three live here now:
 *
 * 1. **The server's explanation was discarded.** Every `fetch` wrapper threw
 *    `new Error('Failed to load rollout')` — a string written months ago by
 *    someone who could not know what would go wrong — while the response body
 *    carried a sentence that named the actual object. `ApiError` keeps
 *    `status` and `detail` so the UI can print what the SERVER said.
 *
 * 2. **`isLoading` was doing double duty.** TanStack's `isLoading` is
 *    `isPending && isFetching`; with unlimited retries a query never leaves
 *    pending, so `{#if loading}` is true for the rest of the session. The cure
 *    is a bounded retry policy, so the query reaches `error` and the page can
 *    branch on it.
 *
 * 3. **The retry policy was `retry: infinity` by default, for every status.**
 *    See `isRetryable` — retrying a 404 or a 401 cannot change the answer.
 */

import { isClusterStreamHealthy, areAllClustersHealthy } from './events';

/** What the Go API returns on failure: `{"error": "...", "details": "..."}`. */
type ApiErrorBody = { error?: string; details?: string };

export class ApiError extends Error {
	/** HTTP status. `0` means the request never got an answer (offline, TLS, DNS). */
	readonly status: number;
	/** The server's own sentence, verbatim. Empty when it did not send one. */
	readonly detail: string;
	readonly url: string;
	/**
	 * ⭐ ITEM 4 (AD palette round 8): did the response carry ANY bytes at all?
	 * Distinct from `detail` being empty — a 503 with a plain-text, non-JSON
	 * body (e.g. Envoy's `upstream connect error`) still has `detail === ''`
	 * (its text failed to parse as the `{error, details}` shape) but DID say
	 * something, so `errorFacts` below still owes it a "Server said" row. A
	 * literally empty 503 body owes no row at all — see that function's own
	 * comment. Defaults `true` so every OTHER construction site (the
	 * `status === 0` "never got an answer" case, test fixtures) keeps its
	 * prior behavior unchanged.
	 */
	readonly hasBody: boolean;

	constructor(status: number, message: string, detail: string, url: string, hasBody = true) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.detail = detail;
		this.url = url;
		this.hasBody = hasBody;
	}

	/**
	 * The session is gone or was never there. This is the state that made the
	 * dashboard "a blank shell" — it must be legible, and the way out is a FULL
	 * page navigation, because the oauth2 proxy answers with a 302 that `fetch`
	 * cannot follow.
	 */
	get isAuth(): boolean {
		return this.status === 401 || this.status === 403;
	}

	/**
	 * ⚠️ THE BACKEND ANSWERS 500 FOR A MISSING ROLLOUT. Verified on the live
	 * hub: `GET /api/rollouts/prod/does-not-exist` → `500` with
	 * `details: 'failed to get rollout: rollouts.kuberik.com "does-not-exist"
	 * not found'`. That is a backend bug, but the UI still has to be right
	 * today, and "this object does not exist" is the one 5xx that retrying can
	 * never fix.
	 *
	 * The match is on the SERVER'S OWN WORDS and it only changes the RETRY
	 * POLICY and the HEADLINE — the detail line always prints verbatim, so a
	 * false positive here still shows the reader exactly what came back.
	 */
	get isMissing(): boolean {
		if (this.status === 404) return true;
		if (this.status < 500) return false;
		// ⛔ AN UPSTREAM HTTP STATUS PHRASE IS NOT THIS OBJECT GOING MISSING.
		// (2026-09-18, from caffeinelabs/app#8864.) The heuristic above reads
		// the server's own words, and go-github's error string ends with the
		// verbatim status line it got from GitHub:
		//
		//   GET https://api.github.com/repos/o/r/commits?sha=gio/x: 404 Not Found []
		//
		// which contains `Not Found` and so matched. The dashboard had returned
		// 502 because it could not list a MERGED PR's commit range — the PR was
		// real, fetched, and fully rendered a moment earlier — and the page
		// answered "This pull request does not exist. It may have been deleted,
		// or the address may be wrong." It also set `isRetryable` false, so
		// `Try again` could never clear it. A confident false statement about
		// someone's merged PR is worse than the raw error it replaced.
		//
		// A genuinely absent PR never needs this branch: `main_github_pulls.go`
		// answers a GitHub 404/403 on the PR itself with a real
		// `404 {error: 'not_found', scope: 'pr'}`, which the page renders as
		// "PR not found" on its own path. So excluding the status-phrase shape
		// costs nothing and the rollout case below is untouched.
		//
		// What the branch IS for stays exactly as it was — the backend's 500 on
		// a missing k8s object, whose words are a SENTENCE about the object:
		//   failed to get rollout: rollouts.kuberik.com "x" not found
		// There the phrase is not preceded by a status code. That is the whole
		// discriminator, and it is the narrowest one that separates the two
		// real strings.
		if (/\b[1-5]\d{2}\s+not found\b/i.test(this.detail)) return false;
		return /\bnot found\b/i.test(this.detail);
	}

	/**
	 * NOBODY ANSWERED. `0` is a fetch that never got a response at all
	 * (offline, TLS, DNS, a dropped tunnel); 502/503/504 are a proxy telling
	 * you the thing behind it is not there — which is exactly what a dashboard
	 * deployment scaled to zero produces. Both mean *the request never reached
	 * anything that can read your cluster*, and that is the sentence the
	 * operator needs, not the number.
	 */
	get isUnreachable(): boolean {
		return this.status === 0 || this.status === 502 || this.status === 503 || this.status === 504;
	}

	/** `/api/rollouts` out of the absolute URL, for the "address queried" line. */
	get path(): string {
		if (!this.url) return '';
		try {
			return new URL(this.url, 'http://localhost').pathname;
		} catch {
			return this.url;
		}
	}
}

/**
 * THE RETRY POLICY, DECIDED RATHER THAN INHERITED.
 *
 * - **4xx: never.** 400/401/403/404/409/422 are answers, not accidents. The
 *   request was understood and refused; sending it again at 1s intervals for
 *   the rest of the session produces a console flood and zero new information.
 *   401 in particular needs a PERSON (sign in again), and a retry loop is
 *   exactly what hides that from them.
 * - **408 / 429: yes, bounded.** These name a timing problem, which is the one
 *   4xx class that a later attempt genuinely changes.
 * - **5xx: yes, bounded** (see `MAX_RETRIES`) — a controller restart or a
 *   proxy blip is real and self-healing. Except `isMissing`, above.
 * - **No response at all (`status === 0`): yes, bounded.** Offline, a dropped
 *   tunnel, a restarting dev server.
 */
export function isRetryable(error: unknown): boolean {
	if (!(error instanceof ApiError)) return true; // unknown shape — give it the benefit
	if (error.isMissing) return false;
	if (error.status === 0) return true;
	if (error.status === 408 || error.status === 429) return true;
	if (error.status >= 400 && error.status < 500) return false;
	return true;
}

/** Two retries ≈ 1s + 2s. Past that the UI says what happened instead. */
export const MAX_RETRIES = 2;

/**
 * ⭐ SQUAD-ROLLOUT COORDINATOR, 2026-10-12 — item 2, round 3. A query's own
 * `retry` callback (`(failureCount, error) => boolean`, TanStack's exact
 * signature — no query identity, no access to whether this is the FIRST
 * fetch or the fortieth) cannot tell "this is a fresh failure, worth two
 * quick retries" from "this backend has already been confirmed down for the
 * last five scheduled rechecks, retrying 1s/2s before each one is pure
 * noise." Measured under a sustained outage: every `RECOVERY_POLL_MS` cycle
 * still ran its own full retry cascade, so a rollout tab's own query (and
 * every sibling query keyed the same way) cost up to 3 requests per 30s
 * cycle instead of 1 — 7-10 requests per 60s against a copy that promises
 * "Rechecking every 30s."
 *
 * `pollWhenHealthy` below is the ONE place in the app that already knows
 * "this query just settled into a retryable `error`" — it is consulted
 * right after a fetch (and all of ITS OWN retries) exhausts and TanStack
 * asks "what's the next interval". That is the exact moment to mark the
 * backend CONFIRMED down, module-level: `queryRetry` below reads the mark to
 * skip retrying WITHIN a later cycle (the scheduled interval IS the retry
 * now), while the very FIRST failure anywhere (the mark is still unset)
 * keeps its full two-retry cushion for absorbing a genuine one-off blip.
 * Reset the instant ANY query reports healthy again, so a fresh, unrelated
 * failure after a recovery gets its own cushion back.
 *
 * ⛔ GLOBAL, NOT PER QUERY-KEY — deliberately. This product talks to ONE
 * backend; `/api` is up or it is not. A per-key map would need to thread the
 * query's identity through a callback signature that does not carry one.
 *
 * ⛔ `failureCount` IS 0 ON THE VERY FIRST FAILURE, NOT 1. TanStack's own
 * retryer (`@tanstack/query-core`'s `retryer.ts`) evaluates `retry(failureCount,
 * error)` BEFORE incrementing its counter — the first-ever failure of a
 * fetch is asked about with `failureCount === 0`. A `failureCount >= 1`
 * gate here let that first failure of EVERY scheduled cycle through once
 * regardless of `confirmedOutageAt` — two attempts per cycle instead of
 * one, measured live. Once the outage is confirmed, EVERY attempt of a
 * later cycle is refused, full stop; `failureCount` no longer matters.
 */
let confirmedOutageAt = 0;

export function queryRetry(failureCount: number, error: unknown): boolean {
	if (!isRetryable(error)) return false;
	if (confirmedOutageAt) return false;
	return failureCount < MAX_RETRIES;
}

/** Test-only — `confirmedOutageAt` is module-level, so a test that drives
 *  `pollWhenHealthy` through an `error` state must not leak that mark into
 *  the next test's own `queryRetry` assertions. */
export function _resetQueryRetryStateForTests(): void {
	confirmedOutageAt = 0;
}

export function queryRetryDelay(attemptIndex: number): number {
	return Math.min(1000 * 2 ** attemptIndex, 5000);
}

/**
 * Polling that STOPS when polling is pointless.
 *
 * A `refetchInterval` NUMBER keeps firing after the query has errored, which is
 * how a dead URL produced one request every five seconds for as long as the tab
 * stayed open. As a function it can read the query's own state:
 *
 * - healthy → the caller's interval
 * - errored, not retryable (404 / 401) → **stop**. Nothing about a second
 *   attempt is different, and the UI is already showing the reason and a way out.
 * - errored, retryable (5xx, offline) → back off to `RECOVERY_POLL_MS`, so a
 *   backend that comes back heals the page without a reload, but a backend that
 *   stays down costs one request every 30s instead of six.
 *
 * ⭐ PERF-2026-09-04 §C.6/C.7 — STREAM-AWARE CADENCE. `./events`'
 * `isEventStreamHealthy()` reports whether the SSE change stream
 * (`/api/events/stream`) is currently connected. When a caller passes
 * `streamedMs`, a HEALTHY query additionally checks the stream: connected →
 * `streamedMs` (the slow safety-net interval, since push is doing the real
 * work); disconnected → `ms`, unchanged, i.e. today's cadence. Callers that
 * don't pass `streamedMs` (most per-page overrides — see `+layout.svelte`'s
 * own call for the one that does) keep their exact prior behavior: this is
 * additive, never a silent change to an existing call site's polling rate.
 *
 * ⭐ MULTI-CLUSTER FOLLOW-UP — a third, optional `cluster` argument. "Healthy"
 * used to mean only "is the one EventSource connected"; now that the stream
 * fans in every cluster, that single boolean is too coarse for a rollout
 * living on one spoke while a SIBLING spoke is down. When `cluster` is given,
 * the check is `./events`' `isClusterStreamHealthy(cluster)` — that one
 * cluster's own connection state. When it is omitted, the check is
 * `areAllClustersHealthy()` — every known cluster (hub included) must be up,
 * which is the right bar for a query that reads across the whole fleet
 * (`['rollouts','all']`, `/environments`, `/activity`, `/apps`, `/versions`,
 * the dependency graph, and every other call site that has no one cluster to
 * name). **Rollout-scoped queries (the rollout itself, health-checks,
 * events, managed-resources, rollout-tests, schedules) pass their own
 * `[cluster]` route segment; everything else keeps passing nothing**, which
 * is a real (intentional) tightening of the old default — see
 * `areAllClustersHealthy`'s own doc comment for why "one spoke down still
 * lets the fleet list poll at its old cadence" is correct.
 */
export const RECOVERY_POLL_MS = 30000;

function streamIsHealthyFor(cluster: string | undefined): boolean {
	return cluster !== undefined ? isClusterStreamHealthy(cluster) : areAllClustersHealthy();
}

export function pollWhenHealthy(ms: number, streamedMs?: number, cluster?: string) {
	return (query: { state: { status: string; error: unknown } }): number | false => {
		// ⛔ `status === 'success'`, NOT `status !== 'error'`. TanStack
		// re-evaluates `refetchInterval` on every state change, including the
		// moment a retry attempt WITHIN a confirmed outage's own fetch cycle
		// flips the query to `'pending'` — `!== 'error'` is true for that too,
		// so it reset `confirmedOutageAt` to 0 mid-cascade, which is what let
		// `queryRetry`'s gate above get silently defeated on the SAME cycle it
		// was meant to guard: measured live, a scheduled recheck still ran its
		// full 1s/2s retry cascade every ~30s instead of one request. Only a
		// REAL, confirmed success is evidence the backend answered.
		if (query.state.status === 'success') {
			confirmedOutageAt = 0;
			if (streamedMs !== undefined && streamIsHealthyFor(cluster)) return streamedMs;
			return ms;
		}
		if (query.state.status !== 'error') {
			// `pending` — a fetch (first-ever, or a retry attempt mid-cascade)
			// is in flight. Same interval as `success` would give; `queryRetry`
			// is what decides whether THIS fetch gets to retry, not this value.
			if (streamedMs !== undefined && streamIsHealthyFor(cluster)) return streamedMs;
			return ms;
		}
		if (!isRetryable(query.state.error)) return false;
		// This fetch (and its own bounded retries) just exhausted and settled
		// into `error` — the backend is CONFIRMED down as of now. `queryRetry`
		// reads this to skip retrying within the next scheduled cycle.
		confirmedOutageAt = Date.now();
		return RECOVERY_POLL_MS;
	};
}

/**
 * `staleTime`'s stream-aware counterpart to `pollWhenHealthy` — same
 * signature shape (fallback first, stream-healthy value second, optional
 * cluster third), same "additive, not a behavior change unless you opt in"
 * rule for the first two arguments. TanStack Query accepts a function for
 * `staleTime`, re-evaluated per read, so this reacts to the stream going
 * up/down exactly like `pollWhenHealthy` does for `refetchInterval` — no
 * separate subscription needed.
 */
export function staleTimeWhenHealthy(ms: number, streamedMs: number, cluster?: string) {
	return (): number => (streamIsHealthyFor(cluster) ? streamedMs : ms);
}

/**
 * ONE HEADLINE PER FAILURE CLASS, IN ORDINARY ENGLISH.
 *
 * The novice test applies: none of these names a mechanism. The server's own
 * `detail` is rendered BELOW this, never instead of it — a headline a reader
 * understands plus the exact sentence an engineer needs.
 *
 * `subject` names the thing that could not be loaded ("this rollout", "the
 * rollout list"), so the headline is about the page and not about HTTP.
 */
export function errorHeadline(error: unknown, subject = 'this page'): string {
	if (!(error instanceof ApiError)) {
		return `Could not load ${subject}`;
	}
	if (error.isAuth) {
		return error.status === 403 ? "You don't have access to this" : 'Your session has expired';
	}
	if (error.isMissing) {
		// ⛔ TOTAL, BECAUSE THIS IS THE FAILURE PAGE. `subject[0]` on an empty
		// string is `undefined`, and `.toUpperCase()` on it THROWS — inside the
		// one function whose entire job is to render when something else has
		// already gone wrong. A caller passing `''` (a prop threaded from an
		// unresolved route param, say) turned a legible 404 into a blank screen
		// with a console trace, which is the eternal-skeleton finding again by a
		// different route. Falling back to the default subject keeps the
		// sentence true and the page alive.
		const s = subject || 'this page';
		return `${s[0].toUpperCase()}${s.slice(1)} does not exist`;
	}
	// ⭐ NAME THE THING THAT IS WRONG, NOT THE PAGE THAT NOTICED. A 503 is not
	// "could not load the rollout list" — the rollout list is fine, the server
	// in front of the cluster is gone. An operator woken at 3am acts on
	// "unreachable"; they cannot act on "could not load".
	if (error.isUnreachable) {
		return 'Cannot reach the dashboard server';
	}
	if (error.status >= 500) {
		return 'The dashboard server could not answer';
	}
	return `Could not load ${subject}`;
}

/**
 * The one line that says what happens NEXT, so the state is never a dead end.
 *
 * ⛔ FOR EVERY FAILURE THAT IS NOT AUTH AND NOT A MISSING OBJECT, THIS LINE
 * HAS ONE MORE JOB, AND IT IS THE WHOLE FINDING: **it must make the state
 * impossible to read as an all-clear.** A UX critic scaled the dashboard to
 * zero and found `/rollouts` showing a title and a 12px red aside; at 3am that
 * page reads as *"the cluster has no rollouts"*. A request that FAILED and a
 * request that SUCCEEDED AND RETURNED NOTHING are different facts, and only
 * one of them is an observation about your fleet. So the sentence says, in
 * ordinary words, that nothing here is a reading of the cluster.
 */
export function errorConsequence(error: unknown): string {
	if (error instanceof ApiError) {
		if (error.isAuth) {
			return error.status === 403
				? // ⛔ NOT `can read the cluster but not this namespace`. (2026-08-31)
					// A 403 is the server refusing THIS request; it says nothing about
					// what else the account can read, and the refusal may be about the
					// resource kind, an admission policy or the proxy rather than the
					// namespace. Naming a cause we did not observe sends the reader to
					// argue about the wrong grant. The server's own sentence prints
					// verbatim below this line and is where a cause may legitimately
					// come from.
					'The server refused this request for your account. Ask whoever granted your access.'
				: 'Sign in again to carry on. Nothing you were looking at was lost.';
		}
		if (error.isMissing) {
			return 'It may have been deleted, or the address may be wrong.';
		}
	}
	// A failure the policy will not retry (a 400, a 409) must not promise a
	// poll that `pollWhenHealthy` has already switched off.
	const recovers = isRetryable(error);
	const lead =
		'This is a failed request, not an empty result — nothing on this page is a reading of your cluster.';
	return recovers
		? `${lead} The dashboard tried ${MAX_RETRIES + 1} times, and keeps checking every ${
				RECOVERY_POLL_MS / 1000
			}s, so the page fills itself in when the server answers again.`
		: `${lead} Trying again will not change the answer until something on the server side changes.`;
}

/** One row of the failure record: a field's name and its value. */
export type ErrorFact = { label: string; value: string; handle?: boolean };

/**
 * ⭐ THE FAILURE AS FIELDS, NOT AS A SENTENCE. (2026-09-02)
 *
 * It was `errorDetail`, one string: `/api/rollouts — the server sent no
 * explanation with its HTTP 503.` Read it and it is not a sentence at all — it
 * is THREE machine facts (an address, a status code, and what the server said)
 * welded together with an em dash, and the middle one is smuggled into the
 * grammar of the third. A reader cannot scan it, and the address — the one
 * part they would paste into a terminal — is the part with punctuation stuck
 * to it.
 *
 * Fields want labels. `ErrorState` and `+error.svelte` render this through
 * `FactList`, the product's one aligned `<dl>`, inside the same `<details>`
 * the sentence used to live in.
 *
 * ⛔ THE CONTENT DID NOT CHANGE, ONLY ITS SHAPE. The server's own sentence is
 * still verbatim and is still the last row; a failure with no explanation
 * still SAYS that it had none, because inventing a cause to fill the gap is
 * the defect this function was written against. The address is still the same
 * handle the not-found state prints.
 *
 * ⚠️ THE ADDRESS AND THE STATUS ARE HANDLES. They are mono, `break-all` and
 * muted-by-role in `FactList` — strings you paste after `curl`, not strings
 * you read.
 */
export function errorFacts(error: unknown): ErrorFact[] {
	if (error instanceof ApiError) {
		const facts: ErrorFact[] = [];
		if (error.path) facts.push({ label: 'Address', value: error.path, handle: true });
		if (error.status) facts.push({ label: 'Status', value: `HTTP ${error.status}`, handle: true });
		// ⭐ ITEM 4 (AD palette round 8): a real HTTP status with a GENUINELY
		// empty body earns no "Server said" row at all — there is nothing to
		// report, and printing "nothing" for it reads as if the server had
		// answered with a deliberate silence rather than not answering at the
		// transport level. The two cases this still prints for are unchanged:
		// a non-empty body that just wasn't the `{error, details}` shape
		// (`hasBody`, still says "nothing" — it is this app's OWN vocabulary
		// that came up empty, not the wire), and no response at all
		// (`!error.status`, the one case that was never about a body).
		if (error.detail) {
			facts.push({ label: 'Server said', value: error.detail });
		} else if (!error.status) {
			facts.push({ label: 'Server said', value: 'nothing — the browser could not open a connection' });
		} else if (error.hasBody) {
			facts.push({ label: 'Server said', value: 'nothing' });
		}
		return facts;
	}
	if (error instanceof Error && error.message) return [{ label: 'Error', value: error.message }];
	return [];
}

/**
 * `fetch` + the whole failure contract in one call. Every API wrapper in
 * `src/lib/api` goes through this so that no call site can quietly invent its
 * own error string again.
 */
export async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
	let res: Response;
	try {
		res = await fetch(url, init);
	} catch (e) {
		throw new ApiError(0, 'No response from the server', e instanceof Error ? e.message : '', url);
	}
	if (!res.ok) {
		// Read as text first (never throws), so a genuinely EMPTY body (`''`,
		// e.g. a bare 503 from a scaled-to-zero backend) can be told apart from
		// a non-JSON one that still said SOMETHING (Envoy's plain-text
		// `upstream connect error`) — `ApiError.hasBody` below is that
		// distinction, and `errorFacts` reads it to decide whether a "Server
		// said" row is owed at all.
		const text = await res.text().catch(() => '');
		let body: ApiErrorBody = {};
		if (text) {
			try {
				body = JSON.parse(text) as ApiErrorBody;
			} catch {
				// Not JSON — `body` stays `{}`; `hasBody` still records that the
				// response was not literally empty.
			}
		}
		if (res.status === 401 && isProxySessionGone(body, init)) {
			reauthenticateQuietly();
		}
		throw new ApiError(
			res.status,
			body.error || `Request failed (${res.status})`,
			body.details || body.error || '',
			url,
			text.length > 0
		);
	}
	return res;
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
	const res = await apiFetch(url, init);
	return (await res.json()) as T;
}

/**
 * Leaving the SPA on purpose. `fetch` follows the oauth2 proxy's 302 and hands
 * back HTML, so the only thing that can actually re-authenticate a user is a
 * document navigation.
 */
export function reauthenticate(): void {
	window.location.reload();
}

/**
 * A 401 that only a fresh sign-in can fix: the auth proxy's own answer, not
 * the backend's. The proxy (oauth2-proxy `--api-route`) replies `{}`, and
 * every 401 this backend writes names its reason in `error`
 * (`github_not_connected`, an upstream Unauthorized). Reads only: a failed
 * write is shown to the person instead of reloading under them.
 */
export function isProxySessionGone(body: ApiErrorBody, init?: RequestInit): boolean {
	const method = (init?.method ?? 'GET').toUpperCase();
	return !body.error && (method === 'GET' || method === 'HEAD');
}

const REAUTH_AT_KEY = 'kuberik.reauth-at';
/** At most one automatic sign-in per this window; past it, show the banner. */
export const REAUTH_COOLDOWN_MS = 10 * 60_000;

/**
 * Sign back in without asking. The proxy session can lapse (its cookie
 * expires, or a token refresh fails) while the identity provider's own
 * session is still good, so a document navigation usually comes straight
 * back signed in. Guarded so a 401 that a reload cannot fix shows the
 * "Sign in again" banner instead of reloading in a loop. Returns whether
 * it navigated.
 */
export function reauthenticateQuietly(now = Date.now()): boolean {
	if (typeof window === 'undefined') return false;
	try {
		const last = Number(window.sessionStorage.getItem(REAUTH_AT_KEY) ?? 0);
		if (now - last < REAUTH_COOLDOWN_MS) return false;
		window.sessionStorage.setItem(REAUTH_AT_KEY, String(now));
	} catch {
		return false;
	}
	reauthenticate();
	return true;
}

/**
 * Hovering a rollout link starts its page's first requests. The list, the fleet and GitHub answers are already local (fleet-persist,
 * github-persist), so the one thing a click on a rollout still waits for is that rollout's own detail and the viewer's permissions on it.
 * A pointer resting on a link for HOVER_MS is a strong hint; the two queries are prefetched then, and a click a few hundred ms later finds
 * them answered. A prefetch only fills the cache: an answer younger than its staleTime is not asked again, so sweeping the pointer across a
 * list costs at most one pair of requests per rollout.
 */
import type { QueryClient } from '@tanstack/svelte-query';
import { rolloutPermissionsQueryOptions, rolloutQueryOptions } from './rollouts';

export const HOVER_MS = 80;
/** a prefetched answer is fresh for this long (the change stream keeps a mounted query current after that) */
const PREFETCH_STALE_MS = 10_000;

/** `/rollouts/<cluster>/<namespace>/<name>[/<tab>]` → its parts, else null */
export function rolloutTarget(pathname: string): { cluster: string; namespace: string; name: string } | null {
	const m = /^\/rollouts\/([^/]+)\/([^/]+)\/([^/?#]+)/.exec(pathname);
	if (!m) return null;
	try {
		return { cluster: decodeURIComponent(m[1]), namespace: decodeURIComponent(m[2]), name: decodeURIComponent(m[3]) };
	} catch {
		return null;
	}
}

export function prefetchRollout(client: QueryClient, t: { cluster: string; namespace: string; name: string }): void {
	void client.prefetchQuery({ ...rolloutQueryOptions(t), staleTime: PREFETCH_STALE_MS });
	void client.prefetchQuery({ ...rolloutPermissionsQueryOptions(t), staleTime: PREFETCH_STALE_MS });
}

export function installHoverPrefetch(client: QueryClient): () => void {
	if (typeof document === 'undefined') return () => {};
	let timer: ReturnType<typeof setTimeout> | null = null;
	let armed: HTMLAnchorElement | null = null;
	const cancel = () => {
		if (timer !== null) clearTimeout(timer);
		timer = null;
		armed = null;
	};
	const onOver = (e: Event) => {
		const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
		if (!a || a === armed) return;
		cancel();
		if (a.origin !== location.origin) return;
		const t = rolloutTarget(a.pathname);
		if (!t || a.pathname === location.pathname) return;
		armed = a;
		timer = setTimeout(() => {
			timer = null;
			prefetchRollout(client, t);
		}, HOVER_MS);
	};
	const onOut = (e: Event) => {
		if (armed && !armed.contains((e as PointerEvent).relatedTarget as Node | null)) cancel();
	};
	/* a touch has no hover: the press itself is the hint, and it lands well before the click */
	const onDown = (e: Event) => {
		const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
		const t = a && a.origin === location.origin ? rolloutTarget(a.pathname) : null;
		if (t) prefetchRollout(client, t);
	};
	document.addEventListener('pointerover', onOver, { passive: true });
	document.addEventListener('pointerout', onOut, { passive: true });
	document.addEventListener('touchstart', onDown, { passive: true });
	return () => {
		cancel();
		document.removeEventListener('pointerover', onOver);
		document.removeEventListener('pointerout', onOut);
		document.removeEventListener('touchstart', onDown);
	};
}

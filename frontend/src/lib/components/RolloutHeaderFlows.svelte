<svelte:options runes={true} />

<script lang="ts">
	import { untrack } from 'svelte';
	/**
	 * ROLL BACK AND RETRY, PRESSED IN A ROLLOUT TAB'S HEADER (History, Gates, Logs), ACT WHERE YOU ARE.
	 *
	 * Retry never asks (it re-runs the checks of the build already here), so a press posts `.../retry` at once and reports the result
	 * in a toast, without leaving the tab. Roll back mounts `ChangeVersionFlow` (the recovery warning, then the picker pinned to the
	 * rollback target), as the Overview's panel does, so Cancel leaves you where you were.
	 *
	 * WHY A COMPONENT AND NOT PAGE CODE: three tabs share one header; the header mounts this on the first press, so a tab nobody
	 * presses either button on never runs its queries. Mounted, it reads what the Overview reads (the rollout, its managed
	 * resources), settles them, then acts once per `request`.
	 *
	 * The one case it hands back to the Overview: a failed Kruise step test (that retry asks "retry or skip the tests", a different
	 * dialog that needs the step's data). It navigates there with `?action=retry`, as a card's Retry does.
	 */
	import { createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { goto } from '$app/navigation';
	import ChangeVersionFlow from './ChangeVersionFlow.svelte';
	import { rollbackTarget } from '$lib/view-models/deploy-risk';
	import { dashboardManagesWantedVersion } from '$lib/view-models/pin-hold';
	import { siteOf } from '$lib/view-models/sites-waves';
	import Toast from './Toast.svelte';
	import { rolloutQueryOptions } from '$lib/api/rollouts';
	import { apiPath } from '$lib/api/urls';
	import { href } from '$lib/paths';
	import { getDisplayVersion } from '$lib/utils';
	import { stalledKruiseName, hasFailedStepTests } from '$lib/view-models/retry-context';
	import { failureText, RETRY_FAILED } from '$lib/view-models/failure-text';
	import { reportFailure } from '$lib/stores/failure-toasts.svelte';
	import { rolloutFailureTarget } from '$lib/view-models/failure-target';
	import { toastHideTimer } from '$lib/view-models/toast-timer';
	import { retryActionHref } from '$lib/components/new/rollout-view';
	import type { ManagedResourceStatus } from '../../types';

	let {
		cluster,
		namespace,
		name,
		/** bump once per press of Retry / Roll back */
		request,
		rollbackRequest
	}: { cluster: string; namespace: string; name: string; request: number; rollbackRequest: number } = $props();

	const client = useQueryClient();
	const rolloutQuery = createQuery(() => rolloutQueryOptions({ namespace, name, cluster }));
	const rollout = $derived(rolloutQuery.data?.rollout ?? null);
	const environmentName = $derived(rolloutQuery.data?.environment?.spec?.environment ?? null);
	const site = $derived(rolloutQuery.data?.environment ? siteOf(rolloutQuery.data.environment) : null);
	const kustomizations = $derived(rolloutQuery.data?.kustomizations?.items ?? []);

	// The Overview's own key and fetch, so a visit to it shares the cache.
	const managedQuery = createQuery(() => ({
		queryKey: ['managed-resources', namespace, name, cluster, kustomizations.map((k) => k.metadata?.name)],
		queryFn: async () => {
			const result: Record<string, ManagedResourceStatus[]> = {};
			await Promise.all(
				kustomizations
					.filter((k) => Boolean(k.metadata?.name))
					.map(async (k) => {
						const res = await fetch(apiPath(cluster, `/kustomizations/${k.metadata?.namespace || namespace}/${k.metadata!.name}/managed-resources`));
						if (res.ok) result[k.metadata!.name as string] = (await res.json()).managedResources || [];
					})
			);
			return result;
		},
		enabled: kustomizations.length > 0
	}));

	const settled = $derived(
		!!rollout &&
			(kustomizations.length === 0 || managedQuery.isSuccess || managedQuery.isError)
	);
	const managed = $derived(managedQuery.data ?? {});
	const retriedVersion = $derived.by(() => {
		const v = rollout?.status?.history?.[0]?.version;
		return v ? getDisplayVersion(v) : null;
	});

	let handled = 0;
	$effect(() => {
		if (request <= handled || !settled) return;
		handled = request;
		if (hasFailedStepTests(managed)) {
			goto(retryActionHref(href(`/rollouts/${cluster}/${namespace}/${name}`)));
		} else {
			/* Retry never asks, so the failure has nowhere to print but the toast */
			retry().catch((e) => announce({ tone: 'danger', message: e instanceof Error ? e.message : 'Failed to retry', description: '' }));
		}
	});

	let rollbackOpen = $state(false);
	let rollbackHandled = 0;
	$effect(() => {
		if (rollbackRequest <= rollbackHandled || !rollout) return;
		rollbackHandled = rollbackRequest;
		if (!dashboardManagesWantedVersion(rollout)) return;
		rollbackOpen = true;
	});

	let toast = $state<{ tone: 'success' | 'danger'; message: string; description: string; logs?: boolean } | null>(null);
	let toastOpen = $state(false);
	// a success toast belongs to the rollout it was about
	$effect(() => {
		void `${cluster}/${namespace}/${name}`;
		untrack(() => (toastOpen = false));
	});
	/** One toast for every result this host reports (the picker's own text for Roll back, the Overview's wording). */
	const hideToast = toastHideTimer(() => (toastOpen = false));
	function announce(next: NonNullable<typeof toast>) {
		// a failure is reported app-wide, naming this rollout, and waits to be dismissed; only successes are page-local
		if (next.tone === 'danger') {
			reportFailure(rolloutFailureTarget(rollout, environmentName, site), next.message);
			return;
		}
		toast = next;
		toastOpen = true;
		hideToast(next.tone);
	}
	/** Rejects with the reason (the caller toasts it); resolving shows the success toast. */
	async function retry() {
		const res = await fetch(apiPath(cluster, `/rollouts/${namespace}/${name}/retry`), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ kruiseRolloutName: stalledKruiseName(managed) || '', testAction: '' })
		});
		if (!res.ok) throw new Error(await failureText(RETRY_FAILED, res));
		announce({ tone: 'success', message: 'Retry started', description: `${retriedVersion ?? name} · Check restarted`, logs: true });
		await client.invalidateQueries({ queryKey: rolloutQueryOptions({ namespace, name, cluster }).queryKey });
	}
</script>

{#if rollout}
	<ChangeVersionFlow
		bind:open={rollbackOpen}
		{rollout}
		{cluster}
		{environmentName}
		{site}
		isPinVersionMode={true}
		initialSelectedVersion={rollbackTarget(rollout)?.tag ?? null}
		onSuccess={(m) => {
			announce({ tone: 'success', message: m, description: '' });
			void client.invalidateQueries({ queryKey: rolloutQueryOptions({ namespace, name, cluster }).queryKey });
		}}
		onError={(m) => announce({ tone: 'danger', message: m, description: '' })}
	/>
{/if}

{#snippet viewLogs()}
	<a href={href(`/rollouts/${cluster}/${namespace}/${name}/logs`)} class="nav-link shrink-0">View logs</a>
{/snippet}
<Toast
	bind:open={toastOpen}
	tone={toast?.tone ?? 'info'}
	message={toast?.message ?? ''}
	description={toast?.description ?? ''}
	action={toast?.tone === 'success' && toast.logs ? viewLogs : undefined}
/>

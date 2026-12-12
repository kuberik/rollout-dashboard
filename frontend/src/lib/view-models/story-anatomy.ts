/**
 * BANNER v2 for a `BlockingStory` (BlockingStoryPanel, ScheduleStatus): one pure map from the story's gates to
 * `bannerAnatomy` input. The kind comes from the gates' own kinds (`heldKind`: approval leads, the rest go under Also);
 * the specifics come from the lead gate of that kind (the dependency's subject and the range it needs, the window's name,
 * the promotion's source env). A gate that is a FAULT (the check could not be evaluated) stays critical and is left
 * without anatomy: none of the held kinds says that. `opens` is passed already formatted (the caller owns the clock/zone).
 */
import type { BlockingStory, ClassifiedGate } from './blocking-story';
import { bannerAnatomy, gateChip, heldKind, type BannerAnatomy, type BannerInput, type GateChip } from './banner-anatomy';
import { formatOpensDay } from '$lib/display-time';
import { formatCooldownOpens } from './cooldown';
import { formatTimeUntil } from '$lib/api/schedules';

export interface StoryAnatomyCtx {
	app?: string | null;
	env?: string | null;
	place?: string | null;
	age?: string | null;
	version?: string | null;
	people?: string[];
	/** the newest build waiting (display form): the held-approval banner names it when the page does not */
	waiting?: string | null;
	/** how many approvals the hold needs, when the caller can count distinct rules (an ApprovalPolicy and the gate it owns are one) */
	approvals?: number;
	/** the window's reopening, formatted ("14:00 CEST"); omit when the story has no clock */
	opens?: string | null;
}

const KIND: Record<ClassifiedGate['kind'], 'window' | 'cooldown' | 'dependency' | 'approval' | 'promotion' | 'check' | 'unknown'> = {
	schedule: 'window',
	cooldown: 'cooldown',
	dependency: 'dependency',
	approval: 'approval',
	promotion: 'promotion',
	check: 'check',
	unknown: 'unknown'
};

/** the gates of a hold as chips, approvals counted once (a policy and the gate it owns are one); 2+ of them make the banner "Held by N gates" */
export function storyGateChips(gates: ClassifiedGate[], ctx: StoryAnatomyCtx = {}): GateChip[] {
	const chips: GateChip[] = [];
	let approvalDone = false;
	for (const g of gates) {
		if (g.kind === 'approval') {
			if (approvalDone) continue;
			approvalDone = true;
			chips.push(gateChip({ kind: 'approval', approvals: ctx.approvals ?? gates.filter((x) => x.kind === 'approval').length }));
			continue;
		}
		chips.push(gateChip({ kind: KIND[g.kind], name: g.kind === 'schedule' ? g.displayName : g.kind === 'check' ? (g.displayName ?? g.subject ?? g.label) : g.kind === 'dependency' ? g.subject : null, opens: g.clearsAt ? (g.kind === 'cooldown' ? formatCooldownOpens(g.clearsAt) : formatOpensDay(g.clearsAt)) : null, opensIn: g.clearsAt ? formatTimeUntil(g.clearsAt) : null, need: g.need, source: g.promotionSource ?? g.subject }));
	}
	return chips;
}

/** true when 2+ gates hold the story: its banner is "Held by N gates" with one action, Open gates (never Approve) */
export function isMultiGate(story: Pick<BlockingStory, 'pinnedTo' | 'gates'>, ctx: StoryAnatomyCtx = {}): boolean {
	const gates = story.gates ?? [];
	return !story.pinnedTo && !gates.some((g) => g.fault || g.pending) && storyGateChips(gates, ctx).length >= 2;
}

export function storyAnatomy(story: Pick<BlockingStory, 'pinnedTo' | 'pinnedToDisplay' | 'gates' | 'blocked'>, ctx: StoryAnatomyCtx = {}): BannerAnatomy | undefined {
	const base: BannerInput = { kind: 'held-unknown', app: ctx.app, env: ctx.env, place: ctx.place };
	/* the pinned version is not repeated when the page header already prints it (ctx.version = the running version) */
	if (story.pinnedTo) {
		const v = story.pinnedToDisplay ?? story.pinnedTo;
		const pin = bannerAnatomy({ ...base, kind: 'pinned', version: v === ctx.version ? null : v, people: ctx.people, age: ctx.age });
		/* the page header prints the running build, but a banner with no fact left says nothing: name the pinned build then */
		return pin.facts.length ? pin : bannerAnatomy({ ...base, kind: 'pinned', version: v, people: ctx.people, age: ctx.age });
	}
	const gates = story.gates ?? [];
	/* a gate whose schedule join has not landed yet (`pending`) is not yet a check or a window: no kind until it is (never a flash of "Held by a check") */
	if (gates.length === 0 || gates.some((g) => g.fault || g.pending)) return undefined;
	const { kind, also } = heldKind(gates.map((g) => KIND[g.kind]));
	const chips = storyGateChips(gates, ctx);
	if (chips.length >= 2) return bannerAnatomy({ ...base, kind: 'held-gates', gates: chips });
	const lead = gates.find((g) => `held-${KIND[g.kind]}` === kind);
	return bannerAnatomy({
		...base,
		kind,
		also,
		age: ctx.age,
		people: ctx.people,
		/* the caller counts distinct rules from the raw gates (a policy and its own gate are one approval); else one per approval gate */
		approvals: kind === 'held-approval' ? (ctx.approvals ?? gates.filter((g) => g.kind === 'approval').length) : undefined,
		cause: kind === 'held-dependency' ? lead?.subject : kind === 'held-promotion' ? (lead?.promotionSource ?? lead?.subject) : undefined,
		needs: kind === 'held-dependency' ? lead?.need : undefined,
		check: kind === 'held-check' ? (lead?.displayName ?? lead?.subject ?? lead?.label) : undefined,
		window: kind === 'held-window' ? (lead?.displayName ?? lead?.label) : undefined,
		waiting: kind === 'held-approval' || kind === 'held-cooldown' ? ctx.waiting : undefined,
		opens: kind === 'held-cooldown' ? (lead?.clearsAt ? formatCooldownOpens(lead.clearsAt) : null) : ctx.opens
	});
}

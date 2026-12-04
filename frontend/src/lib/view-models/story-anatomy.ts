/**
 * BANNER v2 for a `BlockingStory` (BlockingStoryPanel, ScheduleStatus): one pure map from the story's gates to
 * `bannerAnatomy` input. The kind comes from the gates' own kinds (`heldKind`: approval leads, the rest go under Also);
 * the specifics come from the lead gate of that kind (the dependency's subject and the range it needs, the window's name,
 * the promotion's source env). A gate that is a FAULT (the check could not be evaluated) stays critical and is left
 * without anatomy: none of the held kinds says that. `opens` is passed already formatted (the caller owns the clock/zone).
 */
import type { BlockingStory, ClassifiedGate } from './blocking-story';
import { bannerAnatomy, heldKind, type BannerAnatomy, type BannerInput } from './banner-anatomy';

export interface StoryAnatomyCtx {
	app?: string | null;
	env?: string | null;
	place?: string | null;
	age?: string | null;
	version?: string | null;
	people?: string[];
	/** the window's reopening, formatted ("14:00 CEST"); omit when the story has no clock */
	opens?: string | null;
}

const KIND: Record<ClassifiedGate['kind'], 'window' | 'dependency' | 'approval' | 'promotion' | 'check' | 'unknown'> = {
	schedule: 'window',
	dependency: 'dependency',
	approval: 'approval',
	promotion: 'promotion',
	check: 'check',
	unknown: 'unknown'
};

export function storyAnatomy(story: Pick<BlockingStory, 'pinnedTo' | 'pinnedToDisplay' | 'gates' | 'blocked'>, ctx: StoryAnatomyCtx = {}): BannerAnatomy | undefined {
	const base: BannerInput = { kind: 'held-unknown', app: ctx.app, env: ctx.env, place: ctx.place };
	/* the pinned version is not repeated when the page header already prints it (ctx.version = the running version) */
	if (story.pinnedTo) {
		const v = story.pinnedToDisplay ?? story.pinnedTo;
		return bannerAnatomy({ ...base, kind: 'pinned', version: v === ctx.version ? null : v, people: ctx.people, age: ctx.age });
	}
	const gates = story.gates ?? [];
	/* a gate whose schedule join has not landed yet (`pending`) is not yet a check or a window: no kind until it is (never a flash of "Held by a check") */
	if (gates.length === 0 || gates.some((g) => g.fault || g.pending)) return undefined;
	const { kind, also } = heldKind(gates.map((g) => KIND[g.kind]));
	const lead = gates.find((g) => `held-${KIND[g.kind]}` === kind);
	return bannerAnatomy({
		...base,
		kind,
		also,
		age: ctx.age,
		people: ctx.people,
		cause: kind === 'held-dependency' ? lead?.subject : kind === 'held-promotion' ? (lead?.promotionSource ?? lead?.subject) : undefined,
		needs: kind === 'held-dependency' ? lead?.need : undefined,
		check: kind === 'held-check' ? (lead?.displayName ?? lead?.subject ?? lead?.label) : undefined,
		window: kind === 'held-window' ? (lead?.displayName ?? lead?.label) : undefined,
		opens: ctx.opens
	});
}

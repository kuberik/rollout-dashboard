/** a-tweak: the row's own version move ("from -> to", the shared 12px mono version token) and the change title, plus the row height the virtual list needs.
 *  Same derivation as b-rework's moveOf, so A, B and C draw the same move for the same rollout. */
import { rawAt, candidateBuilds } from '../data';
import { getDisplayVersion } from '$lib/utils';
import type { Rollout } from '../../../../types';
import type { DirItem } from './dir-model';
import { stateWord, reasonOf } from './r6-model';
import { approvalWord } from '../state-words';

export type Facts = { from: string; to: string; title: string; approvable: boolean };

const waits = (item: DirItem) => item.state === 'waiting' || item.state === 'held';
/** a row the viewer can approve (the Approve button sits on it) */
export const approvable = (item: DirItem): boolean => item.state === 'waiting' && item.src.kind === 'active' && !!(item.src.row.row as { needsYou?: boolean }).needsYou;

export function factsOf(item: DirItem): Facts {
	const h = ((rawAt(item.href) as unknown as Rollout | null)?.status?.history ?? []).map((e) => getDisplayVersion(e.version as never) as string);
	const cur = item.version || h[0] || '';
	const title = item.change?.title ?? '';
	const approve = approvable(item);
	if (waits(item)) {
		const cb = candidateBuilds({ app: item.name, href: item.href })[0];
		const to = cb?.build ?? '';
		return { from: to && to !== cur ? cur : '', to: to || cur, title: title || cb?.title || '', approvable: approve };
	}
	if (item.state === 'progress' || item.state === 'failing') return { from: h[1] && h[1] !== h[0] ? h[1] : '', to: h[0] || cur, title, approvable: approve };
	return { from: '', to: cur, title: '', approvable: approve };
}

/** the row's own state word: a place the viewer can approve says "Needs you" (Home's word) before its reason ("Needs you  Business hours"),
 *  and "Needs your approval" when there is no reason, so the row under the Needs you divider never shows a bare mark (Luka 2026-12-10);
 *  the rest their state word */
export const rowWord = (item: DirItem): string => (approvable(item) ? (reasonOf(item) ? 'Needs you' : approvalWord(true)) : stateWord(item));
/** a row that names its own state (the divider says another word) AND has a reason stacks them: the word on line 1, the reason under it at the word's x.
 *  The word never takes the reason's width, so the top (attention) row is never the one that truncates (R3-DES-5). */
export const stacked = (item: DirItem, groupWord = ''): boolean => (rowWord(item) !== groupWord || !!reasonOf(item)) && !!reasonOf(item);
/* R5 (2026-12-08): "Needs you" is short, so a narrow row keeps word and reason on ONE line ("Held  Business hours . 5.7.1-61 -> 5.8.0-62"); only the
   800-1099 wide row stacks them, inside its 44px. A narrow row's height no longer depends on it. */

/** narrow rows: line 3 (the change, or Approve) only when there is one; 88 with it, 64 without; a stacked state adds its second 16px line (+16).
 *  Wide rows are one 44px line (a stacked state fits its two 16px lines inside it). */
export const NARROW_H = { two: 64, three: 88, stack: 16 } as const;
export const narrowHeight = (f: Pick<Facts, 'title' | 'approvable'>, stack = false): number => (f.title || f.approvable ? NARROW_H.three : NARROW_H.two) + (stack ? NARROW_H.stack : 0);
/** the same height without reading the rollout's history (the list asks it for every row, not just the window) */
export const narrowHeightOf = (item: DirItem, groupWord = ''): number =>
	(void groupWord, narrowHeight({ approvable: approvable(item), title: item.change?.title || (waits(item) ? (candidateBuilds({ app: item.name, href: item.href })[0]?.title ?? '') : '') }, false));

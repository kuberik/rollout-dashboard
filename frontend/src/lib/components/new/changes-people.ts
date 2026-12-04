/**
 * TEAM PEOPLE view-model (/changes ?opt=team-people). Pure composition over classifyChanges().teamP (the same changes the Team rollup counts),
 * so the strip, the list and the rollup cannot disagree.
 *   people   one entry per teammate with a change in flight or landed: moving count (in flight, not at rest), failing flag; failing first
 *   scoped   the team list narrowed to one person (?person=<login>) or everyone: In flight by stop + Landed
 *   capped   bounded view: at most STOP_CAP rows per stop, LANDED_CAP landed, STRIP_CAP people; the rest fold as "N more at <stop>"
 * Rows are the Changes page's own (ref, state, col, word from changes-plumb rowWord) so "Failed" / "Deployed" read as on Home and /rollouts.
 */
import { ago, avatarSrc, personName } from './data';
import { classifyChanges, type PChange } from './changes-page';
import { rowWord, STOPS } from './changes-plumb';
import { inScope } from './derivation-scope';
import { beadRank } from '$lib/view-models/severity';
import type { HomeState } from './data';

export const STOP_CAP = 4;
export const LANDED_CAP = 6;
export const STRIP_CAP = 8;

export type Person = { login: string; name: string; src: string | null; moving: number; failing: number; landed: number };
export type TeamRow = { key: string; repo: string; ref: string; title: string; href: string; state: string; col: string; word: string; age: string; since: number; who: string; name: string; src: string | null; rest: boolean; recovered: boolean };
export type TeamLanded = { key: string; repo: string; ref: string; title: string; href: string; age: string; at: number; who: string; name: string; src: string | null };
export type TeamStop = { col: string; rows: TeamRow[]; shown: TeamRow[]; more: number };
export type TeamView = { stops: TeamStop[]; landed: TeamLanded[]; landedShown: TeamLanded[]; landedMore: number; moving: number };

const sinceOf = (p: PChange) => p.ride.since ?? p.c.since ?? p.c.mergedAt;
const whoOf = (p: PChange): string => p.c.who ?? '';
const nameOf = (login: string): string => personName(login) ?? login;

export function teamPeople(hs: HomeState): Person[] {
	return inScope(() => {
		const m = new Map<string, Person>();
		for (const p of classifyChanges(hs).teamP) {
			const login = whoOf(p);
			if (!login) continue;
			const e = m.get(login) ?? { login, name: nameOf(login), src: avatarSrc(login) ?? null, moving: 0, failing: 0, landed: 0 };
			if (p.state === 'landed') e.landed++;
			else {
				if (!(p.state === 'healthy')) e.moving++;
				if (p.state === 'failed' && !p.c.failure?.recovered) e.failing++;
			}
			m.set(login, e);
		}
		return [...m.values()].sort((a, b) => b.failing - a.failing || b.moving - a.moving || b.landed - a.landed || a.name.localeCompare(b.name));
	});
}

/** the strip: at most `cap` people; a selected person is always kept visible */
export function stripSplit(people: readonly Person[], selected: string | null, cap = STRIP_CAP): { shown: Person[]; more: Person[] } {
	if (people.length <= cap) return { shown: [...people], more: [] };
	let shown = people.slice(0, cap);
	const sel = selected ? people.find((p) => p.login === selected) : undefined;
	if (sel && !shown.includes(sel)) shown = [...shown.slice(0, cap - 1), sel];
	return { shown, more: people.filter((p) => !shown.includes(p)) };
}

export function toggleLogin(cur: string | null, login: string): string | null { return cur === login ? null : login; }

export function teamView(hs: HomeState, person: string | null = null, o: { stopCap?: number; landedCap?: number; open?: readonly string[] } = {}): TeamView {
	return inScope(() => {
		const stopCap = o.stopCap ?? STOP_CAP, landedCap = o.landedCap ?? LANDED_CAP;
		const ps = classifyChanges(hs).teamP.filter((p) => !person || whoOf(p) === person);
		const rows: TeamRow[] = ps.filter((p) => p.state !== 'landed').map((p) => {
			const recovered = p.state === 'failed' && !!p.c.failure?.recovered;
			const login = whoOf(p);
			return { key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, state: p.state, col: p.col, word: rowWord({ state: p.state, col: p.col, recovered }), age: ago(sinceOf(p)), since: Date.parse(sinceOf(p)), who: login, name: nameOf(login), src: avatarSrc(login) ?? null, rest: p.state === 'healthy', recovered };
		});
		const stops: TeamStop[] = STOPS.map((col) => {
			const all = rows.filter((r) => r.col === col).sort((a, b) => Number(a.rest) - Number(b.rest) || beadRank(a.state) - beadRank(b.state) || a.since - b.since);
			const open = o.open?.includes(col);
			const shown = open ? all : all.slice(0, stopCap);
			return { col, rows: all, shown, more: all.length - shown.length };
		}).filter((s) => s.rows.length);
		const landed: TeamLanded[] = ps.filter((p) => p.state === 'landed').map((p) => ({ key: p.c.key, repo: p.c.repo, ref: p.ref, title: p.c.title, href: p.c.changeHref ?? p.c.href, age: ago(sinceOf(p)), at: Date.parse(sinceOf(p)) || 0, who: whoOf(p), name: nameOf(whoOf(p)), src: avatarSrc(whoOf(p)) ?? null }))
			.sort((a, b) => b.at - a.at).filter((l, i, a) => a.findIndex((x) => x.key === l.key) === i);
		const shown = o.open?.includes('landed') ? landed : landed.slice(0, landedCap);
		return { stops, landed, landedShown: shown, landedMore: landed.length - shown.length, moving: rows.filter((r) => !r.rest).length };
	});
}

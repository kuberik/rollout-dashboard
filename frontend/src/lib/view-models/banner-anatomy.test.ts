import { describe, expect, it } from 'vitest';
import { measuredOf } from './health-failures';
import { BANNER_KINDS, MAX_FACTS, alsoWords, bannerAnatomy, gateChip, factsText, heldKind, type BannerInput, type BannerKind } from './banner-anatomy';

/* one realistic input per kind: every specific the call sites pass */
const APP = 'payments-svc';
const SAMPLE: Record<BannerKind, BannerInput> = {
	'held-gates': { kind: 'held-gates', gates: [{ kind: 'approval', name: 'Approval', state: 'Needs 1 approval' }, { kind: 'window', name: 'Deploy window', state: 'Opens Mon 09:00' }] },
	'deploy-failed': { kind: 'deploy-failed', env: 'staging', version: '4.46.0', age: '12m' },
	refused: { kind: 'refused', env: 'prod', version: '4.46.0', age: '3m' },
	'check-failing': { kind: 'check-failing', env: 'prod', place: 'eu-west-1', check: 'HighErrorRate', version: '4.46.0', age: '4m' },
	'check-failed': { kind: 'check-failed', env: 'prod', check: 'HighErrorRate', version: '4.46.0' },
	'warning-check-failed': { kind: 'warning-check-failed', env: 'staging', check: 'LatencyBudget', version: '4.46.0' },
	'rolled-back': { kind: 'rolled-back', env: 'prod', from: '4.46.0', to: '4.45.0', check: 'HighErrorRate' },
	'auto-rolled-back': { kind: 'auto-rolled-back', env: 'prod', from: '4.46.0', to: '4.45.0', check: 'HighErrorRate' },
	'rolling-back': { kind: 'rolling-back', env: 'prod', from: '4.46.0', to: '4.45.0', check: 'HighErrorRate' },
	'held-dependency': { kind: 'held-dependency', env: 'staging', cause: APP, needs: '~2.9.0', age: '6h' },
	'held-window': { kind: 'held-window', env: 'prod', window: 'Business hours', opens: '14:00' },
	'held-cooldown': { kind: 'held-cooldown', env: 'prod', waiting: '0.10.2', reason: '0.10.2 is 1 day old; cooldown needs 7 days (opens Dec 29 08:01 UTC)' },
	'held-approval': { kind: 'held-approval', env: 'prod', people: ['Tom Becker'], age: '2h' },
	'held-promotion': { kind: 'held-promotion', env: 'prod', cause: 'staging', age: '1h' },
	'held-check': { kind: 'held-check', env: 'staging', check: 'SmokeTests' },
	'held-unknown': { kind: 'held-unknown', env: 'dev', age: '3h' },
	pinned: { kind: 'pinned', env: 'prod', version: '4.45.0', people: ['Sarah Miller'] },
	paused: { kind: 'paused', env: 'prod', people: ['Sarah Miller'], age: '1d' },
	stuck: { kind: 'stuck', env: 'staging', version: '4.46.0', age: '40m' },
	checking: { kind: 'checking', env: 'prod', check: 'HighErrorRate', version: '4.46.0' },
	recovered: { kind: 'recovered', env: 'prod', check: 'HighErrorRate', age: '8m' },
	partial: { kind: 'partial', subject: 'Health checks' },
	error: { kind: 'error', subject: 'Rollouts' }
};

const NAMES = [APP, 'checkout-api', 'staging', 'prod', 'dev', 'eu-west-1', 'Tom Becker', 'Sarah Miller', 'HighErrorRate', 'Business hours', '4.46.0', '4.45.0', '14:00', '6h'];

describe('bannerAnatomy', () => {
	it('maps every kind to a title, a glyph and a tone', () => {
		expect(BANNER_KINDS.length).toBeGreaterThanOrEqual(19);
		for (const k of BANNER_KINDS) {
			const a = bannerAnatomy(SAMPLE[k]);
			expect(a.kind).toBe(k);
			expect(a.title.length).toBeGreaterThan(0);
			expect(a.glyph).toBeTruthy();
			expect(a.tone).toBeTruthy();
		}
	});

	it('never puts an app, env, person, check or version in a title', () => {
		for (const k of BANNER_KINDS) {
			const { title } = bannerAnatomy(SAMPLE[k]);
			for (const n of NAMES) expect(title.toLowerCase()).not.toContain(n.toLowerCase());
		}
	});

	it('titles are constant per kind whatever the data', () => {
		/* held-gates counts its gates in its title by design ("Held by 2 gates") */
		for (const k of BANNER_KINDS.filter((x) => x !== 'held-gates')) expect(bannerAnatomy(SAMPLE[k]).title).toBe(bannerAnatomy({ kind: k }).title);
	});

	it('titles name the kind, never vaguely ("a rule"), and stay short', () => {
		for (const k of BANNER_KINDS) {
			const { title } = bannerAnatomy(SAMPLE[k]);
			expect(title).not.toMatch(/\ba rule\b|\brules\b|\bgate\b/i);
			expect(title.split(/\s+/).length).toBeLessThanOrEqual(5);
		}
	});

	it('the facts carry the specifics', () => {
		expect(factsText(bannerAnatomy(SAMPLE['held-dependency']).facts)).toBe('payments-svc ~2.9.0 · staging · 6h');
		expect(factsText(bannerAnatomy(SAMPLE['held-window']).facts)).toBe('Business hours · 14:00 · prod');
		expect(factsText(bannerAnatomy(SAMPLE['held-approval']).facts)).toBe('Tom Becker · prod · 2h');
		expect(factsText(bannerAnatomy(SAMPLE['rolled-back']).facts)).toBe('4.46.0 → 4.45.0 · HighErrorRate failed · prod');
		expect(factsText(bannerAnatomy(SAMPLE['check-failing']).facts)).toBe('HighErrorRate · prod eu-west-1 · 4m');
		for (const k of BANNER_KINDS) {
			const s = SAMPLE[k];
			const txt = factsText(bannerAnatomy(s).facts);
			for (const v of [s.cause, s.env, s.window, s.check, ...(s.people ?? [])]) if (v) expect(txt).toContain(v);
		}
	});

	it('env facts draw as an env badge, names as chips, never coloured text', () => {
		const a = bannerAnatomy(SAMPLE['held-dependency']);
		expect(a.facts[0].values[0]).toEqual({ as: 'chip', text: APP });
		expect(a.facts[1].values[0]).toEqual({ as: 'env', tier: 'staging' });
	});

	it('names the app first only when the page lists several apps', () => {
		expect(factsText(bannerAnatomy({ kind: 'check-failing', app: 'checkout-api', env: 'prod', check: 'HighErrorRate' }).facts)).toBe('checkout-api · prod · HighErrorRate');
		expect(bannerAnatomy({ kind: 'check-failing', app: 'checkout-api' }).title).toBe('Health check failing');
	});

	it('drops facts it has no data for instead of printing a label alone', () => {
		const a = bannerAnatomy({ kind: 'held-dependency', env: 'staging' });
		expect(a.facts.map((f) => f.label)).toEqual(['Where']);
	});

	it('each blocking kind has its own glyph; pause is only for paused', () => {
		const held = ['held-dependency', 'held-window', 'held-approval', 'held-promotion', 'held-check'] as const;
		const glyphs = held.map((k) => bannerAnatomy({ kind: k }).glyph);
		expect(new Set(glyphs).size).toBe(held.length);
		expect(glyphs).not.toContain('pause');
		expect(bannerAnatomy({ kind: 'paused' }).glyph).toBe('pause');
		expect(bannerAnatomy({ kind: 'rolled-back' }).glyph).toBe('rollback');
	});

	it('failures stay critical; rollbacks amber; holds held-amber', () => {
		expect(bannerAnatomy({ kind: 'check-failing' }).tone).toBe('critical');
		expect(bannerAnatomy({ kind: 'deploy-failed' }).tone).toBe('critical');
		expect(bannerAnatomy({ kind: 'rolled-back' }).tone).toBe('warning');
		expect(bannerAnatomy({ kind: 'held-window' }).tone).toBe('held');
	});

	it('a mixed hold leads with the kind a person can lift and names the rest in words', () => {
		expect(heldKind(['dependency', 'approval', 'window'])).toEqual({ kind: 'held-approval', also: ['window', 'dependency'] });
		expect(heldKind(['dependency'])).toEqual({ kind: 'held-dependency', also: [] });
		expect(heldKind(['unknown'])).toEqual({ kind: 'held-unknown', also: [] });
		/* a pin beside the one gate that leads is "Pinned"; 2+ gates are held-gates, never an "Also ..." */
		const a = bannerAnatomy({ kind: 'held-approval', env: 'prod', also: ['pin'] });
		expect(factsText(a.facts)).toBe('prod · Pinned');
		expect(a.facts[a.facts.length - 1]).toMatchObject({ more: true, label: 'Pinned' });
	});
});

describe('bannerAnatomy additions (rollout page)', () => {
	it('refused reads like a failed deploy with its own title', () => {
		const a = bannerAnatomy({ kind: 'refused', env: 'prod', version: '4.46.0', age: '3m ago' });
		expect(a.title).toBe('Deploy refused');
		expect(a.tone).toBe('critical');
		expect(factsText(a.facts)).toBe('4.46.0 · prod · 3m');
	});
	it('a failure no longer shows Blocks rollback in its facts (that lives in Details)', () => {
		const a = bannerAnatomy({ kind: 'deploy-failed', version: '5.2.0', blocks: ['checkout'] });
		expect(factsText(a.facts)).toBe('5.2.0');
		expect(a.facts.some((f) => /blocks rollback/i.test(f.label))).toBe(false);
	});
});

describe('bannerAnatomy additions (builders: held count, pin in a mixed hold)', () => {
	it('an aggregate dependency hold leads with how many rollouts it holds', () => {
		const a = bannerAnatomy({ kind: 'held-dependency', count: 3, cause: 'payments-svc', env: 'staging' });
		expect(a.title).toBe('Held by a dependency');
		expect(factsText(a.facts)).toBe('3 rollouts · payments-svc · staging');
	});
	it('a pin never leads a hold that something else holds: it is a +N chip', () => {
		expect(heldKind(['dependency', 'pin'])).toEqual({ kind: 'held-dependency', also: ['pin'] });
		expect(heldKind(['pin'])).toEqual({ kind: 'pinned', also: [] });
	});

	it('a failing check carries its figure (Measured), else a short outcome (Result); a long message stays behind Details', () => {
		const m = bannerAnatomy({ kind: 'check-failing', check: 'HighErrorRate', measured: '4.2% / 1%', result: 'error rate too high', env: 'prod' });
		expect(factsText(m.facts)).toContain('HighErrorRate · 4.2% / 1% · prod');
		expect(m.facts.some((f) => f.label === 'Result')).toBe(false);
		const r = bannerAnatomy({ kind: 'check-failed', check: 'smoke', result: '1 test failed' });
		/* repeats a word of the title: dropped */
		expect(r.facts.some((f) => f.label === 'Result')).toBe(false);
		const r2 = bannerAnatomy({ kind: 'check-failed', check: 'smoke', result: 'timeout' });
		expect(factsText(r2.facts)).toContain('timeout');
		const long = bannerAnatomy({ kind: 'check-failed', check: 'smoke', result: 'Kustomization reconciliation failed: dry-run failed on 3 objects' });
		expect(long.facts.some((f) => f.label === 'Result')).toBe(false);
		/* holds never carry a figure */
		expect(bannerAnatomy({ kind: 'held-check', check: 'smoke', measured: '1/3' } as BannerInput).facts.some((f) => f.label === 'Measured')).toBe(false);
	});

	it('every kind shows at most MAX_FACTS facts', () => {
		for (const k of BANNER_KINDS) expect(bannerAnatomy(SAMPLE[k]).facts.length).toBeLessThanOrEqual(MAX_FACTS);
	});

	it('every kind stays within 10 visible words (title plus facts, names excluded)', () => {
		for (const k of BANNER_KINDS) {
			const a = bannerAnatomy(SAMPLE[k]);
			/* a gate's name is a name (not counted); its state in words is */
			const gateNames = a.facts.flatMap((f) => f.values).flatMap((v) => (v.as === 'gate' ? v.name.split(/\s+/) : []));
			/* a gate's own reason ("Why") is the controller's sentence, printed as written: the budget counts the facts the dashboard words itself */
			const words = (a.title + ' ' + factsText(a.facts.filter((f) => f.label !== 'Why'))).split(/\s+/).filter((w) => w && w !== '·' && !NAMES.includes(w) && !gateNames.includes(w));
			expect(words.length, k + ': ' + words.join(' ')).toBeLessThanOrEqual(10);
		}
	});

	it('measuredOf draws a figure against its limit, never a State word', () => {
		expect(measuredOf({ name: 'err', kind: 'Threshold', value: '4.2', limit: '1', direction: 'Above', unit: '%' } as never)).toBe('4.2% / 1%');
		expect(measuredOf({ name: 'ready', kind: 'Ratio', value: '1', total: '3', unit: 'ready' } as never)).toBe('1/3 ready');
		expect(measuredOf({ name: 'state', kind: 'State', value: 'Degraded' } as never)).toBeNull();
		expect(measuredOf(undefined)).toBeNull();
	});
});


import { formatOpens } from '$lib/api/schedules';
describe('formatOpens (the Opens fact)', () => {
	it('is just the countdown; the clock only once it has passed', () => {
		const now = new Date('2026-12-04T09:00:00Z');
		expect(formatOpens('2026-12-07T08:00:00Z', now)).toBe('in 2d 23h');
		expect(formatOpens('2026-12-04T08:00:00Z', now)).not.toMatch(/^in /);
	});
});

describe('banner v2 round 2 (AD r1 fixes)', () => {
	it('refused leads with the other writer and the field, never the version the header prints', () => {
		const a = bannerAnatomy({ kind: 'refused', cause: 'gitops-demo', subject: 'spec.values.image.tag', age: '26m' });
		expect(factsText(a.facts)).toBe('gitops-demo · spec.values.image.tag · 26m');
	});
	it('the automatic rollback keeps the film words', () => {
		const a = bannerAnatomy({ kind: 'auto-rolled-back', from: '4.46.0', to: '4.45.0', check: 'HighErrorRate' });
		expect(a.title).toBe('Rolled back automatically');
		expect(factsText(a.facts)).toBe('4.46.0 → 4.45.0 · HighErrorRate failed');
	});
	it('a failure that was not rolled back says so beside its check; no version token', () => {
		const a = bannerAnatomy({ kind: 'check-failing', check: 'HighErrorRate', note: 'not rolled back', version: '4.46.0', age: '5m' });
		expect(factsText(a.facts)).toBe('HighErrorRate · not rolled back · 5m');
	});
	it('an approval hold with a window behind it is Held by 2 gates: one chip each with its state in words, no "Also"', () => {
		const a = bannerAnatomy({ kind: 'held-gates', gates: [gateChip({ kind: 'approval', approvals: 1 }), gateChip({ kind: 'window', opens: 'Mon 09:00' })] });
		expect(a.title).toBe('Held by 2 gates');
		expect(a.glyph).toBe('pause');
		expect(a.facts.flatMap((f) => f.values).filter((v) => v.as === 'gate')).toHaveLength(2);
		expect(factsText(a.facts)).toBe('Approval · Needs 1 approval Deploy window · Opens Mon 09:00');
		expect(JSON.stringify(a)).not.toMatch(/Also/);
	});
	it('more than three gates: three chips, the rest spelled out as "N more gates", never a bare +N', () => {
		const g = (n: string) => ({ kind: 'check' as const, name: n, state: 'Not passing' });
		const a = bannerAnatomy({ kind: 'held-gates', gates: [g('a'), g('b'), g('c'), g('d'), g('e')] });
		expect(a.title).toBe('Held by 5 gates');
		expect(a.facts.flatMap((f) => f.values).filter((v) => v.as === 'gate')).toHaveLength(3);
		expect(a.facts[a.facts.length - 1]).toMatchObject({ more: true, values: [{ text: '2 more gates' }] });
		expect(JSON.stringify(a)).not.toMatch(/Also|\+\d/);
	});
	it('a single approval keeps its own banner and facts', () => {
		const a = bannerAnatomy({ kind: 'held-approval', approvals: 1 });
		expect(a.title).toBe('Waiting for approval');
		expect(factsText(a.facts)).toBe('needs 1 approval');
	});
	it('a held approval with nothing left after context is dropped is built from what is known: build, approvals in words, age', () => {
		const a = bannerAnatomy({ kind: 'held-approval', waiting: '04545ec', approvals: 2, age: '3h ago' });
		expect(factsText(a.facts)).toBe('04545ec · needs 2 approvals · 3h');
		expect(factsText(bannerAnatomy({ kind: 'held-approval', approvals: 1 }).facts)).toBe('needs 1 approval');
		expect(factsText(bannerAnatomy({ kind: 'held-approval', waiting: '04545ec', people: ['ana'], approvals: 1 }).facts)).toBe('04545ec · ana');
	});
	it('overflow is spelled out in the right noun', () => {
		const a = bannerAnatomy({ kind: 'held-approval', people: ['ana', 'wyatt', 'sam', 'emma'] });
		expect(factsText(a.facts)).toBe('ana, wyatt 2 more approvers');
		expect(factsText(bannerAnatomy({ kind: 'held-approval', people: ['ana', 'wyatt', 'sam'] }).facts)).toBe('ana, wyatt 1 more approver');
		expect(alsoWords(['pin'])).toBe('Pinned');
		expect(alsoWords(['window', 'dependency'])).toBe('2 more gates');
	});
	it('never a bare +N, whatever the kind and however little the caller knows', () => {
		const bare = (a: ReturnType<typeof bannerAnatomy>) => a.facts.flatMap((f) => f.values).filter((v) => v.as === 'chip' && /^\+\d+$/.test(v.text));
		for (const kind of BANNER_KINDS) {
			for (const also of [[], ['window'], ['window', 'dependency'], ['window', 'dependency', 'check', 'pin']] as const) {
				const a = bannerAnatomy({ kind, also: [...also] });
				expect(bare(a), `${kind} + ${also.length}`).toEqual([]);
				expect(a.facts.length).toBeLessThanOrEqual(MAX_FACTS);
				/* an overflow chip never stands alone: it says what the others are */
				for (const f of a.facts.filter((x) => x.more)) expect(f.values[0]).toMatchObject({ as: 'chip' });
			}
		}
	});
	it('an aggregate hold names what frees the most', () => {
		expect(factsText(bannerAnatomy({ kind: 'held-dependency', count: 30, cause: 'ledger-core', frees: 7, env: 'prod' }).facts)).toBe('ledger-core frees 7 · prod'); /* AD r2 D8: three tokens; the count leaves */
	});
	it('a measured figure states its unit once (AD r2 D8)', () => {
		expect(factsText(bannerAnatomy({ kind: 'check-failing', check: 'q', measured: '1840 messages / 500 messages' }).facts)).toBe('q · 1840 / 500 messages');
	});
	it('the failure glyph is not the passed shield; refused has its own shape', () => {
		expect(bannerAnatomy({ kind: 'check-failing' }).glyph).toBe('health');
		expect(bannerAnatomy({ kind: 'refused' }).glyph).toBe('refused');
		expect(bannerAnatomy({ kind: 'deploy-failed' }).glyph).toBe('failure');
	});
});

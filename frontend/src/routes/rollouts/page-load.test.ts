import { describe, it, expect } from 'vitest';
import { load } from './+page';

const run = (qs: string) => { try { load({ url: new URL(`https://x.test/rollouts${qs}`) }); return null; } catch (e) { const r = e as { status?: number; location?: string }; return { status: r.status, location: r.location }; } };

describe('/rollouts?state=', () => {
	it('every state word is a filter of the one list: no redirect (failing included, there is no Attention section to land on)', () => {
		for (const w of ['failing', 'progress', 'waiting', 'held', 'rest', 'held,rest', 'failing,held']) expect(run(`?state=${w}`)).toBeNull();
		expect(run('')).toBeNull();
		expect(run('?q=a&env=prod')).toBeNull();
	});
});

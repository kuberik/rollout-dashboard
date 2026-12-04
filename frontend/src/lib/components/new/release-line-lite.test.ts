/** the release line (custom builds) is read from the builds alone: it must equal the ledger's own `custom` stops, on every app of both scenarios */
import { describe, it, expect } from 'vitest';
import { placeHolds, releaseLineOf, apps } from './data';
import { ledgerOf } from './app/app-model';

describe.each(['incident', 'calm'] as const)('%s: releaseLineOf == ledgerOf custom', (hs) => {
	it('agrees on every build of every app', () => {
		for (const app of apps(hs).items.map((a) => a.app)) {
			const ph = placeHolds(app, hs);
			const led = ledgerOf(ph);
			const onLine = releaseLineOf(hs, app);
			for (const s of led) expect(onLine(s.build), `${app} ${s.build}`).toBe(!s.custom);
		}
	});
});

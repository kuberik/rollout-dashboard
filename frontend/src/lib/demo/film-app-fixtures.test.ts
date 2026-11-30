import { afterEach, describe, expect, it } from 'vitest';
import { install } from './film-app-fixtures';
import { extraEnvironments } from './extra-fixtures';

/* round 5, item 8: the film-app preview carries an app with several releases in flight, so the Progress page has a release picker to open */
describe('film-app fixtures', () => {
	afterEach(() => install(false));
	it('also installs ledger-api, whose places sit on three different releases (4.44, 4.45, 4.46)', () => {
		install(true);
		const env = JSON.stringify(extraEnvironments());
		expect(env).toContain('ledger-api');
		expect(env).toContain('checkout-web');
	});
});

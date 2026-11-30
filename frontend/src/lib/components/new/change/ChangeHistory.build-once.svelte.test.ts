import { expect, it } from 'vitest';
import { render } from '@testing-library/svelte';
import ChangeHistory from './ChangeHistory.svelte';
import type { Ev } from './detail-model';

/* ship-feeds 2026-11-30: the header names the change's build once; a History row prints a build only when it differs (never hide a fact that differs) */
it('rows drop the head build and keep a different one', () => {
	const at = (h: number) => new Date(Date.UTC(2026, 10, 12, 12 - h)).toISOString();
	const ev = (i: number, kind: Ev['kind'], build: string): Ev => ({ key: `e${i}`, kind, words: 'Deployed', build, place: null, places: [], tier: 'dev', at: at(i), who: null, href: '/rollouts/dev/x/y' });
	const { container } = render(ChangeHistory, { props: { events: [ev(0, 'moving', '4.42.0-42'), ev(1, 'deployed', '4.41.0-41'), ev(2, 'deployed', '4.42.0-42')], headBuild: '4.42.0-42' } });
	const builds = [...container.querySelectorAll('[data-ev-build]')].map((b) => b.textContent);
	expect(builds).toEqual(['4.41.0-41']);
});

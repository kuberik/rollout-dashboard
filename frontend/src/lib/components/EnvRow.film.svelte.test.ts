import { describe, expect, it } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import { readFileSync } from 'node:fs';
import EnvRow from './EnvRow.svelte';

/* exp/overview-film: the rollout Overview's strip (variant 'film'). A multi-place pill is a button that opens EnvSitePicker; a single-place
   pill is a direct link; the box this page is about keeps its state dot (a dot, never a check icon) with the raised box as its selection. */
const mk = (key: string, wave: number | null, state: 'done' | 'checking' | 'deploying' | 'held', extra: Record<string, unknown> = {}) => ({ key, name: key, wave, state, word: state, href: '/' + key, ...extra });
const dev = { key: 'dev', label: 'dev', word: 'Deployed', sites: [mk('dev-default', null, 'done')] };
const prod = { key: 'prod', label: 'prod', current: true, word: 'Deploying', sites: [mk('us-east-1', 1, 'deploying', { here: true }), mk('us-east-2', 1, 'checking'), mk('eu-west-1', 2, 'done')] };

describe('EnvRow film strip', () => {
	it('draws the film variant only when asked', () => {
		const a = render(EnvRow, { cells: [dev, prod], variant: 'film' });
		expect(a.container.querySelector('.env-row--film')).not.toBeNull();
		a.unmount();
		const b = render(EnvRow, { cells: [dev, prod] });
		expect(b.container.querySelector('.env-row--film')).toBeNull();
	});
	it('a multi-place pill opens the place picker listing every place', async () => {
		const { container, getByRole } = render(EnvRow, { cells: [dev, prod], variant: 'film' });
		const btn = container.querySelector<HTMLButtonElement>('[data-tier="prod"] button.env-box')!;
		expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
		await fireEvent.click(btn);
		expect(getByRole('dialog')).toBeTruthy();
		expect([...document.querySelectorAll('[data-site-row]')].map((e) => e.getAttribute('data-site-row'))).toEqual(['us-east-1', 'us-east-2', 'eu-west-1']);
	});
	it('a single-place pill links straight to its rollout', () => {
		const { container } = render(EnvRow, { cells: [dev, prod], variant: 'film' });
		const a = container.querySelector('[data-tier="dev"] a.env-box');
		expect(a?.getAttribute('href')).toBe('/dev-default');
	});
	it('the selected box keeps its dot: raised, a neutral edge, no ring, never faint', () => {
		const { container } = render(EnvRow, { cells: [dev, { ...dev, key: 'staging', label: 'staging', current: true, sites: [mk('st', null, 'done', { here: true })] }], variant: 'film' });
		const cur = container.querySelector('[data-tier="staging"] .env-box--current')!;
		expect(cur.querySelector('[data-wave-mark]')).not.toBeNull();
		const css = readFileSync('src/lib/components/EnvRow.svelte', 'utf8');
		expect(css).toMatch(/\.env-row--film \.env-site--here \{\s*box-shadow: none;/);
		expect(css).toMatch(/\.env-row--film \.env-box--current,[\s\S]*?background-color: var\(--k-surface\);[\s\S]*?border-color: var\(--k-line-strong\);/);
		expect(css).not.toMatch(/\.env-row--film[^{]*\{[^}]*opacity/);
	});
	it('healthy is the film\'s small green dot: every WaveMark dot is r 3 (film5.js mark \'dot\'), so no shrink rule is needed', () => {
		const { container } = render(EnvRow, { cells: [dev, prod], variant: 'film' });
		expect(container.querySelector('[data-tier="dev"] svg[data-kinds="done"]')).not.toBeNull();
		const css = readFileSync('src/lib/components/EnvRow.svelte', 'utf8');
		// Luka 2026-12-04 13:27: every state is the 6px dot, the film's healthy dot; the old 0.6 shrink is gone
		expect(css).not.toMatch(/transform: scale\(0\.6\)/);
		expect(readFileSync('src/lib/components/WaveMark.svelte', 'utf8')).toMatch(/const R = 3;/);
		// prod (deploying beside a done wave) has a mark that is not done, so the rule leaves its done wave alone
		expect(container.querySelector('[data-tier="prod"] svg[data-wave-mark]:not([data-kinds="done"])')).not.toBeNull();
	});
});


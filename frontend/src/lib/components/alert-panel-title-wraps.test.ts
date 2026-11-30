import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('AlertPanel change line', () => {
	it('wraps the commit title, never truncates it', () => {
		const src = readFileSync(new URL('./AlertPanel.svelte', import.meta.url), 'utf8');
		const title = src.split('\n').find((l) => l.includes('{change.title}'))!;
		expect(title).toContain('data-ap-title');
		expect(title).not.toMatch(/\btruncate\b|text-ellipsis|line-clamp/);
	});
});

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

/** ship-feeds 2026-11-30 (never truncate): the top bar's crumbs WRAP; no crumb, name or namespace in the Navbar carries `truncate`
 *  or a `max-w-[…ch]` cap. The bar is `min-h-[52px]` and grows; the phone header group re-measures `--header-h` live. */
it('the breadcrumb names never truncate', () => {
	const src = readFileSync(resolve(__dirname, 'Navbar.svelte'), 'utf8');
	const markup = src.slice(src.indexOf('</script>'));
	expect(markup).toMatch(/data-crumb-item/);
	const item = markup.slice(markup.indexOf('data-crumb-item') - 200, markup.indexOf('data-crumb-item'));
	expect(item).not.toMatch(/\btruncate\b/);
	expect(markup.replace(/<!--[\s\S]*?-->/g, '')).not.toMatch(/class="[^"]*\btruncate\b/);
	expect(markup).toMatch(/min-h-\[52px\]/);
});

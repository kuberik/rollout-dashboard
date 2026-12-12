import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/svelte';
import GroupRollup from './GroupRollup.svelte';
import LabelChip from './LabelChip.svelte';
import { groupRollup } from '$lib/labels/labels';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const parts = groupRollup({ moving: 2, waiting: 1 }, 5, 'change');
const mm = (narrow: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: narrow, addEventListener() {}, removeEventListener() {} }));

describe('GroupRollup (R3 s2)', () => {
	it('wide: every non-zero state then the total, separators only between parts', () => {
		mm(false);
		const { container } = render(GroupRollup, { parts });
		expect(container.textContent).toBe('2 moving·1 waiting·5 changes');
	});
	it('phone: moving/waiting leave, and no orphan separator is left before the total', () => {
		mm(true);
		const { container } = render(GroupRollup, { parts });
		expect(container.textContent).toBe('5 changes');
		expect(container.querySelectorAll('.gd')).toHaveLength(0);
	});
	it('phone keeps failing and held', () => {
		mm(true);
		const { container } = render(GroupRollup, { parts: groupRollup({ failing: 1, held: 2, moving: 3 }, 9, 'app') });
		expect(container.textContent).toBe('1 failing·2 held·9 apps');
	});
});

describe('LabelChip (R3 s3)', () => {
	it('draws key and value with a tag icon and a remove button', () => {
		const onclear = vi.fn();
		const { container } = render(LabelChip, { prop: 'team', value: 'payments', onclear });
		expect(container.textContent).toContain('team:');
		expect(container.textContent).toContain('payments');
		expect(container.querySelector('svg')).not.toBeNull();
		container.querySelector<HTMLButtonElement>('button')!.click();
		expect(onclear).toHaveBeenCalled();
	});
});

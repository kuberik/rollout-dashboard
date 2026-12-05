import { describe, expect, test } from 'vitest';
import { render } from '@testing-library/svelte';
import ChangeIdentity from './ChangeIdentity.svelte';
import { changeRef, repoName } from './identity';

/** real data with no app mapping: a direct commit names the repo as its service; with nothing to name, the meta never opens with "·" */
describe('ChangeIdentity meta with no app', () => {
	test('empty app leaves no service item, so no separator can lead the line', () => {
		const ref = changeRef({ ref: '3ea23f1c9d', repo: 'acme/kuberik-testing' });
		const { container } = render(ChangeIdentity, { title: 'Add p', href: '/changes/x', app: '', ref });
		expect(container.querySelector('[data-meta-app]')).toBeNull();
		const meta = container.querySelector('[data-change-meta]')!;
		expect((meta.firstElementChild as HTMLElement).children[0].matches('[data-meta-ref="sha"]')).toBe(true);
		expect(meta.textContent?.trim()).toBe('3ea23f1');
	});
	test('the repo name stands in as the service when no app maps', () => {
		expect(repoName('acme/kuberik-testing')).toBe('kuberik-testing');
		const { container } = render(ChangeIdentity, { title: 't', href: '/c', app: repoName('acme/kuberik-testing'), ref: changeRef({ ref: '3ea23f1c9d', repo: 'acme/kuberik-testing' }) });
		expect(container.querySelector('[data-meta-app]')?.textContent).toContain('kuberik-testing');
	});
});

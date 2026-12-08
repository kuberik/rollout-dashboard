import { describe, expect, it } from 'vitest';
import { avatarForActor, avatarForLogin, githubAvatarUrl } from './github-avatar';

/**
 * ⭐ ONE LOOKUP, SAME ANSWER EVERYWHERE. (qa11, 2026-10-11.) `danielreed`
 * used to render with a real photo on `CommitSummary`/`ChangeVersionModal`
 * and a generated monogram on the diff rail's `triggeredBy` and `commit`
 * rows — the SAME login, four call sites, two different pictures. Every
 * caller that has a bare login and the signed-in account's own
 * `fetchGithubStatus` result now goes through this one function.
 */
describe('avatarForLogin: one answer for the same login, everywhere', () => {
	const status = { login: 'danielreed', avatarUrl: 'data:image/png;base64,AAAA' };

	it('the signed-in login resolves to the signed-in account photo', () => {
		expect(avatarForLogin('danielreed', status)).toBe('data:image/png;base64,AAAA');
	});

	it('matches case-insensitively, the way GitHub logins do', () => {
		expect(avatarForLogin('DanielReed', status)).toBe('data:image/png;base64,AAAA');
	});

	it('the diff rail triggeredBy call and the diff rail commit-author call agree for the identical login', () => {
		// Simulates `diff/[version]/+page.svelte`'s two independent `<Avatar>`
		// call sites — `entry.triggeredBy.name` and `commit.author` — both
		// resolving the SAME login through the SAME function.
		const triggeredByAvatar = avatarForLogin('danielreed', status);
		const commitAuthorAvatar = avatarForLogin('danielreed', status);
		expect(triggeredByAvatar).toBe(commitAuthorAvatar);
		expect(triggeredByAvatar).toBe('data:image/png;base64,AAAA');
	});

	it('against the mock or the demo (a data-URI viewer picture), any other login draws no photo: never a remote image', () => {
		expect(avatarForLogin('sam-oliver', status)).toBeUndefined();
	});

	it('no signed-in account (not connected, or no avatar yet) draws no photo', () => {
		expect(avatarForLogin('danielreed', null)).toBeUndefined();
		expect(avatarForLogin('danielreed', { login: 'danielreed', avatarUrl: null })).toBeUndefined();
		expect(avatarForLogin('danielreed', { login: null, avatarUrl: 'data:x' })).toBeUndefined();
	});

	it('an empty or missing login draws no photo', () => {
		expect(avatarForLogin('', status)).toBeUndefined();
		expect(avatarForLogin(null, status)).toBeUndefined();
		expect(avatarForLogin(undefined, status)).toBeUndefined();
	});
});

/** 2026-12-08, Luka: "activity page seems to not be using profile images from github". */
describe('avatarForLogin on github.com: every author gets their GitHub picture', () => {
	const status = { login: 'LittleChimera', avatarUrl: 'https://avatars.githubusercontent.com/u/3183686?v=4' };

	it('the viewer keeps their own picture', () => {
		expect(avatarForLogin('littlechimera', status)).toBe('https://avatars.githubusercontent.com/u/3183686?v=4');
	});

	it('any other login resolves to GitHub\'s public picture, one URL per login', () => {
		expect(avatarForLogin('sam-oliver', status)).toBe('https://avatars.githubusercontent.com/sam-oliver?s=64');
		expect(avatarForLogin('sam-oliver', status)).toBe(githubAvatarUrl('sam-oliver'));
	});

	it('a string that cannot be a login (display name, email, bot) draws no photo', () => {
		for (const s of ['Sam Oliver', 'sam@example.com', 'github-actions[bot]', '-sam', 'sam--oliver', 'a'.repeat(40)]) {
			expect(avatarForLogin(s, status)).toBeUndefined();
		}
	});

	it('a Kubernetes identity is never looked up on GitHub: only the viewer\'s own name gets a photo', () => {
		expect(avatarForActor('sam-oliver', status)).toBeUndefined();
		expect(avatarForActor('LittleChimera', status)).toBe('https://avatars.githubusercontent.com/u/3183686?v=4');
		expect(avatarForActor('admin', null)).toBeUndefined();
	});
});

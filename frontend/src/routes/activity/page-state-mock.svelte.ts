/** A reactive `$app/state` + `goto` for tests: goto rewrites page.url, so a `$derived` over the query reacts as it does in the app. */
export const page = $state({ url: new URL('http://localhost/activity') });
export const gotoCalls: string[] = [];
export async function goto(to: string) {
	gotoCalls.push(to);
	page.url = new URL(to.startsWith('?') ? `http://localhost/activity${to}` : to, 'http://localhost');
}
export const resetPage = () => {
	page.url = new URL('http://localhost/activity');
	gotoCalls.length = 0;
};

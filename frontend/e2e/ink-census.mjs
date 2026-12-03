// usage: BASE=https://host:port OUT=file.json node ink-census.mjs   (via browser-slot.sh)
import { createRequire } from 'module';
import { censusInPage, THRESHOLD } from './ink-census-lib.mjs';
import fs from 'fs';
const { chromium } = createRequire('/home/luka/.claude/skills/gstack/node_modules/')('playwright');
const BASE = process.env.BASE, OUT = process.env.OUT;
const b = await chromium.launch();
const ctx = await b.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const settle = async () => { await page.waitForSelector('main', { timeout: 30000 }); await page.waitForFunction(() => !document.querySelector('[data-fleet-loading]'), null, { timeout: 30000 }); await page.waitForTimeout(1500); };
const hrefs = async (from, sel, not) => { await page.goto(BASE + from); await settle(); const h = await page.locator(sel).evaluateAll((as) => as.map((a) => a.getAttribute('href') || '')); return h.find((x) => x && (!not || !not.test(x))); };
const ro = (await hrefs('/rollouts', 'a[href^="/rollouts/"]', /^\/rollouts\/?$/)).split('/').slice(0, 5).join('/');
const app = (await hrefs('/apps', 'a[href^="/apps/"]', /^\/apps\/?$/)).replace(/\/$/, '');
const ch = await hrefs('/changes', 'a[href^="/changes/"]', /^\/changes\/?$/);
const env = await hrefs('/environments', 'a[href^="/envs/"]');
const ns = ro.split('/')[3];
const routes = { home: '/', rollouts: '/rollouts', 'rollout overview': ro, 'rollout gates': ro + '/gates', 'rollout history': ro + '/history', 'rollout logs': ro + '/logs', 'app overview': app, 'app progress': app + '/progress', dependencies: '/dependencies', activity: '/activity', changes: '/changes', 'change page': ch, 'env page': env, namespace: '/namespaces/' + ns, 'envs/prod': '/envs/prod' };
const hist = await hrefs(ro + '/history', 'a[href*="/diff/"]'); if (hist) routes['rollout diff'] = hist;
const res = {};
for (const theme of ['light', 'dark']) {
  await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch {} }, theme);
  for (const [name, url] of Object.entries(routes)) {
    await page.goto(BASE + url); await page.evaluate((t) => { localStorage.setItem('theme', t); document.documentElement.classList.toggle('dark', t === 'dark'); }, theme);
    try { await settle(); } catch (e) { res[`${name} ${theme}`] = { url, error: String(e).slice(0, 80) }; continue; }
    res[`${name} ${theme}`] = { url, nodes: await page.evaluate(censusInPage, THRESHOLD) };
  }
}
await b.close();
fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
for (const [k, v] of Object.entries(res)) { const n = (v.nodes || []).filter((x) => !x.exempt); console.log(k.padEnd(28), v.error || `${n.length} coloured${(v.nodes.length - n.length) ? ` (+${v.nodes.length - n.length} exempt)` : ''}`); }

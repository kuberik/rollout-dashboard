import { createRequire } from 'module';
const { chromium } = createRequire('/home/luka/.claude/skills/gstack/node_modules/')('playwright');
const [,, base, ...paths] = process.argv;
const b = await chromium.launch(); let bad = 0;
for (const path of paths) for (const [w,h] of [[1440,900],[2560,1300],[390,844]]) {
  const p = await (await b.newContext({viewport:{width:w,height:h},ignoreHTTPSErrors:true})).newPage();
  await p.goto(base+path,{waitUntil:'domcontentloaded'}); await p.waitForSelector('[data-testid=recovered-strip]',{timeout:30000}).catch(()=>{}); await p.waitForTimeout(1500);
  const r = await p.evaluate(()=>{ const ids=['strip-start','strip-failed','strip-ok','strip-now'];
    const bx=ids.map(i=>{const e=document.querySelector(`[data-testid=${i}]`); if(!e) return null; const r=e.getBoundingClientRect(); return {i,l:r.left,r:r.right,t:r.top,b:r.bottom}}).filter(Boolean);
    const o=[]; for(let a=0;a<bx.length;a++)for(let c=a+1;c<bx.length;c++){const A=bx[a],C=bx[c]; if(A.l<C.r+6&&C.l<A.r+6&&A.t<C.b&&C.t<A.b) o.push(A.i+'x'+C.i)}
    const s=document.querySelector('[data-testid=recovered-strip]')?.getBoundingClientRect(); const out=bx.filter(x=>s&&(x.r>s.right+0.5)).map(x=>x.i);
    return {n:bx.length,overlaps:o,outside:out}});
  console.log(path,w,JSON.stringify(r)); if(r.overlaps.length||r.outside.length) bad++;
  await p.close();
}
await b.close(); process.exit(bad?1:0);

import { chromium } from 'playwright-core';
const url=process.argv[2], label=process.argv[3]||url;
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--autoplay-policy=no-user-gesture-required','--no-sandbox','--disable-dev-shm-usage']});
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'});
const page=await ctx.newPage();
const cdp=await ctx.newCDPSession(page);
await cdp.send('Network.enable');
const reqs=new Map(), bytes={};
cdp.on('Network.requestWillBeSent',e=>reqs.set(e.requestId,e.request.url));
cdp.on('Network.loadingFinished',e=>{const u=reqs.get(e.requestId)||'?'; bytes[u]=(bytes[u]||0)+(e.encodedDataLength||0);});
const t0=Date.now();
await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
let playMs=null;
for(let i=0;i<200;i++){
  try{ await page.evaluate(()=>{ const b=document.getElementById('play'); if(b) b.click(); }); }catch(e){}
  await page.waitForTimeout(100);
  const st=await page.evaluate(()=>{
    if(window.MBF){ const s=MBF.state(); return {t:s.t}; }
    if(window.__mbf){ const a=window.__mbf.audio; return {t:a?a.currentTime:0}; }
    return {t:0};
  }).catch(()=>null);
  if(st && st.t>0.25){ playMs=Date.now()-t0; break; }
}
await page.waitForFunction(()=>document.querySelectorAll('.u').length>100,{timeout:60000}).catch(()=>null);
const textMs=Date.now()-t0;
const metrics=await page.evaluate(()=>{
  const nav=performance.getEntriesByType('navigation')[0]||{};
  const paint=performance.getEntriesByType('paint').map(p=>[p.name,Math.round(p.startTime)]);
  return {fcp:paint, domContentLoaded:Math.round(nav.domContentLoadedEventEnd||0), load:Math.round(nav.loadEventEnd||0),
    nodes:document.getElementsByTagName('*').length, words:document.querySelectorAll('.w').length,
    sents:document.querySelectorAll('.u').length,
    sizes:(window.MBF&&MBF.sizes)?MBF.sizes():null,
    heapMB: performance.memory?+(performance.memory.usedJSHeapSize/1048576).toFixed(1):null};
});
const total=Object.values(bytes).reduce((a,b)=>a+b,0);
const worker=(metrics.sizes?(metrics.sizes.book||0)+(metrics.sizes.toc||0):0);
console.log(JSON.stringify({label,url, playMs, textMs, ...metrics, pageBytesKB:Math.round(total/1024), workerBytesKB:Math.round(worker/1024), totalKB:Math.round((total+worker)/1024)},null,1));
console.log(Object.entries(bytes).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([u,v])=>`${(v/1024).toFixed(0).padStart(6)} KB ${u.replace(/^https?:\/\/[^/]+/,'')}`).join('\n'));
await b.close();

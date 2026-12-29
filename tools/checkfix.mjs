import { chromium } from 'playwright-core';
import { loadTruth, expect } from './truth.mjs';
const url=process.argv[2];
const truth=await loadTruth();
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--autoplay-policy=no-user-gesture-required','--no-sandbox']});
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
const p=await ctx.newPage();
p.on('pageerror',e=>console.log('PAGEERROR',e.message));
await p.goto(url,{waitUntil:'load'});
await p.waitForFunction(()=>window.MBF&&MBF.ready(),{timeout:60000});
const S=()=>p.evaluate(()=>MBF.state());
const file=u=>(u||'').split('?')[0].split('/').pop();
const media=[];
const cdp=await ctx.newCDPSession(p);
await cdp.send('Network.enable');
cdp.on('Network.requestWillBeSent',e=>{ if(/\.mp3(\?|$)/.test(e.request.url)) media.push(e.request.url); });

// 1. the fixed spot: 2:05:27 into part 1 = 7527 s
const T=7527;
await p.evaluate(t=>MBF.seek(t,true),T);
await p.waitForTimeout(3500);
let s=await S();
const e=expect(truth,s.t);
console.log('POINT 7527', JSON.stringify({at:+s.t.toFixed(2), seg:s.seg, src:s.src, playing:!s.paused, readyState:s.readyState,
  word:s.wordText, want:e.word, ok:(s.wordText===e.word)&&!s.paused&&s.seg===2&&file(s.src)==='s03.mp3'}));

// 2. boundaries s02->s03 (1->2) and s03->s04 (2->3)
for(const i of [1,2]){
  const t=truth.SEG[i][1]-6;
  await p.evaluate(t=>MBF.seek(t,true),t);
  await p.waitForTimeout(11000);
  const s2=await S();
  console.log('BOUNDARY', JSON.stringify({from:i,to:i+1,wantFile:truth.SEG[i+1][2], seg:s2.seg, src:s2.src, at:+s2.t.toFixed(2),
    playing:!s2.paused, crossed:s2.t>truth.SEG[i][1], ok:s2.seg===i+1&&!s2.paused&&s2.t>truth.SEG[i][1]}));
}
await p.evaluate(()=>{ if(!MBF.state().paused) MBF.toggle(); });
console.log('MEDIA REQUESTS');
[...new Set(media)].forEach(u=>console.log('  '+u));
await b.close();

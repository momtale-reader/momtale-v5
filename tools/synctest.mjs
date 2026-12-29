/* Real sync test: drives the live site in a headless browser and checks what is highlighted
   against the word times in book.js. Usage: node synctest.mjs <url> [--quick] [--n=40] */
import { chromium } from 'playwright-core';
import { loadTruth, expect } from './truth.mjs';

const url = process.argv[2];
if(!url){ console.error('usage: node synctest.mjs <url> [--quick] [--n=40]'); process.exit(2); }
const QUICK = process.argv.includes('--quick');
const PARTS = (process.argv.find(a=>a.startsWith('--parts='))||'--parts=sweep,audio,play,click,bounds').slice(8).split(',');
const want = n => PARTS.includes(n);
const N = (process.argv.find(a=>a.startsWith('--n='))||'--n=40').slice(4)|0;

const truth = await loadTruth();
const T = truth.TOTAL;
const base = u => (u||'').split('?')[0].split('/').pop();

let seed=1234567;
const rnd=()=>{ seed=(seed*1103515245+12345)&0x7fffffff; return seed/0x7fffffff; };

const cases=[];
cases.push({kind:'start', t:0});
cases.push({kind:'end', t:T-1.5});
truth.TOCG.forEach((e,i)=>{
  const next=truth.TOCG[i+1];
  const end=(next? next.g : T)-0.7;
  if(end>0.2 && end<T) cases.push({kind:'chapter-end', name:e.t, t:end});
});
for(let k=0;k<N;k++){
  const wi=Math.floor(rnd()*truth.WT0.length);
  const span=Math.max(0.05, truth.WT1[wi]-truth.WT0[wi]);
  cases.push({kind:'random-word', wi, t: truth.WT0[wi]+span*0.5});
}

const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',
  args:['--autoplay-policy=no-user-gesture-required','--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
const page=await ctx.newPage();
const errs=[];
page.on('pageerror',e=>errs.push('pageerror: '+e.message));
page.on('console',m=>{ if(m.type()==='error' && !/favicon/.test(m.text())) errs.push('console: '+m.text()); });
await page.goto(url,{waitUntil:'load',timeout:90000});
await page.waitForFunction(()=>window.MBF&&window.MBF.ready(),{timeout:90000});

const fails=[];
let maxDrift=0, maxSeekErr=0;
const st=()=>page.evaluate(()=>MBF.state());

if(want('sweep')) for(const c of cases){
  await page.evaluate(t=>MBF.seek(t,false), c.t);
  await page.waitForTimeout(130);
  const s=await st();
  const e=expect(truth,c.t);
  const drift=Math.abs(s.t-c.t);
  maxDrift=Math.max(maxDrift,drift);
  const bad=[];
  if(drift>0.15) bad.push(`clock ${s.t.toFixed(2)} vs ${c.t.toFixed(2)}`);
  if(s.si!==e.si) bad.push(`sentence ${s.si} vs ${e.si}`);
  if(s.wi!==e.wi) bad.push(`word index ${s.wi} vs ${e.wi}`);
  if(s.wordText!==e.word) bad.push(`word "${s.wordText}" vs "${e.word}"`);
  if(s.wordIdx!==e.wi) bad.push(`dom word idx ${s.wordIdx} vs ${e.wi}`);
  if(s.seg!==e.seg) bad.push(`segment ${s.seg} vs ${e.seg}`);
  if(base(s.src)!==base(truth.SEG[e.seg][2])) bad.push(`audio file ${s.src} vs ${base(truth.SEG[e.seg][2])}`);
  if(bad.length) fails.push({kind:c.kind, name:c.name||'', t:+c.t.toFixed(2), bad});
}

const audioChecks=[];
if(!QUICK && want('audio')){
  const picks=[0, Math.floor(cases.length*0.2), Math.floor(cases.length*0.45), Math.floor(cases.length*0.7), cases.length-1];
  for(const idx of picks){
    const c=cases[idx];
    await page.evaluate(t=>MBF.seek(t,false), c.t);
    await page.waitForFunction(()=>MBF.state().readyState>=1,{timeout:30000}).catch(()=>null);
    await page.waitForTimeout(400);
    const s=await st();
    const abs=truth.SEG[s.seg][0]+s.audioTime;
    const err=Math.abs(abs-c.t);
    maxSeekErr=Math.max(maxSeekErr,err);
    audioChecks.push({t:+c.t.toFixed(2), seg:s.seg, audioAbs:+abs.toFixed(2), err:+err.toFixed(2), readyState:s.readyState, ok:err<1.0});
    if(err>=1.0) fails.push({kind:'audio-position', t:+c.t.toFixed(2), bad:[`audio at ${abs.toFixed(2)} vs ${c.t.toFixed(2)}`]});
  }
}

const playChecks=[];
if(!QUICK && want('play')){
  for(const frac of [0.03, 0.41, 0.77, 0.995]){
    const t=frac*T;
    await page.evaluate(t=>MBF.seek(t,true), t);
    await page.waitForTimeout(2200);
    const s=await st();
    const e=expect(truth,s.t);
    const prevWord = expect(truth, s.t-0.35).word;
    const ok = s.playing && (s.wordText===e.word || s.wordText===prevWord);
    playChecks.push({t:+t.toFixed(1), at:+s.t.toFixed(2), word:s.wordText, want:e.word, lagWord:prevWord, playing:s.playing, ok});
    if(!ok) fails.push({kind:'playback', t:+t.toFixed(1), bad:[`playing=${s.playing} word "${s.wordText}" vs "${e.word}"`]});
  }
  await page.evaluate(()=>MBF.toggle());
}

const clickChecks=[];
if(!QUICK && want('click')){
  for(let k=0;k<5;k++){
    const wi=Math.floor(rnd()*truth.WT0.length);
    const res=await page.evaluate(async (wi)=>{
      MBF.seek(MBF.words()[wi]-0.4,false);
      await new Promise(r=>setTimeout(r,260));
      let el=document.querySelector(`.w[data-w="${wi}"]`);
      if(!el){ MBF.seek(MBF.words()[wi]-0.4,false); await new Promise(r=>setTimeout(r,260)); el=document.querySelector(`.w[data-w="${wi}"]`); }
      if(!el) return {missing:true};
      el.scrollIntoView({block:'center'});
      await new Promise(r=>setTimeout(r,300));
      let r=el.getBoundingClientRect();
      if(r.top<130 || r.bottom>window.innerHeight-150){
        const rd=document.getElementById('reader');
        rd.scrollTop += (r.top - rd.clientHeight*0.45);
        await new Promise(r2=>setTimeout(r2,260));
        r=el.getBoundingClientRect();
      }
      const x=r.left+r.width/2, y=r.top+r.height/2;
      const hit=document.elementFromPoint(x,y);
      return {x,y,want:MBF.words()[wi],text:el.textContent,hitIsWord:!!(hit&&hit.classList&&hit.classList.contains('w'))};
    }, wi);
    if(res.missing){ clickChecks.push({wi, ok:false, why:'word span not in DOM'}); fails.push({kind:'click', wi, bad:['word span not in DOM']}); continue; }
    if(!res.hitIsWord){ clickChecks.push({wi, ok:false, why:'word not under the pointer'}); continue; }
    await page.mouse.click(res.x,res.y);
    await page.waitForTimeout(350);
    const s=await st();
    const ok=Math.abs(s.t-res.want)<0.6 && !s.paused;
    clickChecks.push({wi, want:+res.want.toFixed(2), got:+s.t.toFixed(2), text:res.text, word:s.wordText, ok});
    if(!ok) fails.push({kind:'click', wi, bad:[`seeked to ${s.t.toFixed(2)} want ${res.want.toFixed(2)} paused=${s.paused}`]});
  }
  await page.evaluate(()=>{ if(!MBF.state().paused) MBF.toggle(); });
}

const bounds=[];
if(!QUICK && want('bounds')){
  for(const i of [0,4,7,10]){
    const t=truth.SEG[i][1]-6;
    await page.evaluate(t=>MBF.seek(t,true), t);
    await page.waitForTimeout(11000);
    const s=await st();
    const ok=s.seg===i+1 && s.playing && s.t>truth.SEG[i][1]-1;
    bounds.push({from:i,to:i+1, seg:s.seg, at:+s.t.toFixed(2), playing:s.playing, ok});
    if(!ok) fails.push({kind:'boundary', at:+t.toFixed(1), bad:[`seg ${s.seg} (want ${i+1}) playing=${s.playing} t=${s.t.toFixed(1)}`]});
  }
  await page.evaluate(()=>{ if(!MBF.state().paused) MBF.toggle(); });
}

const dom=await page.evaluate(()=>MBF.dom());
console.log(JSON.stringify({url, cases:cases.length, fails, dom, maxDrift:+maxDrift.toFixed(3), maxSeekErr:+maxSeekErr.toFixed(2),
  audioChecks, playChecks, clickChecks, bounds, errors:errs.slice(0,5)}, null, 1));
await page.screenshot({path:'/workspace/shots/synctest-final.png'});
await browser.close();
process.exit(fails.length?1:0);

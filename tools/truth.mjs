/* Ground truth: reads the same data the site reads and answers "what should be on screen at time t". */
export const BASE='https://momtale-reader.github.io/momtale-v3/';
function jsonAfter(text){
  if(!text) return null;
  const a=text.search(/[\[{]/); if(a<0) return null;
  const b=Math.max(text.lastIndexOf(']'),text.lastIndexOf('}'));
  try{ return JSON.parse(text.slice(a,b+1)); }catch(e){ return null; }
}
export async function loadTruth(base=BASE){
  const segText=await (await fetch(base+'segments.js',{cache:'no-cache'})).text();
  const SEG=jsonAfter(segText).map(s=>[+s[0],+s[1],String(s[2])]);
  const starts=SEG.map(s=>s[0]);
  const TOTAL=SEG[SEG.length-1][1];
  const [bookText,tocText]=await Promise.all([
    fetch(base+'data/book.js',{cache:'no-cache'}).then(r=>r.text()),
    fetch(base+'data/toc.js',{cache:'no-cache'}).then(r=>r.text())
  ]);
  const B=jsonAfter(bookText), T=jsonAfter(tocText);
  const parts=B.parts;
  // part offsets, snapped to real segment starts (same rule as the site)
  const partOff=[]; let acc=0;
  for(let i=0;i<parts.length;i++){
    let snap=null;
    for(let j=0;j<SEG.length;j++){
      if(Math.abs(SEG[j][0]-acc)<1.5 && (i===0 || SEG[j][0]>partOff[i-1]+60)){ snap=SEG[j][0]; break; }
    }
    partOff.push(snap!==null?snap:acc);
    acc+=(+parts[i].dur||0);
  }
  const SENT=[], WT0=[], WT1=[];
  parts.forEach((p,pi)=>{
    const o=partOff[pi];
    (p.u||[]).forEach(u=>{
      const words=String(u[0]||'').split(/\s+/).filter(Boolean);
      const ws=WT0.length;
      if(u[4] && u[4].length===words.length){
        u[4].forEach(w=>{ WT0.push(+w[1]+o); WT1.push(+w[2]+o); });
      }else{
        const A=+u[1]+o, Bt=+u[2]+o; let tot=0; const lens=words.map(w=>w.length+1);
        lens.forEach(l=>tot+=l); let a2=0;
        words.forEach((w,k)=>{ const t0=A+(Bt-A)*a2/(tot||1); a2+=lens[k]; const t1=A+(Bt-A)*a2/(tot||1); WT0.push(t0); WT1.push(t1); });
      }
      SENT.push({p:pi, text:words.join(' '), a:+u[1]+o, b:+u[2]+o, page:+u[3]||0, ws, wc:words.length});
    });
  });
  const TOCG=T.map(e=>{
    const o=partOff[(e.p||1)-1];
    return {t:e.t,l:e.l,p:e.p,g:(o!==undefined?o:(SEG[(e.p||1)-1]?SEG[(e.p||1)-1][0]:0))+(+e.s||0)};
  }).sort((x,y)=>x.g-y.g);
  return {SEG, starts, TOTAL, SENT, WT0, WT1, TOCG, partOff, title:B.title, dur:parts.map(p=>+p.dur)};
}
export function sentIndexFor(SENT,t){
  let lo=0,hi=SENT.length-1,ans=0;
  while(lo<=hi){ const m=(lo+hi)>>1; if(SENT[m].a<=t){ans=m;lo=m+1;} else hi=m-1; }
  return ans;
}
export function wordIndexFor(WT0,t){
  let lo=0,hi=WT0.length-1,ans=-1;
  while(lo<=hi){ const m=(lo+hi)>>1; if(WT0[m]<=t){ans=m;lo=m+1;} else hi=m-1; }
  return ans;
}
export function segIndexFor(starts,t){
  let lo=0,hi=starts.length-1,ans=0;
  while(lo<=hi){ const m=(lo+hi)>>1; if(starts[m]<=t){ans=m;lo=m+1;} else hi=m-1; }
  return ans;
}
export function expect(truth,t){
  const si=sentIndexFor(truth.SENT,t), wi=wordIndexFor(truth.WT0,t);
  const s=truth.SENT[si];
  return {si, wi, word: s && wi>=s.ws ? s.text.split(' ')[wi-s.ws] : null,
          sent: s?s.text:null, seg: segIndexFor(truth.starts,t)};
}

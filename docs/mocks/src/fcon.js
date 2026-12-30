/* map symbols: friendly units are blue boxes, hostile ones red diamonds */
const foe=(sz=26,done)=>`<svg width=${sz} height=${sz} viewBox="-13 -13 26 26" aria-hidden=true><path d="M0-11.5L11.5 0 0 11.5-11.5 0Z" fill="var(--foe)" fill-opacity=${done?0:.16} stroke="var(--foe)" stroke-width=2.4 />${done?'<path d="M-6-6L6 6M6-6L-6 6" stroke="var(--foe)" stroke-width=2.4 />':""}</svg>`;
const gl={Tank:'<path d="M-6-3Q0-8 6-3V3Q0 9-6 3Z" fill=none />',Healer:'<path d="M0-6V6M-6 0H6"/>',Damage:'<path d="M-7 6L7-6M7-6H1M7-6V0" fill=none />'};
const unit=(r,h=26)=>`<svg width=${h*1.5} height=${h} viewBox="-19.5 -13 39 26" aria-hidden=true><rect x=-17.5 y=-11 width=35 height=22 fill="var(--a)" fill-opacity=.16 stroke="var(--a)" stroke-width=2.4 /><g stroke="var(--a)" stroke-width=2.4>${gl[r]}</g></svg>`;
const mk1=(win,w=22)=>win?`<svg width=${w} height=16 viewBox="0 0 22 16"><path d="M1 5H11V1L20 8 11 15V11H1Z" fill="var(--a)"/></svg>`:`<svg width=${w} height=16 viewBox="0 0 22 16"><path d="M1 5H9V2L15 8 9 14V11H1Z" fill="none" stroke="var(--a)" stroke-width=1.7 /><path d="M19 1V15" stroke="var(--foe)" stroke-width=3 /></svg>`;
const cross=(x,y,r=5)=>`<path d="M${x-r} ${y-r}L${x+r} ${y+r}M${x+r} ${y-r}L${x-r} ${y+r}" stroke="var(--map)" stroke-width=5.5 stroke-linecap=round /><path d="M${x-r} ${y-r}L${x+r} ${y+r}M${x+r} ${y-r}L${x-r} ${y+r}" stroke="var(--foe)" stroke-width=2.4 stroke-linecap=round />`;
const BIG=false; /* the build makes a second page with true: a tall, pencil-drawn health graph under the arrows */
/* a line drawn by hand: eased, a little unsteady, gone over twice */
function pencil(pts,seed,amp=1){const g=rng(seed),q=pts.map(([x,y])=>[x+(g()-.5)*amp,y+(g()-.5)*amp*1.6]);let d=`M${q[0][0].toFixed(1)} ${q[0][1].toFixed(1)}`;for(let i=1;i<q.length-1;i++)d+=`Q${q[i][0].toFixed(1)} ${q[i][1].toFixed(1)} ${((q[i][0]+q[i+1][0])/2).toFixed(1)} ${((q[i][1]+q[i+1][1])/2).toFixed(1)}`;return d+`L${q.at(-1)[0].toFixed(1)} ${q.at(-1)[1].toFixed(1)}`}
let pid=0;
function health(R,w,x,yh,y0,nar){
  const id="h"+(++pid),pts=R.h.map((p,i)=>{const a=R.h.slice(Math.max(0,i-1),i+2);return[x(p.t),yh(p.h<1?0:a.reduce((s,q)=>s+q.h,0)/a.length)]}).filter((_,i,a)=>!nar||i%2==0||i==a.length-1||R.h[i].h<1),A=x(0),Z=x(R.len),area=pencil(pts,3,0)+`L${Z} ${y0}L${A} ${y0}Z`,g=rng(11);
  let s=`<defs><clipPath id=${id}><path d="${area}"/></clipPath></defs><g clip-path="url(#${id})">`;
  /* shading: sparse blue strokes where the squad is fine, dense red ones under a quarter */
  let b="",e="";for(let X=A-60;X<Z+20;X+=nar?9:12){const j=()=>(g()-.5)*5;b+=`M${(X+j()).toFixed(1)} ${yh(26)}L${(X+58+j()).toFixed(1)} ${yh(100)}`}
  for(let X=A-20;X<Z+20;X+=nar?5:6.5){const j=()=>(g()-.5)*4;e+=`M${(X+j()).toFixed(1)} ${y0}L${(X+17+j()).toFixed(1)} ${(yh(24)+j()).toFixed(1)}`}
  s+=`<path d="${b}" stroke="var(--a)" stroke-width=1.3 opacity=.34 fill=none /><path d="${e}" stroke="var(--foe)" stroke-width=1.4 opacity=.5 fill=none /></g>`;
  [25,50,75].forEach(v=>{const n=[];for(let X=A;X<=Z;X+=40)n.push([X,yh(v)]);n.push([Z,yh(v)]);s+=`<path d="${pencil(n,v,1.6)}" fill=none stroke="var(--dim)" stroke-width=1 opacity=.55 />`});
  s+=`<path d="${pencil(pts,5,1.2)}" fill=none stroke="var(--a)" stroke-width=2.6 stroke-linejoin=round stroke-linecap=round /><path d="${pencil(pts,8,2.4)}" fill=none stroke="var(--a)" stroke-width=1.2 opacity=.6 stroke-linejoin=round />`;
  if(!nar)[[80,"fine"],[55,"hurting"],[30,"in trouble"],[6,"nearly dead"]].forEach(([v,t])=>{s+=`<text class=h x=${A+10} y=${yh(v)} font-size=21 fill="var(--ink)" stroke="var(--map)" stroke-width=5 paint-order=stroke>${t}</text>`});
  return s}
/* a loose grease-pencil loop */
const loop=(cx,cy,rx,ry)=>`<path d="M${cx-rx*.7} ${cy-ry*.75}C${cx-rx*.1} ${cy-ry*1.35} ${cx+rx*1.15} ${cy-ry*1.05} ${cx+rx} ${cy+ry*.1}C${cx+rx*.85} ${cy+ry*1.2} ${cx-rx*.8} ${cy+ry*1.25} ${cx-rx} ${cy+ry*.15}C${cx-rx*1.1} ${cy-ry*.6} ${cx-rx*.35} ${cy-ry*1.2} ${cx+rx*.35} ${cy-ry*1.12}" fill=none stroke="var(--pen)" stroke-width=2.6 stroke-linecap=round />`;

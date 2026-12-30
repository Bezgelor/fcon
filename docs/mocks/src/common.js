/* Shared by the three mocks: made-up runs, small helpers, and the bar that switches screens. */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const tm=s=>{s=Math.round(s);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")};
const num=n=>Math.round(n).toLocaleString("en-US");
const k=n=>n>=1e6?(n/1e6).toFixed(2)+"M":n>=1e4?Math.round(n/1e3)+"K":num(n);
const rng=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const P=[{n:"Huck Ironside",c:"Warrior",r:"Tank",you:1},{n:"Pemberley Voss",c:"Medic",r:"Healer"},{n:"Dashiell Quill",c:"Spellslinger",r:"Damage"},
{n:"Stalker",c:"Name hidden",r:"Damage",hid:1},{n:"Esper",c:"Name hidden",r:"Damage",hid:1}];
const B=[{n:"Blade-Wind the Invoker",hp:310000,a:["Thunder Cross","Electrostatic Pulse"]},{n:"Aethros",hp:392000,a:["Tornado","Gust of Aethros"]},{n:"Stormtalon",hp:468000,a:["Static Wave","Lightning Strike"]}];
function mk(c){
  const r=rng(c.seed), w=[.15,.06,.30,.27,.22], hw=[.06,.79,.02,.02,.11];
  const split=(tot,ws)=>{const j=ws.map(x=>x*(.88+r()*.24)),s=j.reduce((a,b)=>a+b);return j.map(x=>Math.round(tot*x/s))};
  const pulls=c.pulls.map((p,i)=>{const b=B[p[0]],[bi,s,d,left,ds]=p;const dmg=split(b.hp*(1-left/100),w),heal=split(b.hp*(1-left/100)*(.52+r()*.12),hw);
    return{i,b:bi,name:b.n,s,d,left,win:!left,dmg,heal,tot:dmg.reduce((a,b)=>a+b),htot:heal.reduce((a,b)=>a+b),
      deaths:ds.map(x=>({t:s+x[0],p:x[1],by:b.n,a:b.a[x[2]],over:Math.round(200+r()*2600),boss:bi,pull:i}))}});
  const no=[0,0,0];pulls.forEach(p=>{p.no=++no[p.b]});
  const extra=(c.extra||[]).map(x=>({t:x[0],p:x[1],by:x[2],a:x[3],over:x[4],boss:-1,pull:-1}));
  const deaths=[...pulls.flatMap(p=>p.deaths),...extra].sort((a,b)=>a.t-b.t);
  const h=[];let v=97;
  for(let t=0;t<=c.len;t+=4){const p=pulls.find(p=>t>=p.s&&t<=p.s+p.d);let aim=97;
    if(p){const dead=p.deaths.filter(d=>d.t<=t).length,near=p.deaths.some(d=>d.t>t&&d.t-t<14);aim=(5-dead)/5*(near?48:80)-(r()<.12?14:0)+r()*8}
    else if(extra.some(d=>t>=d.t&&t<d.t+20))aim=78;else aim=88+r()*11;
    v+=(aim-v)*(p?.42:.3);if(p&&!p.win&&t>p.s+p.d-6)v=0;h.push({t,h:Math.max(0,Math.min(100,v))})}
  return{...c,pulls,deaths,h,dmg:P.map((_,i)=>pulls.reduce((a,p)=>a+p.dmg[i],0)),heal:P.map((_,i)=>pulls.reduce((a,p)=>a+p.heal[i],0)),
    tot:pulls.reduce((a,p)=>a+p.tot,0),htot:pulls.reduce((a,p)=>a+p.htot,0),fight:pulls.reduce((a,p)=>a+p.d,0),wins:pulls.filter(p=>p.win).length}}
const RUN=mk({seed:7,date:"January 14",when:"January 14, 2027, 8:12 PM",len:1662,pulls:[
  [0,245,131,41,[[52,4,0],[88,3,1],[109,2,1],[121,1,0],[130,0,0]]],[0,452,228,0,[[176,4,0]]],[1,790,276,0,[[92,3,0],[204,4,1]]],
  [2,1120,121,58,[[47,4,1],[74,2,0],[96,1,0],[108,3,1],[120,0,0]]],[2,1352,289,0,[[241,3,0]]]],extra:[[718,3,"The ground","Fell 61 meters",4120]]});
const OLD=[mk({seed:21,date:"January 10",when:"January 10, 2027, 9:03 PM",len:2050,pulls:[
  [0,260,96,63,[[31,4,0],[60,2,1],[77,3,0],[88,1,1],[95,0,0]]],[0,440,142,22,[[70,4,0],[99,3,0],[121,1,1],[133,2,0],[141,0,1]]],[0,660,251,0,[[140,4,0],[212,3,1]]],
  [1,1010,258,0,[[190,4,0]]],[2,1395,164,37,[[62,4,0],[101,1,0],[130,2,1],[149,3,0],[163,0,1]]],[2,1680,332,0,[[158,4,0],[290,2,1]]]],extra:[[600,3,"The ground","Fell 48 meters",2200]]}),
 mk({seed:33,date:"January 6",when:"January 6, 2027, 7:40 PM",len:1884,pulls:[
  [0,250,241,0,[[130,4,0],[190,3,1]]],[1,600,122,55,[[40,3,0],[71,4,0],[98,1,1],[110,2,1],[121,0,0]]],[1,850,290,0,[[122,3,0]]],[2,1250,140,49,[[58,4,1],[91,2,0],[117,1,0],[130,3,1],[139,0,0]]],[2,1530,318,0,[[200,4,0],[287,3,0]]]]})];
const NOPE=[["Bezgelor 1.2.11, December 20","Different version. The bosses may have hit harder or softer, so the numbers can't be set side by side."],["NexusForever, version not known","Different server."]];
/* Runs on the front page. sv: 0 = Bezgelor 1.2.12, 1 = Bezgelor 1.2.11, 2 = NexusForever */
const SV=["Bezgelor 1.2.12","Bezgelor 1.2.11","NexusForever, version not known"];
const RUNS=[["Stormtalon's Lair",5,1662,15,3,2,0,"14 minutes ago",7],["Outpost M-13",1,1124,2,2,0,0,"26 minutes ago",41],["Ruins of Kel Voreth",5,2391,22,4,3,0,"1 hour ago",42],["Fragment Zero",2,1370,4,3,1,2,"1 hour ago",43],
["Infestation",1,948,0,2,0,0,"2 hours ago",44],["Stormtalon's Lair",5,2718,31,3,6,2,"3 hours ago",45],["Skullcano",5,2904,27,4,4,1,"Yesterday",46],["Outpost M-13",3,1012,5,2,1,1,"Yesterday",47]]
 .map((a,i)=>({i,n:a[0],g:a[1],len:a[2],d:a[3],w:a[4],l:a[5],sv:a[6],ago:a[7],seed:a[8]}));
const grp=g=>g==1?"Solo":g+" players";
/* a small made-up health line for list rows */
function mini(x){const r=rng(x.seed*13),o=[];let v=95;const dips=Array.from({length:x.l},()=>8+Math.floor(r()*48));
  for(let i=0;i<60;i++){v+=((60+r()*40)-v)*.4;if(dips.includes(i))v=0;o.push(v)}const de=Array.from({length:Math.min(x.d,14)},(_,i)=>i<x.l?dips[i]:Math.floor(r()*58)+1);return{o,de}}
function perBoss(r){return B.map((b,i)=>{const ps=r.pulls.filter(p=>p.b==i),w=ps.find(p=>p.win);return{n:b.n,pulls:ps.length,kill:w.d,deaths:ps.reduce((a,p)=>a+p.deaths.length,0),dps:w.tot/w.d,hps:w.htot/w.d}})}
function metrics(a,b){const A=perBoss(a),O=perBoss(b),m=[["Whole run",[["Length",a.len,b.len,tm,-1],["Deaths",a.deaths.length,b.deaths.length,num,-1],["Failed pulls",a.pulls.length-a.wins,b.pulls.length-b.wins,num,-1],["Damage a second",a.tot/a.fight,b.tot/b.fight,num,1]]]];
  A.forEach((x,i)=>m.push([x.n,[["Winning pull",x.kill,O[i].kill,tm,-1],["Deaths",x.deaths,O[i].deaths,num,-1],["Damage a second",x.dps,O[i].dps,num,1]]]));
  return m.map(([t,r])=>[t,r.map(([l,x,y,f,s])=>{if(f==num){x=Math.round(x);y=Math.round(y)}const X=f(x),Y=f(y),same=X==Y;return{l,x,y,f,X,Y,d:same?"Same":(x>y?"+":"−")+f(Math.abs(x-y)),good:same?0:Math.sign(x-y)*s}})])}
function kills(r){const o={};r.deaths.forEach(d=>{(o[d.by]=o[d.by]||{by:d.by,p:[0,0,0,0,0],n:0,a:{}});o[d.by].p[d.p]++;o[d.by].n++;o[d.by].a[d.a]=(o[d.by].a[d.a]||0)+1});return Object.values(o).sort((a,b)=>b.n-a.n)}
/* the player's own numbers, for the plugin screen */
const ME={runs:63,done:41,failed:22,hours:"31 hours",deaths:187,
 rec:[["Fastest Stormtalon's Lair","27:42","January 14"],["Biggest single hit","18,204","Kel Voreth, January 9"],["Longest without dying","2:41:08","Expeditions, January 3"],["Fewest deaths in a dungeon","1","Stormtalon's Lair, January 12"]],
 fun:[["Died to falling",14,"The ground is undefeated."],["Stood in Thunder Cross",41,"It was drawn on the floor every time."],["Beaten by the same yeti",6,"You've won once."],["Died after the boss did",3,"Technically a win."]],
 cause:[["Stormtalon",46],["Blade-Wind the Invoker",33],["Aethros",29],["Drokk",24],["Falling",14],["Everything else",41]]};
const LAST=[RUNS[0],RUNS[1],RUNS[2],RUNS[4]];

/* ---------- state and screens ---------- */
const S={screen:"home",theme:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light",size:"full",fight:4,other:0,sv:-1,up:"off"};
try{const h=new URLSearchParams(location.hash.slice(1));for(const[a,b]of h)S[a]=/^-?\d+$/.test(b)?+b:b}catch(e){}
const attr=(o)=>`data-set='${JSON.stringify(o)}'`;
const runs=()=>RUNS.filter(r=>S.sv<0||r.sv==S.sv);
let D;
function paint(){
  const dev=$("#dev"),act=document.activeElement&&document.activeElement.dataset?document.activeElement.dataset.set:null;
  dev.dataset.theme=S.screen=="plugin"?"dark":S.theme;dev.dataset.screen=S.screen;dev.className=S.size=="phone"?"phone":"";
  dev.innerHTML=S.screen=="plugin"?dred(D.plugin()):D.shell(D[S.screen]());
  $$("[data-ch]",dev).forEach(e=>{e.innerHTML=D.charts[e.dataset.ch](e.clientWidth,e.dataset)});
  $("#bar").innerHTML=`<p><b>${D.title}</b> Sample pages. Every player and number is made up.</p><div class=grp role=group aria-label=Screen>${[["home","Front page"],["run","A run"],["compare","Compare two"],["plugin","DRED plugin"]].map(([a,b])=>`<button aria-pressed=${S.screen==a} ${attr({screen:a})}>${b}</button>`).join("")}</div>
  <div class=grp role=group aria-label=Theme>${["light","dark"].map(a=>`<button aria-pressed=${S.theme==a} ${attr({theme:a})}>${a=="light"?"Light":"Dark"}</button>`).join("")}</div>
  <div class=grp role=group aria-label=Size>${[["full","Desktop"],["phone","Phone"]].map(([a,b])=>`<button aria-pressed=${S.size==a} ${attr({size:a})}>${b}</button>`).join("")}</div>`;
  if(act){const e=$$("[data-set]").find(e=>e.dataset.set==act);if(e)e.focus({preventScroll:true})}
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-set]");if(!b)return;e.preventDefault();const o=JSON.parse(b.dataset.set),was=S.screen;Object.assign(S,o);paint();if(S.screen!=was&&!b.closest("#bar"))$("#bar").scrollIntoView({block:"start"})});
let lastW=0;addEventListener("resize",()=>{if(innerWidth!=lastW){lastW=innerWidth;paint()}});
const tip=document.createElement("div");tip.id="tip";tip.hidden=true;
function showTip(e){const m=e.target.closest&&e.target.closest("[data-tip]");if(!m){tip.hidden=true;return}tip.innerHTML=m.dataset.tip;tip.hidden=false;const r=m.getBoundingClientRect(),x=e.clientX||r.left+r.width/2,y=e.clientX?e.clientY:r.top;tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-6,x+12))+"px";tip.style.top=(y-tip.offsetHeight-12<4?y+18:y-tip.offsetHeight-12)+"px"}
document.addEventListener("pointermove",showTip);document.addEventListener("focusin",showTip);document.addEventListener("focusout",()=>{tip.hidden=true});
function start(d){D=d;document.body.append(tip);lastW=innerWidth;paint();document.fonts&&document.fonts.ready.then(paint)}

/* ---------- charts ---------- */
/* time slices that show a crosshair and the value at that moment */
function slices(run,x,h,y0,label){let o="";const st=Math.max(1,Math.round(run.h.length/(x(run.len)-x(0))*6));for(let i=0;i<run.h.length;i+=st){const p=run.h[i],w=x(p.t+4*st)-x(p.t);o+=`<g class=hit data-tip="<b>${tm(p.t)}</b> ${label||"Group health"} ${Math.round(p.h)}%"><rect x="${x(p.t).toFixed(1)}" y="${y0}" width="${w.toFixed(1)}" height="${h}" fill="transparent"/><line x1="${x(p.t).toFixed(1)}" x2="${x(p.t).toFixed(1)}" y1="${y0}" y2="${y0+h}"/></g>`}return o}
const line=(run,x,y)=>run.h.map((p,i)=>(i?"L":"M")+x(p.t).toFixed(1)+" "+y(p.h).toFixed(1)).join("");
/* ranked bars in plain HTML */
function bars(rows,f){const m=Math.max(...rows.map(r=>r.v));return`<div class=bars>${rows.map(r=>`<div class=b tabindex=0 data-tip="<b>${r.n}</b> ${r.tip||f(r.v)}"><span class=bn>${r.n}${r.sub?` <small>${r.sub}</small>`:""}</span><span class=bt><i style="width:${(r.v/m*100).toFixed(1)}%"></i></span><span class=bv>${f(r.v)}</span></div>`).join("")}</div>`}
const byP=(a,d,verb)=>a.map((v,i)=>({n:P[i].n,sub:P[i].you?"You":P[i].c,v,tip:`${num(v)} ${verb}, ${num(v/d)} a second`})).sort((x,y)=>y.v-x.v);
const who=i=>P[i].hid?P[i].n:P[i].n;

/* ---------- DRED's own window around the plugin screen ---------- */
const ic={home:'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',tool:'<path d="M5 19l8-8m0 0l3 3 4-4-4-1-1-4-4 4z"/>',tally:'<path d="M6 5v14M10 5v14M14 5v14M18 5v14M3 17L21 7"/>',set:'<path d="M4 7h16M4 12h16M4 17h16"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" width=20 height=20 fill=none stroke=currentColor stroke-width=1.8 aria-hidden=true>${ic[n]}</svg>`;
const dred=c=>`<div class=dred><div class=dt><span class=dl>D<em>R</em>ED</span><span>${D.brand||"Reckoning"} plugin</span></div><div class=dr><span>${icon("home")}</span><span>${icon("tool")}</span><span class=on>${icon("tally")}</span><span class=end>${icon("set")}</span></div><div class=dc>${c}</div><div class=df><span>Reading runs from this computer</span><span>Last run read 14 minutes ago</span></div></div>`;
function upload(){const on=S.up=="on",ask=S.up=="ask";return`<section class=up><div class=uph><div><h3>Share my runs on the ${D.brand||"Reckoning"} site</h3><p>${on?"On. New runs are sent after they end. You can remove any of them later.":"Off. Everything on this screen works without it."}</p></div>
<button class=sw role=switch aria-checked=${on} aria-label="Share my runs on the ${D.brand||"Reckoning"} site" ${attr({up:on?"off":ask?"off":"ask"})}><i></i></button></div>
${ask?`<div class=ask><p><b>Sent:</b> fights, damage, healing, deaths, the server, and its version.</p><p><b>Never sent:</b> chat. The game writes it into the same file, and this plugin leaves it out.</p><p><b>Other players</b> appear by class only, unless they agree to show their name.</p><div class=row><button class=go ${attr({up:"on"})}>Turn on sharing</button><button class=no ${attr({up:"off"})}>Keep it off</button></div></div>`:""}</section>`}

"use strict";
/* Moon Orbit: the reasons to come back tomorrow.
   Daily streak (with a streak shield), XP + levels, three daily quests, unlockable badges, a profile page,
   confetti and pop-ups. Everything lives in this browser (localStorage) and travels with the library code.
   Loaded after fx.js. Hooks: store.touch / store.toggle (app.js), hashchange, "xl:peek" (fx.js), themeSet. */
(()=>{
const KEY="xl:orbit",DAY=864e5,RM=matchMedia("(prefers-reduced-motion: reduce)");
const pad=n=>String(n).padStart(2,"0");
const dkey=(d=new Date())=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const dnum=k=>{const[y,m,d]=k.split("-").map(Number);return Math.round(Date.UTC(y,m-1,d)/DAY)};
const dback=n=>{const d=new Date();d.setDate(d.getDate()-n);return dkey(d)};
const blank=()=>({v:1,xp:0,streak:0,best:0,freeze:1,last:"",day:"",bonus:"",days:{},badges:{},flags:{},
 stats:{days:0,started:0,saved:0,opened:0,peeks:0,searches:0,quests:0,allq:0},
 today:{started:[],opened:[],peeked:[],tabs:[],savedIds:[],searched:0},quests:[],log:[]});
function load(){
 try{const o=JSON.parse(localStorage.getItem(KEY)),b=blank();if(!o||typeof o!=="object")return b;
  return{...b,...o,stats:{...b.stats,...o.stats},today:{...b.today,...o.today},flags:{...b.flags,...o.flags},days:o.days||{},badges:o.badges||{},quests:Array.isArray(o.quests)?o.quests:[],log:Array.isArray(o.log)?o.log:[]}}
 catch{return blank()}
}
let S=load();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch{}};
const icon=n=>{try{XLH.ensureIcons()}catch{}return ic(n)};
const fun=()=>window.XLFX?window.XLFX.fun():!RM.matches;

/* ---------- levels ---------- */
const base=l=>50*(l-1)**2,lvl=xp=>Math.floor(Math.sqrt(xp/50))+1;
const RANKS=["Stargazer","Moonwalker","Night Owl","Eclipse Chaser","Lunar Voyager","Cosmic Curator","Astro Legend","Moonlord"];
const rank=l=>RANKS[Math.min(l-1,RANKS.length-1)];
const prog=xp=>{const l=lvl(xp),a=base(l),b=base(l+1);return{l,cur:xp-a,need:b-a,pct:Math.round((xp-a)/(b-a)*100)}};

/* ---------- quests & badges ---------- */
const QPOOL=[
 {id:"start",t:"Start 1 title",need:1,xp:30,icon:"play",get:s=>s.today.started.length},
 {id:"open",t:"Open 3 title pages",need:3,xp:30,icon:"compass",get:s=>s.today.opened.length},
 {id:"save",t:"Save 2 titles",need:2,xp:30,icon:"heart",get:s=>s.today.savedIds.length},
 {id:"peek",t:"Peek at 5 titles",need:5,xp:25,icon:"star",get:s=>s.today.peeked.length},
 {id:"search",t:"Search for something",need:1,xp:20,icon:"search",get:s=>s.today.searched},
 {id:"tabs",t:"Visit Anime, Movies & Series",need:3,xp:25,icon:"film",get:s=>s.today.tabs.length}
];
const QMAP=Object.fromEntries(QPOOL.map(q=>[q.id,q]));
function pickQuests(k){
 let s=(dnum(k)*2654435761)>>>0;const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
 const rest=QPOOL.filter(q=>q.id!=="start");
 for(let i=rest.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[rest[i],rest[j]]=[rest[j],rest[i]]}
 return[QPOOL[0],...rest.slice(0,2)].map(q=>({id:q.id,done:false}));
}
const BADGES=[
 {id:"first",n:"First Light",d:"Start your first title",i:"play",ok:s=>s.stats.started>=1},
 {id:"spark",n:"Spark",d:"Reach a 3-day streak",i:"flame",ok:s=>s.best>=3},
 {id:"week",n:"Week Warrior",d:"Reach a 7-day streak",i:"flame",ok:s=>s.best>=7},
 {id:"month",n:"Lunar Month",d:"Reach a 30-day streak",i:"moon",ok:s=>s.best>=30},
 {id:"triple",n:"Triple Feature",d:"Start 3 titles in one day",i:"film",ok:s=>s.today.started.length>=3},
 {id:"collector",n:"Collector",d:"Save 10 titles",i:"heart",ok:s=>s.stats.saved>=10},
 {id:"explorer",n:"Explorer",d:"Peek at 50 titles",i:"compass",ok:s=>s.stats.peeks>=50},
 {id:"curious",n:"Curious Mind",d:"Open 100 title pages",i:"star",ok:s=>s.stats.opened>=100},
 {id:"owl",n:"Night Owl",d:"Start a title after midnight",i:"moon",ok:s=>!!s.flags.owl},
 {id:"bird",n:"Early Bird",d:"Start a title between 5 and 8am",i:"sun",ok:s=>!!s.flags.bird},
 {id:"palette",n:"Colour Theory",d:"Pick your own accent colour",i:"sliders",ok:s=>!!s.flags.theme},
 {id:"crusher",n:"Quest Crusher",d:"Clear every daily quest 3 times",i:"trophy",ok:s=>s.stats.allq>=3},
 {id:"lvl5",n:"Cosmic Curator",d:"Reach level 5",i:"bolt",ok:s=>lvl(s.xp)>=5}
];

/* ---------- notifications ---------- */
const notes=[];
const lead=()=>Math.max(0,1900-performance.now());   // keep pop-ups out from under the launch splash
function toast(ic_,t,sub,force){
 if(!force&&!fun())return;
 let box=document.getElementById("ob-toasts");
 if(!box){box=document.createElement("div");box.id="ob-toasts";box.setAttribute("aria-live","polite");document.body.append(box)}
 const el=document.createElement("div");el.className="ob-toast";
 el.innerHTML=`<i>${icon(ic_)}</i><div><b></b><small></small></div>`;el.querySelector("b").textContent=t;el.querySelector("small").textContent=sub||"";
 el.onclick=()=>{el.remove();if(!/^#\/profile/.test(location.hash))location.hash="#/profile"};
 box.append(el);while(box.children.length>3)box.firstChild.remove();
 setTimeout(()=>{el.classList.add("out");setTimeout(()=>el.remove(),380)},4600);
}
function confetti(n=90){
 if(!fun())return;
 const cv=document.createElement("canvas");cv.className="xl-confetti";document.body.append(cv);
 const dpr=Math.min(devicePixelRatio||1,2),W=cv.width=innerWidth*dpr,H=cv.height=innerHeight*dpr,ctx=cv.getContext("2d");
 const cs=getComputedStyle(document.documentElement),cols=["--b1","--b2","--ac"].map(v=>cs.getPropertyValue(v).trim()||"#fff").concat("#ffffff");
 const P=Array.from({length:n},()=>({x:W/2+(Math.random()-.5)*W*.3,y:H*.36,vx:(Math.random()-.5)*15*dpr,vy:(-6-Math.random()*11)*dpr,w:(5+Math.random()*7)*dpr,h:(3+Math.random()*5)*dpr,r:Math.random()*6,vr:(Math.random()-.5)*.4,ph:Math.random()*6,c:cols[Math.floor(Math.random()*cols.length)]}));
 const t0=performance.now();
 (function f(now){
  const t=now-t0;ctx.clearRect(0,0,W,H);
  for(const p of P){p.vy+=.32*dpr;p.vx*=.992;p.x+=p.vx;p.y+=p.vy;p.r+=p.vr;p.ph+=.2;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.r);ctx.scale(1,Math.cos(p.ph));ctx.globalAlpha=Math.max(0,1-t/1900);ctx.fillStyle=p.c;ctx.fillRect(-p.w/2,-p.h/2,p.w,p.h);ctx.restore()}
  if(t<1900)requestAnimationFrame(f);else cv.remove();
 })(t0);
}
function flush(){notes.splice(0).forEach((n,i)=>setTimeout(()=>{toast(n.i,n.t,n.s);if(n.c)confetti(n.big?150:80)},lead()+i*700))}

/* ---------- engine ---------- */
const logXP=(n,why)=>{S.log.unshift({t:Date.now(),n,why});S.log.length=Math.min(S.log.length,30)};
function addXP(n,why){
 const b=lvl(S.xp);S.xp+=n;logXP(n,why);const a=lvl(S.xp);
 if(a>b){for(let l=b;l<a;l++)if(S.freeze<2)S.freeze++;notes.push({i:"bolt",t:`Level ${a} · ${rank(a)}`,s:S.freeze?"Streak shield recharged":"Keep going",c:true,big:true})}
}
function evalQuests(){
 for(const q of S.quests){const d=QMAP[q.id];if(d&&!q.done&&d.get(S)>=d.need){q.done=true;S.stats.quests++;addXP(d.xp,"Quest: "+d.t);notes.push({i:d.icon,t:"Quest complete",s:`${d.t} · +${d.xp} XP`})}}
 if(S.quests.length&&S.quests.every(q=>q.done)&&S.bonus!==S.day){S.bonus=S.day;S.stats.allq++;addXP(50,"All daily quests");notes.push({i:"trophy",t:"All quests done!",s:"Bonus +50 XP",c:true})}
}
function checkBadges(){for(const b of BADGES)if(!S.badges[b.id]&&b.ok(S)){S.badges[b.id]=Date.now();addXP(25,"Badge: "+b.n);notes.push({i:b.i,t:"Badge unlocked",s:`${b.n} · +25 XP`,c:true})}}
function commit(){evalQuests();checkBadges();checkBadges();save();render();flush()}

function daily(){
 const t=dkey();if(S.day===t)return null;
 let note="";
 if(!S.last)S.streak=1;
 else{
  const gap=dnum(t)-dnum(S.last);
  if(gap<=1)S.streak++;
  else if(gap===2&&S.freeze>0){S.freeze--;S.streak++;S.days[dback(1)]=1;note="shield"}
  else{S.streak=1;note="reset"}
 }
 S.best=Math.max(S.best,S.streak);S.last=t;S.day=t;S.days[t]=1;S.stats.days++;
 const ks=Object.keys(S.days).sort();if(ks.length>120)ks.slice(0,ks.length-120).forEach(k=>delete S.days[k]);
 S.today={started:[],opened:[],peeked:[],tabs:[],savedIds:[],searched:0};S.quests=pickQuests(t);
 const gain=10+Math.min(S.streak,7)*5;addXP(gain,`Day ${S.streak} streak`);
 return{note,gain};
}
function welcome(info){
 if(!info)return;
 const n=S.streak,milestone=[3,7,14,30,50,100,365].includes(n);
 if(info.note==="reset")toast("flame","Streak restarted","Day 1. Come back tomorrow to build it");
 else if(info.note==="shield"){toast("shield","Streak saved by your shield",`You missed a day, but you're still on day ${n}`)}
 else toast("flame",`Day ${n} streak`,`+${info.gain} XP${n>1?" · keep it burning":""}`);
 if(milestone)confetti(120);
}

const ev={
 start(k){if(S.today.started.includes(k))return;S.today.started.push(k);S.stats.started++;const h=new Date().getHours();if(h<5)S.flags.owl=1;else if(h<8)S.flags.bird=1;addXP(15,"Started a title");commit()},
 open(k){if(S.today.opened.includes(k))return;S.today.opened.push(k);S.stats.opened++;if(S.today.opened.length<=10)addXP(2,"Explored a title");commit()},
 save(k){if(S.today.savedIds.includes(k))return;S.today.savedIds.push(k);S.stats.saved++;addXP(5,"Saved a title");commit()},
 peek(k){if(S.today.peeked.includes(k))return;S.today.peeked.push(k);S.stats.peeks++;if(S.today.peeked.length<=10)addXP(1,"Peeked at a title");commit()},
 search(){S.today.searched++;S.stats.searches++;if(S.today.searched===1)addXP(3,"Searched");commit()},
 tab(k){if(S.today.tabs.includes(k))return;S.today.tabs.push(k);commit()},
 theme(){if(S.flags.theme)return;S.flags.theme=1;commit()}
};

/* ---------- UI ---------- */
function chip(){
 const top=document.getElementById("top");if(!top)return;
 let a=document.getElementById("oc");
 if(!a){a=document.createElement("a");a.id="oc";a.href="#/profile";const lib=top.querySelector(":scope>a:last-child");lib?lib.before(a):top.append(a)}
 const l=lvl(S.xp);a.className="oc"+(S.streak>0?" hot":"");a.setAttribute("aria-label",`Level ${l}, ${S.streak}-day streak`);a.title=`${rank(l)} · ${S.streak}-day streak`;
 a.innerHTML=`${icon("flame")}<b>${S.streak}</b><small>Lv ${l}</small>`;
}
const qHTML=q=>{const d=QMAP[q.id];if(!d)return"";const v=Math.min(d.get(S),d.need);return`<div class="oq${q.done?" done":""}"><i>${q.done?icon("check"):icon(d.icon)}</i><span>${esc(d.t)} <em>${v}/${d.need}</em></span><b>+${d.xp}</b><div class="oq-bar" style="--p:${Math.round(v/d.need*100)}%"><i></i></div></div>`};
function dashHTML(){
 const p=prog(S.xp),done=S.quests.filter(q=>q.done).length;
 return`<section class="od" aria-label="Your Moon Orbit">
  <a class="od-lvl" href="#/profile" style="--p:${p.pct}%" aria-label="Level ${p.l}"><b>${p.l}</b><small>LEVEL</small></a>
  <div class="od-main">
   <div class="od-top"><b class="od-rank">${esc(rank(p.l))}</b><span class="od-pill fire">${icon("flame")} ${S.streak}-day streak</span>${S.freeze?`<span class="od-pill" title="Streak shield: covers one missed day">${icon("shield")} ×${S.freeze}</span>`:""}</div>
   <div class="od-bar" style="--p:${p.pct}%"><i></i></div>
   <div class="od-sub">${p.cur} / ${p.need} XP to level ${p.l+1}</div>
   <a class="od-more" href="#/profile">Badges &amp; stats ›</a>
  </div>
  <div class="od-quests"><h3><span>Daily quests</span><span>${done}/${S.quests.length}</span></h3>${S.quests.map(qHTML).join("")}</div>
 </section>`;
}
const dashRender=()=>{const d=document.getElementById("orbit-dash");if(d)d.innerHTML=dashHTML()};
const ago=t=>{const m=Math.round((Date.now()-t)/6e4);return m<1?"just now":m<60?m+"m ago":m<1440?Math.round(m/60)+"h ago":Math.round(m/1440)+"d ago"};
function profileRender(){
 const p=prog(S.xp),got=BADGES.filter(b=>S.badges[b.id]).length;
 const cal=[];for(let i=34;i>=0;i--){const k=dback(i),d=new Date();d.setDate(d.getDate()-i);cal.push(`<i class="${S.days[k]?"on":""}${i===0?" now":""}" title="${esc(d.toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"}))}"></i>`)}
 const tile=(n,l)=>`<div class="pf-tile"><b>${n}</b><small>${l}</small></div>`;
 app.innerHTML=`<section class="pf"><a class="back" href="#/">${icon("arrow")} Home</a>
  <div class="pf-head"><div class="od-lvl" style="--p:${p.pct}%"><b>${p.l}</b><small>LEVEL</small></div>
   <div style="flex:1;min-width:220px"><h1>${esc(rank(p.l))}</h1>
    <div class="od-top" style="margin-top:8px"><span class="od-pill fire">${icon("flame")} ${S.streak}-day streak</span><span class="od-pill">${icon("trophy")} Best ${S.best}</span>${S.freeze?`<span class="od-pill" title="Covers one missed day">${icon("shield")} Shield ×${S.freeze}</span>`:""}</div>
    <div class="od-bar" style="--p:${p.pct}%"><i></i></div><div class="od-sub">${S.xp} XP total · ${p.need-p.cur} to level ${p.l+1}</div>
    <div class="pf-acts"><button class="btn" id="pfShare" type="button">${icon("share")} Share my orbit</button><button class="btn g" id="pfReset" type="button">Reset</button></div></div></div>
  <h2>Stats</h2><div class="pf-stats">${tile(S.stats.days,"days visited")}${tile(S.stats.started,"titles started")}${tile(S.stats.saved,"titles saved")}${tile(S.stats.opened,"pages explored")}${tile(S.stats.peeks,"quick peeks")}${tile(S.stats.quests,"quests cleared")}</div>
  <h2>Last 35 days</h2><div class="pf-cal">${cal.join("")}</div>
  <h2>Today's quests</h2><div class="od-quests" style="max-width:440px">${S.quests.map(qHTML).join("")}</div>
  <h2>Badges <small class="t10-sub">${got} / ${BADGES.length}</small></h2>
  <div class="bdgs">${BADGES.map(b=>{const on=S.badges[b.id];return`<div class="bdg${on?"":" lock"}"><i>${icon(on?b.i:"lock")}</i><b>${esc(b.n)}</b><small>${esc(b.d)}</small></div>`}).join("")}</div>
  <h2>Recent activity</h2>${S.log.length?`<ul class="pf-log">${S.log.slice(0,10).map(x=>`<li><b>+${x.n} XP</b><span>${esc(x.why)}</span><small>${ago(x.t)}</small></li>`).join("")}</ul>`:'<p class="xl-note">Nothing yet. Start a title to earn your first XP.</p>'}
 </section>`;
 $("#pfShare").onclick=async()=>{
  const txt=`I'm level ${p.l} (${rank(p.l)}) on Xinema with a ${S.streak}-day streak!`,url=location.href.split("#")[0];
  try{if(navigator.share){await navigator.share({title:"Xinema",text:txt,url});return}}catch(e){if(e?.name==="AbortError")return}
  try{await navigator.clipboard.writeText(txt+" "+url);toast("share","Copied","Paste it anywhere to share",true)}catch{prompt("Copy this:",txt+" "+url)}
 };
 $("#pfReset").onclick=()=>{if(confirm("Reset your level, streak and badges on this device?")){S=blank();daily();save();profileRender();render()}};
}
/* ---------- Settings > Account tab (same data as the profile page) ---------- */
window.accountView=el=>{
 if(!el)return;
 const p=prog(S.xp),got=BADGES.filter(b=>S.badges[b.id]).length,ds=Object.keys(S.days).sort()[0];
 let since="today";try{if(ds)since=new Date(ds+"T00:00:00").toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"})}catch{}
 let savedNow=S.stats.saved;try{savedNow=store.get().saved.length}catch{}
 const tile=(n,l)=>`<div class="pf-tile"><b>${n}</b><small>${l}</small></div>`;
 el.innerHTML=`<div class="set-card acct"><h2>Account</h2><p class="mu">Your profile lives on this device, so there is nothing to sign up for. Exploring since ${esc(since)}.</p>
  <div class="pf-head" style="margin-top:12px"><div class="od-lvl" style="--p:${p.pct}%"><b>${p.l}</b><small>LEVEL</small></div>
   <div style="flex:1;min-width:200px"><h1>${esc(rank(p.l))}</h1>
    <div class="od-top" style="margin-top:8px"><span class="od-pill fire">${icon("flame")} ${S.streak}-day streak</span><span class="od-pill">${icon("trophy")} Best ${S.best}</span>${S.freeze?`<span class="od-pill" title="Covers one missed day">${icon("shield")} Shield ×${S.freeze}</span>`:""}</div>
    <div class="od-bar" style="--p:${p.pct}%"><i></i></div><div class="od-sub">${S.xp} XP total · ${p.need-p.cur} to level ${p.l+1}</div>
    <div class="pf-acts"><button class="btn" id="acShare" type="button">${icon("share")} Share my orbit</button><a class="btn g" href="#/profile">Badges &amp; quests ›</a></div></div></div>
  <h2>Account stats</h2><div class="pf-stats">${tile(p.l,"level")}${tile(S.xp,"total XP")}${tile(S.streak,"day streak")}${tile(S.best,"best streak")}${tile(savedNow,"titles saved")}${tile(S.stats.started,"titles started")}${tile(S.stats.opened,"pages explored")}${tile(S.stats.peeks,"quick peeks")}${tile(S.stats.quests,"quests cleared")}${tile(got+" / "+BADGES.length,"badges")}${tile(S.stats.days,"days visited")}${tile(S.freeze,"streak shields")}</div>
  <div class="set-row"><span></span><button class="btn g" id="acReset" type="button">Reset progress</button></div></div>`;
 const sh=el.querySelector("#acShare");if(sh)sh.onclick=async()=>{
  const txt=`I'm level ${p.l} (${rank(p.l)}) on Xinema with a ${S.streak}-day streak!`,url=location.href.split("#")[0];
  try{if(navigator.share){await navigator.share({title:"Xinema",text:txt,url});return}}catch(e){if(e?.name==="AbortError")return}
  try{await navigator.clipboard.writeText(txt+" "+url);toast("share","Copied","Paste it anywhere to share",true)}catch{prompt("Copy this:",txt+" "+url)}
 };
 const rs=el.querySelector("#acReset");if(rs)rs.onclick=()=>{if(confirm("Reset your level, streak and badges on this device?")){S=blank();daily();save();render()}};
};
window.profileView=()=>{profileRender()};
function render(){chip();dashRender();if(document.querySelector(".pf"))profileRender();const ab=document.getElementById("acctBox");if(ab)window.accountView(ab)}

/* ---------- hooks ---------- */
const T=store.touch.bind(store),G=store.toggle.bind(store);
store.touch=function(it){const r=T(it);try{if(it&&it.id!=null)ev.start(it.cat+":"+it.id)}catch{}return r};
store.toggle=function(it){const on=G(it);try{if(on&&it&&it.id!=null)ev.save(it.cat+":"+it.id)}catch{}return on};
if(typeof themeSet==="function"){const orig=themeSet;window.themeSet=function(p){const r=orig.apply(this,arguments);try{const c=p&&(p.ac||p.a);if(c&&String(c).toLowerCase()!=="#ffffff")ev.theme()}catch{}return r}}
document.addEventListener("xl:peek",e=>{if(e.detail?.key)ev.peek(e.detail.key)});
let lastQ="";
function onRoute(){
 const[path,qs]=(location.hash.slice(1)||"/").split("?"),p=path.split("/").filter(Boolean);
 if(["anime","movies","series"].includes(p[0])&&!p[1])ev.tab(p[0]);
 if(["anime","movie","series"].includes(p[0])&&p[1]){let id=p.slice(1).join("/");try{id=decodeURIComponent(id)}catch{}ev.open(p[0]+":"+id)}
 if(p[0]==="watch"&&p[1])ev.start("anime:"+p[1]);
 if(p[0]==="search"){const q=(new URLSearchParams(qs||"").get("q")||"").trim().toLowerCase();if(q.length>=2&&q!==lastQ){lastQ=q;ev.search()}}
}
addEventListener("hashchange",onRoute);
const tick=()=>{const i=daily();if(i){welcome(i);commit()}};
document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick()});setInterval(tick,6e4);
new MutationObserver(()=>{const d=document.getElementById("orbit-dash");if(d&&!d.firstChild)dashRender()}).observe(document.getElementById("app"),{childList:true,subtree:true});

/* ---------- move progress with the library code (extras.js) ---------- */
window.orbitExport=()=>({xp:S.xp,best:S.best,freeze:S.freeze,days:S.days,badges:S.badges,flags:S.flags,stats:S.stats});
window.orbitImport=o=>{
 if(!o||typeof o!=="object")return;
 S.xp=Math.max(S.xp,Number(o.xp)||0);S.best=Math.max(S.best,Number(o.best)||0);
 Object.assign(S.days,o.days||{});for(const[k,v]of Object.entries(o.badges||{}))if(!S.badges[k]||v<S.badges[k])S.badges[k]=v;
 Object.assign(S.flags,o.flags||{});for(const k in S.stats)S.stats[k]=Math.max(S.stats[k],Number(o.stats?.[k])||0);
 let n=0;while(S.days[dback(n)])n++;S.streak=Math.max(S.streak,n);S.best=Math.max(S.best,S.streak);
 commit();
};

/* ---------- boot ---------- */
const first=daily();commit();onRoute();
if(/^#\/profile/.test(location.hash))profileRender();
if(first)setTimeout(()=>welcome(first),lead()+200);
})();

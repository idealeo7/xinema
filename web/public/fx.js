"use strict";
/* FX: Settings switches, 3D tilt, hover / long-press details, ambient orbs, launch splash.
   Loaded after app.js. Everything respects Settings > Style (3D motion, Hover details) and reduced motion. */
(()=>{
const RM=matchMedia("(prefers-reduced-motion: reduce)"),FINE=matchMedia("(hover: hover) and (pointer: fine)");
const FKEY="xl:fx",DEF={d3:true,tips:true,fun:true};
let cfg;try{cfg={...DEF,...JSON.parse(localStorage.getItem(FKEY))}}catch{cfg={...DEF}}
const root=document.documentElement;
const apply=()=>root.classList.toggle("no3d",!cfg.d3||RM.matches);
const set=p=>{cfg={...cfg,...p};try{localStorage.setItem(FKEY,JSON.stringify(cfg))}catch{}apply();if(!cfg.tips)hideTip()};
const is3d=()=>cfg.d3&&!RM.matches;
window.XLFX={get:()=>cfg,set,is3d,fun:()=>cfg.fun&&!RM.matches};
apply();RM.addEventListener?.("change",apply);

/* Settings > Style rows (app.js calls these) */
window.fxSettingsHTML=()=>switchRow("fx3d","3D motion","Card tilt, floating depth, 3D slideshow and loader",cfg.d3)+switchRow("fxTips","Hover details","Quick summary when you hover a title (long-press on touch)",cfg.tips)+switchRow("fxFun","Celebrations","Confetti and pop-ups for streaks, levels and badges",cfg.fun);
window.fxSettingsBind=()=>{const on=(id,fn)=>{const el=document.getElementById(id);if(el)el.onchange=e=>fn(e.target.checked)};on("fx3d",v=>set({d3:v}));on("fxTips",v=>set({tips:v}));on("fxFun",v=>set({fun:v}))};

/* ---------- Ambient orbs (accent-coloured, transform-only) ---------- */
{const o=document.createElement("div");o.className="fx-orbs";o.setAttribute("aria-hidden","true");o.innerHTML="<i></i><i></i><i></i>";document.body.prepend(o)}

/* ---------- 3D tilt toward the mouse ---------- */
const TILTS=[[".card",11],[".det .ph, .ap-poster",8],[".od",2.5],[".pick-card",3],[".bdg",14],[".brand",14]];
const TSEL=TILTS.map(t=>t[0]).join(",");
const ampOf=el=>{for(const[s,a]of TILTS)if(el.matches(s))return a;return 8};
let act=null,traf=0,tlast=null;
const untilt=el=>{el.classList.remove("tilting");el.style.removeProperty("--rx");el.style.removeProperty("--ry")};
function tiltPaint(){
 traf=0;const e=tlast;tlast=null;if(!e)return;
 const t=is3d()?(e.target.closest?.(TSEL)||null):null;
 if(act&&act!==t){untilt(act);act=null}
 if(!t)return;
 const a=ampOf(t),r=t.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;
 t.style.setProperty("--ry",(x*a).toFixed(2)+"deg");t.style.setProperty("--rx",(-y*a).toFixed(2)+"deg");t.classList.add("tilting");act=t;
}
if(FINE.matches){
 document.addEventListener("pointermove",e=>{if(e.pointerType!=="mouse")return;tlast=e;if(!traf)traf=requestAnimationFrame(tiltPaint)},{passive:true});
 root.addEventListener("mouseleave",()=>{if(act){untilt(act);act=null}});
}

/* ---------- Hover details (mouse hover / keyboard focus / touch long-press) ---------- */
const CARD='a.card[href^="#/"]',ROUTE=/^#\/(anime|series|movie)\/(.+)$/;
let tip=null,scrim=null,tipFor=null,tipItem=null,showT=0,hideT=0,longT=0,suppress=0,seq=0;
const parse=a=>{const m=ROUTE.exec(a?.getAttribute?.("href")||"");if(!m)return null;let id=m[2];try{id=decodeURIComponent(id)}catch{}return{cat:m[1],id}};
const infoCache=new Map();
const fromCine=m=>({title:m.name,banner:MP_BACK(m.id),cover:MP_POSTER(m.id),year:m.year||m.releaseInfo,score:m.imdbRating?Math.round(parseFloat(m.imdbRating)*10):0,genres:(m.genres||[]).slice(0,4),desc:m.description||"",extra:[m.runtime].filter(Boolean)});
function basic(a,p){
 const parts=(a.querySelector("small")?.textContent||"").split("·").map(s=>s.trim()).filter(Boolean),yr=parts.find(x=>/^\d{4}/.test(x))||"";
 return{cat:p.cat,id:p.id,title:a.querySelector("b")?.textContent||a.getAttribute("aria-label")||"",cover:a.querySelector("img")?.getAttribute("src")||"",banner:"",year:yr,format:parts.find(x=>x!==yr)||"",score:parseFloat((a.querySelector(".bd")?.textContent||"").replace(/[^\d.]/g,""))*10||0,genres:[],desc:"",extra:[]};
}
function enrich(b){
 const k=b.cat+":"+b.id;if(infoCache.has(k))return infoCache.get(k);
 const p=(async()=>{
  if(b.cat==="anime"){const m=await details(b.id);return{title:m.title,cover:m.cover,banner:m.banner,year:m.year||(m.date||"").slice(-4),format:m.format,score:m.score,genres:m.genres||[],desc:m.desc,extra:[m.eps&&m.eps+" eps",m.status&&String(m.status).replaceAll("_"," ").toLowerCase()].filter(Boolean)}}
  if(b.cat==="series")return fromCine(await seriesMeta(b.id));
  if(/^tt\d+$/.test(b.id))return fromCine(await cineMeta(b.id));
  if(b.id.startsWith("ap-")){const c=AP_ITEMS.get(b.id),r=c?.raw||{};return{desc:r.overview||r.description||r.plot||"",banner:c?.banner||"",genres:(Array.isArray(r.genres)?r.genres:[]).map(g=>g?.name||g).filter(x=>typeof x==="string").slice(0,4)}}
  return{};
 })().catch(()=>({}));
 infoCache.set(k,p);return p;
}
function ensureTip(){
 if(tip)return;
 tip=document.createElement("div");tip.className="xtip";tip.setAttribute("role","tooltip");document.body.append(tip);
 scrim=document.createElement("div");scrim.className="xt-scrim";document.body.append(scrim);scrim.addEventListener("pointerdown",()=>hideTip());
 tip.addEventListener("click",e=>{
  const s=e.target.closest(".xt-save");
  if(s&&tipItem){const on=store.toggle({cat:tipItem.cat,id:tipItem.id,title:tipItem.title,cover:tipItem.cover});s.innerHTML=on?ic("check")+" Saved":ic("heart")+" Save";return}
  if(e.target.closest("a[href]"))hideTip();
 });
}
function fill(b,ex,loading){
 XLH.ensureIcons();
 const m={...b};if(ex)for(const[k,v]of Object.entries(ex))if(v&&(!Array.isArray(v)||v.length))m[k]=v;
 tipItem={cat:m.cat,id:m.id,title:m.title,cover:b.cover||m.cover};
 const kind=m.cat==="anime"?"Anime":m.cat==="series"?"Series":m.id.startsWith("ia:")?"Free":"Movie";
 const meta=[m.year,m.format&&String(m.format).replaceAll("_"," "),...(m.extra||[])].filter(Boolean);
 const href=m.cat==="anime"?`#/watch/${esc(m.id)}`:`#/${m.cat}/${esc(encodeURIComponent(m.id))}`;
 const saved=store.has(m.cat,m.id);
 tip.innerHTML=`<div class="xt-art" style="--im:url('${esc(m.banner||m.cover||"")}')"></div><div class="xt-body">
  <div class="xt-top"><span class="xt-ty">${kind}</span>${m.score?`<span class="xt-sc">${ic("star")} ${(m.score/10).toFixed(1)}</span>`:""}</div>
  <h3>${esc(m.title)}</h3>${meta.length?`<div class="xt-meta">${meta.map(x=>`<span>${esc(x)}</span>`).join("")}</div>`:""}
  ${m.genres?.length?`<div class="xt-tags">${m.genres.slice(0,4).map(g=>`<span>${esc(g)}</span>`).join("")}</div>`:""}
  ${m.desc?`<p class="xt-desc">${esc(m.desc)}</p>`:loading?'<p class="xt-desc ld"></p>':""}
  <div class="xt-act"><a class="btn" href="${href}">${ic("play")} Watch</a><button class="btn g xt-save" type="button">${saved?ic("check")+" Saved":ic("heart")+" Save"}</button></div></div>`;
}
function place(a,mode){
 if(mode==="sheet"){tip.classList.add("sheet");tip.style.left="";tip.style.top="";return}
 tip.classList.remove("sheet");
 const r=a.getBoundingClientRect(),vw=innerWidth,vh=innerHeight,w=Math.min(332,vw-24),h=tip.offsetHeight||300,gap=14;
 let x,side="r";
 if(r.right+gap+w<=vw-8)x=r.right+gap;
 else if(r.left-gap-w>=8){x=r.left-gap-w;side="l"}
 else{x=Math.max(8,Math.min(vw-w-8,r.left+r.width/2-w/2));side="c"}
 let y;
 if(side==="c"){y=r.bottom+12;if(y+h>vh-8)y=Math.max(8,r.top-h-12)}
 else y=Math.max(8,Math.min(vh-h-8,r.top+r.height/2-h/2));
 tip.style.left=x+"px";tip.style.top=y+"px";
 tip.style.setProperty("--tr",side==="l"?"16deg":side==="c"?"0deg":"-16deg");
 tip.style.setProperty("--to",side==="l"?"100% 50%":side==="c"?"50% 0":"0% 50%");
}
async function show(a,mode){
 if(!cfg.tips||!a.isConnected)return;
 const p=parse(a);if(!p)return;
 ensureTip();tipFor=a;const my=++seq,b=basic(a,p),k=p.cat+":"+p.id;
 fill(b,null,!infoCache.has(k));place(a,mode);
 if(mode==="sheet")scrim.classList.add("on");
 requestAnimationFrame(()=>tip.classList.add("on"));
 try{document.dispatchEvent(new CustomEvent("xl:peek",{detail:{key:k}}))}catch{}
 const ex=await enrich(b);
 if(my!==seq||tipFor!==a)return;
 fill(b,ex,false);place(a,mode);
}
function hideTip(){
 clearTimeout(showT);clearTimeout(hideT);seq++;tipFor=null;
 if(tip)tip.classList.remove("on");if(scrim)scrim.classList.remove("on");
}
const later=()=>{clearTimeout(showT);clearTimeout(hideT);hideT=setTimeout(hideTip,200)};
document.addEventListener("pointerover",e=>{
 if(e.pointerType!=="mouse"||!cfg.tips)return;
 if(tip&&tip.contains(e.target)){clearTimeout(hideT);return}
 const a=e.target.closest?.(CARD);
 if(!a||!parse(a)){if(tip?.classList.contains("on")||showT)later();return}
 clearTimeout(hideT);
 if(tipFor===a&&tip?.classList.contains("on"))return;
 clearTimeout(showT);showT=setTimeout(()=>show(a,"hover"),tip?.classList.contains("on")?120:420);
});
root.addEventListener("mouseleave",later);
document.addEventListener("focusin",e=>{const a=e.target.closest?.(CARD);if(a&&a.matches(":focus-visible")&&parse(a))show(a,"hover")});
document.addEventListener("focusout",e=>{if(e.target.closest?.(CARD))later()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")hideTip()});
addEventListener("hashchange",hideTip);addEventListener("resize",hideTip);
addEventListener("scroll",()=>{if(tip?.classList.contains("on")&&!tip.classList.contains("sheet"))hideTip()},{passive:true,capture:true});
/* touch: long-press a card to open the details sheet; the click that follows is swallowed */
let lp=null;
document.addEventListener("pointerdown",e=>{
 if(e.pointerType==="mouse"||!cfg.tips)return;
 if(tip?.classList.contains("on")&&!tip.contains(e.target))hideTip();
 const a=e.target.closest?.(CARD);if(!a||!parse(a))return;
 lp={x:e.clientX,y:e.clientY,a};clearTimeout(longT);
 longT=setTimeout(()=>{if(!lp)return;suppress=Date.now()+900;try{navigator.vibrate?.(12)}catch{}show(lp.a,"sheet")},450);
},{passive:true});
document.addEventListener("pointermove",e=>{if(lp&&Math.hypot(e.clientX-lp.x,e.clientY-lp.y)>10){clearTimeout(longT);lp=null}},{passive:true});
const endLP=()=>{clearTimeout(longT);lp=null};
document.addEventListener("pointerup",endLP,{passive:true});document.addEventListener("pointercancel",endLP,{passive:true});
document.addEventListener("click",e=>{if(Date.now()<suppress&&e.target.closest?.("a.card")){e.preventDefault();e.stopPropagation()}},true);
document.addEventListener("contextmenu",e=>{if(matchMedia("(hover: none)").matches&&e.target.closest?.("a.card"))e.preventDefault()});

/* ---------- Launch splash: leaves once the first screen has content (min 1.3s, max 4.2s after navigation start) ---------- */
{
 const boot=document.getElementById("boot");
 if(boot){
  let done=false;
  const finish=()=>{if(done)return;done=true;boot.classList.add("out");setTimeout(()=>boot.remove(),950)};
  const ready=()=>{const a=document.getElementById("app");return !!(a&&a.children.length&&!a.querySelector(".loading-screen"))};
  const check=()=>{if(done)return;const t=performance.now();if((ready()&&t>=1300)||t>=4200)return finish();setTimeout(check,100)};
  check();
 }
}
})();

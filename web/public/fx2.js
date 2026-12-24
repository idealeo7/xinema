"use strict";
/* Visual pass 2: cursor spotlight on cards and menu buttons, and a soft reveal as items scroll into view.
   Uses only opacity, filter and background, never transform, so card tilt keeps working.
   Respects Settings > Style (3D motion) and reduced motion. */
(()=>{
const RM=matchMedia("(prefers-reduced-motion: reduce)"),FINE=matchMedia("(hover: hover) and (pointer: fine)");
const on=()=>!RM.matches&&(window.XLFX?.is3d?.()??true);
const root=document.documentElement;
const SPOT_SEL=".card,.set-menu-btn";

/* Spotlight follows the pointer inside each card */
let raf=0,pending=null;
document.addEventListener("pointermove",e=>{
 if(!FINE.matches||!on())return;
 const el=e.target?.closest?.(SPOT_SEL);
 if(!el)return;
 pending={el,x:e.clientX,y:e.clientY};
 if(raf)return;
 raf=requestAnimationFrame(()=>{
  raf=0;if(!pending)return;
  const {el,x,y}=pending;pending=null;
  const r=el.getBoundingClientRect();
  el.style.setProperty("--sx",(x-r.left)+"px");
  el.style.setProperty("--sy",(y-r.top)+"px");
  el.classList.add("spot");
 });
},{passive:true});
document.addEventListener("pointerout",e=>{
 const el=e.target?.closest?.(SPOT_SEL);
 if(el&&!el.contains(e.relatedTarget))el.classList.remove("spot");
},{passive:true});

/* Soft reveal for items as they enter the viewport */
const io="IntersectionObserver" in window?new IntersectionObserver(entries=>{
 for(const en of entries)if(en.isIntersecting){en.target.classList.add("rv-in");io.unobserve(en.target)}
},{rootMargin:"0px 0px -6% 0px",threshold:0.05}):null;
const adopt=()=>{
 if(!io||!on())return;
 root.classList.add("js-rv");
 document.querySelectorAll(".card:not([data-rv]),.set-menu-btn:not([data-rv])").forEach(el=>{
  el.dataset.rv="1";el.classList.add("rv");io.observe(el);
 });
};
let queued=0;
const queue=()=>{if(queued)return;queued=requestAnimationFrame(()=>{queued=0;adopt()})};
const app=document.getElementById("app");
if(app&&"MutationObserver" in window)new MutationObserver(queue).observe(app,{childList:true,subtree:true});
document.addEventListener("DOMContentLoaded",adopt);
adopt();
/* Safety net: never leave content hidden if observation stalls */
setTimeout(()=>document.querySelectorAll(".rv:not(.rv-in)").forEach(el=>{if(el.getBoundingClientRect().top<innerHeight)el.classList.add("rv-in")}),2500);
/* Ad shield: a transparent layer over each stream that swallows clicks, so ad click-throughs cannot open anything.
   A thin bar at the top switches it off when the player's own controls are needed. Off by default so the player's Play button works. */
const SHIELD_KEY="xl-shield";
const shieldOn=()=>{try{return localStorage.getItem(SHIELD_KEY)==="1"}catch{return true}};
const addShield=frame=>{
 const host=frame.parentElement;
 if(!host||host.querySelector(":scope > .ad-shield"))return;
 if(getComputedStyle(host).position==="static")host.style.position="relative";
 const s=document.createElement("div");s.className="ad-shield";
 s.innerHTML='<button type="button" class="ad-shield-bar"></button>';
 host.append(s);
 const btn=s.querySelector("button");
 const apply=()=>{
  const on=shieldOn();
  s.classList.toggle("off",!on);
  btn.setAttribute("aria-pressed",String(on));
  btn.textContent=on?"Ad shield on · tap here to use the player again":"Tap to block ad clicks";
 };
 btn.addEventListener("click",()=>{try{localStorage.setItem(SHIELD_KEY,shieldOn()?"0":"1")}catch{}apply()});
 apply();
};
const scanFrames=root=>{
 if(!root||!root.querySelectorAll)return;
 if(root.matches?.("iframe.ap-player"))addShield(root);
 root.querySelectorAll("iframe.ap-player").forEach(addShield);
};
const appEl=document.getElementById("app");
if(appEl&&"MutationObserver" in window){
 new MutationObserver(recs=>{for(const r of recs)for(const n of r.addedNodes)if(n.nodeType===1)scanFrames(n)}).observe(appEl,{childList:true,subtree:true});
}
scanFrames(appEl);
/* Tap ripple on buttons, tabs and cards */
document.addEventListener("pointerdown",e=>{
 if(!on()||!e.target?.closest?.(".btn,.card,.ep-tile,.set-menu-btn,.hs-nav,nav a"))return;
 const r=document.createElement("span");r.className="ripple";r.style.left=e.clientX+"px";r.style.top=e.clientY+"px";
 document.body.append(r);r.addEventListener("animationend",()=>r.remove(),{once:true});
},{passive:true});
/* Speed: start loading a title's details when the pointer or finger lands on its card.
   The fetchers cache their results, so the page opens with the data already on the way. */
let warmTimer=0;const warmed=new Set();
const warm=href=>{
 const m=/^#\/(anime|series)\/([^/?]+)$/.exec(href||"");if(!m||warmed.has(href)||navigator.connection?.saveData)return;
 warmed.add(href);setTimeout(()=>warmed.delete(href),600000);
 try{const id=decodeURIComponent(m[2]);(m[1]==="anime"?details(id):seriesMeta(id)).catch(()=>warmed.delete(href))}catch{warmed.delete(href)}
};
const intent=e=>{
 const a=e.target?.closest?.('a[href^="#/"]');clearTimeout(warmTimer);
 if(a)warmTimer=setTimeout(()=>warm(a.getAttribute("href")),e.type==="pointerdown"?0:120);
};
document.addEventListener("pointerover",intent,{passive:true});
document.addEventListener("pointerdown",intent,{passive:true});
/* A scroll gesture is not intent to open */
document.addEventListener("pointercancel",()=>clearTimeout(warmTimer),{passive:true});
})();

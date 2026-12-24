/* Motion v3: light, GPU-only effects (transform and opacity). Off on watch pages and for reduced motion,
   so playback always gets the full resources. */
(()=>{
if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
const FINE=matchMedia("(hover: hover) and (pointer: fine)").matches;

/* Scroll progress bar: CSS scroll-timeline does the work; this only adds the element */
const bar=document.createElement("div");bar.id="mv-progress";bar.setAttribute("aria-hidden","true");
document.body.append(bar);

/* Cursor spotlight on cards: one rAF per frame, mouse only */
if(FINE){
 let raf=0,last=null;
 const paint=()=>{raf=0;const e=last;const c=e&&e.target.closest?.(".card");if(!c)return;
  const r=c.getBoundingClientRect();c.style.setProperty("--sx",(e.clientX-r.left)+"px");c.style.setProperty("--sy",(e.clientY-r.top)+"px")};
 document.addEventListener("pointermove",e=>{if(e.pointerType!=="mouse")return;last=e;if(!raf)raf=requestAnimationFrame(paint)},{passive:true});
}

/* Turn everything off while a player is on screen */
const sync=()=>document.body.classList.toggle("mv-off",!!document.querySelector("iframe.ap-player, video#mv"));
new MutationObserver(sync).observe(document.getElementById("app")||document.body,{childList:true,subtree:true});
sync();
})();

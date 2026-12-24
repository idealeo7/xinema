/* ---------- Watch tools ----------
   1. Keyboard shortcuts on watch pages (site-level: they press Xinema's own controls).
   2. Xinema control bar under every player: title, server, prev/next, reload, fullscreen.
      It sits beside the player, never over it, so the provider's own controls stay clickable.
   3. New-episode alerts for saved series: in-app toast plus a browser notification if allowed. */
(()=>{
const $=s=>document.querySelector(s);
const PLAYER_SEL="iframe.ap-player, video#mv";
const isWatch=()=>!!document.querySelector(PLAYER_SEL);
const btnOk=el=>el&&!el.disabled&&el.offsetParent!==null;
const click=(...sels)=>{for(const s of sels){const el=$(s);if(btnOk(el)){el.click();return true}}return false};
const fsFrame=()=>{const f=$("iframe.ap-player")||$("video#mv");if(f)(f.requestFullscreen||f.webkitRequestFullscreen)?.call(f)};
const serverBtns=()=>[...document.querySelectorAll(".srv-list button[data-i], #sSrvList button[data-i]")];

/* ---- 1. Keyboard shortcuts ---- */
addEventListener("keydown",e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||!isWatch())return;
 const t=e.target;
 if(t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable))return;
 const k=e.key.toLowerCase();
 let used=true;
 if(k==="f")fsFrame();
 else if(k==="r")click("#sReload","#apReload");
 else if(k==="n")click("#sNext");
 else if(k==="p")click("#sPrev");
 else if(/^[1-9]$/.test(k)){const b=serverBtns()[Number(k)-1];if(b)b.click();else used=false}
 else used=false;
 if(used)e.preventDefault();
});

/* ---- 2. Control bar beside the player ---- */
const setText=(el,t)=>{if(el&&el.textContent!==t)el.textContent=t};
const ACTS={queue:()=>{if(window.queueAdd)window.queueAdd(document.querySelector("h1.dt")?.textContent||document.title,location.hash)},prev:()=>click("#sPrev"),next:()=>click("#sNext"),reload:()=>click("#sReload","#apReload"),fs:fsFrame};
function controlBar(){
 // Every player on the page gets a bar: embed frames (".ap-player-wrap") and the free video player (".player")
 document.querySelectorAll(".ap-player-wrap, .player:not(.trailer)").forEach(barFor);
}
function barFor(wrap){
 if(!wrap.querySelector(PLAYER_SEL))return;
 let bar=wrap.nextElementSibling;
 if(!bar||!bar.classList.contains("xl-bar")){
  bar=document.createElement("div");bar.className="xl-bar";
  bar.innerHTML=`<div class="xl-now"><b class="xl-title"></b><small class="xl-sub"></small></div>
   <div class="xl-ctrls">
    <button class="xl-b" data-act="prev" type="button" title="Previous episode (P)">‹ Prev</button>
    <button class="xl-b" data-act="next" type="button" title="Next episode (N)">Next ›</button>
    <button class="xl-b" data-act="queue" type="button" title="Save to your queue">+ Queue</button>
    <button class="xl-b" data-act="reload" type="button" title="Reload player (R)">Reload</button>
    <a class="xl-b" data-dl hidden target="_blank" rel="noopener">Download</a>
    <button class="xl-b xl-primary" data-act="fs" type="button" title="Fullscreen (F)">Fullscreen</button>
   </div>`;
  bar.addEventListener("click",e=>{const b=e.target.closest("button[data-act]");if(b)ACTS[b.dataset.act]?.()});
  wrap.after(bar);
 }
 bar.querySelector('[data-act="prev"]').hidden=!$("#sPrev");
 bar.querySelector('[data-act="next"]').hidden=!$("#sNext");
 const dl=bar.querySelector("[data-dl]"),v=wrap.querySelector("video#mv"),src=v?(v.currentSrc||v.src||""):"";
 dl.hidden=!src.startsWith("https://archive.org/");dl.href=src;
 bar.querySelector('[data-act="reload"]').hidden=!($("#sReload")||$("#apReload"));
 setText(bar.querySelector(".xl-title"),$("h1.dt")?.textContent||"");
 setText(bar.querySelector(".xl-sub"),(document.querySelector(".srv-list .btn:not(.g) span, #sSrvList .btn:not(.g) span")?.textContent||"").trim());
}

/* ---- 3. New-episode alerts for saved series ---- */
const SEEN_KEY="nyra-eps-seen";
const seenGet=()=>{try{return JSON.parse(localStorage.getItem(SEEN_KEY))||{}}catch{return{}}};
const seenPut=o=>{try{localStorage.setItem(SEEN_KEY,JSON.stringify(o))}catch{}};
function toast(title,body,id){
 const t=document.createElement("button");t.type="button";t.className="xl-toast";
 t.innerHTML=`<b></b><small></small>`;t.querySelector("b").textContent=title;t.querySelector("small").textContent=body;
 t.onclick=()=>{if(id)location.hash="#/series/"+encodeURIComponent(id);t.remove()};
 document.body.append(t);setTimeout(()=>t.remove(),8000);
}
function alertUI(){
 if(!("Notification" in window)||Notification.permission!=="default"||document.getElementById("xl-alert"))return;
 if(!store.get().saved.some(x=>x.cat==="series"))return;
 const b=document.createElement("button");b.id="xl-alert";b.type="button";b.className="xl-alert";
 b.textContent="Turn on new-episode alerts";
 b.onclick=async()=>{b.remove();try{await Notification.requestPermission()}catch{}checkNew()};
 document.body.append(b);
}
async function checkNew(){
 if(typeof cineMeta!=="function")return;
 const series=store.get().saved.filter(x=>x.cat==="series");
 if(!series.length)return;
 const seen=seenGet();let changed=false;
 for(const s of series){
  try{
   const m=await cineMeta(s.id);
   const aired=(m.videos||[]).map(v=>({t:Date.parse(v.released||v.firstAired||""),v})).filter(x=>!isNaN(x.t)&&x.t<=Date.now());
   if(!aired.length)continue;
   const last=aired.reduce((a,b)=>b.t>a.t?b:a);
   const prev=seen[s.id];
   if(prev==null){seen[s.id]=last.t;changed=true;continue}
   if(last.t>prev){
    seen[s.id]=last.t;changed=true;
    const ep=`S${last.v.season??"?"}E${last.v.episode??"?"}`,title=s.title||m.name||"Show";
    toast(`${title} · ${ep} is out`,"Tap to watch",s.id);
    if("Notification" in window&&Notification.permission==="granted"){
     try{const n=new Notification(`${title} · ${ep} is out`,{body:"New episode on Xinema",tag:"xl-"+s.id});n.onclick=()=>{location.hash="#/series/"+encodeURIComponent(s.id);n.close()}}catch{}
    }
   }
  }catch{}
 }
 if(changed)seenPut(seen);
}

/* ---- wiring ---- */
let raf=0;
const refresh=()=>{raf=0;try{controlBar()}catch{}};
function boot(){
 refresh();alertUI();
 new MutationObserver(()=>{if(!raf)raf=requestAnimationFrame(refresh)}).observe(document.getElementById("app")||document.body,{childList:true,subtree:true});
 setTimeout(checkNew,15000);
 setInterval(checkNew,30*60*1000);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();

/* ---- 4. Genre chips for Movies and Series (mirrors the hidden dropdown, so the page logic is unchanged) ---- */
function genreChips(){
 document.querySelectorAll("select#apGenre, select#srGenre").forEach(sel=>{
  if(sel.dataset.chips)return;
  sel.dataset.chips="1";sel.hidden=true;
  const box=document.createElement("div");box.className="chips genre-chips";
  const sync=()=>{
   box.innerHTML=[...sel.options].map(o=>`<button type="button" data-v="${o.value.replace(/"/g,"&quot;")}">${o.textContent}</button>`).join("");
   box.querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset.v===sel.value));
  };
  sel.after(box);sync();
  box.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;sel.value=b.dataset.v;sel.dispatchEvent(new Event("change",{bubbles:true}));sync()});
  new MutationObserver(sync).observe(sel,{childList:true,subtree:true});
 });
}

/* ---- 5. Servers button: the server list stays closed until the button is tapped ---- */
function srvToggles(){
 document.querySelectorAll(".srv-panel").forEach(p=>{
  const list=p.querySelector(".srv-list"),head=p.querySelector(".srv-head");
  if(!list||!head||head.dataset.tog)return;
  head.dataset.tog="1";list.hidden=true;
  const b=document.createElement("button");b.type="button";b.className="btn g srv-toggle";
  b.innerHTML='Servers <span class="srv-cur"></span>';
  b.addEventListener("click",()=>{list.hidden=!list.hidden;b.classList.toggle("open",!list.hidden)});
  head.appendChild(b);
 });
 document.querySelectorAll(".srv-toggle").forEach(b=>{
  const panel=b.closest(".srv-panel"),cur=panel?.querySelector(".srv-list .btn:not(.g) span");
  const want=(cur?.textContent||"").trim();const el=b.querySelector(".srv-cur");
  if(el&&el.textContent!==want)el.textContent=want;
 });
}
new MutationObserver(()=>{genreChips();srvToggles()}).observe(document.getElementById("app")||document.body,{childList:true,subtree:true});
genreChips();srvToggles();
})();

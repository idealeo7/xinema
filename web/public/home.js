"use strict";
/* Home-page building blocks: trending slideshow, numbered Top 10 rows, Tonight's pick.
   Loaded BEFORE app.js, so everything from app.js (gql, cardHTML, store, ...) is only touched at call time.
   All colours come from the theme variables (--b1 --b2 --ac), so Settings changes apply live. */
(()=>{
const fmt=s=>String(s||"").replaceAll("_"," ");

/* Extra icons used by the new features (merged into app.js's ICONS the first time they are needed). */
const EXTRA_ICONS={
 dice:'<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="9" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="15" r="1" fill="currentColor"/><circle cx="15" cy="15" r="1" fill="currentColor"/>',
 flame:'<path d="M12 3c.9 3.4 5 5.4 5 10a5 5 0 0 1-10 0c0-2 .9-3.3 2-4.3.2 1.4.9 2.1 1.7 2.3C10.4 8.3 10.8 5.5 12 3z"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
 trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a2 2 0 0 0 2 4M16 6h3a2 2 0 0 1-2 4M12 13v4M9 20h6M10 17h4"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
 heart:'<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
 shield:'<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
 lock:'<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 share:'<path d="M12 4v11M8 8l4-4 4 4M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h0"/>'
};
const ensureIcons=()=>{try{for(const k in EXTRA_ICONS)if(!ICONS[k])ICONS[k]=EXTRA_ICONS[k]}catch{}};

/* ---------- 1. Trending slideshow ---------- */
async function fetchSlides(){
 const d=await gql(`query{Page(page:1,perPage:10){media(type:ANIME,sort:TRENDING_DESC,isAdult:false){${MEDIA} bannerImage description(asHtml:false) genres episodes}}}`);
 return(d.Page?.media||[]).filter(m=>m&&!m.isAdult&&m.coverImage?.large).slice(0,8).map(m=>({
  id:String(m.id),cat:"anime",title:title(m.title),cover:m.coverImage.large,banner:m.bannerImage||"",
  desc:plain(m.description),genres:(m.genres||[]).slice(0,3),score:m.averageScore||0,
  year:m.seasonYear||m.startDate?.year||"",format:m.format||"",eps:m.episodes||0
 }));
}
const slides=()=>cached("xl:hero",300000,withSnap("xl:hero",async()=>{
 try{const a=await fetchSlides();if(a.length)return a}catch{}
 const b=await browse("ANIME","TRENDING_DESC",8);   // AniList down: fall back to the Jikan backup (cards only)
 return b.slice(0,8).map(c=>({...c,banner:"",desc:"",genres:[],eps:0}));
}));

const clip=(s,n)=>s&&s.length>n?s.slice(0,n).replace(/\s+\S*$/,"")+"…":(s||"");
function slideHTML(s,i,n,label="TRENDING NOW"){
 ensureIcons();
 const cat=s.cat||"anime",page=`#/${cat}/${esc(s.id)}`,watch=cat==="anime"?`#/watch/${esc(s.id)}`:page;
 const bg=s.banner||s.cover,meta=[s.score?`<span class="hs-sc">${ic("star")} ${(s.score/10).toFixed(1)}</span>`:"",s.year&&`<span>${esc(s.year)}</span>`,s.format&&`<span>${esc(fmt(s.format))}</span>`,s.eps&&`<span>${esc(s.eps)} eps</span>`].filter(Boolean).join("");
 return `<article class="hs-slide" data-i="${i}" data-id="${esc(s.id)}" data-cat="${esc(cat)}" data-pos="${i===0?"on":i===1?"next":i===n-1?"prev":"far"}" aria-roledescription="slide" aria-label="${i+1} of ${n}">
  <img class="hs-bg${s.banner?"":" is-cover"}" src="${esc(bg)}" alt="" decoding="async" referrerpolicy="no-referrer" data-fallback="1" ${i<2?'fetchpriority="high"':'loading="lazy"'} draggable="false">
  <div class="hs-in">
   <div class="hs-copy">
    <span class="pill">#${i+1} ${label}</span>
    <h1>${esc(s.title)}</h1>
    <div class="hs-meta">${meta}</div>
    <div class="tags">${(s.genres||[]).map(g=>`<span>${esc(g)}</span>`).join("")}</div>
    <p class="mu hs-desc">${esc(clip(s.desc,210))}</p>
    <div class="hs-cta"><a class="btn" href="${watch}">${ic("play")} Watch</a><a class="btn g" href="${page}">Details</a><button class="btn g hs-save" type="button" data-id="${esc(s.id)}">${store.has(cat,s.id)?ic("check")+" Saved":ic("heart")+" Save"}</button></div>
   </div>
   <a class="hs-poster" href="${page}" tabindex="-1" aria-hidden="true"><img src="${esc(s.cover)}" alt="" decoding="async" referrerpolicy="no-referrer" data-fallback="1" draggable="false"></a>
  </div>
 </article>`;
}
const heroHTML=(a,label="TRENDING NOW",cls="")=>a?.length?`<section class="hs ${cls}" aria-roledescription="carousel" aria-label="${esc(label)}">
 <div class="hs-stage">${a.map((s,i)=>slideHTML(s,i,a.length,label)).join("")}</div>
 <button class="hs-nav prev" type="button" aria-label="Previous slide">${ic("left")}</button><button class="hs-nav next" type="button" aria-label="Next slide">${ic("right")}</button>
 <div class="hs-dots" role="tablist">${a.map((s,i)=>`<button class="hs-dot${i===0?" on":""}" type="button" role="tab" aria-label="Slide ${i+1}: ${esc(s.title)}" data-i="${i}"><i></i></button>`).join("")}</div>
</section>`:"";

function initHero(root){
 const hs=root?.querySelector?.(".hs");if(!hs)return;
 const sl=[...hs.querySelectorAll(".hs-slide")],dots=[...hs.querySelectorAll(".hs-dot")],stage=hs.querySelector(".hs-stage"),n=sl.length;
 let i=0;
 const go=(k,kbd=false)=>{
  hs.classList.toggle("kbd",kbd);
  i=(k+n)%n;
  sl.forEach((s,j)=>{const d=(j-i+n)%n;s.dataset.pos=j===i?"on":d===1?"next":d===n-1?"prev":"far";s.inert=j!==i;s.setAttribute("aria-hidden",j!==i?"true":"false")});
  dots.forEach((d,j)=>{d.classList.toggle("on",j===i);d.classList.toggle("done",j<i);d.setAttribute("aria-selected",j===i?"true":"false")});
 };
 go(0);
 /* Autoplay is driven by the progress bar's CSS animation: when it ends, advance. Pausing the animation
    (hover, touch, off-screen, reduced motion) pauses the slideshow with no timers to clean up. */
 hs.addEventListener("animationend",e=>{if(e.animationName==="hs-prog"&&hs.isConnected)go(i+1)});
 hs.querySelector(".prev").onclick=()=>go(i-1);hs.querySelector(".next").onclick=()=>go(i+1);
 dots.forEach(d=>d.onclick=()=>go(Number(d.dataset.i)));
 hs.addEventListener("keydown",e=>{if(e.key==="ArrowRight")go(i+1,true);else if(e.key==="ArrowLeft")go(i-1,true)});
 hs.addEventListener("pointerenter",e=>{if(e.pointerType==="mouse")hs.classList.add("paused")});
 hs.addEventListener("pointerleave",e=>{if(e.pointerType==="mouse"){hs.classList.remove("paused");hs.style.setProperty("--px",0);hs.style.setProperty("--py",0)}});
 hs.addEventListener("focusin",()=>hs.classList.add("paused"));hs.addEventListener("focusout",()=>hs.classList.remove("paused"));
 try{new IntersectionObserver(([e])=>hs.classList.toggle("offscreen",!e.isIntersecting),{threshold:.25}).observe(hs)}catch{}
 /* drag / swipe: the slide follows the finger 1:1, and release speed decides where it lands */
 let sx=0,sy=0,down=false,moved=false,axis="",dx=0,lx=0,lt=0,v=0;
 const clear=()=>{hs.classList.remove("dragging");sl.forEach(s=>{s.style.transform="";s.style.opacity=""})};
 const release=e=>{if(!down)return;down=false;if(e.pointerType!=="mouse")hs.classList.remove("paused");
  if(axis!=="x")return;
  const fresh=e.timeStamp-lt<100,aim=dx+(fresh?v*180:0),w=stage.clientWidth||1,turn=e.type==="pointerup"&&n>1&&Math.abs(aim)>Math.min(w*.3,160);
  hs.classList.remove("kbd");stage.offsetWidth;clear();if(turn)go(i+(aim<0?1:-1));};
 stage.addEventListener("pointerdown",e=>{if(e.pointerType==="mouse"&&e.button!==0)return;sx=lx=e.clientX;sy=e.clientY;lt=e.timeStamp;down=true;moved=false;axis="";dx=v=0;if(e.pointerType!=="mouse")hs.classList.add("paused")});
 stage.addEventListener("pointermove",e=>{if(!down)return;
  if(e.pointerType==="mouse"&&!(e.buttons&1)){release(e);return}
  dx=e.clientX-sx;const dy=e.clientY-sy;
  if(!axis){if(Math.hypot(dx,dy)<10)return;axis=Math.abs(dx)>Math.abs(dy)*1.2?"x":"y";if(axis==="x"){moved=true;hs.classList.add("dragging");try{stage.setPointerCapture(e.pointerId)}catch{}}}
  if(axis!=="x"||n<2)return;
  const dt=e.timeStamp-lt;if(dt>0){v=(e.clientX-lx)/dt;lx=e.clientX;lt=e.timeStamp}
  const side=dx<0?1:-1,cur=sl[i],nb=sl[(i+side+n)%n];
  sl.forEach(s=>{if(s!==cur&&s!==nb){s.style.transform="";s.style.opacity=""}});
  cur.style.transform=`translate3d(${dx}px,0,0)`;
  nb.style.transform=`translate3d(calc(${side*100}% + ${dx}px),0,0)`;nb.style.opacity="1";
 });
 stage.addEventListener("pointerup",release);stage.addEventListener("pointercancel",release);
 stage.addEventListener("dragstart",e=>e.preventDefault());
 stage.addEventListener("click",e=>{if(moved){e.preventDefault();e.stopPropagation();moved=false}},true);
 /* 3D parallax: background drifts, poster tilts toward the pointer */
 if(matchMedia("(hover: hover) and (pointer: fine)").matches){
  let raf=0,last=null;
  hs.addEventListener("pointermove",e=>{if(e.pointerType!=="mouse")return;last=e;if(!raf)raf=requestAnimationFrame(()=>{raf=0;const r=hs.getBoundingClientRect();hs.style.setProperty("--px",((last.clientX-r.left)/r.width-.5).toFixed(3));hs.style.setProperty("--py",((last.clientY-r.top)/r.height-.5).toFixed(3))})},{passive:true});
 }
 hs.addEventListener("click",e=>{
  const b=e.target.closest(".hs-save");if(!b)return;
  const s=sl[i],id=b.dataset.id,t=s.querySelector("h1")?.textContent||"",cv=s.querySelector(".hs-poster img")?.getAttribute("src")||"";
  const on=store.toggle({cat:s.dataset.cat,id,title:t,cover:cv});b.innerHTML=on?ic("check")+" Saved":ic("heart")+" Save";
 });
 /* Backup-catalog slides have no synopsis/banner yet: fill them in quietly, one request at a time. */
 (async()=>{for(const s of sl.slice(0,5)){
  if(!hs.isConnected)return;if(s.querySelector(".hs-desc")?.textContent.trim())continue;
  try{const{cat,id}=s.dataset;let m;
   if(cat==="anime")m=await details(id);
   else if(/^tt\d+$/.test(id)){const x=await(cat==="series"?seriesMeta(id):cineMeta(id));m={desc:x.description||"",genres:x.genres||[],banner:x.background||""}}
   else continue;
   if(!hs.isConnected)return;
   s.querySelector(".hs-desc").textContent=clip(m.desc||"",210);
   if(m.genres?.length)s.querySelector(".tags").innerHTML=m.genres.slice(0,3).map(g=>`<span>${esc(g)}</span>`).join("");
   if(m.banner){const bg=s.querySelector(".hs-bg");bg.src=m.banner;bg.classList.remove("is-cover")}
  }catch{}}})();
}

/* ---------- 2. Numbered Top 10 rows ---------- */
const topRow=(label,list,sub="")=>list?.length?`<section class="t10" aria-label="${esc(label)}"><h2>${esc(label)}${sub?`<small class="t10-sub">${esc(sub)}</small>`:""}</h2><div class="row t10-row">${list.map((c,i)=>`<div class="t10-item"><span class="rk" aria-hidden="true">${i+1}</span>${cardHTML(c)}</div>`).join("")}</div></section>`:"";

/* ---------- 3. Tonight's pick (same for everyone each day; "Roll again" for a random one) ---------- */
const dayNum=()=>{const d=new Date();return d.getFullYear()*372+d.getMonth()*31+d.getDate()};
const kindName=c=>c.cat==="anime"?"Anime":c.cat==="series"?"Series":"Movie";
function pickInner(p){
 ensureIcons();const c=p.c,href=`#/${c.cat}/${encodeURIComponent(c.id)}`;
 const meta=[c.year,c.format&&fmt(c.format),c.score?`★ ${(c.score/10).toFixed(1)}`:""].filter(Boolean).join(" · ");
 return `<a class="pk-poster card" href="${esc(href)}" aria-label="${esc(c.title)}">${safeImg(c.cover)}</a>
  <div class="pk-body"><span class="pill">${kindName(c).toUpperCase()} · ${esc(p.why)}</span><h3>${esc(c.title)}</h3><p class="mu">${esc(meta)}</p>
  <div class="pk-act"><a class="btn" href="${esc(href)}">${ic("play")} Open</a><button class="btn g pk-roll" type="button">${ic("dice")} Roll again</button></div></div>`;
}
/* Kind filter for the shuffle: All, Anime, Movies or Series. Counts are shown and empty kinds are disabled. */
const PK_KINDS=[["all","All"],["anime","Anime"],["movie","Movies"],["series","Series"]];
const pkGroup=(pool,k)=>k==="all"?pool:pool.filter(p=>p.c.cat===k);
const pickHTML=pool=>{
 if(!pool?.length)return"";
 const opts=PK_KINDS.map(([k,t])=>{const n=pkGroup(pool,k).length;return `<option value="${k}"${n?"":" disabled"}>${t}${k==="all"?"":` (${n})`}</option>`}).join("");
 return `<section class="pick" aria-label="Tonight's pick"><div class="pk-head"><h2>Tonight's pick</h2><label class="pk-filter"><span class="sr-only">Pick from</span><select id="pkKind">${opts}</select></label></div><div class="pick-card">${pickInner(pool[dayNum()%pool.length])}</div></section>`;
};
function initPick(root,pool){
 const card=root?.querySelector?.(".pick-card"),sel=root?.querySelector?.("#pkKind");if(!card||!pool?.length)return;
 let list=pool,cur=dayNum()%list.length,busy=false;
 /* Switching kind shows that kind's pick for today; "Roll again" then draws from the same kind. */
 const setKind=k=>{const g=pkGroup(pool,k);if(!g.length)return;list=g;cur=dayNum()%list.length;card.classList.remove("flip");card.innerHTML=pickInner(list[cur])};
 if(sel)sel.onchange=()=>setKind(sel.value);
 card.addEventListener("click",e=>{
  if(!e.target.closest(".pk-roll")||busy||!list.length)return;busy=true;
  let k;do{k=Math.floor(Math.random()*list.length)}while(list.length>1&&k===cur);cur=k;
  card.classList.add("flip");
  setTimeout(()=>{if(list[cur])card.innerHTML=pickInner(list[cur])},285);
  setTimeout(()=>{card.classList.remove("flip");busy=false;try{document.dispatchEvent(new CustomEvent("xl:roll"))}catch{}},620);
 });
}

window.XLH={slides,heroHTML,initHero,topRow,pickHTML,initPick,ensureIcons};
})();

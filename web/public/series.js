"use strict";
/* ============================================================
   Series (TV shows)
   - Catalog / seasons / episodes : Cinemeta (public, no API key)
   - Playback                     : CinemaOS only
   t = TMDB id, i = IMDb id, s = season, e = episode.
   ============================================================ */
const SERIES_SERVERS=[
 {label:"CinemaOS",url:(t,i,s,e)=>t?`https://cinemaos.live/player/${t}/${s}/${e}`:""}
];
const SERIES_GENRES=["Action","Adventure","Animation","Comedy","Crime","Documentary","Drama","Family","Fantasy","History","Horror","Mystery","Reality-TV","Romance","Sci-Fi","Thriller","War","Western"];
const serCard=m=>m&&IMDB_ID.test(m.id||"")?{id:m.id,cat:"series",title:m.name||"Untitled",cover:MP_POSTER(m.id),year:parseInt(m.releaseInfo||m.year)||"",score:m.imdbRating?Math.round(parseFloat(m.imdbRating)*10):0,format:(m.genres||[])[0]||"Series",soon:isFuture(m.released,m.releaseInfo||m.year)}:null;
function seriesCatalog(kind,{genre="",skip=0,search=""}={}){
 const id=CINE_CAT[kind]||kind;
 const extra=[search&&`search=${encodeURIComponent(search)}`,genre&&`genre=${encodeURIComponent(genre)}`,skip&&`skip=${skip}`].filter(Boolean).join("&");
 const key=`sc:${id}:${extra}`;
 return cached(key,300000,withSnap(key,async()=>{
  const j=await cineJSON(`/catalog/series/${id}${extra?"/"+extra:""}.json`);
  return(j?.metas||[]).map(serCard).filter(Boolean);
 }));
}
const seriesMeta=id=>cached("sm:"+id,600000,async()=>{
 const j=await cineJSON(`/meta/series/${encodeURIComponent(id)}.json`);
 if(!j?.meta)throw new Error("This series is unavailable");
 return j.meta;
});

async function seriesTab(q){
 const token=currentToken(),genre=q.get("g")||"",initialSearch=(q.get("s")||"").trim();
 app.innerHTML=`<section class="ap-page"><div class="ap-head"><div><p class="ap-kicker">XINEMA · SERIES</p><h1 class="ph-title">Find your next series</h1><p class="mu">Browse or search TV series, pick a season and episode, and stream.</p></div><span class="ap-live"><i></i> LIVE CATALOG</span></div>
 <form id="srSearch" class="ap-search"><span aria-hidden="true">${ic("search")}</span><input id="srQuery" type="search" placeholder="Search all series…" value="${esc(initialSearch)}" autocomplete="off"><button class="btn" type="submit">Search</button></form>
 <div class="ap-toolbar"><label class="mu" for="srGenre">Genre</label><select id="srGenre" class="chap-select"><option value="">All genres</option>${SERIES_GENRES.map(g=>`<option value="${esc(g)}" ${g.toLowerCase()===genre.toLowerCase()?"selected":""}>${esc(g)}</option>`).join("")}</select><span class="ap-count" id="srCount"></span></div>
 <div class="grid" id="cg"></div><p class="empty" id="cs2">Loading series…</p><button class="btn g more" id="cm" hidden>Load more</button>
 <p class="ap-footnote">Playback uses CinemaOS only. Availability depends on the title and provider.</p></section>`;
 const grid=$("#cg"),st=$("#cs2"),btn=$("#cm"),sel=$("#srGenre"),input=$("#srQuery"),count=$("#srCount");
 let all=[],busy=false,more=true,term=initialSearch,seq=0,timer=0;
 const draw=()=>{grid.innerHTML=all.map(cardHTML).join("");st.hidden=all.length>0;if(!all.length)st.textContent="No series found.";count.textContent=all.length?`${all.length} shown`:"";btn.hidden=busy||!more||!all.length};
 async function load(reset=false){
  if(busy||stale(token))return;busy=true;const my=++seq;btn.hidden=true;
  if(reset){all=[];more=true;grid.innerHTML=""}
  st.hidden=false;st.innerHTML='<span class="inline-loader"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Loading series…</span>';
  try{
   const items=await seriesCatalog("popular",{genre:term?"":genre,search:term,skip:all.length});
   if(stale(token)||my!==seq)return;
   const seen=new Set(all.map(x=>x.id)),fresh=items.filter(x=>!seen.has(x.id));
   all=all.concat(fresh);more=fresh.length>0&&!term;busy=false;draw();
  }catch(e){if(stale(token))return;busy=false;st.hidden=false;st.textContent=friendlyError(e);btn.hidden=false;btn.textContent="Retry";return}
  btn.textContent="Load more";
 }
 sel.onchange=()=>{location.hash=`#/series${sel.value?"?g="+encodeURIComponent(sel.value):""}`};
 const run=()=>{term=input.value.trim();if(term.length===1)return;load(true)};
 $("#srSearch").onsubmit=e=>{e.preventDefault();clearTimeout(timer);run()};
 input.addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(run,400)});
 btn.onclick=()=>load();
 await load();
}

async function seriesView(rawId){
 const token=currentToken();loading();
 const meta=await seriesMeta(rawId);if(stale(token))return;
 const id=meta.id||rawId,title=meta.name||"Untitled",cover=MP_POSTER(id),banner=MP_BACK(id),tmdb=meta.moviedb_id||"",imdb=IMDB_ID.test(id)?id:"";
 // seasons -> sorted episode lists (season 0 = specials, kept last)
 const bySeason={};
 for(const v of meta.videos||[]){const s=Number(v.season),e=Number(v.episode??v.number);if(!(s>=0)||!(e>=1))continue;(bySeason[s]=bySeason[s]||new Map()).set(e,{e,t:v.title||v.name||"",d:v.released||v.firstAired||"",soon:Date.parse(v.released||v.firstAired||"")>Date.now()})}
 let seasonNums=Object.keys(bySeason).map(Number).filter(s=>s>=1).sort((a,b)=>a-b);
 if(!seasonNums.length&&bySeason[0])seasonNums=[0];
 if(!seasonNums.length){seasonNums=[1];bySeason[1]=new Map([[1,{e:1,t:"",d:""}]])}
 const eps=s=>[...(bySeason[s]||new Map()).values()].sort((a,b)=>a.e-b.e);
 const KEY="nyra:sr:"+id,SEEN="nyra:srseen:"+id;
 let saved={};try{saved=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
 let seen=new Set();try{seen=new Set(JSON.parse(localStorage.getItem(SEEN))||[])}catch{}
 const dated=(meta.videos||[]).map(v=>Date.parse(v.released||v.firstAired||"")).filter(x=>!isNaN(x)),upcoming=dated.length?Math.min(...dated)>Date.now():isFuture(meta.released,meta.year||meta.releaseInfo);
 const abs=false; // per-season numbering
 const flat=flatEps(seasonNums,eps),S={s:seasonNums.includes(saved.s)?saved.s:seasonNums[0],e:saved.e||1,srv:Math.min(saved.srv||0,SERIES_SERVERS.length-1),r:0,v:abs?"all":(seasonNums.includes(saved.s)?saved.s:seasonNums[0])},F={flat,seasonNums,S,seen,abs};
 const nOf=()=>abs?(flat.find(x=>x.s===S.s&&x.e===S.e)?.n||S.e):S.e;
 const isSaved=store.has("series",id);
 const info=[meta.year||meta.releaseInfo,(meta.genres||[]).slice(0,3).join(" / "),meta.runtime,meta.imdbRating&&"IMDb "+meta.imdbRating].filter(Boolean).join(" · ");
 app.innerHTML=`<div class="bn" style="--im:url('${esc(banner)}')"></div><div class="ap-detail"><a class="back" href="#/series">${ic("arrow")} Back to series</a>
 <div class="ap-detail-head compact">${safeImg(cover,"","ap-poster")}<div><p class="ap-kicker">SERIES</p><h1 class="dt">${esc(title)}</h1><p class="mu">${esc(info)}</p><button class="btn g" id="sv" type="button">${isSaved?ic("check")+" Saved":"Save"}</button><div class="xl-download-area"><button class="btn g" id="xlSeriesDlBtn" type="button">↓ Download</button><div class="xl-download-results" id="xlSeriesDlResults" hidden aria-live="polite"></div></div></div></div>
 <div class="ap-watch-head"><div><h2>Watch</h2><div class="ep-now" id="sLbl"></div></div><div class="ap-player-actions"><button class="btn g" id="sReload" type="button">${ic("refresh")} Reload</button><button class="btn" id="sFs" type="button">${ic("full")} Fullscreen</button></div></div>
 <div class="xl-download-area"><button class="btn g" id="xlEpDlBtn" type="button">↓ Download episode</button><div class="xl-download-results" id="xlEpDlResults" hidden aria-live="polite"></div></div>
 <div class="ap-player-wrap" id="sWrap"></div>
 <div class="ep-nav"><button class="btn g" id="sPrev" type="button">${ic("left")} Prev</button><span class="ep-src"><i></i><span id="sSrv"></span></span><button class="btn" id="sNext" type="button">Next ${ic("right")}</button></div>
 <section class="ep-panel"><div class="ep-head"><b>Episodes</b><span class="mu" id="sCount"></span></div><div class="ep-seasons" id="sSeasons"></div><div class="ep-ranges" id="sRanges"></div><div class="ep-grid" id="sGrid"></div></section>
 ${meta.description?`<section class="ap-about"><h2>About</h2><p style="max-width:70ch;white-space:pre-line">${esc(meta.description)}</p></section>`:""}
 <p class="mu ap-footnote">Playback uses CinemaOS only; availability depends on the title.</p></div>`;
 window.XLDownloads?.mount($("#xlSeriesDlBtn"),$("#xlSeriesDlResults"),{title:title,year:meta.year||meta.releaseInfo,category:"series"});
 const wrap=$("#sWrap");let ft=0;
 warmHosts(SERIES_SERVERS.map(s=>s.url(tmdb,imdb,1,1)).filter(Boolean));
 const srvList=()=>SERIES_SERVERS.map((s,i)=>({i,label:s.label,url:s.url(tmdb,imdb,S.s,S.e)})).filter(x=>x.url);
 const drawSrv=()=>{$("#sSrv").textContent=SERIES_SERVERS[S.srv].label};
 const cur=()=>eps(S.s).find(x=>x.e===S.e);
 const render=()=>{
  const list=eps(S.s);if(!list.some(x=>x.e===S.e))S.e=list[0]?.e||1;
  if(!abs)S.v=S.s;
  epFocus(F);
  seen.add(S.s+"-"+S.e);
  try{localStorage.setItem(KEY,JSON.stringify({s:S.s,e:S.e,srv:S.srv}));localStorage.setItem(SEEN,JSON.stringify([...seen].slice(-3000)))}catch{}window.XLRes?.watching({cat:"series",id,title,cover,s:S.s,e:S.e});
  store.touch({cat:"series",id,title,cover});
  const c=cur();$("#sLbl").textContent=`${abs?"Episode "+nOf()+" · ":""}${S.s===0?"Special":"Season "+S.s} · ${abs?"Ep ":"Episode "}${S.e}${c?.t?" · "+c.t:""}`;
  window.XLDownloads?.mount($("#xlEpDlBtn"),$("#xlEpDlResults"),{title:title,queryTitle:title+" S"+String(S.s).padStart(2,"0")+"E"+String(S.e).padStart(2,"0")+(c?.t?" "+c.t:""),year:meta.year||meta.releaseInfo,category:"series episode"});
  const fi=flat.findIndex(x=>x.s===S.s&&x.e===S.e),can=d=>{let i=fi+d;while(flat[i]?.soon)i+=d;return !!flat[i]};
  $("#sPrev").disabled=!can(-1);$("#sNext").disabled=!can(1);
  epDraw("s",F);drawSrv();
  let us=S.s,ue=S.e;
  if(String(tmdb)===OP_TMDB&&S.s>0){const n=flat.filter(x=>x.s>0).findIndex(x=>x.s===S.s&&x.e===S.e)+1;if(n>0){us=opSeason(n);ue=n}}
  const url=SERIES_SERVERS[S.srv].url(tmdb,imdb,us,ue);
  clearTimeout(ft);
  if(!url){wrap.innerHTML='<div class="empty">No stream is available for this title.</div>';return}
  wrap.innerHTML=`<iframe class="ap-player" id="sFrame" title="${esc(title)} S${S.s}E${S.e}" src="${esc(url)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="ap-player-loading" id="sLoad"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span><span>Loading episode ${nOf()}…</span><small>If it stays blank, tap Reload.</small></div>`;
  let ok=false;$("#sFrame").addEventListener("load",()=>{ok=true;clearTimeout(ft);$("#sLoad")?.classList.add("is-loaded")},{once:true});
  const my=S.srv,sk=S.s,ek=S.e;
  ft=setTimeout(()=>{if(ok||my!==S.srv||sk!==S.s||ek!==S.e)return;const nx=srvList().find(x=>x.i>S.srv);if(nx){S.srv=nx.i;render()}},14000);
 };
 epWire("s",F,render,wrap);
 $("#sPrev").onclick=()=>{if(epStep(F,-1))render()};$("#sNext").onclick=()=>{if(epStep(F,1))render()};$("#sReload").onclick=render;
 $("#sFs").onclick=()=>{const f=$("#sFrame");(f?.requestFullscreen||f?.webkitRequestFullscreen)?.call(f)};
 $("#sv").onclick=e=>{const on=store.toggle({cat:"series",id,title,cover});e.currentTarget.innerHTML=on?ic("check")+" Saved":"Save"};
 if(upcoming){const ds=x0(meta.released||"");$(".ap-watch-head").remove();wrap.outerHTML=soonBlock(ds,"series");document.querySelectorAll(".ep-nav,.srv-panel,.ep-panel,.ap-footnote").forEach(x=>x.remove());return}
 const firstVisit=saved.srv==null;
 if(firstVisit){const pi=SERIES_SERVERS.findIndex(x=>x.label===bestGet());if(pi>=0)S.srv=pi}
 render(); // the stream starts right away on the saved episode (or S1E1)

}

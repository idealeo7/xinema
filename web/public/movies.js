"use strict";
/* ============================================================
   Movies
   - Catalog / details / trailers : Cinemeta (public, no API key)
   - Free full-length films       : Internet Archive (public domain & freely licensed)
   - StreamLab                    : tests every server + file, loads the best, fails over automatically
   Uses helpers from app.js at call time (cached, getJSON, esc, store, ...).
   ============================================================ */
const CINE="https://v3-cinemeta.strem.io",IA="https://archive.org";
const MP_POSTER=id=>`https://images.metahub.space/poster/medium/${id}/img`;
const MP_BACK=id=>`https://images.metahub.space/background/medium/${id}/img`;
const IMDB_ID=/^tt\d{5,12}$/;
const isFreeId=id=>String(id).startsWith("ia:");

/* ---------- AnyPlay public catalog + embedded player ----------
   Public endpoints; no API key. AnyPlay supplies third-party embed URLs. */
const AP_API="https://api.anyplay.stream/v1",AP_SITE="https://anyplay.stream";
const AP_ITEMS=new Map();
const apJSON=path=>getJSON(AP_API+path,{timeout:10000,retries:2,backoff:250,headers:{Accept:"application/json"}});
const apCard=m=>{
 const id=String(m?.id??""); if(!id)return null;
 const c={id:"ap-"+id,cat:"movie",title:m.title||"Untitled",cover:m.poster_path||"",banner:m.backdrop_path||"",year:parseInt(m.release_date||m.year)||"",score:Number(m.vote_average||m.rating||0)*10,format:"Movie",soon:isFuture(m.release_date,m.year),embed:(m.embed_urls||[]).find(u=>typeof u==="string"&&/^https:\/\/([\w-]+\.)*anyplay\.stream\//i.test(u))||"",raw:m};
 AP_ITEMS.set(c.id,c);return c;
};
const apGenres=()=>cached("ap:genres",3600000,async()=>{const j=await apJSON("/genres");return Array.isArray(j?.genres)?j.genres:[]});
const apServers=()=>cached("ap:servers",300000,async()=>{const j=await apJSON("/servers");return Array.isArray(j)?j:[]});
async function apMovies({page=1,genre=""}={}){
 const path="/movies?pageNo="+encodeURIComponent(page)+(genre?"&genre="+encodeURIComponent(genre.toLowerCase()):"");
 const j=await cached("ap:m:"+page+":"+genre,180000,()=>apJSON(path));
 return {items:(j?.results||[]).map(apCard).filter(Boolean),page:Number(j?.page||page),total:Number(j?.total||0)};
}
async function apMovieById(id){
 const known=AP_ITEMS.get("ap-"+id);if(known)return known;
 // Rebuild a direct embed URL from the public server list when opening a deep link.
 let servers=[];try{servers=await apServers()}catch{}
 const server=servers.find(s=>s?.id)?.id||"";
 return {id:"ap-"+id,cat:"movie",title:"Movie",cover:"",banner:"",year:"",score:0,format:"Movie",embed:server?`${AP_SITE}/embed/movie/${encodeURIComponent(server)}/${encodeURIComponent(id)}`:"",raw:{id}};
}

/* ---------- Cinemeta ---------- */
const cineCard=m=>m&&IMDB_ID.test(m.id||"")?{id:m.id,cat:"movie",title:m.name||"Untitled",cover:MP_POSTER(m.id),year:parseInt(m.releaseInfo||m.year)||"",score:m.imdbRating?Math.round(parseFloat(m.imdbRating)*10):0,format:(m.genres||[])[0]||"Movie",soon:isFuture(m.released,m.releaseInfo||m.year)}:null;
const cineJSON=(path,opts={})=>getJSON(CINE+path,{timeout:9000,retries:2,backoff:300,headers:{Accept:"application/json"},...opts});
const CINE_CAT={popular:"top",new:"year",top:"imdbRating"};
function cineCatalog(kind,{genre="",skip=0,search=""}={}){
 const id=CINE_CAT[kind]||kind;
 const extra=[search&&`search=${encodeURIComponent(search)}`,genre&&`genre=${encodeURIComponent(genre)}`,skip&&`skip=${skip}`].filter(Boolean).join("&");
 const key=`c:${id}:${extra}`;
 return cached(key,300000,withSnap(key,async()=>{
  const j=await cineJSON(`/catalog/movie/${id}${extra?"/"+extra:""}.json`);
  return(j?.metas||[]).map(cineCard).filter(Boolean);
 }));
}
const cineMeta=id=>cached("cm:"+id,600000,async()=>{
 const j=await cineJSON(`/meta/movie/${encodeURIComponent(id)}.json`);
 if(!j?.meta)throw new Error("This movie is unavailable");
 return j.meta;
});
const titleIds=(title,year)=>cached("tid:"+title+":"+(year||""),86400000,async()=>{
 const hits=await cineCatalog("popular",{search:title}).catch(()=>[]);
 const hit=hits.find(h=>year&&String(h.year||"").includes(String(year)))||hits[0];
 if(!hit?.id)return{imdb:"",tmdb:null};
 const meta=await cineMeta(hit.id).catch(()=>null);
 return{imdb:hit.id,tmdb:meta?.moviedb_id||null};
});
const ytOf=m=>{
 const c=[m?.trailerStreams?.[0]?.ytId,m?.trailers?.find(t=>t.type==="Trailer")?.source,m?.trailers?.[0]?.source].find(x=>x&&/^[\w-]{6,15}$/.test(x));
 return c||null;
};
const cineInfo=m=>({id:m.id,title:m.name||"Untitled",year:m.year||m.releaseInfo||"",desc:m.description||"",cover:MP_POSTER(m.id),banner:MP_BACK(m.id),genres:(m.genres||[]).slice(0,6),runtime:m.runtime||"",rating:m.imdbRating||"",cast:(m.cast||[]).slice(0,10),director:(m.director||[]).slice(0,3),trailer:ytOf(m),free:false,released:m.released||"",soon:isFuture(m.released,m.year||m.releaseInfo)});

/* ---------- Internet Archive ---------- */
const iaTitle=t=>String(Array.isArray(t)?t[0]:t||"");
const iaCard=d=>d?.identifier?{id:"ia:"+d.identifier,cat:"movie",title:iaTitle(d.title)||d.identifier,cover:`${IA}/services/img/${encodeURIComponent(d.identifier)}`,year:parseInt(d.year)||"",score:0,format:"Free"}:null;
function iaSearch({q="",page=1,rows=30,sort="downloads desc"}={}){
 const key=`ia:${q}:${page}:${rows}:${sort}`;
 return cached(key,300000,withSnap(key,async()=>{
  const words=q.replace(/[^\p{L}\p{N} ]/gu," ").trim().split(/\s+/).filter(Boolean);
  const query=`mediatype:(movies) AND collection:(feature_films) AND -access-restricted-item:true${words.length?` AND title:(${words.join(" AND ")})`:""}`;
  const u=new URL(IA+"/advancedsearch.php");
  u.searchParams.set("q",query);
  ["identifier","title","year","downloads"].forEach(f=>u.searchParams.append("fl[]",f));
  u.searchParams.append("sort[]",sort);u.searchParams.set("rows",rows);u.searchParams.set("page",page);u.searchParams.set("output","json");
  const j=await getJSON(u.toString(),{timeout:10000,retries:2,backoff:300});
  return(j?.response?.docs||[]).map(iaCard).filter(Boolean);
 }));
}
const iaMeta=id=>cached("iam:"+id,600000,async()=>{
 const j=await getJSON(`${IA}/metadata/${encodeURIComponent(id)}`,{timeout:10000,retries:2,backoff:300});
 if(!j||!Array.isArray(j.files)||!j.files.length)throw new Error("This film isn't available right now");
 return j;
});
function iaInfo(j,id){
 const md=j.metadata||{},one=a=>Array.isArray(a)?a[0]:a;
 const subj=[].concat(md.subject||[]).flatMap(s=>String(s).split(/[;,]/)).map(s=>s.trim()).filter(Boolean).slice(0,6);
 return{id:"ia:"+id,iaId:id,title:String(one(md.title)||id),year:parseInt(one(md.year)||String(one(md.date)||"").slice(0,4))||"",desc:plain([].concat(md.description||[]).join("\n")),cover:`${IA}/services/img/${encodeURIComponent(id)}`,banner:"",genres:subj,runtime:one(md.runtime)||"",rating:"",cast:[],director:[].concat(md.creator||[]).map(String).slice(0,3),trailer:null,free:true};
}
async function iaFindFree(title,year){
 const norm=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/\(\d{4}\)/g,"").replace(/[^\p{L}\p{N}]+/gu,"");
 const list=await iaSearch({q:title,rows:10});
 const want=norm(title),y=parseInt(year)||0;
 return list.find(x=>norm(x.title)===want&&(!y||!x.year||Math.abs(x.year-y)<=1))||null;
}

/* ============================================================
   StreamLab
   ============================================================ */
const parseLen=v=>{if(v==null)return 0;const s=String(v);return s.includes(":")?s.split(":").reduce((a,x)=>a*60+(parseFloat(x)||0),0):(parseFloat(s)||0)};
const VFMT=[
 {re:/^(h\.?264 hd|hires mpeg4)$/i,rank:4,label:"HD MP4"},
 {re:/^(h\.?264|mpeg4)$/i,rank:3,label:"MP4"},
 {re:/^webm$/i,rank:2,label:"WebM"},
 {re:/^512kb mpeg4$/i,rank:1,label:"Data-saver MP4"},
 {re:/^ogg video$/i,rank:1,label:"Ogg"}
];
const VMIME={mp4:"video/mp4",m4v:"video/mp4",webm:"video/webm",ogv:"video/ogg"};
const fmtSize=b=>b>=1e9?(b/1e9).toFixed(1)+" GB":b>=1e6?Math.round(b/1e6)+" MB":"";

/* every (quality file) x (server) the browser can actually play */
function iaCandidates(j,id){
 const tester=document.createElement("video");
 const files=(j.files||[]).map(f=>{
  const ext=(String(f.name).split(".").pop()||"").toLowerCase(),mime=VMIME[ext],fm=VFMT.find(x=>x.re.test(String(f.format||"").trim()));
  if(!mime||!fm||!tester.canPlayType(mime))return null;
  return{name:f.name,fmt:fm,size:Number(f.size)||0,len:parseLen(f.length)};
 }).filter(Boolean);
 if(!files.length)return[];
 const maxLen=Math.max(...files.map(f=>f.len));
 let keep=files.filter(f=>!maxLen||!f.len||f.len>=maxLen*.7);
 const clean=keep.filter(f=>!/trailer|sample|preview|promo|teaser/i.test(f.name));if(clean.length)keep=clean;
 const byLabel=new Map();
 for(const f of keep){const o=byLabel.get(f.fmt.label);if(!o||f.size>o.size)byLabel.set(f.fmt.label,f)}
 const picked=[...byLabel.values()].sort((a,b)=>b.fmt.rank-a.fmt.rank||b.size-a.size);
 const top=picked.slice(0,2),saver=picked.length>2?picked[picked.length-1]:null;
 const servers=[...new Set([...(j.workable_servers||[]),j.d1,j.d2].filter(Boolean))].slice(0,4),dir=j.dir||"";
 const enc=n=>String(n).split("/").map(encodeURIComponent).join("/");
 const hosts=[{key:"cdn",label:"Server 1 (auto)",url:n=>`${IA}/download/${encodeURIComponent(id)}/${enc(n)}`},
  ...servers.map((h,i)=>({key:h,label:`Server ${i+2}`,url:n=>`https://${h}${dir}/${enc(n)}`}))];
 const out=[];
 const mk=(f,h)=>out.push({k:out.length,url:h.url(f.name),host:h.label,fileLabel:f.fmt.label,rank:f.fmt.rank,size:f.size,len:f.len,status:"wait",ttfb:0,mbps:null,err:""});
 for(const f of top)for(const h of hosts)mk(f,h);
 if(saver){mk(saver,hosts[0]);if(hosts[1])mk(saver,hosts[1])}
 return out;
}

/* fetch probe: time-to-first-byte + throughput over the first 256 KB */
async function probe(url,signal,{timeout=6000,bytes=262143}={}){
 const ctl=new AbortController(),t0=performance.now();
 const kill=setTimeout(()=>ctl.abort(),timeout),link=()=>ctl.abort();
 signal?.addEventListener("abort",link,{once:true});
 try{
  const r=await fetch(url,{headers:{Range:`bytes=0-${bytes}`},signal:ctl.signal,cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"});
  const ttfb=performance.now()-t0;
  if(r.status!==200&&r.status!==206)return{ok:false,status:r.status,err:`HTTP ${r.status}`};
  if(!r.body?.getReader)return{ok:false,err:"No stream support"};
  const rd=r.body.getReader();let got=0;
  while(got<=bytes){const{done,value}=await rd.read();if(done)break;got+=value.length}
  rd.cancel().catch(()=>{});
  const dt=Math.max(performance.now()-t0-ttfb,1);
  return{ok:true,ttfb,mbps:got*8/1e6/(dt/1000)};
 }catch(e){
  return{ok:false,net:true,err:ctl.signal.aborted&&!signal?.aborted?"Timed out":"Unreachable"};
 }finally{clearTimeout(kill);signal?.removeEventListener("abort",link)}
}
/* fallback when a host answers the video element but not fetch() (CORS) */
function videoProbe(url,timeout=7000){
 return new Promise(res=>{
  const v=document.createElement("video"),t0=performance.now();let done=false;
  const fin=r=>{if(done)return;done=true;clearTimeout(tm);v.removeAttribute("src");try{v.load()}catch{}res(r)};
  const tm=setTimeout(()=>fin({ok:false,err:"Timed out"}),timeout);
  v.preload="metadata";v.muted=true;
  v.onloadedmetadata=()=>fin({ok:true,ttfb:performance.now()-t0,mbps:null});
  v.onerror=()=>fin({ok:false,err:"Can't play"});
  v.src=url;
 });
}
/* higher = better: files the connection can sustain win by quality, otherwise by headroom */
function streamScore(c){
 const need=(c.len&&c.size?c.size*8/c.len/1e6:2.5)*1.5,mbps=c.mbps??need*1.2,ratio=mbps/need;
 return(ratio>=1?1000+c.rank*100+Math.min(ratio,10):ratio*10)-c.ttfb/2000;
}

let lab=null;
const stopLab=()=>{try{lab?.destroy()}catch{}lab=null};

function mountStreamLab(box,info,j){
 stopLab();
 const cands=iaCandidates(j,info.iaId);
 const ia=`${IA}/details/${encodeURIComponent(info.iaId)}`;
 if(!cands.length){
  box.innerHTML=`<p class="empty">This film has no video format your browser can play.<br><a class="btn g" data-ext="1" target="_blank" rel="noopener noreferrer nofollow" href="${esc(ia)}">Open on Internet Archive</a></p>`;
  return lab={destroy(){}};
 }
 const S={cur:null,dead:false,skip:new Set(),lastT:0,played:false,t0:0,timer:0,stallT:0,startT:0,abort:new AbortController(),testing:false};
 box.innerHTML=`<div class="player"><video id="mv" controls playsinline preload="metadata" poster="${esc(info.cover)}"></video><div class="player-ov" id="pov"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span><b id="povT">Testing servers…</b></div></div>
 <div class="srv-panel" hidden><div class="srv-head"><div><b>Streaming servers</b><small id="srvSum">Testing ${cands.length} sources…</small></div><button class="btn g" id="retest">Re-test</button></div><div class="srv-list" id="srvList"></div></div>
 <a class="btn g dl-film" id="dlFilm" hidden target="_blank" rel="noopener noreferrer nofollow">Download film</a>`;
 const video=box.querySelector("#mv"),pov=box.querySelector("#pov"),povT=box.querySelector("#povT"),sum=box.querySelector("#srvSum"),list=box.querySelector("#srvList");
 const bestOf=()=>cands.filter(c=>c.status==="ok"&&!S.skip.has(c.k)).sort((a,b)=>streamScore(b)-streamScore(a))[0];
 const chip=c=>c.status==="wait"?'<span class="chip">Queued</span>':c.status==="test"?'<span class="chip t">Testing…</span>':c.status==="ok"?`<span class="chip ok">${c.mbps!=null?c.mbps.toFixed(1)+" Mbps · ":""}${Math.round(c.ttfb)} ms</span>`:`<span class="chip bad">${esc(c.err||"Failed")}</span>`;
 function render(){
  const b=bestOf();
  /* Download: only for free films hosted on the Internet Archive (public domain or freely licensed). Links to the file itself. */
  const dl=box.querySelector("#dlFilm");if(dl){if(b?.url && window.XLDownloads?.isOpenLicense(j?.metadata?.licenseurl)){dl.href=b.url;dl.hidden=false}else dl.hidden=true}
  list.innerHTML=cands.map(c=>`<div class="srv ${c.status} ${S.cur===c?"cur":""}"><div class="si"><b>${esc(c.host)}</b><small>${[esc(c.fileLabel),c.size&&fmtSize(c.size),b===c&&c.status==="ok"&&"<em>Best</em>"].filter(Boolean).join(" · ")}</small></div>${chip(c)}<button class="btn g use" data-k="${c.k}" ${c.status!=="ok"?"disabled":""}>${S.cur===c?"Playing":"Use"}</button></div>`).join("");
 }
 function start(c,{resume=false,t=0}={}){
  clearTimeout(S.startT);S.cur=c;
  video.src=c.url;
  video.addEventListener("loadedmetadata",()=>{clearTimeout(S.startT);if(t>0){try{video.currentTime=t}catch{}}},{once:true});
  try{video.load()}catch{}
  if(resume)video.play().catch(()=>{});
  S.startT=setTimeout(()=>{if(S.cur===c&&video.readyState<1)fail(c,"No response")},6500);
  pov.hidden=true;sum.textContent=`Playing from ${c.host} · ${c.fileLabel}`;render();
 }
 function fail(c,why){
  c.status="bad";c.err=why;S.skip.add(c.k);
  const t=S.lastT||video.currentTime||0,was=!video.paused||S.played,n=bestOf();render();
  if(n){sum.textContent=`${c.host} ${why.toLowerCase()} - switched to ${n.host}`;start(n,{resume:was,t})}
  else{S.cur=null;povT.textContent="No working server right now";pov.hidden=false;pov.classList.add("err");pov.querySelector(".spin").hidden=true}
 }
 function maybeStart(){
  if(S.cur||S.dead)return;const b=bestOf();if(!b)return;
  const all=cands.every(c=>c.status==="ok"||c.status==="bad"),el=performance.now()-S.t0;
  if(all||el>=2800)start(b,{t:window.XLRes?.resumeT?.()||0});
  else if(!S.timer)S.timer=setTimeout(()=>{S.timer=0;maybeStart()},2800-el);
 }
 async function test(c){
  c.status="test";render();
  let r=await probe(c.url,S.abort.signal);
  if(S.dead)return;
  if(!r.ok&&r.net&&r.err==="Unreachable")r=await videoProbe(c.url);
  if(S.dead)return;
  Object.assign(c,r.ok?{status:"ok",ttfb:r.ttfb,mbps:r.mbps,err:""}:{status:"bad",err:r.err||"Failed"});
  render();maybeStart();
 }
 async function runTests(){
  S.testing=true;S.t0=performance.now();S.skip.clear();
  cands.forEach(c=>{c.status="wait";c.err=""});render();
  sum.textContent=`Testing ${cands.length} sources…`;
  const queue=[...cands];let active=0;
  await new Promise(done=>{
   const pump=()=>{
    if(S.dead)return done();
    while(active<6&&queue.length){const c=queue.shift();active++;test(c).finally(()=>{active--;pump()})}
    if(!active&&!queue.length)done();
   };
   pump();
  });
  S.testing=false;if(S.dead)return;
  const ok=cands.filter(c=>c.status==="ok").length;
  if(!S.cur){
   if(!ok){povT.textContent="No working server found";pov.hidden=false;pov.classList.add("err");pov.querySelector(".spin").hidden=true;sum.textContent="Every source failed - check your connection, then Re-test"}
   else maybeStart();
  }else sum.textContent=`Playing from ${S.cur.host} · ${S.cur.fileLabel} · ${ok}/${cands.length} sources online`;
 }
 video.addEventListener("error",()=>{if(S.cur&&!S.dead)fail(S.cur,"Playback error")});
 video.addEventListener("waiting",()=>{clearTimeout(S.stallT);S.stallT=setTimeout(()=>{if(S.cur&&!S.dead&&!video.paused&&video.readyState<3)fail(S.cur,"Stalled")},12000)});
 ["playing","canplay","pause","seeked","ended"].forEach(ev=>video.addEventListener(ev,()=>clearTimeout(S.stallT)));
 video.addEventListener("play",()=>{S.played=true});
 video.addEventListener("timeupdate",()=>{S.lastT=video.currentTime;window.XLRes?.progress(video.currentTime)});
 video.addEventListener("ended",()=>window.XLRes?.ended());
 box.addEventListener("click",e=>{
  const u=e.target.closest(".use");
  if(u&&!u.disabled){const c=cands[Number(u.dataset.k)];if(c&&c.status==="ok"&&S.cur!==c){S.skip.delete(c.k);start(c,{resume:!video.paused||S.played,t:video.currentTime||S.lastT})}return}
  if(e.target.closest("#retest")&&!S.testing){pov.hidden=!!S.cur;if(!S.cur){pov.classList.remove("err");povT.textContent="Testing servers…";pov.querySelector(".spin").hidden=false}runTests()}
 });
 render();runTests();
 return lab={destroy(){S.dead=true;S.abort.abort();clearTimeout(S.timer);clearTimeout(S.stallT);clearTimeout(S.startT);try{video.pause();video.removeAttribute("src");video.load()}catch{}box.innerHTML=""},state:S,cands};
}

/* ============================================================
   Views
   ============================================================ */
const ytThumb=id=>`https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
const trailerHTML=(id,title)=>`<div class="player trailer" data-yt="${esc(id)}" data-title="${esc(title)}"><img src="${esc(ytThumb(id))}" alt="" referrerpolicy="no-referrer"><button class="play-big" aria-label="Play trailer">${ic("play")}</button><span class="tnote">Trailer · loads from YouTube only after you press play</span></div>`;
function mountTrailer(el){
 const f=document.createElement("iframe");
 f.setAttribute("allow","autoplay; fullscreen; picture-in-picture");
 f.setAttribute("allowfullscreen","");
 f.setAttribute("referrerpolicy","strict-origin-when-cross-origin");
 f.title=(el.dataset.title||"")+" trailer";
 f.src=`https://www.youtube-nocookie.com/embed/${encodeURIComponent(el.dataset.yt)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
 el.innerHTML="";el.appendChild(f);
}

const MFILTERS=[["free","Watch free"],["popular","Popular"],["new","New"],["top","Top rated"]];
const GENRES=["Action","Adventure","Animation","Comedy","Crime","Documentary","Drama","Family","Fantasy","Horror","Mystery","Romance","Sci-Fi","Thriller","War","Western"];
async function moviesTab(q){
 const token=currentToken(),genre=q.get("g")||"",initialSearch=(q.get("s")||"").trim();
 app.innerHTML=`<section class="ap-page"><div class="ap-head"><div><p class="ap-kicker">XINEMA · MOVIES</p><h1 class="ph-title">Find your next movie</h1><p class="mu">Browse or search every movie and stream it from fast sources.</p></div><span class="ap-live"><i></i> LIVE CATALOG</span></div>
 <form id="apSearch" class="ap-search"><span aria-hidden="true">${ic("search")}</span><input id="apQuery" type="search" placeholder="Search all movies…" value="${esc(initialSearch)}" autocomplete="off"><button class="btn" type="submit">Search</button></form>
 <div class="ap-toolbar"><label class="mu" for="apGenre">Genre</label><select id="apGenre" class="chap-select"><option value="">All genres</option></select><span class="ap-count" id="apCount">Loading catalog…</span></div>
 <div class="grid" id="cg"></div><p class="empty" id="cs2">Loading movies…</p><button class="btn g more" id="cm" hidden>Load more</button>
 <p class="ap-footnote">Streams are provided by third-party embed services. Availability can vary by title and region.</p></section>`;
 const grid=$("#cg"),st=$("#cs2"),btn=$("#cm"),genreSel=$("#apGenre"),queryInput=$("#apQuery"),count=$("#apCount");
 let page=1,total=0,loadingNow=false,all=[],searchRes=[],searchSeq=0,searchTimer=0,activeGenre=genre,searchText=initialSearch;
 function draw(){
  const needle=searchText.toLocaleLowerCase();
  const shown=needle.length>=2?searchRes:all;
  grid.innerHTML=shown.map(cardHTML).join("");
  st.hidden=shown.length>0;st.textContent=all.length?(needle?"No movies match that search.":"No movies found."):"No movies found yet.";
  count.textContent=needle.length>=2?`${shown.length} results`:all.length?`${shown.length} shown · ${total||all.length} in catalog`:"";
  btn.hidden=needle.length>=2||loadingNow||page*15>=total||all.length===0;btn.textContent="Load more";
 }
 async function load(reset=false){
  if(loadingNow||stale(token))return;loadingNow=true;btn.hidden=true;st.hidden=false;
  st.innerHTML='<span class="inline-loader"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Loading movies…</span>';
  if(reset){page=1;total=0;all=[];grid.innerHTML=""}
  try{
   const data=await apMovies({page,genre:activeGenre});if(stale(token))return;
   total=data.total;const seen=new Set(all.map(x=>x.id));data.items.forEach(x=>{if(!seen.has(x.id)){seen.add(x.id);all.push(x)}});page++;
   loadingNow=false;draw();
  }catch(e){if(stale(token))return;loadingNow=false;st.hidden=false;st.textContent=friendlyError(e);btn.hidden=false;btn.textContent="Retry";console.error("AnyPlay catalog:",e)}
 }
 try{
  const gs=await apGenres();if(!stale(token)){genreSel.innerHTML='<option value="">All genres</option>'+gs.map(g=>`<option value="${esc(g.name)}" ${g.name.toLowerCase()===activeGenre.toLowerCase()?"selected":""}>${esc(g.name)}</option>`).join("")}
 }catch(e){console.warn("AnyPlay genres unavailable",e)}
 genreSel.onchange=()=>{activeGenre=genreSel.value;location.hash=`#/movies${activeGenre?"?g="+encodeURIComponent(activeGenre):""}`};
 async function runSearch(){
  searchText=queryInput.value.trim();const seq=++searchSeq;
  if(searchText.length<2){searchRes=[];draw();return}
  st.hidden=false;st.innerHTML='<span class="inline-loader"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Searching all movies…</span>';
  const needle=searchText.toLocaleLowerCase();
  const [cine,loc]=await Promise.all([cineCatalog("popular",{search:searchText}).catch(()=>[]),Promise.resolve(all.filter(x=>x.title.toLocaleLowerCase().includes(needle)))]);
  if(seq!==searchSeq||stale(token))return;
  const seen=new Set(),out=[];
  [...loc,...cine].forEach(x=>{const k=String(x.title).toLowerCase()+"|"+(x.year||"");if(x&&!seen.has(k)){seen.add(k);out.push(x)}});
  searchRes=out;draw();
 }
 $("#apSearch").onsubmit=e=>{e.preventDefault();clearTimeout(searchTimer);runSearch()};
 queryInput.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(runSearch,350)});
 if(initialSearch)runSearch();
 btn.onclick=()=>{if(btn.textContent==="Retry")load();else load()};
 await load();
}

async function movieView(rawId){
 const token=currentToken();loading();stopLab();
  if(String(rawId).startsWith("ap-")){
   const id=String(rawId).slice(3),m=await apMovieById(id);if(stale(token))return;
   const title=m.title||"Movie",cover=m.cover||"",saved=store.has("movie",m.id),embed=m.embed;
   store.touch({cat:"movie",id:m.id,title,cover});window.XLRes?.watching({cat:"movie",id:m.id,title,cover});
   app.innerHTML=`<div class="ap-detail"><a class="back" href="#/movies">${ic("arrow")} Back to movies</a><div class="ap-detail-head">${cover?safeImg(cover,"","ap-poster"):""}<div><p class="ap-kicker">NOW PLAYING</p><h1 class="dt">${esc(title)}</h1><p class="mu">${esc([m.year,m.format].filter(Boolean).join(" · ")||"Movie")}</p><button class="btn g" id="sv">${saved?ic("check")+" Saved":"Save"}</button></div></div>
   <div class="ap-watch-head"><h2>Watch movie</h2>${embed?`<div class="ap-player-actions"><button class="btn g" id="apReload" type="button">${ic("refresh")} Reload player</button><button class="btn" id="apFullscreen" type="button">${ic("full")} Fullscreen</button></div>`:""}</div>
   <div class="ap-player-wrap" id="apPlayerWrap">${embed?`<iframe class="ap-player" id="apFrame" title="${esc(title)} player" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="ap-player-loading" id="apPlayerLoading"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span><span>Loading player inside Xinema…</span><small>If it stays blank, this stream provider may block embedded playback.</small></div>`:`<div class="empty">No stream server is available right now. Please try again later.</div>`}</div>
   <p class="mu ap-footnote">The player stays inside Xinema. Playback depends on the third-party provider; some providers block in-app embedding or may not have a working stream for this title.</p></div>`;
   const sv=$("#sv");if(sv)sv.onclick=e=>{const on=store.toggle({cat:"movie",id:m.id,title,cover});e.currentTarget.innerHTML=on?ic("check")+" Saved":"Save"};
   if(m.soon){$(".ap-watch-head")?.remove();$("#apPlayerWrap").outerHTML=soonBlock(x0(m.raw?.release_date),"movie");$(".ap-footnote")?.remove();return}
   const frame=$("#apFrame"),reload=$("#apReload"),full=$("#apFullscreen"),loadingEl=$("#apPlayerLoading");
   if(frame&&loadingEl){frame.addEventListener("load",()=>{loadingEl.classList.add("is-loaded")});}
   if(frame&&reload)reload.onclick=()=>{if(loadingEl)loadingEl.classList.remove("is-loaded");try{const u=new URL(frame.src);u.searchParams.set("nyra_reload",String(Date.now()));frame.src=u.toString()}catch{frame.src=embed}};
   if(frame&&full)full.onclick=async()=>{try{if(frame.requestFullscreen)await frame.requestFullscreen();else if(frame.webkitRequestFullscreen)frame.webkitRequestFullscreen()}catch{}}
   {const raw=m.raw||{};let ids={imdb:raw.imdb_id||"",tmdb:raw.tmdb_id||null};if(!ids.tmdb){const found=await titleIds(title,m.year).catch(()=>({}));if(stale(token))return;ids={imdb:ids.imdb||found.imdb||"",tmdb:ids.tmdb||found.tmdb||null}}embedSwitch($("#apPlayerWrap"),title,movieList(ids.tmdb||"",ids.imdb||""),{autoPick:true})}
   return;
  }
  const free=isFreeId(rawId);let info,iaJson=null;
 if(free){const id=rawId.slice(3);iaJson=await iaMeta(id);info=iaInfo(iaJson,id)}
 else{if(!IMDB_ID.test(rawId))throw new Error("This movie is unavailable");info=cineInfo(await cineMeta(rawId))}
 if(stale(token))return;
 store.touch({cat:"movie",id:rawId,title:info.title,cover:info.cover});window.XLRes?.watching({cat:"movie",id:rawId,title:info.title,cover:info.cover});
 const saved=store.has("movie",rawId);
 const meta=[info.year,info.runtime,info.rating&&"IMDb "+info.rating].filter(Boolean);
 const jw=`https://www.justwatch.com/us/search?q=${encodeURIComponent(info.title)}`;
 const ext=(href,label)=>`<a class="btn g" data-ext="1" target="_blank" rel="noopener noreferrer nofollow" href="${esc(href)}">${esc(label)}</a>`;
 app.innerHTML=`${info.banner?`<div class="bn" style="--im:url('${esc(info.banner)}')"></div>`:""}<div class="det">${safeImg(info.cover,"","ph")}<div><h1 class="dt">${esc(info.title)}</h1><p class="mu">${esc(meta.join(" · "))}</p><div class="tags">${info.genres.map(g=>`<span>${esc(g)}</span>`).join("")}</div>${free?'<span class="pill">FREE · FULL MOVIE</span><br>':""}<button class="btn g" id="sv">${saved?ic("check")+" Saved":"Save"}</button><div class="xl-download-area"><button class="btn g" id="xlDlBtn" type="button">↓ Download</button><div class="xl-download-results" id="xlDlResults" hidden aria-live="polite"></div></div>${free?ext(`${IA}/details/${encodeURIComponent(info.iaId)}`,"Internet Archive"):ext(jw,"Where to watch")+ext(`https://www.imdb.com/title/${encodeURIComponent(rawId)}/`,"IMDb")}</div></div>
 ${free?"":'<div id="embBox"></div>'}<h2>Watch</h2><div id="watchBox">${free?'<div id="labBox"></div>':'<div id="freeBox" class="free-box"><p class="mu"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Checking for a free full-length copy…</p></div>'}</div>
 ${info.trailer?`<h2>Trailer</h2>${trailerHTML(info.trailer,info.title)}`:""}
 <h2>About</h2><p style="white-space:pre-line;max-width:70ch" id="desc">${esc(info.desc)||"No description."}</p>${info.desc?`<div class="translation-box"><div class="translation-head"><span>Quick translation</span><button class="translate-btn" id="translateDesc">Translate to English</button></div><div class="translation-text">Translate the description on demand.</div></div>`:""}
 ${info.director.length?`<p class="mu">Director: ${esc(info.director.join(", "))}</p>`:""}${info.cast.length?`<p class="mu">Cast: ${esc(info.cast.join(", "))}</p>`:""}`;
 const sv=$("#sv");if(sv)sv.onclick=e=>{const on=store.toggle({cat:"movie",id:rawId,title:info.title,cover:info.cover});e.currentTarget.innerHTML=on?ic("check")+" Saved":"Save"};
 window.XLDownloads?.mount($("#xlDlBtn"),$("#xlDlResults"),{title:info.title,year:info.year,category:"movie"});
 const td=$("#translateDesc");if(td)td.onclick=async()=>{td.disabled=true;td.textContent="Translating…";td.closest(".translation-box").querySelector(".translation-text").textContent=await translateText(info.desc,"en","auto");td.textContent="Translated"};
 if(info.soon){$("#watchBox").innerHTML=soonBlock(x0(info.released),"movie");return}
 if(free){const lab=$("#labBox");if(lab)lab.innerHTML='<p class="mu">Looking for this title on CinemaOS…</p>';titleIds(info.title,info.year).then(ids=>{if(stale(token))return;const box=document.createElement("div");box.className="ap-player-wrap";$("#labBox")?.after(box);embedSwitch(box,info.title,movieList(ids.tmdb||"",ids.imdb||""),{autoPick:true})}).catch(()=>{if(!stale(token)&&lab)lab.innerHTML='<p class="mu">CinemaOS could not match this title.</p>'});return}
 try{const mt=await cineMeta(rawId);const eb=$("#embBox");if(!stale(token)&&eb){eb.innerHTML='<h2>Stream</h2><div class="ap-player-wrap" id="embWrap"></div>';embedSwitch($("#embWrap"),info.title,movieList(mt.moviedb_id,rawId),{autoPick:true});const wb=$("#watchBox");if(wb){wb.hidden=true;if(wb.previousElementSibling?.tagName==="H2")wb.previousElementSibling.hidden=true}}}catch{}
 const fb=$("#freeBox");
 if(fb)fb.innerHTML=`<p class="mu">Only CinemaOS playback is enabled. Use “Where to watch” to find official availability outside Xinema.</p>${ext(jw,"Where to watch")}`;}

/* ============================================================
   Anime episode player: CinemaOS / VidPlay / VidStream embeds with switching.
   Title -> IMDb/TMDB id via Cinemeta; season/episode lists come from Cinemeta too.
   EDIT HERE: change a server's URL pattern, or add one. If you add a new host,
   (no allowlists to update: nothing blocks embeds).
   t = TMDB id, s = season, e = episode.
   ============================================================ */
const ANIME_SERVERS=[
 {key:"cinemaos",label:"CinemaOS",url:(t,s,e)=>`https://cinemaos.live/player/${t}/${s}/${e}`}
];
const normT=x=>String(x||"").toLowerCase().replace(/\b(season|part|cour|the|\d+(st|nd|rd|th))\b/g,"").replace(/[^a-z0-9]+/g,"");
const seasonOf=m=>{const r=/season\s*(\d+)|(\d+)(?:st|nd|rd|th)\s*season/i,x=[m.title,m.romaji].map(t=>r.exec(t||"")).find(Boolean);return x?Number(x[1]||x[2])||1:1};
/* Anime -> stream catalog. Layered so a title is not a dead end:
   1) Cinemeta title search with cleaned-up name variants (series first, movies first for anime films)
   2) anime-id mapping services (AniList/MAL id -> TMDB/IMDb)
   3) a choice the user made by hand (saved on this device)
   A network failure throws (and is not cached) so reopening the page retries. */
const titleVariants=m=>{
 const out=[];
 for(const t of [m.title,m.romaji].filter(Boolean)){
  const ns=t.replace(/\b(season|part|cour)\s*\d+\b/ig,"").replace(/\b\d+(st|nd|rd|th)\s+season\b/ig,"").replace(/\s{2,}/g," ").trim();
  out.push(t,ns,ns.split(/\s*[:\-–—]\s+/)[0],ns.replace(/[^\p{L}\p{N}\s]/gu," ").replace(/\s{2,}/g," ").trim());
 }
 return [...new Set(out.map(x=>(x||"").trim()).filter(x=>x.length>1))].slice(0,6);
};
/* Exact normalized title only: substring matching let "One Piece" pick "One Piece Film Red". */
const cinePick=(ms,q)=>{const n=normT(q);if(n.length<2)return null;ms=(ms||[]).filter(x=>IMDB_ID.test(x.id||""));return ms.find(x=>normT(x.name)===n)||null};
async function cineFind(names,kinds,year){
 let reached=false;
 for(const kind of kinds){
  const res=await Promise.all(names.map(q=>cineJSON(`/catalog/${kind}/top/search=${encodeURIComponent(q)}.json`).then(j=>{reached=true;return j}).catch(()=>null)));
  const seen=new Set();
  for(let i=0;i<names.length;i++){
   const want=normT(names[i]);
   for(const x of res[i]?.metas||[]){
    if(seen.size>=6||seen.has(x.id)||!IMDB_ID.test(x.id||"")||want.length<2||normT(x.name)!==want)continue;
    seen.add(x.id);
    const meta=await cineJSON(`/meta/${kind}/${encodeURIComponent(x.id)}.json`).then(j=>j?.meta).catch(()=>null);
    const y=parseInt(meta?.releaseInfo||meta?.year)||0;
    if(meta?.genres?.includes("Animation")&&(!year||!y||Math.abs(y-year)<=1))return{pick:x,kind,reached};
   }
  }
 }
 return{pick:null,reached};
}
async function cineBuild(id,kind){
 const j=await cineJSON(`/meta/${kind}/${encodeURIComponent(id)}.json`),meta=j?.meta;if(!meta)return null;
 const seasons={};for(const v of meta.videos||[]){const s=Number(v.season),e=Number(v.episode??v.number);if(s>=1&&e>=1)(seasons[s]=seasons[s]||new Set()).add(e)}
 return{kind,imdb:id,tmdb:meta.moviedb_id||null,seasons:Object.fromEntries(Object.entries(seasons).map(([s,set])=>[s,Math.max(...set)]))};
}
async function idMapExternal(m){
 const mal=String(m.id).startsWith("mal-"),id=mal?String(m.id).slice(4):String(m.id);
 if(!/^\d+$/.test(id))return null;
 const tries=[
  async()=>{const j=await getJSON(`https://api.ani.zip/mappings?${mal?"mal_id":"anilist_id"}=${id}`,{timeout:7000,retries:1});const x=j?.mappings||{};return{tmdb:Number(x.themoviedb_id)||null,imdb:IMDB_ID.test(x.imdb_id||"")?x.imdb_id:"",season:Number(x.season?.tmdb)||null}},
  async()=>{const j=await getJSON(`https://arm.haglund.dev/api/v2/ids?source=${mal?"myanimelist":"anilist"}&id=${id}`,{timeout:7000,retries:1});return{tmdb:Number(j?.themoviedb)||null,imdb:IMDB_ID.test(j?.imdb||"")?j.imdb:""}}
 ];
 let out=null,reached=false;
 for(const t of tries){try{const r=await t();reached=true;if(r?.tmdb){out=r;break}}catch{}}
 return{...(out||{}),reached};
}
/* Stream numbering. AniList counts 1..N; the stream database (TMDB) uses seasons.
   One Piece: TMDB keeps counting straight through its seasons. These are the last episode of seasons 1-22. */
const OP_TMDB="37854";
const OP_ENDS=[61,77,91,130,143,195,228,263,336,381,407,421,522,580,642,692,748,803,877,891,1088,1155];
const opSeason=n=>{const i=OP_ENDS.findIndex(end=>n<=end);return i<0?OP_ENDS.length+1:i+1};
function streamEp(mode,map,n,season){
 if(String(map.tmdb)===OP_TMDB)return[opSeason(n),n];
 if(mode==="one")return[season,n];
 const nums=Object.keys(map.seasons).map(Number).sort((a,b)=>a-b);let before=0;
 for(const s of nums){const c=map.seasons[s];if(n<=before+c||s===nums[nums.length-1])return[s,mode==="split"?n-before:n];before+=c}
 return[season,n];
}
function airedCount(m,map){
 const listed=Object.values(map.seasons).reduce((a,b)=>a+b,0);
 if(m.status==="RELEASING"&&m.next>1)return m.next-1;
 if(m.eps)return m.eps;
 if(String(map.tmdb)===OP_TMDB)return Math.max(listed,1180);
 return listed||24;
}
const AM_KEY=id=>"nyra:am:v3:"+id;
const animeMap=m=>cached("am:v3:"+m.id,864e5,async()=>{
 try{const o=JSON.parse(localStorage.getItem(AM_KEY(m.id))||"null");if(o?.tmdb)return o}catch{}
 const isMovie=m.format==="MOVIE",k=isMovie?"movie":"series";let map=null,reached=false;
 /* 1) AniList/MAL id mapping is the most reliable link, so it goes first */
 const x=await idMapExternal(m).catch(()=>null);
 if(x){reached=x.reached;if(x.tmdb){
  map={kind:k,imdb:x.imdb||"",tmdb:x.tmdb,season:x.season||0,seasons:{}};
  if(x.imdb&&k==="series"){try{const b=await cineBuild(x.imdb,k);if(b?.seasons&&Object.keys(b.seasons).length)map.seasons=b.seasons}catch{}}
 }}
 /* 2) exact title match in the stream catalog, only if the id services have nothing */
 if(!map?.tmdb){try{const f=await cineFind(titleVariants(m),isMovie?["movie","series"]:["series","movie"],parseInt(m.year||String(m.date||"").match(/\d{4}/)?.[0])||0);reached=reached||f.reached;if(f.pick){const b=await cineBuild(f.pick.id,f.kind);if(b?.tmdb)map=b}}catch{}}
 if(!map?.tmdb&&!reached)throw new Error("stream catalog unreachable");
 return map?.tmdb?map:null;
});
/* Shown when no automatic match exists: search the stream catalog by hand; the pick is remembered. */
function animeNoMatch(id,m,token,offline){
 app.innerHTML=`<a class="back" href="#/anime/${id}">${ic("arrow")} ${esc(m.title)}</a><h2>${esc(m.title)}</h2>
 <p class="empty" style="margin:0 0 14px">${offline?"Couldn't reach the stream catalog. Check your connection, then retry.":"This title isn't linked to the stream catalog yet. Search for it below and pick the matching show. Xinema will remember your choice."}</p>
 <form class="ap-search" id="amForm"><input id="amQ" type="search" value="${esc(m.romaji||m.title)}" aria-label="Search the stream catalog" autocomplete="off"><button class="btn" type="submit">Search</button><button class="btn g" id="amRetry" type="button">${ic("refresh")} Retry</button></form>
 <div class="srv-list" id="amRes" style="margin-top:14px"></div>`;
 const res=$("#amRes");
 $("#amRetry").onclick=()=>{memo.delete("am:v3:"+id);animeWatch(id,m,token)};
 $("#amForm").onsubmit=async ev=>{
  ev.preventDefault();const q=$("#amQ").value.trim();if(!q)return;res.innerHTML='<span class="mu"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Searching…</span>';
  const lists=await Promise.all(["series","movie"].map(k=>cineJSON(`/catalog/${k}/top/search=${encodeURIComponent(q)}.json`).then(j=>(j?.metas||[]).filter(x=>IMDB_ID.test(x.id||"")).slice(0,8).map(x=>({...x,kind:k}))).catch(()=>null)));
  if(stale(token))return;
  if(lists.every(l=>l===null)){res.innerHTML='<span class="mu">Couldn\'t reach the catalog. Try again in a moment.</span>';return}
  const all=lists.flatMap(l=>l||[]);
  res.innerHTML=all.length?all.map(x=>`<button class="btn g srv" type="button" data-id="${esc(x.id)}" data-k="${x.kind}"><span>${esc(x.name)}${x.releaseInfo||x.year?" ("+esc(x.releaseInfo||x.year)+")":""} · ${x.kind==="movie"?"Movie":"Series"}</span></button>`).join(""):'<span class="mu">No results. Try a shorter or English title.</span>';
 };
 res.onclick=async ev=>{
  const b=ev.target.closest("button[data-id]");if(!b)return;b.disabled=true;
  try{
   const map=await cineBuild(b.dataset.id,b.dataset.k);
   if(!map?.tmdb){res.insertAdjacentHTML("afterbegin",'<span class="mu" style="flex-basis:100%">That entry has no stream id. Pick another one.</span>');b.disabled=false;return}
   try{localStorage.setItem(AM_KEY(id),JSON.stringify(map))}catch{}
   memo.delete("am:v3:"+id);animeWatch(id,m,token);
  }catch{b.disabled=false}
 };
 $("#amForm").requestSubmit();
}

/* ---------- Episode browser shared by anime + series ----------
   flat = every episode in order, n = continuous number across seasons (One Piece S22E5 -> 1198).
   S.v = "all" (whole show, continuous) or a season number. Season chips still work. */
const EP_RANGE=50;
const seasonName=s=>s===0?"Specials":"Season "+s;
function flatEps(seasonNums,listOf){const out=[];let n=0;for(const s of seasonNums)for(const x of listOf(s))out.push({s,e:x.e,n:++n,t:x.t||"",soon:!!x.soon});return out}
const epList=(F)=>F.S.v==="all"?F.flat:F.flat.filter(x=>x.s===F.S.v);
function epFocus(F){const i=epList(F).findIndex(x=>x.s===F.S.s&&x.e===F.S.e);F.S.r=Math.max(0,Math.floor(i/EP_RANGE))}
function epDraw(p,F){
 const {seasonNums,S,seen,abs}=F,list=epList(F),n=list.length,pages=Math.max(1,Math.ceil(n/EP_RANGE)),lab=x=>abs?x.n:x.e;
 S.r=Math.min(Math.max(S.r||0,0),pages-1);
 $(`#${p}Count`).textContent=S.v==="all"?`${n} episodes · ${seasonNums.length} seasons`:`${seasonName(S.v)} · ${n} episode${n===1?"":"s"}${abs&&n?` (${lab(list[0])}–${lab(list[n-1])})`:""}`;
 const chips=(abs?[`<button type="button" class="${S.v==="all"?"on":""}" data-s="all">All</button>`]:[]).concat(seasonNums.map(s=>`<button type="button" class="${s===S.v?"on":""}" data-s="${s}">${seasonName(s)}</button>`));
 $(`#${p}Seasons`).innerHTML=seasonNums.length>1?chips.join(""):"";
 $(`#${p}Ranges`).innerHTML=pages>1?Array.from({length:pages},(_,i)=>`<button type="button" class="${i===S.r?"on":""}" data-r="${i}">${lab(list[i*EP_RANGE])}–${lab(list[Math.min(n,(i+1)*EP_RANGE)-1])}</button>`).join(""):"";
 $(`#${p}Grid`).innerHTML=list.slice(S.r*EP_RANGE,S.r*EP_RANGE+EP_RANGE).map(x=>`<button type="button" class="ep-tile${x.s===S.s&&x.e===S.e?" on":""}${seen.has(x.s+"-"+x.e)?" seen":""}${x.soon?" soon-ep":""}"${x.soon?" disabled":""} data-s="${x.s}" data-e="${x.e}" title="${esc(x.soon?"Coming soon":x.t)}" aria-label="Episode ${lab(x)}${x.soon?" (coming soon)":x.t?": "+esc(x.t):""}">${lab(x)}</button>`).join("");
}
/* move d episodes from the current one, skipping unaired ones; returns true if moved */
function epStep(F,d){const {flat,S}=F;let i=flat.findIndex(x=>x.s===S.s&&x.e===S.e)+d;while(flat[i]?.soon)i+=d;const x=flat[i];if(!x)return false;S.s=x.s;S.e=x.e;if(S.v!=="all")S.v=x.s;return true}
function epWire(p,F,render,wrap){
 $(`#${p}Grid`).onclick=ev=>{const b=ev.target.closest("button[data-e]");if(b&&!b.disabled){F.S.s=Number(b.dataset.s);F.S.e=Number(b.dataset.e);if(F.S.v!=="all")F.S.v=F.S.s;render();wrap.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"})}};
 $(`#${p}Seasons`).onclick=ev=>{const b=ev.target.closest("button[data-s]");if(!b)return;const v=b.dataset.s==="all"?"all":Number(b.dataset.s);F.S.v=v;F.S.r=0;if(v==="all"){epFocus(F);epDraw(p,F)}else{const x=F.flat.find(y=>y.s===v&&!y.soon)||F.flat.find(y=>y.s===v);if(x){F.S.s=x.s;F.S.e=x.e}render()}};
 $(`#${p}Ranges`).onclick=ev=>{const b=ev.target.closest("button[data-r]");if(b){F.S.r=Number(b.dataset.r);epDraw(p,F)}};
}

async function animeWatch(id,m,token){
 app.innerHTML=`<a class="back" href="#/anime/${id}">${ic("arrow")} ${esc(m.title)}</a><div class="empty"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Finding streams…</div>`;
 let map=null,offline=false;try{map=await animeMap(m)}catch{offline=true}
 if(stale(token))return;
 if(!map?.tmdb){animeNoMatch(id,m,token,offline);return}
 store.touch({cat:"anime",id,title:m.title,cover:m.cover});
 if(map.kind==="movie"){
  app.innerHTML=`<a class="back" href="#/anime/${id}">${ic("arrow")} ${esc(m.title)}</a><div class="ap-watch-head"><div><h2>${esc(m.title)}</h2><div class="ep-now">Movie</div></div></div><div class="xl-download-area"><button class="btn g" id="xlAnimeDlBtn" type="button">↓ Download</button><div class="xl-download-results" id="xlAnimeDlResults" hidden aria-live="polite"></div></div><div class="ap-player-wrap" id="aWrap"></div>`;
  window.XLDownloads?.mount($("#xlAnimeDlBtn"),$("#xlAnimeDlResults"),{title:m.title,year:m.year,category:"anime"});
  embedSwitch($("#aWrap"),m.title,movieList(map.tmdb,map.imdb),{autoPick:true});return;
 }
 const KEY="nyra:ep:"+id,SEEN="nyra:seen:"+id,saved=(()=>{try{return JSON.parse(localStorage.getItem(KEY))||{}}catch{return{}}})();
 let seen=new Set();try{seen=new Set(JSON.parse(localStorage.getItem(SEEN))||[])}catch{}
 const srv=ANIME_SERVERS[0],total=Math.max(1,airedCount(m,map)),RANGE=50;
 const season=map.season||seasonOf(m),nums=Object.keys(map.seasons);
 const MODES=["one","split","abs"],NAMES={one:"single season",split:"restarts each season",abs:"continues across seasons"},MKEY="nyra:num:"+id;
 let mode="";try{mode=localStorage.getItem(MKEY)||""}catch{}
 if(!MODES.includes(mode))mode=total>100&&nums.length>1?"split":"one";
 const S={e:Math.min(Math.max(Number(saved.e)||1,1),total),r:0};
 app.innerHTML=`<a class="back" href="#/anime/${id}">${ic("arrow")} ${esc(m.title)}</a>
 <div class="ap-watch-head"><div><h2>${esc(m.title)}</h2><div class="ep-now" id="aLbl"></div></div><div class="ap-player-actions"><button class="btn g" id="aReload" type="button">${ic("refresh")}</button><button class="btn" id="aFs" type="button">${ic("full")} Fullscreen</button></div></div>
 <div class="xl-download-area"><button class="btn g" id="xlEpDlBtn" type="button">↓ Download episode</button><div class="xl-download-results" id="xlEpDlResults" hidden aria-live="polite"></div></div>
 <div class="ap-player-wrap" id="aWrap"></div>
 <div class="ep-nav"><button class="btn g" id="aPrev" type="button">${ic("left")} Prev</button><span class="ep-src"><i></i>${esc(srv.label)}</span><button class="btn" id="aNext" type="button">Next ${ic("right")}</button></div>
 ${String(map.tmdb)!==OP_TMDB&&nums.length>1?'<button class="btn g" id="aMode" type="button"></button>':""}
 <section class="ep-panel"><div class="ep-head"><b>Episodes</b><span class="mu" id="aCount"></span></div><div class="ep-ranges" id="aRanges"></div><div class="ep-grid" id="aGrid"></div></section>`;
 const wrap=$("#aWrap");
 const drawList=()=>{
  const pages=Math.ceil(total/RANGE);S.r=Math.min(S.r,pages-1);
  $("#aCount").textContent=`${total} episode${total===1?"":"s"}`;
  $("#aRanges").innerHTML=pages>1?Array.from({length:pages},(_,p)=>`<button type="button" class="${p===S.r?"on":""}" data-r="${p}">${p*RANGE+1}–${Math.min(total,(p+1)*RANGE)}</button>`).join(""):"";
  let h="";
  for(let e=S.r*RANGE+1;e<=Math.min(total,(S.r+1)*RANGE);e++)h+=`<button type="button" class="ep-tile${e===S.e?" on":""}${seen.has("n"+e)?" seen":""}" data-e="${e}" aria-label="Episode ${e}">${e}</button>`;
  $("#aGrid").innerHTML=h;
 };
 const render=()=>{
  S.r=Math.floor((S.e-1)/RANGE);seen.add("n"+S.e);
  try{localStorage.setItem(KEY,JSON.stringify({e:S.e}));localStorage.setItem(SEEN,JSON.stringify([...seen].slice(-2000)))}catch{}
  window.XLRes?.watching({cat:"anime",id,title:m.title,cover:m.cover,s:1,e:S.e});
  $("#aLbl").textContent=`Episode ${S.e} of ${total}`;
  window.XLDownloads?.mount($("#xlEpDlBtn"),$("#xlEpDlResults"),{title:m.title,queryTitle:m.title+" Episode "+S.e,year:m.year,category:"anime episode"});
  $("#aPrev").disabled=S.e<=1;$("#aNext").disabled=S.e>=total;
  const mb=$("#aMode");if(mb)mb.textContent=`Wrong episode? Numbering: ${NAMES[mode]}`;
  drawList();
  const [s,e]=streamEp(mode,map,S.e,season);
  wrap.innerHTML=`<iframe class="ap-player" id="aFrame" title="${esc(m.title)} episode ${S.e}" src="${esc(srv.url(map.tmdb,s,e))}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="ap-player-loading" id="aLoad"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span><span>Loading episode ${S.e}…</span></div>`;
  $("#aFrame").addEventListener("load",()=>$("#aLoad")?.classList.add("is-loaded"),{once:true});
 };
 const go=e=>{S.e=Math.min(Math.max(e,1),total);render()};
 $("#aGrid").onclick=ev=>{const b=ev.target.closest("button[data-e]");if(b){go(Number(b.dataset.e));wrap.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"center"})}};
 $("#aRanges").onclick=ev=>{const b=ev.target.closest("button[data-r]");if(b){S.r=Number(b.dataset.r);drawList()}};
 $("#aPrev").onclick=()=>go(S.e-1);$("#aNext").onclick=()=>go(S.e+1);
 const mb=$("#aMode");if(mb)mb.onclick=()=>{mode=MODES[(MODES.indexOf(mode)+1)%MODES.length];try{localStorage.setItem(MKEY,mode)}catch{}render()};
 $("#aReload").onclick=render;
 $("#aFs").onclick=()=>{const f=$("#aFrame");(f?.requestFullscreen||f?.webkitRequestFullscreen)?.call(f)};
 render();
}

/* ============================================================
   Fast movie embeds with switching (works on AnyPlay and Cinemeta movie pages).
   EDIT HERE: change a URL pattern or add a server. A new host must also be added to
   no allowlists to update.  t = TMDB id, i = IMDb id.
   ============================================================ */
const MOVIE_SERVERS=[
 {key:"cinemaos",label:"CinemaOS",url:t=>t?`https://cinemaos.live/player/${t}`:""}
];
const movieList=(t,i)=>MOVIE_SERVERS.map(s=>({label:s.label,url:s.url(t||"",i||"")})).filter(s=>s.url);
const warmHosts=urls=>{const have=new Set([...document.querySelectorAll('link[rel=preconnect]')].map(l=>l.href));let n=0;for(const u of urls){try{const o=new URL(u).origin;if(have.has(o+'/')||have.has(o)||n>=8)continue;have.add(o);n++;const l=document.createElement('link');l.rel='preconnect';l.href=o;l.crossOrigin='';document.head.appendChild(l)}catch{}}};
const BEST_KEY='nyra:bestsrv',bestGet=()=>{try{return localStorage.getItem(BEST_KEY)||''}catch{return''}},bestPut=l=>{try{localStorage.setItem(BEST_KEY,l)}catch{}};
const probeMs=(url,limit=2500)=>new Promise(res=>{const t0=performance.now(),c=new AbortController(),to=setTimeout(()=>{c.abort();res(Infinity)},limit);fetch(url,{mode:"no-cors",cache:"no-store",credentials:"omit",signal:c.signal}).then(()=>{clearTimeout(to);res(Math.round(performance.now()-t0))}).catch(()=>{clearTimeout(to);res(Infinity)})});
function embedSwitch(wrap,title,list,{autoPick=false,first=0}={}){
 if(!wrap)return;
 if(!list.length){wrap.innerHTML='<div class="empty">CinemaOS could not match this title to a playable movie.</div>';return;}
 const panel=document.createElement("div");panel.className="srv-panel";
 panel.innerHTML='<div class="srv-head"><div><b>Servers</b><small class="bs-status">Ready</small></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn bs-btn" type="button">'+ic("bolt")+' Find best server</button></div></div><div class="srv-list bs-list"></div>';
 warmHosts(list.map(s=>s.url));panel.hidden=list.length<2;wrap.after(panel);const lst=panel.querySelector(".bs-list"),st=panel.querySelector(".bs-status"),sb=panel.querySelector(".bs-btn");
 let active=autoPick?-1:first,lat=[],rank=[],scanning=false,ft=0,tried=new Set();
 const tag=i=>lat[i]===undefined?"":lat[i]===Infinity?"down":lat[i]+" ms";
 const draw=()=>{lst.innerHTML=list.map((s,i)=>`<button class="btn srv ${i===active?"":"g"}${i===rank[0]?" best":""}${lat[i]===Infinity?" down":""}" type="button" data-i="${i}"><span>${i===rank[0]?ic("bolt")+" ":""}${esc(s.label)}</span>${tag(i)?`<em>${tag(i)}</em>`:""}</button>`).join("")};
 const pick=i=>{
  active=i;tried.add(i);clearTimeout(ft);draw();let f=wrap.querySelector("iframe"),ld=wrap.querySelector(".ap-player-loading");
  if(!f){wrap.innerHTML=`<iframe class="ap-player" title="${esc(title)} player" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="ap-player-loading"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span><span>Loading ${esc(list[i].label)}…</span><small>If it stays blank, reload the page.</small></div>`;f=wrap.querySelector("iframe");ld=wrap.querySelector(".ap-player-loading")}
  else{ld?.classList.remove("is-loaded");const t=ld?.querySelector("span:last-of-type");if(t)t.textContent=`Loading ${list[i].label}…`}
  let ok=false;f.onload=()=>{ok=true;clearTimeout(ft);ld?.classList.add("is-loaded")};f.src=list[i].url;
  ft=setTimeout(()=>{if(ok)return;const nx=rank.find(j=>!tried.has(j));if(nx!=null){st.textContent=`${list[i].label} is slow, trying ${list[nx].label}…`;pick(nx)}},6500);
 };
 const scan=async()=>{
  if(scanning)return null;scanning=true;sb.disabled=true;st.textContent=`Testing ${list.length} servers…`;
  lat=await Promise.all(list.map(s=>probeMs(s.url)));
  rank=lat.map((_,i)=>i).filter(i=>lat[i]!==Infinity).sort((a,b)=>lat[a]-lat[b]);const rb=bestGet(),ri=rank.find(i=>list[i].label===rb&&lat[i]<=lat[rank[0]]*1.6+80);if(ri!=null){rank=[ri,...rank.filter(i=>i!==ri)]}
  scanning=false;sb.disabled=false;draw();
  if(rank.length)bestPut(list[rank[0]].label);st.textContent=rank.length?`Best: ${list[rank[0]].label} · ${lat[rank[0]]} ms`:"No server answered. Check your connection and retry.";
  return rank.length?rank[0]:null;
 };
 lst.onclick=e=>{const b=e.target.closest("button[data-i]");if(b){tried=new Set();pick(Number(b.dataset.i))}};
 sb.onclick=async()=>{const b=await scan();if(b!=null){tried=new Set();pick(b)}};
 draw();
 if(list.length===1){rank=[0];lat=[0];sb.hidden=true;st.textContent="CinemaOS";draw();pick(0);return}
 if(autoPick){wrap.innerHTML='<div class="ap-player-loading"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span><span>Finding the fastest server…</span></div>';scan().then(b=>pick(b??first))}
 else scan().then(b=>{if(b!=null&&(lat[active]===Infinity||lat[active]>lat[b]*2+150))pick(b)});
}

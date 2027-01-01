"use strict";
const $=s=>document.querySelector(s),app=$("#app");
const APP_NAME="Xinema";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const plain=h=>(h||"").replace(/<br\s*\/?>/gi,"\n").replace(/<[^>]+>/g,"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#039;/g,"'").trim();
const title=t=>t?.english||t?.userPreferred||t?.romaji||t?.native||"Untitled";


/* ---------- storage (library + continue) ---------- */
const KEY="nyra-library";
const store={
 get(){try{const s=JSON.parse(localStorage.getItem(KEY))||{cont:[],saved:[]},ok=x=>x&&x.cat!=="manga";return{cont:(s.cont||[]).filter(ok),saved:(s.saved||[]).filter(ok)}}catch{return{cont:[],saved:[]}}},
 put(v){try{localStorage.setItem(KEY,JSON.stringify(v))}catch{}},
 touch(it){const s=this.get();s.cont=[{...it,at:Date.now()},...s.cont.filter(x=>!(x.cat===it.cat&&x.id===it.id))].slice(0,24);this.put(s)},
 toggle(it){const s=this.get(),i=s.saved.findIndex(x=>x.cat===it.cat&&x.id===it.id);i>=0?s.saved.splice(i,1):s.saved.unshift(it);this.put(s);return i<0},
 has(cat,id){return this.get().saved.some(x=>x.cat===cat&&x.id===id)}
};

/* ---------- Icons (inline SVG, inherit colour) ---------- */
const ICONS={"home": "<path d=\"M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z\"/>", "play": "<path d=\"M7 4.5v15l13-7.5z\" stroke-linejoin=\"round\"/>", "film": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"2.5\"/><path d=\"M7.5 4v16M16.5 4v16M3 9h4.5M3 15h4.5M16.5 9H21M16.5 15H21\"/>", "tv": "<rect x=\"2.5\" y=\"7\" width=\"19\" height=\"13\" rx=\"2.5\"/><path d=\"m8 2.5 4 4 4-4\"/>", "sliders": "<path d=\"M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0\"/><circle cx=\"15\" cy=\"6\" r=\"2.2\"/><circle cx=\"9\" cy=\"12\" r=\"2.2\"/><circle cx=\"17\" cy=\"18\" r=\"2.2\"/>", "search": "<circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m20 20-3.6-3.6\"/>", "refresh": "<path d=\"M20 11a8 8 0 1 0-2.3 5.7\"/><path d=\"M20 4v7h-7\"/>", "full": "<path d=\"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5\"/>", "bolt": "<path d=\"M13 2.5 4.5 14H11l-1 7.5L19.5 10H13z\" stroke-linejoin=\"round\"/>", "star": "<path d=\"m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z\" stroke-linejoin=\"round\"/>", "check": "<path d=\"m5 12.5 4.5 4.5L19 7.5\"/>", "left": "<path d=\"m14.5 5-7 7 7 7\"/>", "right": "<path d=\"m9.5 5 7 7-7 7\"/>", "arrow": "<path d=\"M19 12H5M11 6l-6 6 6 6\"/>", "moon": "<path d=\"M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z\"/>", "trash": "<path d=\"M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3\"/>"},ICON_FILL=new Set(["bolt", "play", "star"]);
const ic=(n,x="")=>`<svg class="ic ${ICON_FILL.has(n)?"fill ":""}${x}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]||""}</svg>`;
/* ---------- Network: fast, resilient, cached ---------- */
const NET={anime:"https://graphql.anilist.co",translate:"https://api.mymemory.translated.net/get"};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const retryableStatus=s=>s===408||s===425||s===429||s>=500;
const STATUS_MSG={
 400:"The server rejected the request (400).",
 401:"The server asked for a login (401). Xinema only uses public sources, so please retry.",
 403:"The server blocked this request (403). AniList and other hosts sometimes block a region, network or IP for a few hours. Try another network (mobile data / Wi-Fi), a VPN, or DNS 1.1.1.1, then Retry.",
 404:"Not found on the server (404).",
 408:"The request timed out (408). Tap Retry.",
 429:"Too many requests (429) - the host is rate-limiting. Wait a few seconds, then tap Retry.",
 500:"The server hit an internal error (500). Tap Retry.",
 502:"Bad gateway (502) - the host is temporarily unreachable. Tap Retry.",
 503:"The host is busy or under maintenance (503). Tap Retry in a moment.",
 504:"The host took too long to answer (504). Tap Retry.",
 505:"The host refused the connection protocol (HTTP 505). Xinema already retried automatically - this is a temporary host/CDN fault. Tap Retry or pick another chapter."
};
function friendlyError(e){
 if(!navigator.onLine)return"You appear to be offline. Check your connection and retry.";
 const s=e?.status;
 if(s){const base=STATUS_MSG[s]||(s>=500?`The server had a problem (${s}). Please retry shortly.`:`Request failed (${s}).`);return e.detail?`${base} Host says: "${String(e.detail).slice(0,140)}"`:base}
 if(e?.name==="TimeoutError"||e?.name==="AbortError")return"The server took too long to respond. Tap Retry.";
 if(e instanceof TypeError||/failed to fetch|networkerror|load failed/i.test(e?.message||""))return"Couldn't reach the server (Failed to fetch). This is usually a dropped connection, a rate limit, or a VPN / DNS / blocker interfering. Tap Retry.";
 return e?.message||"Temporary network error.";
}
function timeoutSignal(ms){const c=new AbortController();const t=setTimeout(()=>c.abort(new DOMException("Request timed out","TimeoutError")),ms);return{signal:c.signal,clear:()=>clearTimeout(t)}}
function retryDelay(r,attempt,backoff){
 let ms=backoff*2**attempt;
 const ra=r?.headers?.get("retry-after");
 if(ra){const n=Number(ra);if(isFinite(n))ms=Math.max(ms,n*1000)}
 else{const x=Number(r?.headers?.get("x-ratelimit-retry-after"));if(x>1e9)ms=Math.max(ms,x*1000-Date.now())}
 return Math.min(Math.max(ms,0),5000);
}
async function getJSON(url,{method="GET",body=null,headers={},timeout=6500,retries=2,cache="no-store",backoff=120}={}){
 let lastErr;
 for(let attempt=0;attempt<=retries;attempt++){
  const ts=timeoutSignal(timeout);let resp=null;
  try{
   resp=await fetch(url,{method,body,headers,signal:ts.signal,cache,credentials:"omit"});
   if(!resp.ok){let detail="";try{const t=await resp.text();try{const jj=JSON.parse(t);detail=jj?.errors?.[0]?.message||jj?.message||""}catch{detail=/^\s*</.test(t)?"":t.slice(0,160)}}catch{}ts.clear();const e=new Error(`Request failed (${resp.status})`);e.status=resp.status;e.detail=detail;throw e}
   let data;
   try{data=await resp.json()}catch{const e=new Error("The server sent an unreadable response.");e.status=502;throw e}
   ts.clear();return data;
  }catch(e){
   ts.clear();lastErr=e;
   const again=e?.name==="AbortError"||e?.name==="TimeoutError"||e instanceof TypeError||retryableStatus(e?.status);
   if(attempt===retries||!again)throw e;
   await sleep(retryDelay(resp,attempt,backoff));
  }
 }
 throw lastErr||new Error("Network request failed");
}
const fmtDate=d=>{if(!d?.year)return"";const dt=new Date(d.year,(d.month||1)-1,d.day||1);return d.day?dt.toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"}):d.month?dt.toLocaleDateString(undefined,{year:"numeric",month:"long"}):String(d.year)};
/* "Coming soon": future date (ISO) or, when no exact date is known, a future year */
const isFuture=(date,year)=>{const t=Date.parse(date||"");if(!isNaN(t))return t>Date.now();const y=parseInt(year);return y>new Date().getFullYear()};
const soonBlock=(date,what)=>`<div class="soon-panel">${ic("moon")}<b>Coming soon</b><span>${date?`Expected ${esc(date)}`:`This ${what} hasn't been released yet.`}</span></div>`;
const MEDIA=`id idMal type format status startDate{year month day} isAdult seasonYear averageScore title{english romaji native userPreferred} coverImage{large} trailer{id site thumbnail}`;
let alChain=Promise.resolve(),alLast=0;
function alGate(){const run=alChain.then(async()=>{const w=alLast+80-Date.now();if(w>0)await sleep(w);alLast=Date.now()});alChain=run.catch(()=>{});return run}
let alRoute=0;
async function gql(query,variables={}){await alGate();const body=JSON.stringify({query,variables}),headers={"Accept":"application/json","Content-Type":"application/json"},routes=[NET.anime,"/api/anilist"],order=alRoute?[1,0]:[0,1];let j,first,fails=[];
 for(const i of order){try{j=await getJSON(routes[i],{method:"POST",body,timeout:9000,retries:i===order[0]?1:2,headers});alRoute=i;break}catch(e){first=first||e;fails.push((i?"relay":"direct")+": "+(e?.status?"HTTP "+e.status:(e?.name||"error")+" "+(e?.message||"")))}}
 if(!j){const x=new Error("Anime catalog unreachable. "+fails.join(" | ")+". Tap Retry.");x.cause=first;throw x}
 if(j?.errors?.length)throw new Error(j.errors[0]?.message||"Catalog request failed");if(!j?.data)throw new Error("Catalog returned no data");return j.data}
const memo=new Map();
const SNAP="nyra-snap:";
const snapGet=k=>{try{return JSON.parse(localStorage.getItem(SNAP+k))}catch{return null}};
const snapPut=(k,v)=>{const s=JSON.stringify(v);try{localStorage.setItem(SNAP+k,s);localStorage.setItem(SNAP+k+"@t",String(Date.now()))}catch{try{Object.keys(localStorage).filter(x=>x.startsWith(SNAP)).forEach(x=>localStorage.removeItem(x));localStorage.setItem(SNAP+k,s);localStorage.setItem(SNAP+k+"@t",String(Date.now()))}catch{}}};
const withSnap=(k,fn)=>async()=>{const s=snapGet(k),age=Date.now()-(Number(localStorage.getItem(SNAP+k+"@t"))||0);if(s?.length&&age<216e5){fn().then(v=>{if(Array.isArray(v)&&v.length)snapPut(k,v)}).catch(()=>{});return s}try{const v=await fn();if(Array.isArray(v)&&v.length)snapPut(k,v);return v}catch(e){if(s?.length)return s;throw e}};
const cached=(k,ms,fn)=>{const h=memo.get(k);if(h&&Date.now()-h.at<ms)return h.p;const p=fn().catch(e=>{memo.delete(k);throw e});memo.set(k,{at:Date.now(),p});return p};
const card=m=>m&&!m.isAdult&&m.type!=="MANGA"?{id:String(m.id),cat:"anime",title:title(m.title),cover:m.coverImage?.large,year:m.seasonYear,score:m.averageScore,format:m.format,soon:m.status==="NOT_YET_RELEASED"}:null;
function season(){const d=new Date(),m=d.getUTCMonth();return{season:["WINTER","SPRING","SUMMER","FALL"][Math.floor(m/3)],year:d.getUTCFullYear()}}
function alBrowse(type,sort,n,seas,page=1){return cached(`b:${type}:${sort}:${n}:${!!seas}:${page}`,300000,withSnap(`b:${type}:${sort}:${n}:${!!seas}:${page}`,async()=>{const d=await gql(`query($t:MediaType,$s:[MediaSort],$n:Int,$p:Int,$se:MediaSeason,$y:Int){Page(page:$p,perPage:$n){media(type:$t,sort:$s,isAdult:false,season:$se,seasonYear:$y){${MEDIA}}}}`,{t:type,s:[sort],n,p:page,se:seas?.season,y:seas?.year});return(d.Page?.media||[]).map(card).filter(Boolean)}))}
const alSearch=q=>cached("s:"+q.toLowerCase(),120000,async()=>{const d=await gql(`query($q:String){Page(perPage:40){media(search:$q,type:ANIME,isAdult:false,sort:SEARCH_MATCH){${MEDIA}}}}`,{q});return(d.Page?.media||[]).map(card).filter(Boolean)});
const alDetails=id=>cached("d:"+id,600000,async()=>{const d=await gql(`query($id:Int){Media(id:$id){${MEDIA} description(asHtml:false) bannerImage genres episodes nextAiringEpisode{episode} chapters duration studios(isMain:true){nodes{name}} externalLinks{url site} characters(perPage:10,sort:ROLE){edges{role node{name{full} image{medium}}}} recommendations(perPage:12){nodes{mediaRecommendation{${MEDIA}}}}}}`,{id:Number(id)});const m=d.Media;if(!m||m.isAdult)throw new Error("This title is unavailable");return{...card(m),native:m.title.native,romaji:m.title.romaji,desc:plain(m.description),banner:m.bannerImage,genres:(m.genres||[]).slice(0,8),studios:(m.studios?.nodes||[]).map(s=>s.name).slice(0,4),mal:m.idMal,eps:m.episodes,next:m.nextAiringEpisode?.episode||0,chaps:m.chapters,status:m.status,date:fmtDate(m.startDate),movie:m.format==="MOVIE",links:m.externalLinks||[],trailer:m.trailer||null,chars:(m.characters?.edges||[]).map(e=>({n:e.node.name.full,r:e.role,i:e.node.image?.medium})),recs:(m.recommendations?.nodes||[]).map(n=>card(n.mediaRecommendation)).filter(Boolean).slice(0,12)}});

/* ---------- Backup catalog: Jikan (MyAnimeList). Used automatically when AniList can't be reached. ---------- */
const JK="https://api.jikan.moe/v4";
let jkChain=Promise.resolve(),jkLast=0,alDownUntil=0;
function jkGate(){const run=jkChain.then(async()=>{const w=jkLast+380-Date.now();if(w>0)await sleep(w);jkLast=Date.now()});jkChain=run.catch(()=>{});return run}
async function jk(path){await jkGate();const j=await getJSON(JK+path,{timeout:10000,retries:3,backoff:600,headers:{Accept:"application/json"}});return j?.data}
const jkAdult=x=>/^rx/i.test(x?.rating||"")||(x?.genres||[]).some(g=>/hentai|erotica/i.test(g.name));
const jkCard=x=>x&&x.mal_id&&!jkAdult(x)?{id:"mal-"+x.mal_id,cat:"anime",title:x.title_english||x.title||"Untitled",cover:x.images?.jpg?.large_image_url||x.images?.jpg?.image_url,year:x.year||x.aired?.prop?.from?.year||null,score:x.score?Math.round(x.score*10):null,format:x.type==="Movie"?"MOVIE":(x.type||"").toUpperCase(),soon:x.status==="Not yet aired"}:null;
const x0=d=>{const t=Date.parse(d||"");return isNaN(t)?"":new Date(t).toLocaleDateString(undefined,{year:"numeric",month:"long",day:"numeric"})};
const jkUniq=a=>{const s=new Set();return a.filter(x=>x&&!s.has(x.id)&&s.add(x.id))};
const jkBrowse=(sort,n,seas,page=1)=>cached(`jb:${sort}:${n}:${!!seas}:${page}`,300000,async()=>{
 const l=Math.min(n||18,25),qs=`sfw=true&limit=${l}&page=${page}`;
 const path=seas?`/seasons/${seas.year}/${seas.season.toLowerCase()}?${qs}`:sort==="TRENDING_DESC"?`/top/anime?filter=airing&${qs}`:sort==="SCORE_DESC"?`/top/anime?${qs}`:`/top/anime?filter=bypopularity&${qs}`;
 return jkUniq((await jk(path)||[]).map(jkCard))});
const jkSearch=q=>cached("js:"+q.toLowerCase(),120000,async()=>jkUniq((await jk(`/anime?q=${encodeURIComponent(q)}&sfw=true&limit=24`)||[]).map(jkCard)));
const jkDetails=id=>cached("jd:"+id,600000,async()=>{
 const n=String(id).replace(/^mal-/,"");
 const m=await jk(`/anime/${n}/full`);if(!m||jkAdult(m))throw new Error("This title is unavailable");
 const [ch,rc]=await Promise.all([jk(`/anime/${n}/characters`).catch(()=>[]),jk(`/anime/${n}/recommendations`).catch(()=>[])]);
 const c=jkCard(m);
 return{...c,id:"mal-"+n,native:m.title_japanese,romaji:m.title,desc:plain(m.synopsis),banner:null,genres:(m.genres||[]).slice(0,8).map(g=>g.name),studios:(m.studios||[]).slice(0,4).map(x=>x.name),mal:m.mal_id,eps:m.episodes,chaps:null,date:x0(m.aired?.from),status:m.status==="Currently Airing"?"RELEASING":m.status==="Finished Airing"?"FINISHED":"NOT_YET_RELEASED",movie:m.type==="Movie",links:(m.external||[]).filter(x=>x?.url).slice(0,8).map(x=>({url:x.url,site:x.name})),trailer:m.trailer?.youtube_id?{id:m.trailer.youtube_id,site:"youtube"}:null,chars:(ch||[]).slice(0,10).map(e=>({n:e.character?.name,r:e.role,i:e.character?.images?.jpg?.image_url})),recs:jkUniq((rc||[]).slice(0,12).map(e=>jkCard(e.entry)))}});
const viaAl=(fn,fb)=>(...a)=>{const bad=Date.now()<alDownUntil;return(bad?Promise.reject(new Error("skip")):fn(...a)).catch(e=>{if(!bad&&!/unavailable/i.test(e?.message||""))alDownUntil=Date.now()+12e4;return fb(...a)})};
const isMal=id=>String(id).startsWith("mal-");
const browse=(type,sort,n,seas,page)=>viaAl(alBrowse,(t,s,n2,se,pg)=>jkBrowse(s,n2,se,pg))(type,sort,n,seas,page);
const search=viaAl(alSearch,jkSearch);
const details=id=>isMal(id)?jkDetails(id):alDetails(id).catch(e=>{throw e});
const trailerId=m=>{const t=m?.trailer;return t?.id&&String(t.site||'').toLowerCase()==='youtube'&&/^[\w-]{6,15}$/.test(t.id)?t.id:null};


const LANGS={en:"English",ja:"日本語",ko:"한국어",zh:"中文","zh-hk":"繁體中文",es:"Español",fr:"Français",de:"Deutsch",it:"Italiano","pt-br":"Português",pt:"Português",ru:"Русский",tr:"Türkçe",pl:"Polski",vi:"Tiếng Việt",th:"ไทย",id:"Bahasa Indonesia",ar:"العربية"};
const translateCache=new Map();
async function translateText(text,target="en",source="auto"){
 const clean=String(text||"").trim();if(!clean)return "";const key=`${source}:${target}:${clean}`;if(translateCache.has(key))return translateCache.get(key);
 try{const u=new URL(NET.translate);u.search=new URLSearchParams({q:clean,langpair:`${source}|${target}`});const j=await getJSON(u.toString(),{timeout:5000,retries:1});const out=j?.responseData?.translatedText;if(out){translateCache.set(key,out);return out}}catch{}
 return "Translation service unavailable right now.";
}

// Players that push history entries can't take the back button away from the app.
addEventListener("pagehide",()=>{});

/* ---------- Theme (Settings): colours + optional glass / filled / glow ---------- */
const THEME_KEY="moon:theme",HEX=/^#[0-9a-f]{6}$/i;
const PRESETS=[["White","#ffffff","#cfd5e3"],["Gold","#f59e0b","#fde047"],["Violet","#7c5cff","#22d3ee"],["Ocean","#2563eb","#06b6d4"],["Sunset","#f97316","#ec4899"],["Emerald","#10b981","#84cc16"],["Rose","#f43f5e","#a855f7"],["Crimson","#dc2626","#f97316"],["Mono","#64748b","#e2e8f0"]];
const SOLIDS=[["White","#ffffff"],["Gold","#fde047"],["Cyan","#22d3ee"],["Violet","#a78bfa"],["Pink","#f472b6"],["Green","#4ade80"],["Orange","#fb923c"],["Red","#f87171"]];
const INFOS=[["Default","#9a9ab0"],["Soft white","#d4d4e0"],["Silver","#b8c0cc"],["Warm","#c9b79c"],["Cool","#8fb4d9"],["Mint","#8fd1b4"],["Rose","#d9a0b5"],["Dim","#6f6f85"]];
const BGS=[["Black","#000000"],["Slate","#262c38"],["Midnight","#0b1026"],["Plum","#1f1030"],["Forest","#0c2018"],["Wine","#2a0d14"],["Ocean","#08222e"],["Coffee","#231812"]];
const THEME_DEFAULT={a:"#ffffff",b:"#cfd5e3",ac:"#ffffff",mu:"#9a9ab0",glass:false,classic:false,fill:false,glow:false,bg:""};
/* Glass tuning for Liquid glass. glass.js reads them from CSS variables. Version 2 of the key resets the older, stronger settings. */
const GLASS_KEY="moon:glass2";
const GLASS_DEFAULT={lg:{scale:20,spread:.08,rim:.55,frost:8,sat:160}};
const glassGet=()=>{let g={};try{g=JSON.parse(localStorage.getItem(GLASS_KEY))||{}}catch{}return{lg:{...GLASS_DEFAULT.lg,...g.lg}}};
function glassSet(mode,p){const g=glassGet();g[mode]={...g[mode],...p};try{localStorage.setItem(GLASS_KEY,JSON.stringify(g))}catch{}glassApply()}
function glassApply(){const r=document.documentElement,st=r.style,g=glassGet(),c=g.lg;
 st.setProperty("--gl-scale",c.scale);st.setProperty("--gl-spread",c.spread);st.setProperty("--gl-rim",c.rim);
 st.setProperty("--gl-frost",`blur(${g.lg.frost}px) saturate(${g.lg.sat}%)`);
 window.XLGlass?.refresh?.()}
/* A dropdown of sliders under the Liquid glass switch. */
function glassDD(mode){const c=glassGet()[mode],lg=mode==="lg";
 const rows=[["scale","Refraction",0,60,1,c.scale],["spread","Colour fringe",0,.2,.01,c.spread],["rim","Rim light",0,1,.01,c.rim],...(lg?[["frost","Frost blur",0,20,1,c.frost],["sat","Saturation",100,200,5,c.sat]]:[])];
 return `<details class="glass-dd"><summary>${lg?"Liquid glass settings":"Refraction settings"}</summary>${rows.map(([k,l,mn,mx,stp,v])=>`<label class="gl-row"><span>${l}</span><output>${v}</output><input type="range" data-gl="${mode}" data-k="${k}" min="${mn}" max="${mx}" step="${stp}" value="${v}"></label>`).join("")}</details>`}
const themeGet=()=>{try{const t={...THEME_DEFAULT,...JSON.parse(localStorage.getItem(THEME_KEY))},h=(k)=>HEX.test(t[k])?t[k]:THEME_DEFAULT[k];return{a:h("a"),b:h("b"),ac:h("ac"),mu:h("mu"),glass:t.glass===true,fill:t.fill===true,glow:t.glow===true,classic:t.classic===true,bg:HEX.test(t.bg)?t.bg:""}}catch{return{...THEME_DEFAULT}}};
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
function themeApply(t=themeGet()){const r=document.documentElement,st=r.style;st.setProperty("--bt",(lum(t.a)+lum(t.b))/2>.4?"#0a0a0f":"#ffffff");st.setProperty("--b1",t.a);st.setProperty("--b2",t.b);st.setProperty("--ac",t.ac);st.setProperty("--mu",t.mu);r.classList.toggle("lg",t.glass);r.classList.toggle("fill",t.fill);r.classList.toggle("glow",t.glow);r.classList.toggle("classic",t.classic);
 /* Slides are always dark, so a very dark accent would vanish on them. */
 st.setProperty("--on-dark",lum(t.ac)<.12?"#ffffff":t.ac);
 for(const k of["--bg","--neu-surface"])t.bg?st.setProperty(k,t.bg):st.removeProperty(k);
 glassApply();
 bgPhoto()}
/* ---------- Background: a colour or the person's own photo ---------- */
const BG_KEY="moon:bgimg";
function bgPhoto(){
 let src="";try{src=localStorage.getItem(BG_KEY)||""}catch{}
 let el=document.getElementById("xl-bg");
 if(!src.startsWith("data:image/")){el?.remove();document.documentElement.classList.remove("has-photo");return}
 if(!el){el=document.createElement("div");el.id="xl-bg";el.setAttribute("aria-hidden","true");document.body.prepend(el)}
 el.style.backgroundImage=`linear-gradient(#0008,#0008),url("${src}")`;
 document.documentElement.classList.add("has-photo");
}
/* The app's text is light, so a pale colour is darkened until it stays readable. */
function darkEnough(h){let c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));const hex=()=>"#"+c.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");while(lum(hex())>.06)c=c.map(v=>v*.9);return hex()}
/* Photos are shrunk before saving so they fit in this device's storage. */
async function setPhoto(file){
 const img=await createImageBitmap(file),k=Math.min(1,1600/Math.max(img.width,img.height)),c=document.createElement("canvas");
 c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext("2d").drawImage(img,0,0,c.width,c.height);
 localStorage.setItem(BG_KEY,c.toDataURL("image/jpeg",.8));bgPhoto();
}
const clearPhoto=()=>{try{localStorage.removeItem(BG_KEY)}catch{}bgPhoto()};
function themeSet(p){const t={...themeGet(),...p};try{localStorage.setItem(THEME_KEY,JSON.stringify(t))}catch{}themeApply(t);return t}
themeApply();
/* ---------- views ---------- */
const placeholderSVG="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 3 4'%3E%3Crect width='3' height='4' fill='%23101520'/%3E%3Cpath d='M.4 3.4 1.3 2.3l.7.7 1-1.2.6 1.6' fill='none' stroke='%23323a4e' stroke-width='.12'/%3E%3C/svg%3E";
const safeImg=(src,alt="",cls="")=>src?`<img class="${cls}" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(src)}" alt="" data-fallback="1">`:`<div class="ph ${cls}"></div>`;
const cardHTML=c=>`<a class="card" href="#/${c.cat}/${c.id}"><div class="pw${c.soon?" is-soon":""}">${safeImg(c.cover)}${c.score?`<span class="bd">${ic("star")} ${(c.score/10).toFixed(1)}</span>`:""}<span class="ty">${c.cat==="anime"?"Anime":c.cat==="series"?"Series":isFreeId(c.id)?"Free":"Movie"}</span>${c.soon?`<span class="soon">${ic("moon")} Coming soon</span>`:""}</div><b>${esc(c.title)}</b><small>${esc([c.year,c.format&&c.format.replaceAll("_"," ")].filter(Boolean).join(" · "))}</small></a>`;
const rowHTML=(h,a)=>a?.length?`<h2>${h}</h2><div class="row">${a.map(cardHTML).join("")}</div>`:"";
const gridHTML=a=>a.length?`<div class="grid">${a.map(cardHTML).join("")}</div>`:'<p class="empty">Nothing here yet.</p>';
const QUIPS=["Warming up the moon. It's cold up there.","Pretending this takes longer than it does.","Hiding the spoilers. You're welcome.","Asking the servers nicely. Twice.","Counting your \"one more episode\" promises. It's 12.","Buffering your productivity. Already gone.","Reticulating splines. Nobody knows what those are.","Loading, so you can scroll for 40 minutes and rewatch something.","Dusting off the plot holes.","Teaching the moon to fetch.","Skipping the intro you would have skipped anyway.","Fun fact: this loading bar is decorative."];
const loaderScene=()=>'<div class="ml-scene" aria-hidden="true"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><div class="ml-moon"><div class="ml-logo"><img src="icons/icon.png" alt=""></div></div><div class="ml-shadow"></div></div>';
const loading=()=>{const q=[...QUIPS].sort(()=>Math.random()-.5).slice(0,6);app.innerHTML=`<div class="loading-screen mloader" role="status" aria-live="polite">${loaderScene()}<span class="wm ml-wm" aria-label="${APP_NAME}"><b class="x">X</b><i class="d"></i><span class="l">INEMA</span></span><div class="ml-quips">${q.map(x=>`<span>${esc(x)}</span>`).join("")}</div><div class="ml-bar"></div></div><div class="grid">${'<div class="sk c"></div>'.repeat(6)}</div>`};
const fail=e=>app.innerHTML=`<div class="empty error-state"><strong>Xinema couldn't finish that request.</strong><p>${esc(friendlyError(e))}</p><button class="btn g" id="retryView">Retry now</button></div>`;
let settleErr=null;const settle=p=>p.catch(e=>{settleErr=settleErr||e;return[]});
let routeSeq=0;const currentToken=()=>routeSeq;const stale=t=>t!==routeSeq;


async function home(){
 const token=currentToken();loading();
 const ids=["hero","tm","ta","ts","orbit","cont","pick","byw","sa","rm","rs"];let built=false,ok=0,err=null;
 const slot=(k,h)=>{if(stale(token))return;if(!built){built=true;app.innerHTML=`<div class="brand"><span class="wm big" aria-label="${APP_NAME}"><b class="x">X</b><i class="d"></i><span class="l">INEMA</span></span><p>Anime <i></i> Movies <i></i> Series</p></div>`+ids.map(x=>x==="orbit"?'<div id="orbit-dash"></div>':`<div id="h-${x}"></div>`).join("")}const el=$("#h-"+k);if(el)el.innerHTML=h};
 const live=a=>(a||[]).filter(c=>c&&!c.soon);
 const cont=store.get().cont;
 const first=()=>{if(!ok&&cont.length)slot("cont",XLH.topRow("Continue",cont,"Resume"))};
 const jobs=[
  [browse("ANIME","POPULARITY_DESC",20),"ta",a=>XLH.topRow("Top 10 anime",live(a).slice(0,10),"Popular now")],
  [cineCatalog("popular",{}),"tm",a=>XLH.topRow("Top 10 movies",live(a).slice(0,10),"Popular now")],
  [seriesCatalog("popular",{}),"ts",a=>XLH.topRow("Top 10 series",live(a).slice(0,10),"Popular now")],
  [browse("ANIME","POPULARITY_DESC",18,season()),"sa",a=>XLH.topRow("This season",live(a).slice(0,10),"Popular now")],
  [cineCatalog("top",{}),"rm",a=>XLH.topRow("Top rated movies",live(a).slice(0,10),"By score")],
  [seriesCatalog("top",{}),"rs",a=>XLH.topRow("Top rated series",live(a).slice(0,10),"By score")]
 ];
 /* 1. Trending slideshow (its own request; the Jikan backup kicks in if AniList is down) */
 const heroP=XLH.slides().then(a=>{if(!a?.length||stale(token))return;first();ok++;slot("hero",XLH.heroHTML(a));XLH.initHero($("#h-hero"))}).catch(e=>{err=err||e});
 /* 2. Numbered Top 10 rows and the regular rows */
 const rowsP=jobs.map(([p,k,f])=>p.then(r=>{if(r?.length){first();ok++;slot(k,f(r))}}).catch(e=>{err=err||e}));
 /* 3. Tonight's pick: same title for everyone each day, built once the three Top 10 lists are in (fixed order, so the daily pick is stable) */
 const pickP=Promise.all([jobs[0][0],jobs[1][0],jobs[2][0]].map(p=>p.catch(()=>[]))).then(([a,m,s])=>{
  const pool=[...live(a).slice(0,10).map(c=>({c,why:"Top 10 anime"})),...live(m).slice(0,10).map(c=>({c,why:"Top 10 movie"})),...live(s).slice(0,10).map(c=>({c,why:"Top 10 series"}))];
  if(pool.length&&!stale(token)){slot("pick",XLH.pickHTML(pool));XLH.initPick($("#h-pick"),pool)}
 }).catch(()=>{});
 /* 4. Because you like...: recommendations from the last anime you started or saved */
 const last=[...cont,...store.get().saved].find(x=>x&&x.cat==="anime"&&x.id);
 const bywP=last?details(last.id).then(m=>{if(m.recs?.length)slot("byw",XLH.topRow(`Because you like ${m.title}`,m.recs.slice(0,10),"Recommended"))}).catch(()=>{}):Promise.resolve();
 await Promise.all([heroP,...rowsP,pickP,bywP]);
 if(stale(token))return;
 if(!ok)throw err||new Error("Catalog unavailable after automatic retries");
}
async function searchView(q){
 const token=currentToken();$("#q").value=q;if(q.trim().length<2){app.innerHTML='<p class="empty">Type at least 2 characters.</p>';return}
 loading();const t=q.trim();
 const[an,mv,fr,sr]=await Promise.all([settle(search(t)),settle(cineCatalog("popular",{search:t})),settle(iaSearch({q:t,rows:20})),settle(seriesCatalog("popular",{search:t}))]);
 if(stale(token))return;
 if(!an.length&&!mv.length&&!fr.length&&!sr.length&&settleErr&&!navigator.onLine)throw settleErr;
 app.innerHTML=`<h2>Anime</h2>${gridHTML(an.filter(x=>x.cat==="anime"))}<h2>Movies</h2>${gridHTML(mv)}${sr.length?`<h2>Series</h2>${gridHTML(sr)}`:""}${fr.length?`<h2>Free full movies</h2>${gridHTML(fr)}`:""}`;
}
async function detail(cat,id){
 const token=currentToken();loading();const m=await details(id);if(stale(token))return;const saved=store.has(cat,id),official=(m.links||[]).filter(x=>x?.url).slice(0,8),tid=trailerId(m);
 const soon=m.status==="NOT_YET_RELEASED",action=soon?`<button class="btn" type="button" disabled>${ic("moon")} Coming soon</button>`:`<a class="btn" href="#/watch/${id}">${ic("play")} Watch</a>`;
 app.innerHTML=`<div class="bn" style="--im:url('${esc(m.banner||m.cover||placeholderSVG)}')"></div><div class="det">${m.cover?safeImg(m.cover,"", "ph"):''}<div><h1 class="dt">${esc(m.title)}</h1><p class="mu">${esc([m.native,m.year,m.format,m.status,m.eps&&m.eps+" eps"].filter(Boolean).join(" · "))}</p><div class="tags">${m.genres.map(g=>`<span>${esc(g)}</span>`).join("")}</div>${action}<button class="btn g" id="sv">${saved?ic("check")+" Saved":"Save"}</button><div class="xl-download-area"><button class="btn g" id="xlDlBtn" type="button">↓ Download</button><div class="xl-download-results" id="xlDlResults" hidden aria-live="polite"></div></div></div></div>${soon?soonBlock(m.date,"title"):""}<h2>About</h2><p style="white-space:pre-line;max-width:70ch" id="desc">${esc(m.desc)||"No description."}</p>${m.desc?`<div class="translation-box"><div class="translation-head"><span>Quick translation</span><button class="translate-btn" id="translateDesc">Translate to English</button></div><div class="translation-text">Translate the catalog description on demand.</div></div>`:""}${m.studios.length?`<p class="mu">Studio: ${esc(m.studios.join(", "))}</p>`:""}${official.length?`<div class="tags official-links">${official.map(x=>`<a class="btn g" data-ext="1" target="_blank" rel="noopener noreferrer nofollow" href="${esc(x.url)}">${esc(x.site||"Official")}</a>`).join("")}</div>`:""}${cat==="anime"?'<div id="xlRate" class="xr-wrap"></div>':""}${m.chars.length?`<h2>Characters</h2><div class="row">${m.chars.map(c=>`<div class="card">${safeImg(c.i)}<b>${esc(c.n)}</b><small>${esc(c.r||"")}</small></div>`).join("")}</div>`:""}${rowHTML("More like this",m.recs)}`;
 const sv=$("#sv");if(sv)sv.onclick=e=>{const on=store.toggle({cat,id,title:m.title,cover:m.cover});e.currentTarget.innerHTML=on?ic("check")+" Saved":"Save"};
 if(window.XLDownloads)window.XLDownloads.mount($("#xlDlBtn"),$("#xlDlResults"),{title:m.title,year:m.year,category:cat});
 if(cat==="anime"&&window.XLRate)window.XLRate.mount(m,id);const td=$("#translateDesc");if(td)td.onclick=async()=>{td.disabled=true;td.textContent="Translating…";const out=td.closest(".translation-box").querySelector(".translation-text");out.textContent=await translateText(m.desc,"en","auto");td.textContent="Translated"};
}
async function watch(id){
 const token=currentToken();loading();const m=await details(id);if(stale(token))return;
 if(m.status==="NOT_YET_RELEASED"){app.innerHTML=`<a class="back" href="#/anime/${id}">${ic("arrow")} ${esc(m.title)}</a><h2>${esc(m.title)}</h2>${soonBlock(m.date,"title")}`;return}
 await animeWatch(id,m,token);
}

/* ---------- Image error handling (inline onerror is blocked by the page CSP, so it is delegated) ---------- */
addEventListener("error",e=>{
 const el=e.target;if(!el||el.tagName!=="IMG")return;
 if(el.dataset.fallback&&!el.dataset.fb){el.dataset.fb="1";el.src=placeholderSVG}
},true);
app.addEventListener("click",e=>{const t=e.target.closest?.(".trailer .play-big");if(t)mountTrailer(t.closest(".trailer"))});
// Warm the next page: start loading a title's details as soon as a finger/mouse lands on its card.
const warmed=new Set();
function warmCard(e){const l=e.target.closest?.("a.card");if(!l)return;const h=l.getAttribute("href")||"";if(warmed.has(h))return;warmed.add(h);const m=/^#\/(anime|series|movie)\/(.+)$/.exec(h);if(!m)return;const id=decodeURIComponent(m[2]);
 try{if(m[1]==="anime")details(id).catch(()=>{});else if(m[1]==="series")seriesMeta(id).catch(()=>{});else if(/^tt\d+$/.test(id))cineMeta(id).catch(()=>{})}catch{}}
app.addEventListener("pointerdown",warmCard,{passive:true});app.addEventListener("pointerover",e=>{if(e.pointerType==="mouse")warmCard(e)},{passive:true});
addEventListener("unhandledrejection",e=>{console.warn("Xinema:",e.reason);e.preventDefault()});

function library(){
 const s=store.get(),f=a=>a.map(x=>({...x}));
 app.innerHTML=`<h2>Continue</h2>${gridHTML(f(s.cont))}<h2>Saved</h2>${gridHTML(f(s.saved))}${window.libExtrasHTML?window.libExtrasHTML():""}`;
}

let savedFilter="all";
function savedView(){
 const s=store.get().saved,F=[["all","All"],["anime","Anime"],["movie","Movies"],["series","Series"]];
 const n=k=>k==="all"?s.length:s.filter(x=>x.cat===k).length;
 const list=savedFilter==="all"?s:s.filter(x=>x.cat===savedFilter);
 app.innerHTML=`<section class="saved-page"><h1>Saved</h1><p class="mu">${s.length?`${s.length} saved title${s.length===1?"":"s"}, kept on this device.`:"Everything you save shows up here."}</p>
  ${s.length?`<div class="chips" id="savedChips">${F.map(([k,t])=>`<button type="button" class="${k===savedFilter?"on":""}" data-f="${k}">${t} · ${n(k)}</button>`).join("")}</div>`:""}
  ${s.length?(list.length?gridHTML(list.map(x=>({...x}))):'<p class="empty">Nothing saved in this category yet.</p>'):`<div class="saved-empty">${ic("moon")}<b>Nothing saved yet</b><span>Open any anime, movie or series and tap <b>Save</b>. It will appear here.</span><span class="chips"><a href="#/anime">Browse anime</a><a href="#/movies">Browse movies</a><a href="#/series">Browse series</a></span></div>`}</section>`;
 const c=$("#savedChips");if(c)c.onclick=e=>{const b=e.target.closest("button[data-f]");if(!b)return;savedFilter=b.dataset.f;savedView()};
}

let setTab="menu";
const SET_TABS=[["account","Account"],["style","Style"],["background","Background"],["buttons","Buttons"],["accent","Accent"],["info","Info colour"],["data","Data"],["report","Report"],["about","About"]];
const switchRow=(id,label,hint,on)=>`<div class="set-row"><label for="${id}">${label}<small>${hint}</small></label><span class="switch"><input type="checkbox" id="${id}" ${on?"checked":""}><span></span></span></div>`;
const swatchGrid=(id,list,cur)=>`<div class="swatches" id="${id}">${list.map(([n,c])=>`<button type="button" class="swatch${c.toLowerCase()===cur.toLowerCase()?" on":""}" data-c="${c}" style="--s1:${c};--s2:${c}"><i></i>${n}</button>`).join("")}</div>`;
function settingsView(){
 const menu=setTab==="menu",cur=SET_TABS.find(([k])=>k===setTab);
 const head=menu?`<h1>Settings</h1><p class="mu">Make ${APP_NAME} yours. Everything is saved on this device.</p>`
  :`<button type="button" class="btn g set-back" data-t="menu">&lsaquo; Settings</button><h1>${cur?cur[1]:"Settings"}</h1>`;
 const SET_MENU={account:["star","Account","Profile, stats and level on this device"],style:["sliders","Style","Filled or outlined buttons, liquid glass and motion"],background:["film","Background","Background colour or your own photo"],buttons:["check","Buttons","Main and second button colours"],accent:["bolt","Accent","Colour for icons, chips and borders"],info:["tv","Info colour","Colour of secondary text"],data:["refresh","Data","Clear saved titles and cached catalog"],about:["film","About","Version, sources and credits"],report:["bolt","Report a problem","Playback, wrong info, layout, updates and more"]};
 const list=menu?`<div class="set-menu">${SET_TABS.map(([k])=>{const [icon,n,d]=SET_MENU[k]||["star",k,""];return `<button type="button" class="set-menu-btn" data-t="${k}"><span class="sm-ic">${ic(icon)}</span><span class="sm-txt"><b>${n}</b><small>${d}</small></span><span class="sm-go">${ic("right")}</span></button>`}).join("")}</div>`:"";
 app.innerHTML=`<section class="set-page">${head}${list}<div id="setBody"></div></section>`;
 app.querySelector(".set-page").onclick=e=>{const b=e.target.closest("button[data-t]");if(!b)return;setTab=b.dataset.t;settingsView()};
 if(!menu)settingsBody();
}
const previewHTML=()=>`<div class="set-card preview-card"><h2>Preview</h2><div class="preview-row"><button class="btn" type="button">${ic("play")} Primary</button><button class="btn g" type="button">${ic("check")} Secondary</button><span class="chips" style="margin:0"><a class="on" href="#/settings">Active</a><a href="#/settings">Chip</a></span></div></div>`;
function settingsBody(){
 const t=themeGet(),body=$("#setBody");let h="";
 if(setTab==="account")h=`<div id="acctBox"></div>`;
 else if(setTab==="style")h=`<div class="set-card"><h2>Button style</h2><p class="mu">Buttons are outlined by default: only the border is coloured.</p>
  ${switchRow("classicT","Classic outlined look","Turn off the soft neumorphic style and use the old outlined buttons",t.classic)}
  ${switchRow("fillT","Filled buttons","Colour the whole button instead of only its border",t.fill)}
  ${switchRow("glassT","Pure liquid glass","Clear glass bars, slideshow arrows and buttons with a real light edge",t.glass)}
  ${glassDD("lg")}
  ${switchRow("glowT","Border glow","A soft glow around coloured borders",t.glow)}
  <div class="set-row"><span></span><button class="btn g" id="resetTheme" type="button">Reset appearance</button></div></div>
  <div class="set-card"><h2>Motion &amp; effects</h2><p class="mu">3D depth, hover details and celebrations. All of them follow your accent colour.</p>${window.fxSettingsHTML?window.fxSettingsHTML():""}</div>${previewHTML()}`;
 else if(setTab==="background")h=`<div class="set-card"><h2>Background colour</h2><p class="mu">Pale colours are darkened so text stays readable.</p>
  ${swatchGrid("bgSw",BGS,t.bg||"")}<div class="set-row"><label for="cBg">Custom colour</label><input type="color" id="cBg" value="${t.bg||"#262c38"}"></div>
  <div class="set-row"><span></span><button class="btn g" id="bgDefault" type="button">Default colour</button></div></div>
  <div class="set-card"><h2>Background photo</h2><p class="mu">Your photo stays on this device. It is dimmed behind the app.</p>
  <div class="set-row"><label for="bgFile">Choose a photo</label><input type="file" id="bgFile" accept="image/*"></div>
  <p class="mu" id="bgMsg" role="status"></p><div class="set-row"><span></span><button class="btn g" id="bgRemove" type="button">Remove photo</button></div></div>`;
 else if(setTab==="buttons")h=`<div class="set-card"><h2>Button colour</h2><p class="mu">Picks the border and icon colour together, plus a second colour for filled buttons.</p>
  <div class="swatches" id="swatches">${PRESETS.map(([n,a,b])=>`<button type="button" class="swatch${t.a.toLowerCase()===a&&t.b.toLowerCase()===b?" on":""}" data-a="${a}" data-b="${b}" style="--s1:${a};--s2:${b}"><i></i>${n}</button>`).join("")}</div>
  <div class="set-row"><label for="cA">Main colour</label><input type="color" id="cA" value="${t.a}"></div>
  <div class="set-row"><label for="cB">Second colour<small>Used for filled gradients</small></label><input type="color" id="cB" value="${t.b}"></div></div>${previewHTML()}`;
 else if(setTab==="accent")h=`<div class="set-card"><h2>Accent colour</h2><p class="mu">Colour of icons and of the button, chip and tab borders. They change together. Default is white.</p>
  ${swatchGrid("accSw",SOLIDS,t.ac)}<div class="set-row"><label for="cAc">Custom accent</label><input type="color" id="cAc" value="${t.ac}"></div>
  </div>${previewHTML()}`;
 else if(setTab==="info")h=`<div class="set-card"><h2>Info colour</h2><p class="mu">Colour of secondary text: descriptions, years, hints and inactive tab labels.</p>
  ${swatchGrid("infSw",INFOS,t.mu)}<div class="set-row"><label for="cMu">Custom info colour</label><input type="color" id="cMu" value="${t.mu}"></div>
  <p class="mu" style="margin-top:16px">This is sample info text, like a title's year or description.</p></div>`;
 else if(setTab==="data")h=`<div class="set-card"><h2>Data</h2><p class="mu">Your Library and watch progress live only on this device.</p>
  <div class="set-row"><label>Saved titles &amp; continue watching</label><button class="btn g" id="clrLib" type="button">Clear</button></div>
  <div class="set-row"><label>Cached catalog data</label><button class="btn g" id="clrCache" type="button">Clear cache</button></div></div>`;
 else if(setTab==="report")h=window.xlReportHTML?window.xlReportHTML():"";
 else h=`<div class="set-card about"><div class="info-logo"><img src="icons/icon.png" alt=""></div><h2>${APP_NAME}</h2><p class="mu">Anime, movies &amp; series.</p>
  <div class="info-card"><p><b>OWNER :</b> HAISAM</p><p><b>INSTAGRAM :</b> <a href="https://www.instagram.com/haisam.munir" target="_blank" rel="noopener noreferrer">@haisam.munir</a></p><p><a class="btn g" href="https://www.instagram.com/haisam.munir" target="_blank" rel="noopener noreferrer">Open Instagram</a></p><p><b>MADE IN 2026</b></p><p class="mu">${APP_NAME} uses public endpoints and does not require an account.</p></div>
  <div class="info-card"><div class="set-row"><label>App version<small id="verTxt">${window.xlBuild?"Build "+window.xlBuild:"Web version"}</small></label><button class="btn g" id="chkUpd" type="button">Check for updates</button></div></div>
  <h2>Sources</h2><ul class="info-list"><li>Anime catalog: AniList, with Jikan (MyAnimeList) as automatic backup.</li><li>Movie &amp; series catalog: Cinemeta and AnyPlay public APIs (no API key).</li><li>Playback: third-party streaming embeds; availability may vary by title and region.</li><li>Download lookup uses Internet Archive items whose metadata declares a Public Domain or Creative Commons license. Results depend on availability.</li><li>Parallel requests plus in-memory and service-worker caching.</li></ul></div>`;
 body.innerHTML=h;
 if(setTab==="report")window.xlReportBind?.(body);
 const cu=$("#chkUpd");if(cu)cu.onclick=async()=>{cu.disabled=true;cu.textContent="Checking...";const m=await(window.xlCheckUpdate?window.xlCheckUpdate(true):"");cu.disabled=false;cu.textContent="Check for updates";if(m)$("#verTxt").textContent=m};
 if(setTab==="account"&&window.accountView)window.accountView($("#acctBox"));
 const on=(id,ev,fn)=>{const el=$("#"+id);if(el)el[ev]=fn};
 on("fillT","onchange",e=>themeSet({fill:e.target.checked}));on("glassT","onchange",e=>themeSet({glass:e.target.checked}));on("classicT","onchange",e=>themeSet({classic:e.target.checked}));on("glowT","onchange",e=>themeSet({glow:e.target.checked}));if(window.fxSettingsBind)window.fxSettingsBind();
 on("resetTheme","onclick",()=>{clearPhoto();try{localStorage.removeItem(GLASS_KEY)}catch{}themeSet(THEME_DEFAULT);settingsBody()});
 document.querySelectorAll("input[data-gl]").forEach(inp=>inp.addEventListener("input",()=>{glassSet(inp.dataset.gl,{[inp.dataset.k]:parseFloat(inp.value)});inp.previousElementSibling.textContent=inp.value}));
 on("bgSw","onclick",e=>{const b=e.target.closest(".swatch");if(b){themeSet({bg:b.dataset.c});settingsBody()}});on("cBg","onchange",e=>{themeSet({bg:darkEnough(e.target.value)});settingsBody()});
 on("bgDefault","onclick",()=>{themeSet({bg:""});settingsBody()});
 on("bgFile","onchange",async e=>{const f=e.target.files?.[0];if(!f)return;const msg=$("#bgMsg");msg.textContent="Saving…";try{await setPhoto(f);msg.textContent="Photo set."}catch{msg.textContent="That photo couldn't be used. Try a JPG or PNG, or a smaller one."}});
 on("bgRemove","onclick",()=>{clearPhoto();$("#bgMsg").textContent="Photo removed."});
 on("swatches","onclick",e=>{const b=e.target.closest(".swatch");if(!b)return;themeSet({a:b.dataset.a,b:b.dataset.b,ac:b.dataset.a});settingsBody()});
 on("cA","oninput",e=>themeSet({a:e.target.value,ac:e.target.value}));on("cB","oninput",e=>themeSet({b:e.target.value}));
 on("accSw","onclick",e=>{const b=e.target.closest(".swatch");if(b){themeSet({ac:b.dataset.c,a:b.dataset.c});settingsBody()}});on("cAc","oninput",e=>themeSet({ac:e.target.value,a:e.target.value}));
  on("infSw","onclick",e=>{const b=e.target.closest(".swatch");if(b){themeSet({mu:b.dataset.c});settingsBody()}});on("cMu","oninput",e=>themeSet({mu:e.target.value}));
 on("clrLib","onclick",e=>{if(confirm("Clear saved titles and continue watching on this device?")){store.put({cont:[],saved:[]});e.target.textContent="Cleared"}});
 on("clrCache","onclick",async e=>{try{Object.keys(localStorage).filter(k=>k.startsWith(SNAP)).forEach(k=>localStorage.removeItem(k));memo.clear();if(window.caches)for(const k of await caches.keys())if(k.endsWith("-data"))await caches.delete(k)}catch{}e.target.textContent="Cleared"});
}

/* ---------- Anime tab ---------- */
const FILTERS={
 anime:[["trending","Trending",()=>["TRENDING_DESC"]],["season","This season",()=>["POPULARITY_DESC",season()]],["popular","Popular",()=>["POPULARITY_DESC"]],["top","Top rated",()=>["SCORE_DESC"]]]
};
async function catalogTab(cat,q){
 const token=currentToken();const list=FILTERS[cat],cur=list.find(f=>f[0]===q.get("f"))||list[0],type=cat.toUpperCase(),[sort,seas]=cur[2]();
 app.innerHTML=`<h1 class="ph-title">Anime</h1><div class="chips">${list.map(f=>`<a class="${f===cur?"on":""}" href="#/${cat}?f=${f[0]}">${f[1]}</a>`).join("")}</div>${cat==="anime"?`<a class="rk-link" href="#/rankings">${ic("star")} Rankings</a>`:""}<div class="grid" id="cg"></div><p class="empty" id="cs2">Loading…</p><button class="btn g more" id="cm" hidden>Load more</button>`;
 let page=1;const grid=$("#cg"),st=$("#cs2"),btn=$("#cm"),seen=new Set(),PER=30;
 async function load(){if(stale(token))return;btn.hidden=true;st.hidden=false;st.innerHTML=`<span class="inline-loader"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Loading… (allegedly)</span>`;try{const items=(await browse(type,sort,PER,seas,page)).filter(x=>!seen.has(x.id));if(stale(token))return;items.forEach(x=>seen.add(x.id));grid.insertAdjacentHTML("beforeend",items.map(cardHTML).join(""));st.hidden=seen.size>0;if(!seen.size)st.textContent="Nothing here yet.";btn.hidden=items.length===0&&page>1;page++;btn.textContent="Load more"}catch(e){if(stale(token))return;st.hidden=false;console.error(e);st.textContent=friendlyError(e);btn.hidden=false;btn.textContent="Retry"}}
 btn.onclick=load;await load();
}

/* ---------- router ---------- */
async function route(){
 routeSeq++;const token=currentToken();stopLab();
 const[path,qs]=(location.hash.slice(1)||"/").split("?"),q=new URLSearchParams(qs||""),p=path.split("/").filter(Boolean);
 if(p[0]==="manga"||p[0]==="read"){location.replace("#/movies");return}
 if(p[0]!=="search")$("#q").value="";
 const tab=!p.length?"home":({anime:"anime",watch:"anime",rankings:"anime",movies:"movies",movie:"movies",series:"series",settings:"settings",info:"settings",saved:"saved"})[p[0]]||"";
 document.querySelectorAll("#tabs a").forEach(x=>x.classList.toggle("on",x.dataset.t===tab));
 try{
  if(!p.length)await home();else if(p[0]==="saved")savedView();else if(p[0]==="search")await searchView(q.get("q")||"");else if(p[0]==="anime"&&!p[1])await catalogTab("anime",q);else if(p[0]==="anime")await detail("anime",p[1]);else if(p[0]==="movies")await moviesTab(q);else if(p[0]==="series"&&!p[1])await seriesTab(q);else if(p[0]==="series")await seriesView(decodeURIComponent(p.slice(1).join("/")));else if(p[0]==="movie"&&p[1])await movieView(decodeURIComponent(p.slice(1).join("/")));else if(p[0]==="calendar")await window.calendarView();else if(p[0]==="watch")await watch(p[1],q);else if(p[0]==="settings"||p[0]==="info")settingsView();else if(p[0]==="library")library();else if(p[0]==="rankings")window.XLRate?.rankings();else if(p[0]==="profile"&&window.profileView)window.profileView();else location.hash="#/";
 }catch(e){console.error(e);if(stale(token))return;fail(e);const r=$("#retryView");if(r)r.onclick=()=>route()}
}
/* Header search: one button opens a drop-down field; Escape, a tap outside or a new page closes it. */
const sBtn=$("#sbtn"),sBox=$("#sf");
const setSearch=open=>{if(!sBtn)return;sBox.hidden=!open;sBtn.setAttribute("aria-expanded",String(open));if(open)$("#q").focus()};
/* An older cached index.html has no search button: never let that stop the router. */
if(sBtn)sBtn.onclick=()=>setSearch(sBox.hidden);
addEventListener("keydown",e=>{if(e.key==="Escape"&&!sBox.hidden)setSearch(false)});
document.addEventListener("pointerdown",e=>{if(!sBox.hidden&&!e.target.closest?.("#top"))setSearch(false)});
$("#sf").onsubmit=e=>{e.preventDefault();setSearch(false);location.hash="#/search?q="+encodeURIComponent($("#q").value)};
addEventListener("hashchange",()=>setSearch(false));
addEventListener("hashchange",()=>{route();scrollTo(0,0)});
/* The other deferred scripts define some pages (calendar, rankings, profile): route after all have run. */
addEventListener("DOMContentLoaded",route,{once:true});
/* The Windows app already has its files inside the .exe, so a service worker there only serves stale copies.
   Windows serves them from http://xlunar.localhost, which would otherwise pass the "http" test. */
if("serviceWorker"in navigator&&location.protocol.startsWith("http")){
 if(location.hostname==="xlunar.localhost"){
  navigator.serviceWorker.getRegistrations().then(async regs=>{
   if(!regs.length)return;
   await Promise.all(regs.map(r=>r.unregister()));
   for(const k of await caches.keys())await caches.delete(k);
   location.reload();
  }).catch(()=>{});
 }else addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));
}

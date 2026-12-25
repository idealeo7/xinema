"use strict";
/* Xinema ratings (anime): your own score out of 10 for a title or a whole franchise, the franchise strip
   (release date or story order), episode reactions, and your rankings.
   Everything is stored on this device. Franchise links come from AniList relations.
   Loaded after app.js and uses its globals: gql, cached, title, ic, esc, safeImg, app. */
(()=>{
const RK="xl:ratings",EK="xl:reactions";
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch{return d}};
const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const ratings=()=>read(RK,{});
const reactions=()=>read(EK,{});

const TV=new Set(["TV","TV_SHORT"]),SPECIAL=new Set(["SPECIAL","OVA","ONA","MUSIC"]);
const FR_TYPES=new Set(["PREQUEL","SEQUEL","PARENT","SIDE_STORY","SPIN_OFF","ALTERNATIVE","SUMMARY","FULL_STORY"]);
const TIERS=[[9.5,"Masterpiece"],[9,"Legendary"],[8,"Great"],[7,"Good"],[5.5,"Mixed"],[4,"Meh"],[-1,"Rough"]];
const tierOf=s=>TIERS.find(([min])=>s>=min)[1];
const heat=s=>`hsl(${Math.round(Math.min(10,Math.max(0,s))*12)} 72% 46%)`;   // 1 = red (Rough) to 10 = green (Insane)
const fmt2=s=>Number(s).toFixed(2);
const round2=x=>Math.round(x*100)/100;
const fmtFormat=f=>f?String(f).replaceAll("_"," "):"";
const kindOf=f=>f==="MOVIE"?"movie":SPECIAL.has(f)?"special":"tv";
const dkey=(d,y)=>(d?.year||y||9999)*10000+(d?.month||12)*100+(d?.day||28);
const keyOf=(scope,target,root)=>scope==="franchise"?`f:${root}`:`s:${target}`;

/* ---------- franchise (AniList relations, a few hops at most) ---------- */
const NODE_Q=`query($id:Int){Media(id:$id){id type format isAdult startDate{year month day} seasonYear averageScore episodes coverImage{large} title{english romaji native userPreferred} relations{edges{relationType node{id type format isAdult startDate{year month day} seasonYear averageScore episodes coverImage{large} title{english romaji native userPreferred}}}}}}`;
const slimMedia=m=>({id:String(m.id),title:title(m.title)||"Untitled",cover:m.coverImage?.large||"",format:m.format||"",year:m.seasonYear||m.startDate?.year||"",start:dkey(m.startDate,m.seasonYear),score:m.averageScore||0,eps:m.episodes||0});
const fetchNode=id=>cached("frn:"+id,600000,()=>gql(NODE_Q,{id:Number(id)}).then(d=>d.Media||null));

async function franchise(id){
 const items=new Map(),pre=new Map(),done=new Set(),queue=[String(id)];
 while(queue.length&&done.size<8){
  const cur=queue.shift();if(done.has(cur))continue;done.add(cur);
  let m=null;try{m=await fetchNode(cur)}catch{}
  if(!m||m.isAdult)continue;
  if(!items.has(cur))items.set(cur,slimMedia(m));
  for(const e of m.relations?.edges||[]){
   const n=e.node;
   if(!n||n.type!=="ANIME"||n.isAdult||!FR_TYPES.has(e.relationType))continue;
   const nid=String(n.id);
   if(!items.has(nid))items.set(nid,slimMedia(n));
   if(e.relationType==="PREQUEL"){if(!pre.has(cur))pre.set(cur,new Set());pre.get(cur).add(nid)}
   if(!done.has(nid)&&!queue.includes(nid))queue.push(nid);
  }
 }
 return{items,pre};
}
/* Story depth: how many prequels sit before a title in the franchise (0 = the first story). */
function storyDepth(items,pre){
 const depth=new Map();
 const calc=(x,stack)=>{
  if(depth.has(x))return depth.get(x);
  if(stack.has(x))return 0;
  stack.add(x);
  const ps=[...(pre.get(x)||[])].filter(p=>items.has(p));
  const d=ps.length?1+Math.max(...ps.map(p=>calc(p,stack))):0;
  depth.set(x,d);return d;
 };
 for(const k of items.keys())calc(k,new Set());
 return depth;
}

/* ---------- state for the open title ---------- */
let S=null,seq=0;

async function mount(m,id){
 const box=document.getElementById("xlRate");if(!box)return;
 const token=++seq,sid=String(id);
 const self={id:sid,title:m.title||"Untitled",cover:m.cover||"",format:m.format||"",year:m.year||"",start:dkey(null,parseInt(m.year)||9999),score:m.score||0,eps:m.eps||0,next:m.next||0};
 S={id:sid,m,items:new Map([[sid,self]]),depth:new Map([[sid,0]]),root:sid,target:sid,scope:"season",kinds:{movie:true,special:false},sort:"release",ep:null,draft:undefined};
 box.onclick=onClick;box.onchange=onChange;box.oninput=onInput;
 paint();
 if(!/^\d+$/.test(sid))return;
 try{
  const{items,pre}=await franchise(sid);
  if(token!==seq||!box.isConnected)return;
  if(!items.has(sid))items.set(sid,self);
  S.items=items;
  S.depth=storyDepth(items,pre);
  S.root=[...items.values()].sort((a,b)=>a.start-b.start)[0].id;
  paint();
 }catch{}
}

const seasonList=()=>[...S.items.values()].filter(x=>TV.has(x.format)).sort((a,b)=>a.start-b.start);
const savedFor=()=>ratings()[keyOf(S.scope,S.target,S.root)];

function paint(){
 const box=document.getElementById("xlRate");if(!box||!S)return;
 box.innerHTML=ratingHTML()+franchiseHTML()+episodesHTML();
}

function ratingHTML(){
 const franchiseOn=S.items.size>1,saved=savedFor(),v=S.draft??(saved?saved.score:5);
 const tgt=S.items.get(S.target)||S.items.get(S.id)||{title:S.m.title};
 const seasons=seasonList();
 if(S.scope==="season"&&!seasons.some(x=>x.id===S.target)&&S.items.get(S.target))seasons.push(S.items.get(S.target));
 const scope=franchiseOn?`<div class="xr-scope" role="group" aria-label="Rating scope"><button type="button" data-scope="franchise" class="${S.scope==="franchise"?"on":""}">Whole franchise</button><button type="button" data-scope="season" class="${S.scope==="season"?"on":""}">Each season</button></div>`:"";
 const seasonSel=(S.scope==="season"&&seasonList().length>1)?`<label class="xr-target">Season <select id="xrTarget" class="xr-sel">${seasons.map(x=>`<option value="${esc(x.id)}"${x.id===S.target?" selected":""}>${esc(x.title)}</option>`).join("")}</select></label>`:"";
 const state=saved?`Rated ${fmt2(saved.score)} · ${saved.scope==="franchise"?"whole franchise":"this season"}`:"Not rated yet";
 const placed=Object.values(ratings()).sort((a,b)=>b.score-a.score||(b.at||0)-(a.at||0));
 const list=placed.length?`<ul class="xr-list">${placed.map(r=>`<li class="xr-item"><a class="xr-thumb" href="#/anime/${esc(r.id)}" aria-label="${esc(r.title)}">${safeImg(r.cover)}</a><div class="xr-it-t"><b>${esc(r.title)}</b><small>${r.scope==="franchise"?"Whole franchise":"Season"} · ${esc(tierOf(r.score))}</small></div><span class="xr-sc">${fmt2(r.score)}</span><button type="button" class="xr-ico" data-edit="${esc(r.key)}" aria-label="Edit rating">${ic("sliders")}</button><button type="button" class="xr-ico" data-del="${esc(r.key)}" aria-label="Remove rating">${ic("trash")}</button></li>`).join("")}</ul>`:`<p class="xr-empty">Nothing placed yet. Rate a title and it shows up here, in order.</p>`;
 return `<section class="xr" aria-label="Your rating">
  <div class="xr-top"><div><span class="xr-k">YOUR RATING</span><h3>${esc(tgt.title||S.m.title)}</h3></div>${scope}</div>
  ${seasonSel}
  <div class="xr-val"><b id="xrVal">${fmt2(v)}</b><span class="xr-tag" id="xrTag">${tierOf(v)}</span><small>${state}</small></div>
  <input id="xrRange" type="range" min="0" max="10" step="0.05" value="${v}" style="--p:${v*10}%" aria-label="Score out of 10">
  <div class="xr-ticks"><span>0</span><span>5</span><span>10</span></div>
  <div class="xr-act"><button class="btn" type="button" data-submit>${ic("check")} Submit rating</button><button class="btn g" type="button" data-cancel>Cancel</button>${saved?`<button class="btn g" type="button" data-del="${esc(saved.key)}">Remove</button>`:""}</div>
  <div class="xr-placed"><h3>Your placements</h3>${list}</div>
 </section>`;
}

function franchiseHTML(){
 if(S.items.size<2)return"";
 const r=ratings(),k=S.kinds;
 const arr=[...S.items.values()].filter(x=>{const t=kindOf(x.format);return x.id===S.id||t==="tv"||k[t]});
 arr.sort(S.sort==="story"?(a,b)=>(S.depth.get(a.id)||0)-(S.depth.get(b.id)||0)||a.start-b.start:(a,b)=>a.start-b.start);
 const cards=arr.map(x=>{
  const here=x.id===S.id,mine=r[`s:${x.id}`]?.score??r[`f:${S.root}`]?.score;
  return `<a class="xr-fc${here?" is-here":""}" href="#/anime/${esc(x.id)}">${safeImg(x.cover)}${here?'<span class="xr-here">You are here</span>':""}${mine!=null?`<span class="xr-my">${fmt2(mine)}</span>`:""}<b>${esc(x.title)}</b><small>${esc([x.year,fmtFormat(x.format)].filter(Boolean).join(" · "))}</small></a>`;
 }).join("");
 return `<section class="xr-fr" aria-label="Franchise">
  <div class="xr-fr-head"><h2>Franchise</h2>
   <div class="xr-seg" role="group" aria-label="Sort order"><button type="button" data-sort="release" class="${S.sort==="release"?"on":""}">Release date</button><button type="button" data-sort="story" class="${S.sort==="story"?"on":""}">Story order</button></div>
   <label class="xr-chk"><input type="checkbox" data-kind="movie"${k.movie?" checked":""}> Movies</label>
   <label class="xr-chk"><input type="checkbox" data-kind="special"${k.special?" checked":""}> Specials</label>
  </div>
  <div class="xr-fr-row">${cards}</div>
 </section>`;
}

function episodesHTML(){
 const m=S.m,count=m.format==="MOVIE"?0:(m.eps||(m.next?m.next-1:0)||0);
 if(count<1)return"";
 const R=reactions()[S.id]||{},n=Math.min(count,200),vals=Object.values(R).filter(Number.isFinite);
 const avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0;
 const tiles=Array.from({length:n},(_,i)=>{const e=i+1,s=R[e];return `<button type="button" class="xr-tile${s?" is-rated":""}${S.ep===e?" open":""}" data-ep="${e}"${s?` style="background:${heat(s)}"`:""} aria-label="Episode ${e}${s?`, rated ${s}`:""}">${e}</button>`}).join("");
 const panel=S.ep?`<div class="xr-pick"><b>Episode ${S.ep}</b>${Array.from({length:10},(_,i)=>{const v=i+1;return `<button type="button" data-epv="${v}" style="background:${heat(v)}"${R[S.ep]===v?' class="on"':""} aria-label="Rate ${v}">${v}</button>`}).join("")}<button type="button" class="clr" data-epv="0">Clear</button></div>`:"";
 const sum=vals.length?`You rated ${vals.length} of ${count} episodes · average ${fmt2(avg)}`:`Tap an episode to see how it landed. Saved on this device only${count>n?`; the first ${n} are shown`:""}.`;
 return `<section class="xr-ep" aria-label="Episode reactions">
  <div class="xr-ep-head"><h2>Episode reactions</h2><div class="xr-legend"><span>Rough</span><i></i><span>Insane</span></div></div>
  <p class="xr-sum">${esc(sum)}</p>
  <div class="xr-grid">${tiles}</div>${panel}
 </section>`;
}

/* ---------- actions (event delegation on the rating box) ---------- */
function onClick(e){
 const t=e.target.closest("button");if(!t||!S)return;
 const d=t.dataset;
 if(d.scope){S.scope=d.scope;S.draft=undefined;paint();return}
 if(d.sort){S.sort=d.sort;paint();return}
 if(t.hasAttribute("data-submit")){save(round2(Number(document.getElementById("xrRange")?.value)));return}
 if(t.hasAttribute("data-cancel")){S.draft=undefined;paint();return}
 if(d.del){const all=ratings();delete all[d.del];write(RK,all);paint();return}
 if(d.edit){const r=ratings()[d.edit];if(r){S.scope=r.scope;if(r.scope==="season")S.target=String(r.id);S.draft=r.score;paint()}return}
 if(d.ep){const n=Number(d.ep);S.ep=S.ep===n?null:n;paint();return}
 if(d.epv!==undefined){const v=Number(d.epv),all=reactions(),cur=all[S.id]||{};if(v)cur[S.ep]=v;else delete cur[S.ep];all[S.id]=cur;write(EK,all);paint()}
}
function onChange(e){
 const el=e.target;if(!S)return;
 if(el.id==="xrTarget"){S.target=el.value;S.draft=undefined;paint();return}
 if(el.dataset.kind){S.kinds[el.dataset.kind]=el.checked;paint()}
}
function onInput(e){
 const el=e.target;if(el.id!=="xrRange"||!S)return;
 const v=Number(el.value);S.draft=v;
 const b=document.getElementById("xrVal"),t=document.getElementById("xrTag");
 if(b)b.textContent=fmt2(v);if(t)t.textContent=tierOf(v);
 el.style.setProperty("--p",(v*10)+"%");
}
function save(v){
 if(!S||!Number.isFinite(v))return;
 const key=keyOf(S.scope,S.target,S.root),meta=S.items.get(S.target)||S.items.get(S.id)||{};
 const rep=S.scope==="franchise"?(S.items.get(S.root)||meta):meta;
 const all=ratings();
 all[key]={key,scope:S.scope,id:S.target,root:S.root,title:rep.title||S.m.title,cover:rep.cover||S.m.cover||"",score:v,at:Date.now()};
 write(RK,all);S.draft=undefined;paint();
}

/* ---------- rankings page (#/rankings) ----------
   All time / This season: AniList's highest-scored anime (one request per list, cached 10 minutes).
   Merge seasons: each show is averaged over its TV seasons. The season scores come with AniList's relation
   data, so a single extra request covers the whole list. Your ratings: the same views over your own scores. */
const RK_TOP=`query($p:Int,$se:MediaSeason,$y:Int){Page(page:1,perPage:$p){media(type:ANIME,isAdult:false,sort:[SCORE_DESC],averageScore_greater:1,popularity_greater:3000,season:$se,seasonYear:$y){id format averageScore title{english romaji native userPreferred} coverImage{large}}}}`;
const RK_SEASONS=`query($ids:[Int]){Page(page:1,perPage:50){media(id_in:$ids,type:ANIME){id format averageScore title{english romaji native userPreferred} coverImage{large} startDate{year} relations{edges{relationType node{id type format averageScore startDate{year} title{english romaji native userPreferred} coverImage{large}}}}}}}`;
const SAME_STORY=new Set(["PREQUEL","SEQUEL"]);
let RS={src:"all",merge:false},rkSeq=0;
const avgOf=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const shown=v=>fmt2(v/10);                      // AniList and user scores are both shown on a 0-10 scale

async function topList(src){
 const s=src==="season"?season():null;
 return cached("rk:top:"+(s?s.year+s.season:"all"),600000,async()=>{
  const d=await gql(RK_TOP,{p:30,se:s?s.season:null,y:s?s.year:null});
  return(d.Page?.media||[]).filter(m=>m.averageScore).map(m=>({id:String(m.id),title:title(m.title)||"Untitled",cover:m.coverImage?.large||"",format:m.format||"",score:m.averageScore}));
 });
}

/* Backup when AniList can't be reached: MyAnimeList scores through Jikan. */
async function backupList(src){
 const a=await jkBrowse("SCORE_DESC",25,src==="season"?season():null);
 return a.filter(c=>c.score&&!c.soon).map(c=>({id:c.id,title:c.title,cover:c.cover||"",format:c.format||"",score:c.score}));
}

async function mergedAniList(list){
 const ids=list.map(x=>Number(x.id));
 const media=await cached("rk:seasons:"+ids.join(","),600000,async()=>(await gql(RK_SEASONS,{ids})).Page?.media||[]);
 const TVF=new Set(["TV","TV_SHORT"]),topIds=new Set(list.map(x=>x.id));
 const pick=n=>({id:String(n.id),title:title(n.title)||"Untitled",cover:n.coverImage?.large||"",score:n.averageScore||0,year:n.startDate?.year||9999});
 const seasonsOf=new Map();                     // top id -> Map(season id -> season)
 for(const m of media){
  const own=new Map();
  if(TVF.has(m.format)&&m.averageScore){const x=pick(m);own.set(x.id,x)}
  for(const e of m.relations?.edges||[]){
   const n=e.node;
   if(n&&n.type==="ANIME"&&SAME_STORY.has(e.relationType)&&TVF.has(n.format)&&n.averageScore){const x=pick(n);own.set(x.id,x)}
  }
  seasonsOf.set(String(m.id),own);
 }
 /* two top-list titles that share a season belong to one show */
 const parent=new Map([...topIds].map(i=>[i,i]));
 const find=x=>{while(parent.get(x)!==x){parent.set(x,parent.get(parent.get(x)));x=parent.get(x)}return x};
 const owners=new Map();
 for(const[tid,own]of seasonsOf)for(const sid of own.keys()){if(!owners.has(sid))owners.set(sid,[]);owners.get(sid).push(tid)}
 for(const list2 of owners.values())for(const o of list2.slice(1)){const a=find(list2[0]),b=find(o);if(a!==b)parent.set(b,a)}
 const groups=new Map();
 for(const t of list){
  const r=find(t.id);if(!groups.has(r))groups.set(r,{members:[],seasons:new Map()});
  const g=groups.get(r);g.members.push(t);
  for(const[sid,sn]of seasonsOf.get(t.id)||[])g.seasons.set(sid,sn);
 }
 return[...groups.values()].map(g=>{
  const seasons=[...g.seasons.values()].sort((a,b)=>a.year-b.year);
  const rep=g.members.reduce((a,b)=>b.score>a.score?b:a);
  const first=seasons[0]||rep;
  return{link:first.id,title:first.title,cover:first.cover,val:seasons.length?avgOf(seasons.map(s=>s.score)):rep.score,
   members:g.members.map(m=>m.id),seasons:seasons.map(s=>({title:s.title,score:s.score})),
   sub:seasons.length>1?`${seasons.length} seasons · average`:seasons.length?"One season":"Movie or special"};
 });
}

function mineRows(){
 const rows=Object.values(ratings());
 if(!RS.merge)return rows.map(r=>({link:r.id,title:r.title,cover:r.cover,val:r.score*10,members:[String(r.id),String(r.root)],seasons:[],sub:r.scope==="franchise"?"Whole franchise":"Season rating"}));
 const groups=new Map();
 for(const r of rows){const g=groups.get(r.root)||{root:r.root,items:[]};g.items.push(r);groups.set(r.root,g)}
 return[...groups.values()].map(g=>{
  const fr=g.items.find(x=>x.scope==="franchise"),seasons=g.items.filter(x=>x.scope!=="franchise").sort((a,b)=>(a.at||0)-(b.at||0));
  const rep=fr||seasons.find(x=>String(x.id)===String(g.root))||seasons[0];
  const val=fr?fr.score:avgOf(seasons.map(s=>s.score));
  return{link:rep.id,title:rep.title,cover:rep.cover,val:val*10,members:g.items.map(x=>String(x.id)).concat(String(g.root)),
   seasons:seasons.map(s=>({title:s.title,score:s.score*10})),sub:fr?"Whole franchise":`${seasons.length} season${seasons.length===1?"":"s"} · average`};
 });
}

function rowHTML(x,i,mean,yours){
 const d=(x.val-mean)/10,mine=yours(x.members);
 const chips=x.seasons.length>1?`<span class="rk-seas">${x.seasons.map((s,j)=>`<i>S${j+1} ${shown(s.score)}</i>`).join("")}</span>`:"";
 return `<li><a class="rk-item" href="#/anime/${esc(x.link)}"><span class="rk-no">${i+1}</span><span class="xr-thumb">${safeImg(x.cover)}</span><span class="rk-t"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small>${chips}</span><span class="rk-sc"><b>${shown(x.val)}</b><small>${d>=0?"+":""}${d.toFixed(2)} vs avg${mine!=null?` · you ${fmt2(mine)}`:""}</small></span></a></li>`;
}

function rankings(){
 app.innerHTML=`<section class="rk-page"><h1>Rankings</h1><p class="mu" id="rkNote"></p>
  <div class="rk-bar"><select id="rkSrc" class="xr-sel" aria-label="Ranking source"><option value="all">All time</option><option value="season">This season</option><option value="mine">Your ratings</option></select><label class="rk-toggle"><input type="checkbox" id="rkMerge"> Merge seasons</label></div>
  <ol class="rk-list" id="rkList"></ol></section>`;
 $("#rkSrc").value=RS.src;$("#rkMerge").checked=RS.merge;
 $("#rkSrc").onchange=e=>{RS.src=e.target.value;draw()};
 $("#rkMerge").onchange=e=>{RS.merge=e.target.checked;draw()};
 draw();
}

async function draw(){
 const t=++rkSeq,list=$("#rkList"),note=$("#rkNote"),mine=RS.src==="mine";
 note.textContent=mine?"Your scores on this device. Scores you place on any anime appear here."
  :`Highest-scored anime on AniList${RS.src==="season"?" this season":""}. ${RS.merge?"Each show is averaged across its seasons.":"Turn on Merge seasons to average each show across its seasons."}`;
 list.innerHTML='<li class="xr-empty">Loading…</li>';
 try{
  let rows,warn="";
  const plainRows=a=>a.map(x=>({link:x.id,title:x.title,cover:x.cover,val:x.score,members:[x.id],seasons:[],sub:x.format?fmtFormat(x.format):""}));
  if(mine)rows=mineRows();
  else{
   let base;
   try{base=await topList(RS.src)}
   catch(e){base=await backupList(RS.src);warn="AniList can't be reached, so these are MyAnimeList scores. Merge seasons is unavailable for now."}
   if(RS.merge&&!warn){try{rows=await mergedAniList(base)}catch{warn="Seasons couldn't be merged right now, so each one is listed separately."}}
   rows=rows||plainRows(base);
  }
  if(t!==rkSeq)return;
  if(warn)note.textContent=warn;
  if(!rows.length){list.innerHTML=`<li class="xr-empty">${mine?"Nothing rated yet. Open an anime and place a score.":"Nothing to show right now."}</li>`;return}
  rows.sort((a,b)=>b.val-a.val);
  const mean=avgOf(rows.map(r=>r.val)),all=ratings();
  const yours=mine?()=>null:ids=>{for(const id of ids){const v=all[`s:${id}`]?.score??all[`f:${id}`]?.score;if(v!=null)return v}return null};
  list.innerHTML=rows.map((x,i)=>rowHTML(x,i,mean,yours)).join("");
 }catch(e){if(t===rkSeq)list.innerHTML=`<li class="xr-empty">Couldn't load the list. ${esc(friendlyError(e))}<br><button type="button" class="btn g" id="rkRetry">Retry</button></li>`;const r=$("#rkRetry");if(r)r.onclick=draw}
}

window.XLRate={mount,rankings};
/* Cold start on #/rankings: app.js routes before this file has run, so draw the page once the document has loaded. */
const coldRankings=()=>{if(/^#\/rankings/.test(location.hash)&&!app.children.length)rankings()};
if(document.readyState==="complete")setTimeout(coldRankings);else addEventListener("load",coldRankings);
})();

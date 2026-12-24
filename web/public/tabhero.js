"use strict";
/* Most-popular slideshow at the top of the Movies, Series and Anime tabs, styled like the home slideshow. */
(()=>{
const TAB_RE=/^#\/(anime|movies|series)\/?(\?.*)?$/;
const TTL=10*60*1000,cache={};
let current=null,seq=0;
const esc2=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const KIND={movie:"Movie",series:"Series",anime:"Anime"};

async function popular(key){
 const c=cache[key];if(c&&Date.now()-c.at<TTL)return c.items;
 let items;
 if(key==="movies"){const d=await apMovies({page:1});items=(d.items||[]).map(x=>({...x,cat:"movie"}))}
 else if(key==="series"){items=(await seriesCatalog("popular",{})).map(x=>({...x,cat:"series"}))}
 else{items=(await browse("ANIME","POPULARITY_DESC",8)).map(x=>({...x,cat:"anime"}))}
 items=items.filter(x=>x&&x.id&&x.cover&&x.title).slice(0,8);
 cache[key]={at:Date.now(),items};
 return items;
}

function slide(s,i,n){
 return `<article class="hs-slide" data-i="${i}" data-pos="${i===0?"on":i===1?"next":i===n-1?"prev":"far"}" aria-roledescription="slide" aria-label="${i+1} of ${n}">
  <img class="hs-bg${s.banner?"":" is-cover"}" src="${esc2(s.banner||s.cover)}" alt="" decoding="async" referrerpolicy="no-referrer" loading="lazy" draggable="false">
  <div class="hs-in"><div class="hs-copy">
   <span class="pill">#${i+1} MOST POPULAR</span>
   <h1>${esc2(s.title)}</h1>
   <div class="hs-meta"><span>${KIND[s.cat]||""}</span></div>
   <div class="hs-cta"><a class="btn" href="#/${s.cat}/${esc2(s.id)}">${typeof ic==="function"?ic("play"):""} Watch</a></div>
  </div></div></article>`;
}

function build(items){
 const el=document.createElement("section");
 el.className="hs tab-hs";el.setAttribute("aria-roledescription","carousel");el.setAttribute("aria-label","Most popular");
 el.innerHTML=`<div class="hs-stage">${items.map((s,i)=>slide(s,i,items.length)).join("")}</div>
  <button class="hs-nav prev" type="button" aria-label="Previous slide">${typeof ic==="function"?ic("left"):"&#8249;"}</button><button class="hs-nav next" type="button" aria-label="Next slide">${typeof ic==="function"?ic("right"):"&#8250;"}</button>
  <div class="hs-dots" role="tablist">${items.map((s,i)=>`<button class="hs-dot${i===0?" on":""}" type="button" role="tab" aria-label="Slide ${i+1}: ${esc2(s.title)}" data-i="${i}"><i></i></button>`).join("")}</div>`;
 return el;
}

function place(){
 const app=document.getElementById("app");
 if(!app||!current||app.querySelector(".tab-hs"))return;
 const el=build(current.items);
 app.prepend(el);
 window.XLH?.initHero?.(app);
}

function clear(){document.querySelectorAll(".tab-hs").forEach(n=>n.remove())}

async function onRoute(){
 const my=++seq,m=location.hash.match(TAB_RE);
 clear();current=null;
 if(!m)return;
 const key=m[1];
 let items=[];
 try{items=await popular(key)}catch{return}
 if(my!==seq||!TAB_RE.test(location.hash)||!items.length)return;
 current={key,items};
 place();
}

const app=document.getElementById("app");
if(app&&"MutationObserver" in window)new MutationObserver(()=>place()).observe(app,{childList:true});
addEventListener("hashchange",onRoute);
onRoute();
})();

"use strict";
/* Most-popular slideshow at the top of the Movies, Series and Anime tabs, styled like the home slideshow. */
(()=>{
const TAB_RE=/^#\/(anime|movies|series)\/?(\?.*)?$/;
const TTL=10*60*1000,cache={};
let current=null,seq=0;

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

/* The same slide the home tab uses: rating, year, genres, summary, Watch / Details / Save and the poster. */
function build(items){
 const box=document.createElement("div");
 box.innerHTML=window.XLH.heroHTML(items.map(x=>({...x,
  banner:x.banner||(/^tt\d+$/.test(x.id)?MP_BACK(x.id):""),
  desc:x.raw?.overview||"",genres:(x.raw?.genres||[]).map(g=>g.name||g).filter(g=>typeof g==="string").slice(0,3),
  format:x.cat==="anime"?x.format:x.cat==="series"?"Series":"Movie",eps:0})),"MOST POPULAR","tab-hs");
 return box.firstElementChild;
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

const V="xlunar-b30";
const DATA=V+"-data";
const SHELL=["./","index.html","styles.css","fx.css","apple.css","rate.css","neu.css","fit.css","home.js","movies.js","series.js","app.js","rate.js","fx.js","fx2.js","resume.js","tabhero.js","orbit.js","features.js","motion.js","glass.js","extras.js","version.js","update.js","welcome.js","splash.js","fit.js","reports.js","manifest.webmanifest","icons/icon.png","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","icons/maskable-192.png","icons/apple-touch-180.png"];
const CACHE_JSON=/(^|\.)(strem\.io|mymemory\.translated\.net|anyplay\.stream|tmdb\.org)$/i;
const MAX_DATA_ENTRIES=120;
const IMG=V+"-img",MAX_IMG=400;

self.addEventListener("install",e=>e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==V&&k!==DATA&&k!==IMG).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));

async function trim(cache){
 const keys=await cache.keys();
 if(keys.length>MAX_DATA_ENTRIES)await Promise.all(keys.slice(0,keys.length-MAX_DATA_ENTRIES).map(k=>cache.delete(k)));
}
async function networkThenCache(req){
 const cache=await caches.open(DATA);
 try{
  const res=await fetch(req);
  if(res.ok&&res.type!=="opaque")cache.put(req,res.clone()).then(()=>trim(cache)).catch(()=>{});
  return res;
 }catch(e){
  const old=await cache.match(req);
  if(old)return old;
  throw e;
 }
}

async function swr(req){
 const cache=await caches.open(DATA),hit=await cache.match(req);
 const net=fetch(req).then(res=>{if(res.ok&&res.type!=="opaque")cache.put(req,res.clone()).then(()=>trim(cache)).catch(()=>{});return res});
 if(hit){net.catch(()=>{});return hit}
 return net;
}
self.addEventListener("fetch",e=>{
 const r=e.request,u=new URL(r.url);
 if(u.protocol!=="https:"&&u.protocol!=="http:")return;
 if(r.method!=="GET"||r.headers.has("range"))return; // media + API writes go straight to the network
 // The app's own files are network-first, so the page and its scripts always come from the same build.
 // The cache is only the offline fallback.
 if(r.mode==="navigate"||u.origin===location.origin){
  const key=r.mode==="navigate"?"index.html":r;
  e.respondWith(caches.open(V).then(async cache=>{
   try{
    const res=await fetch(r,{cache:"no-cache"});
    if(res.ok)cache.put(key,res.clone()).catch(()=>{});
    return res;
   }catch(err){
    const hit=await cache.match(key);
    if(hit)return hit;
    throw err;
   }
  }));
  return;
 }
 if(r.destination==="image"){
  e.respondWith(caches.open(IMG).then(async cache=>{
   const hit=await cache.match(r);
   const net=fetch(r).then(res=>{if(res.ok||res.type==="opaque"){cache.put(r,res.clone()).then(async()=>{const k=await cache.keys();if(k.length>MAX_IMG)await Promise.all(k.slice(0,k.length-MAX_IMG).map(x=>cache.delete(x)))}).catch(()=>{})}return res});
   if(hit){net.catch(()=>{});return hit}
   return net;
  }));
  return;
 }
 if(CACHE_JSON.test(u.hostname)&&r.destination===""){
  e.respondWith(swr(r));
 }
});

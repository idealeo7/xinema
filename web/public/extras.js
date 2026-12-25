/* Extras: simulcast calendar, Queue (watch later) and a library code to move your lists between devices.
   Everything is stored in this browser or in the code you copy; no account is needed. */
(()=>{
const DAY=864e5,QKEY="nyra-queue";
const readQ=()=>{try{return JSON.parse(localStorage.getItem(QKEY))||[]}catch{return[]}};
const writeQ=q=>{try{localStorage.setItem(QKEY,JSON.stringify(q.slice(0,100)))}catch{}};
const b64=s=>btoa(unescape(encodeURIComponent(s)));
const unb64=s=>decodeURIComponent(escape(atob(s.trim())));

/* ---- Queue: add the title you are watching (from the player bar), list it on Library ---- */
window.queueAdd=(title,href)=>{
 const q=readQ().filter(x=>x.href!==href);
 q.unshift({title:title||"Untitled",href,at:Date.now()});
 writeQ(q);
};
const queueHTML=()=>{
 const q=readQ();
 return `<h2>Queue</h2>${q.length?`<div class="xl-list">${q.map(x=>`<a class="xl-item" href="${esc(x.href)}"><b>${esc(x.title)}</b><small>${new Date(x.at).toLocaleDateString()}</small></a>`).join("")}</div>`:`<p class="xl-note">Nothing queued. Tap “+ Queue” under a player to save it for later.</p>`}`;
};

/* ---- Library code: export and import saved, continue and queue ---- */
const codeTools=()=>`<h2>Move your library</h2>
 <div class="xl-tools">
  <button class="btn" type="button" data-xl="copy">Copy library code</button>
  <a class="btn" href="#/calendar">Simulcast calendar</a>
 </div>
 <div class="xl-tools">
  <input id="xlCode" class="xl-input" placeholder="Paste a library code" autocomplete="off" spellcheck="false">
  <button class="btn" type="button" data-xl="paste">Import</button>
 </div>
 <p class="xl-note" id="xlMsg"></p>`;
window.libExtrasHTML=()=>queueHTML()+codeTools();

const msg=t=>{const m=document.getElementById("xlMsg");if(m)m.textContent=t};
document.addEventListener("click",e=>{
 const b=e.target.closest?.("[data-xl]");if(!b)return;
 if(b.dataset.xl==="copy"){
  const s=store.get();
  const code=b64(JSON.stringify({v:1,saved:s.saved,cont:s.cont,queue:readQ()}));
  const done=()=>msg("Library code copied. Paste it on your other device under Move your library.");
  if(navigator.clipboard)navigator.clipboard.writeText(code).then(done,()=>{prompt("Copy this code:",code);msg("")});
  else{prompt("Copy this code:",code);msg("")}
 }
 if(b.dataset.xl==="paste"){
  const raw=document.getElementById("xlCode")?.value||"";
  try{
   const d=JSON.parse(unb64(raw));
   if(d.v!==1)throw new Error("version");
   const s=store.get();
   const key=x=>x.cat+":"+x.id;
   const saved=[...s.saved];const have=new Set(saved.map(key));
   (d.saved||[]).forEach(x=>{if(x&&x.id&&!have.has(key(x))){saved.push(x);have.add(key(x))}});
   const cont=[...(d.cont||[]),...s.cont].filter((x,i,a)=>x&&a.findIndex(y=>y.cat===x.cat&&y.id===x.id)===i).slice(0,24);
   store.put({...s,saved,cont});
   const q=readQ();const hs=new Set(q.map(x=>x.href));
   (d.queue||[]).forEach(x=>{if(x&&x.href&&!hs.has(x.href)){q.push(x);hs.add(x.href)}});
   writeQ(q);
   msg("Imported. Reloading your library…");
   route();
  }catch{msg("That code isn't valid.")}
 }
});

/* ---- Simulcast calendar: episodes airing in the next 14 days from the popular series list ---- */
let calSeq=0;
window.calendarView=async()=>{
 const my=++calSeq;
 const app=document.getElementById("app");
 app.innerHTML=`<h2>Simulcast calendar</h2><p class="xl-note">Upcoming episodes for popular series, next 14 days.</p><div id="calList"><span class="inline-loader"><span class="ml-mini" aria-hidden="true"><span class="ml-scene"><i class="ml-ring"><i></i></i><i class="ml-ring r2"><i></i></i><i class="ml-ring r3"><i></i></i><span class="ml-moon"><span class="ml-logo"><img src="icons/icon.png" alt=""></span></span></span></span> Loading…</span></div>`;
 let shows=[];try{shows=await seriesCatalog("top")}catch{}
 const pool=shows.slice(0,40),rows=[];let i=0;
 const now=Date.now(),lim=now+14*DAY;
 const worker=async()=>{while(i<pool.length){const c=pool[i++];try{
   const m=await seriesMeta(c.id);
   (m.videos||[]).forEach(v=>{const t=Date.parse(v.released||v.firstAired||"");if(!isNaN(t)&&t>=now&&t<=lim)rows.push({t,c,v})});
  }catch{}}};
 await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
 const box=document.getElementById("calList");
 if(my!==calSeq||!box)return;
 if(!rows.length){box.innerHTML=`<p class="xl-note">No upcoming episodes found in the next 14 days.</p>`;return}
 rows.sort((a,b)=>a.t-b.t);
 let day="";
 box.innerHTML=rows.map(r=>{
  const d=new Date(r.t).toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"});
  const head=d!==day?`<h3 class="xl-day">${esc(d)}</h3>`:"";day=d;
  return `${head}<a class="xl-item cal" href="#/series/${encodeURIComponent(r.c.id)}"><img src="${esc(r.c.cover)}" alt="" loading="lazy"><div><b>${esc(r.c.title)}</b><small>S${esc(r.v.season??"?")}E${esc(r.v.episode??"?")} · ${new Date(r.t).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}</small></div></a>`;
 }).join("");
};
})();

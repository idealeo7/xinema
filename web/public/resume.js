"use strict";
/* Resume memory: remembers where a movie or episode was left and forgets it once that episode or movie is finished.
   Finish signals: a native player reaching the end, or an embed player posting an "ended" message.
   Embeds on other domains usually send no such message; opening another episode then replaces the old position. */
(()=>{
const RKEY="nyra:res",SAVE_EVERY=5000;
const get=()=>{try{return JSON.parse(localStorage.getItem(RKEY))||{}}catch{return{}}};
const put=o=>{try{localStorage.setItem(RKEY,JSON.stringify(o))}catch{}};
const key=(cat,id)=>cat+":"+id;
let cur=null,lastSave=0;

const dropContinue=(cat,id)=>{
 try{const s=store.get();store.put({...s,cont:s.cont.filter(x=>!(x.cat===cat&&x.id===id))})}catch{}
};
const clearEpisodePointer=id=>{try{localStorage.removeItem("nyra:ep:"+id)}catch{}};

const XLRes={
 /* Call when a title's episode or movie is opened. Replaces the title's previous memory. */
 watching(info){
  cur={...info};
  const o=get(),k=key(info.cat,info.id);
  o[k]={cat:info.cat,id:info.id,title:info.title||"",cover:info.cover||"",s:info.s??null,e:info.e??null,t:0,at:Date.now()};
  put(o);
 },
 /* Native player position (seconds). Throttled so it does not write on every tick. */
 progress(sec){
  if(!cur||!(sec>5))return;
  const now=Date.now();if(now-lastSave<SAVE_EVERY)return;lastSave=now;
  const o=get(),r=o[key(cur.cat,cur.id)];
  if(r){r.t=Math.round(sec);r.at=now;put(o)}
 },
 /* Position to start a movie from, if one was left */
 resumeT(){
  if(!cur)return 0;const r=get()[key(cur.cat,cur.id)];
  return r&&cur.cat==="movie"&&r.t>5?r.t:0;
 },
 /* The current episode or movie is finished: forget its memory */
 ended(){
  if(!cur)return;
  const {cat,id}=cur,o=get(),k=key(cat,id);
  if(!o[k])return;
  delete o[k];put(o);
  if(cat!=="movie")clearEpisodePointer(id);
  dropContinue(cat,id);
  cur=null;
 },
 get:(cat,id)=>get()[key(cat,id)]||null
};
window.XLRes=XLRes;

/* Embed players: an "ended" message from the playing frame counts as finished */
window.addEventListener("message",ev=>{
 if(!cur)return;
 const f=document.querySelector("#aFrame,#sFrame,#apFrame");
 if(!f||ev.source!==f.contentWindow)return;
 let txt="";
 try{txt=typeof ev.data==="string"?ev.data:JSON.stringify(ev.data)}catch{return}
 if(!txt)return;
 if(/"?(ended|finished|complete)"?\s*:\s*false/i.test(txt))return;
 if(/\b(ended|finished|complete)\b/i.test(txt)&&!/\b(progress|loading|adbreak)\b/i.test(txt))XLRes.ended();
},false);
})();

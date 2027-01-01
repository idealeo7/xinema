/* In-app update notice: on launch, compare this build with the newest GitHub release and offer the download. */
(()=>{
const REPO="idealeo7/xinema",PC=!/Android/i.test(navigator.userAgent),APK=`https://github.com/${REPO}/releases/latest/download/${PC?"Xinema-Setup.exe":"Xinema-android.apk"}`,DKEY="xl-upd-dismissed";
const cur=Number(window.XL_BUILD)||0;
const num=t=>{const m=/(\d+)\s*$/.exec(t||"");return m?+m[1]:0};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function latest(){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),8000);
 try{
  const r=await fetch(`https://api.github.com/repos/${REPO}/releases/latest`,{signal:c.signal,cache:"no-store"});
  if(!r.ok)return null;const j=await r.json();
  return{n:num(j.tag_name),tag:j.tag_name,notes:(j.body||"").trim()};
 }catch{return null}finally{clearTimeout(t)}
}
function show(info){
 if(document.getElementById("xl-upd"))return;
 const d=document.createElement("div");d.id="xl-upd";d.setAttribute("role","dialog");d.setAttribute("aria-label","Update available");
 d.innerHTML=`<div class="xu-card"><div class="xu-badge">NEW</div><h2>Update available</h2>
  <p class="mu">A newer version of Xinema is ready (build ${info.n}, you have ${cur}).</p>
  ${info.notes?`<p class="xu-notes"><b>What's new:</b> ${esc(info.notes).slice(0,400)}</p>`:""}
  <div class="xu-acts"><a class="btn" id="xuGo" href="${APK}" target="_blank" rel="noopener">Download update</a><button class="btn g" id="xuLater" type="button">Later</button></div>
  <small class="mu">${PC?"After downloading, close Xinema and run the setup file.":"After downloading, open the file to install. If Android asks, uninstall the old version first."}</small></div>`;
 document.body.append(d);
 const close=()=>{d.classList.add("leaving");setTimeout(()=>d.remove(),180)};
 d.querySelector("#xuLater").onclick=()=>{try{localStorage.setItem(DKEY,JSON.stringify({n:info.n,at:Date.now()}))}catch{}close()};
 d.querySelector("#xuGo").addEventListener("click",()=>setTimeout(close,300));
 d.addEventListener("click",e=>{if(e.target===d)d.querySelector("#xuLater").click()});
}
const dismissed=n=>{try{const o=JSON.parse(localStorage.getItem(DKEY));return o&&o.n===n&&Date.now()-o.at<864e5}catch{return false}};
async function check(manual){
 if(!cur)return manual?"Update checks are only available in the installed app":"";
 const i=await latest();
 if(!i)return manual?"Couldn't reach the update server. Try again later.":"";
 if(i.n>cur){if(manual||!dismissed(i.n))show(i);return manual?"Update available":""}
 return manual?"You're up to date (build "+cur+")":"";
}
window.xlCheckUpdate=check;window.xlBuild=cur;
if(cur)addEventListener("load",()=>setTimeout(()=>check(false),3500));
})();

/* After a first install and after every update: a "What's new" card with a follow button, once per build.
   For each release, edit NEW below. */
(()=>{
const KEY="xl:welcome",BUILD=String(window.XL_BUILD||""),INSTA="https://www.instagram.com/haisam.munir",REPO="https://github.com/idealeo7/x-lunar";
const IG='<svg class="xn-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" stroke="none"/></svg>';
const STAR='<svg class="xn-ic" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
try{if(localStorage.getItem(KEY)===BUILD)return}catch{return}
const NEW=["Follow on Instagram or star the app on GitHub from here","New opening and closing animation","Text now fits small screens and large font settings","Report a problem, with topics to pick from","Update button and direct page links fixed"];
function show(){
 // Wait for the launch splash, and never stack on the update notice.
 if(document.getElementById("boot")||document.getElementById("xl-upd"))return setTimeout(show,300);
 const d=document.createElement("div");d.id="xl-new";d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-labelledby","xnTitle");
 d.innerHTML=`<div class="xu-card"><div class="xu-badge">NEW</div><h2 id="xnTitle">What's new</h2>
  <ul class="xn-list">${NEW.map(x=>`<li>${x}</li>`).join("")}</ul>
  <div class="xu-acts"><a class="btn" id="xnGo" href="${INSTA}" target="_blank" rel="noopener noreferrer">${IG} Follow on Instagram</a><a class="btn g" id="xnStar" href="${REPO}" target="_blank" rel="noopener noreferrer">${STAR} Star on GitHub</a><button class="btn g" id="xnClose" type="button">Continue</button></div></div>`;
 document.body.append(d);
 const close=()=>{try{localStorage.setItem(KEY,BUILD)}catch{}d.classList.add("leaving");setTimeout(()=>d.remove(),180);removeEventListener("keydown",esc)};
 const esc=e=>{if(e.key==="Escape")close()};
 addEventListener("keydown",esc);
 d.querySelector("#xnClose").onclick=close;
 d.querySelector("#xnGo").addEventListener("click",()=>setTimeout(close,300));
 d.querySelector("#xnStar").addEventListener("click",()=>setTimeout(close,300));
 d.querySelector("#xnClose").focus();
}
if(document.readyState==="complete")show();else addEventListener("load",show);
})();

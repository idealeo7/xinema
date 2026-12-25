/* After a first install and after every update: a "What's new" card with a follow button, once per build.
   For each release, edit NEW below. */
(()=>{
const KEY="xl:welcome",BUILD=String(window.XL_BUILD||""),INSTA="https://www.instagram.com/haisam.munir";
try{if(localStorage.getItem(KEY)===BUILD)return}catch{return}
const NEW=["Update button now downloads the Windows installer on PC","Phone layout: wider gutters, bigger touch targets, clearer rails","Liquid glass buttons skip overlays so the card stays readable","Smoother glass edges, with a rim light you can tune"];
function show(){
 // Wait for the launch splash, and never stack on the update notice.
 if(document.getElementById("boot")||document.getElementById("xl-upd"))return setTimeout(show,300);
 const d=document.createElement("div");d.id="xl-new";d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-labelledby","xnTitle");
 d.innerHTML=`<div class="xu-card"><div class="xu-badge">NEW</div><h2 id="xnTitle">What's new</h2>
  <ul class="xn-list">${NEW.map(x=>`<li>${x}</li>`).join("")}</ul>
  <div class="xu-acts"><a class="btn" id="xnGo" href="${INSTA}" target="_blank" rel="noopener noreferrer">Follow me on Insta</a><button class="btn g" id="xnClose" type="button">Continue</button></div></div>`;
 document.body.append(d);
 const close=()=>{try{localStorage.setItem(KEY,BUILD)}catch{}d.remove();removeEventListener("keydown",esc)};
 const esc=e=>{if(e.key==="Escape")close()};
 addEventListener("keydown",esc);
 d.querySelector("#xnClose").onclick=close;
 d.querySelector("#xnGo").addEventListener("click",()=>setTimeout(close,300));
 d.querySelector("#xnClose").focus();
}
if(document.readyState==="complete")show();else addEventListener("load",show);
})();

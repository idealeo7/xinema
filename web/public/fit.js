/* Large system fonts (Android "Font size") scale text but not boxes: drop tab names when one no longer fits. */
(()=>{
const root=document.documentElement,nav=document.getElementById("tabs");if(!nav)return;
let raf=0;
const fit=()=>{raf=0;root.classList.remove("tabs-icons");
 const r=document.createRange();
 const tight=[...nav.querySelectorAll("a")].some(a=>{const t=[...a.childNodes].find(n=>n.nodeType===3&&n.textContent.trim());if(!t)return false;r.selectNodeContents(t);return r.getBoundingClientRect().width>a.clientWidth-2});
 root.classList.toggle("tabs-icons",tight)};
const queue=()=>{if(!raf)raf=requestAnimationFrame(fit)};
addEventListener("resize",queue);addEventListener("load",queue);document.fonts?.ready.then(queue);queue();
})();

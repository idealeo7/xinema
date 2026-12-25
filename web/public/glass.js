"use strict";
/* Pure refraction: each glass element gets its own SVG lens, sized to it, that bends the backdrop only at the rim.
   Only Chromium (WebView2, Android WebView, Chrome) can use an SVG filter as a backdrop; others get the CSS fallback. */
(()=>{
const NS="http://www.w3.org/2000/svg";
if(!(navigator.userAgentData?.brands?.some(b=>/Chromium/.test(b.brand))||/Chrome\//.test(navigator.userAgent)))return;
const calm=matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)");
const still=matchMedia("(prefers-reduced-motion: reduce)");
const maps=new Map(),live=new Map();let n=0,defs;
/* Normal map of a rounded rectangle: neutral grey in the flat middle, pointing inward along the curved shoulder. */
function lensMap(w,h,r,bz){
 const key=w+"x"+h+"r"+r+"b"+bz;if(maps.has(key))return maps.get(key);
 const c=document.createElement("canvas");c.width=w;c.height=h;
 const g=c.getContext("2d"),im=g.createImageData(w,h),bez=bz||Math.max(8,Math.min(22,Math.min(w,h)*.38));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const px=x+.5-w/2,py=y+.5-h/2,qx=Math.abs(px)-(w/2-r),qy=Math.abs(py)-(h/2-r);
  const d=Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-r;   // <0 inside
  let nx=0,ny=0;
  if(qx>0&&qy>0){const l=Math.hypot(qx,qy);nx=qx/l;ny=qy/l}else if(qx>qy)nx=1;else ny=1;
  nx*=Math.sign(px)||1;ny*=Math.sign(py)||1;
  const t=Math.max(0,1+d/bez),s=Math.min(1,t)**2,i=(y*w+x)*4;
  im.data[i]=128-nx*s*127;im.data[i+1]=128-ny*s*127;im.data[i+2]=128;im.data[i+3]=255;
 }
 g.putImageData(im,0,0);const url=c.toDataURL();
 if(maps.size>60)maps.clear();maps.set(key,url);return url;
}
const make=(tag,attrs,parent)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent.append(e);return e};
/* Three slightly different strengths for red, green and blue give a faint colour fringe at the rim only. */
const SPREAD=[1.08,1,.92],ONLY=["1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0","0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0","0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0"];
function build(el){
 const w=Math.round(el.offsetWidth),h=Math.round(el.offsetHeight);if(!w||!h)return;
 if(!defs){const s=document.createElementNS(NS,"svg");s.setAttribute("width","0");s.setAttribute("height","0");s.setAttribute("aria-hidden","true");s.style.position="absolute";document.body.append(s);defs=make("defs",{},s)}
 const r=Math.round(Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius)||0,w/2,h/2));
 let o=live.get(el);
 if(o&&o.w===w&&o.h===h&&o.r===r)return;
 o?.f.remove();
 const id="lg-lens-"+(++n),f=make("filter",{id,x:0,y:0,width:w,height:h,filterUnits:"userSpaceOnUse",primitiveUnits:"userSpaceOnUse","color-interpolation-filters":"sRGB"},defs);
 make("feImage",{href:lensMap(w,h,r,+el.dataset.bezel||0),x:0,y:0,width:w,height:h,preserveAspectRatio:"none",result:"map"},f);
 const d=SPREAD.map((k,i)=>{const m=make("feDisplacementMap",{in:"SourceGraphic",in2:"map",xChannelSelector:"R",yChannelSelector:"G",result:"d"+i},f);make("feColorMatrix",{in:"d"+i,type:"matrix",values:ONLY[i],result:"c"+i},f);return m});
 make("feBlend",{in:"c0",in2:"c1",mode:"screen",result:"rg"},f);make("feBlend",{in:"rg",in2:"c2",mode:"screen"},f);
 const base=+el.dataset.scale||Math.min(34,Math.max(14,h*.6));
 o={w,h,r,f,d,base};live.set(el,o);bend(o,1);
 /* --lg-frost adds the soft blur of Liquid Glass. Pure refraction leaves it unset: lens only. */
 el.style.backdropFilter=`url(#${id}) ${getComputedStyle(el).getPropertyValue("--lg-frost")}`;
}
function bend(o,k){o.d.forEach((m,i)=>m.setAttribute("scale",(o.base*SPREAD[i]*k).toFixed(1)))}
const ro=new ResizeObserver(es=>es.forEach(e=>{if(live.has(e.target))build(e.target)}));
function drop(el){const o=live.get(el);if(!o)return;o.f.remove();live.delete(el);el.style.backdropFilter="";ro.unobserve(el)}
function attach(el){
 if(calm.matches){drop(el);return}
 build(el);ro.observe(el);
 if(el.dataset.lg)return;el.dataset.lg="1";
 el.addEventListener("pointerenter",()=>{const o=live.get(el);if(o&&!still.matches)bend(o,1.3)});
 el.addEventListener("pointerleave",()=>{const o=live.get(el);if(o)bend(o,1)});
 el.addEventListener("pointermove",e=>{const b=el.getBoundingClientRect();el.style.setProperty("--gx",((e.clientX-b.left)/b.width*100).toFixed(1)+"%");el.style.setProperty("--gy",((e.clientY-b.top)/b.height*100).toFixed(1)+"%")},{passive:true});
}
let queued=0;
function scan(sel,on){
 for(const el of live.keys())if(!el.isConnected||!on||!el.matches(sel))drop(el);
 if(on)document.querySelectorAll(sel).forEach(attach);
}
/* watch(selector, isOn): keeps lenses in step with pages being redrawn and settings being switched. */
window.XLGlass={watch(sel,isOn=()=>true){
 const run=()=>{queued=0;scan(sel,isOn())},q=()=>{if(!queued)queued=requestAnimationFrame(run)};
 new MutationObserver(q).observe(document.body,{childList:true,subtree:true});
 new MutationObserver(q).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
 calm.addEventListener?.("change",q);q();
}};
/* In the app: the "Pure refraction buttons" and "Liquid glass" settings. */
if(document.getElementById("app"))window.XLGlass.watch("html.refr .btn:not(:disabled),html.lg #top,html.lg #tabs,html.lg .hs-nav");
})();

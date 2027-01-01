"use strict";
/* Refraction: each glass element gets its own SVG lens, sized to it, that bends the backdrop at the rim.
   With liquid glass on (--gl-rim above 0) the rim also catches a directional key light and a softer bounce light.
   Only Chromium (WebView2, Android WebView, Chrome) can use an SVG filter as a backdrop; others get the CSS fallback. */
(()=>{
const NS="http://www.w3.org/2000/svg";
if(!(navigator.userAgentData?.brands?.some(b=>/Chromium/.test(b.brand))||/Chrome\//.test(navigator.userAgent)))return;
const calm=matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)");
const still=matchMedia("(prefers-reduced-motion: reduce)");
const maps=new Map(),live=new Map();let n=0,defs,queued=0,sel=null,isOn=()=>true;
/* The maps are drawn at 2x and the filter scales them down, which anti-aliases the rim. */
const SS=2;
/* Settings come from app.js as CSS variables on <html>: --gl-scale, --gl-spread, --gl-rim. */
const num=(cs,k,d)=>{const x=parseFloat(cs.getPropertyValue(k));return Number.isNaN(x)?d:x};
const settings=()=>{const cs=getComputedStyle(document.documentElement);return{scale:num(cs,"--gl-scale",34),spread:num(cs,"--gl-spread",.08),rim:num(cs,"--gl-rim",0)}};
/* Height map (alpha) and normal map (red and green) of a rounded rectangle, from its signed distance field. */
function lensMaps(w,h,r,bz){
 const key=[w,h,r,bz].join("|");if(maps.has(key))return maps.get(key);
 const W=w*SS,H=h*SS,R=r*SS,B=bz*SS;
 const cn=document.createElement("canvas"),ch=document.createElement("canvas");cn.width=ch.width=W;cn.height=ch.height=H;
 const gn=cn.getContext("2d"),gh=ch.getContext("2d"),imN=gn.createImageData(W,H),imH=gh.createImageData(W,H);
 const sdf=(px,py)=>{const qx=Math.abs(px)-(W/2-R),qy=Math.abs(py)-(H/2-R);return Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-R};
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const px=x+.5-W/2,py=y+.5-H/2,d=sdf(px,py);
  /* Outward normal from the gradient of the distance field: smooth around the corners, with no switch between cases. */
  const e=.75,gx=sdf(px+e,py)-sdf(px-e,py),gy=sdf(px,py+e)-sdf(px,py-e),l=Math.hypot(gx,gy)||1;
  const s=Math.min(1,Math.max(0,1+d/B))**2,i=(y*W+x)*4;
  imN.data[i]=128-gx/l*s*127;imN.data[i+1]=128-gy/l*s*127;imN.data[i+2]=128;imN.data[i+3]=255;
  imH.data[i+3]=Math.round(s*255);   /* height lives in alpha; rgb stays 0 */
 }
 gn.putImageData(imN,0,0);gh.putImageData(imH,0,0);
 const out={n:cn.toDataURL(),h:ch.toDataURL()};
 if(maps.size>40)maps.clear();maps.set(key,out);return out;
}
const make=(tag,attrs,parent)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent.append(e);return e};
/* Three slightly different strengths for red, green and blue give a faint colour fringe at the rim only. */
const ONLY=["1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0","0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0","0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0"];
/* Rim light: a key light from the top-left and a softer bounce from the bottom-right. */
const LIGHTS=[{name:"key",az:225,el:38,k:.9,exp:22},{name:"bounce",az:45,el:24,k:.3,exp:14},{name:"glint",az:225,el:58,k:.55,exp:70}];
function build(el){
 const w=Math.round(el.offsetWidth),h=Math.round(el.offsetHeight);if(!w||!h)return;
 if(!defs){const s=document.createElementNS(NS,"svg");s.setAttribute("width","0");s.setAttribute("height","0");s.setAttribute("aria-hidden","true");s.style.position="absolute";document.body.append(s);defs=make("defs",{},s)}
 const r=Math.round(Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius)||0,w/2,h/2));
 const c=settings(),key=JSON.stringify(c);
 const old=live.get(el);
 if(old&&old.w===w&&old.h===h&&old.r===r&&old.key===key)return;
 old?.f.remove();
 const id="lg-lens-"+(++n),f=make("filter",{id,x:0,y:0,width:w,height:h,filterUnits:"userSpaceOnUse",primitiveUnits:"userSpaceOnUse","color-interpolation-filters":"sRGB"},defs);
 const bz=+el.dataset.bezel||Math.max(8,Math.min(22,Math.min(w,h)*.38));
 const M=lensMaps(w,h,r,bz);
 make("feImage",{href:M.n,x:0,y:0,width:w,height:h,preserveAspectRatio:"none",result:"map"},f);
 const sp=[1+c.spread,1,1-c.spread];
 const d=sp.map((_,i)=>{const m=make("feDisplacementMap",{in:"SourceGraphic",in2:"map",xChannelSelector:"R",yChannelSelector:"G",result:"d"+i},f);make("feColorMatrix",{in:"d"+i,type:"matrix",values:ONLY[i],result:"c"+i},f);return m});
 make("feBlend",{in:"c0",in2:"c1",mode:"screen",result:"rg"},f);make("feBlend",{in:"rg",in2:"c2",mode:"screen",result:"lens"},f);
 if(c.rim>0){
  make("feImage",{href:M.h,x:0,y:0,width:w,height:h,preserveAspectRatio:"none",result:"hraw"},f);
  make("feGaussianBlur",{in:"hraw",stdDeviation:1,result:"hgt"},f);
  /* Depth follows the bezel width, so a wide glass bar and a small button both get a rim of the right height. */
  const depth=Math.max(4,Math.round(bz*.45));
  let last="lens";
  LIGHTS.forEach((L,i)=>{const s=make("feSpecularLighting",{in:"hgt",surfaceScale:-depth,specularConstant:(c.rim*L.k).toFixed(3),specularExponent:L.exp,"lighting-color":"#ffffff",result:L.name},f);make("feDistantLight",{azimuth:L.az,elevation:L.el},s);
   const o="rim"+i;make("feBlend",{in:L.name,in2:last,mode:"screen",result:o},f);last=o});
 }
 const base=+el.dataset.scale||c.scale;
 const o={w,h,r,f,d,sp,base,key};live.set(el,o);bend(o,1);
 /* --lg-frost adds the soft blur of Liquid Glass. Pure refraction leaves it unset: lens only. */
 el.style.backdropFilter=`url(#${id}) ${getComputedStyle(el).getPropertyValue("--lg-frost")}`;
}
function bend(o,k){o.d.forEach((m,i)=>m.setAttribute("scale",(o.base*o.sp[i]*k).toFixed(1)))}
const ro=new ResizeObserver(es=>es.forEach(e=>{if(live.has(e.target))build(e.target)}));
function drop(el){const o=live.get(el);if(!o)return;o.f.remove();live.delete(el);el.style.backdropFilter="";ro.unobserve(el)}
/* A lens inside another backdrop-filter element (a blurred card or overlay) has no backdrop to bend: the Backdrop Root Trap.
   Those buttons keep the plain outlined look instead. */
function trapped(el){for(let p=el.parentElement;p;p=p.parentElement){const bf=getComputedStyle(p).backdropFilter;if(bf&&bf!=="none")return true}return false}
function attach(el){
 if(calm.matches){drop(el);return}
 if(trapped(el)){drop(el);el.dataset.trap="1";return}
 delete el.dataset.trap;
 build(el);ro.observe(el);
 if(el.dataset.lg)return;el.dataset.lg="1";
 el.addEventListener("pointerenter",()=>{const o=live.get(el);if(o&&!still.matches)bend(o,1.3)});
 el.addEventListener("pointerleave",()=>{const o=live.get(el);if(o)bend(o,1)});
 el.addEventListener("pointermove",e=>{const b=el.getBoundingClientRect();el.style.setProperty("--gx",((e.clientX-b.left)/b.width*100).toFixed(1)+"%");el.style.setProperty("--gy",((e.clientY-b.top)/b.height*100).toFixed(1)+"%")},{passive:true});
}
function scan(s,on){
 for(const el of live.keys())if(!el.isConnected||!on||!el.matches(s))drop(el);
 if(on)document.querySelectorAll(s).forEach(attach);
}
/* watch(selector, isOn): keeps lenses in step with pages being redrawn and settings being switched. */
window.XLGlass={
 watch(s,on=()=>true){
  sel=s;isOn=on;
  const run=()=>{queued=0;scan(sel,isOn())},q=()=>{if(!queued)queued=requestAnimationFrame(run)};
  new MutationObserver(q).observe(document.body,{childList:true,subtree:true});
  new MutationObserver(q).observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
  calm.addEventListener?.("change",q);q();
 },
 /* Called by app.js after a glass setting changes: lenses are rebuilt with the new values. */
 refresh(){if(sel)scan(sel,isOn())}
};
/* In the app: the "Pure refraction buttons" and "Liquid glass" settings. Filled buttons keep their own look, so they are left out. */
if(document.getElementById("app"))window.XLGlass.watch("html.refr .btn:not(:disabled),html.lg:not(.fill) .btn:not(:disabled),html.lg #top,html.lg #tabs,html.lg .hs-nav");
})();

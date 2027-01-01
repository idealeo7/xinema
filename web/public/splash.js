/* Closing visual. The Windows shell calls this just before it quits. */
window.xlClosing=()=>{
 if(document.getElementById("xl-bye"))return;
 document.querySelectorAll("video,audio").forEach(m=>m.pause());
 const d=document.createElement("div");d.id="xl-bye";d.setAttribute("aria-hidden","true");
 d.innerHTML='<img src="icons/icon.png" alt="">';document.body.append(d);
};

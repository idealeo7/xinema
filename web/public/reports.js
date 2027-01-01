/* Report a problem: pick a topic, describe it, then open a filled-in GitHub issue or copy the text. */
(()=>{
const ISSUES="https://github.com/idealeo7/x-lunar/issues/new";
const TOPICS={
 "Playback":["Video won't start","Buffering or stuttering","Black screen","No sound","Audio out of sync","Wrong episode or movie plays","Subtitles missing or wrong","Dubbed audio missing","Low video quality","Full screen or rotation","Resume position lost","Ads or pop-ups in the player"],
 "Titles and info":["Title missing","Wrong poster or banner","Wrong description or details","Wrong episode or season count","Duplicate title","Release date or calendar wrong","Rating or ranking wrong","Translation problem","Adult or unsuitable content"],
 "Look and layout":["Text overlaps or is cut off","Something is off screen","Buttons hard to tap","Colours or theme problem","Background photo problem","Animation is jumpy","Accessibility problem"],
 "App":["App crashes or freezes","App is slow","App won't open","Search finds nothing","Saved titles disappeared","Streak, XP or badges wrong","Notifications or update notice","Download or install failed","Battery or data use"],
 "Network":["Catalog won't load","Blocked in my network or region","Images not loading","Works only with a VPN"],
 "Other":["Feature request","Copyright or takedown concern","Privacy or security concern","Something else"]
};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
window.xlReportTopics=TOPICS;
window.xlReportHTML=()=>`<div class="set-card"><h2>Report a problem</h2><p class="mu">Reports are public GitHub issues and need a GitHub account. Don't include personal details.</p>
 <div class="set-row"><label for="rpTopic">Topic</label><select id="rpTopic">${Object.entries(TOPICS).map(([g,a])=>`<optgroup label="${esc(g)}">${a.map(t=>`<option>${esc(t)}</option>`).join("")}</optgroup>`).join("")}</select></div>
 <textarea id="rpText" rows="5" maxlength="1500" aria-label="What happened" placeholder="What happened? Which title and episode?"></textarea>
 <div class="set-row"><button class="btn g" id="rpCopy" type="button">Copy report</button><button class="btn" id="rpSend" type="button">Open on GitHub</button></div><p class="mu" id="rpMsg" role="status"></p></div>`;
window.xlReportBind=box=>{
 const q=s=>box.querySelector(s);
 const report=()=>({t:q("#rpTopic").value,b:`${q("#rpText").value.trim()||"(no description)"}\n\n---\nBuild: ${window.XL_BUILD||"web"}\nScreen: ${innerWidth}x${innerHeight}\nDevice: ${navigator.userAgent}`});
 q("#rpSend").onclick=()=>{const r=report();window.open(`${ISSUES}?title=${encodeURIComponent("["+r.t+"]")}&body=${encodeURIComponent(r.b)}`,"_blank","noopener")};
 q("#rpCopy").onclick=async()=>{const r=report();try{await navigator.clipboard.writeText(`[${r.t}]\n${r.b}`);q("#rpMsg").textContent="Copied."}catch{q("#rpMsg").textContent="Couldn't copy on this device."}};
};
})();

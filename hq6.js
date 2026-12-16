// SHADYNASTY HQ · hq6 (Dec 2026): playoff-week fixes + Playoff Rooting Mode link.
// - Home: playoff bracket panel (byes + this round's games) during the playoffs; the "playoff bubble" story becomes a playoff story.
// - Race: "remaining schedule (weeks 15–14)" wording once the regular season is over.
// - Draft Room / What If: 2027 round-1 picks 1.01–1.06 marked LOCKED (non-playoff order is final once the regular season ends).
// - Rooting Mode: rooting.html (SHADYNASTY only; this site is league-public).
(function(){
const LOCKED=[['1.01','joebags85','Rebuilding Morehouse’s',''],['1.02','DetroitDumpsterFires','DetroitDumpsterFire',''],['1.03','TheTunaSquad','TheTunaSquad',''],
  ['1.04','BamaGradLeague','A new dawn rising',''],['1.05','AdamDenver','Excessive Celebration','Bigmike9193'],['1.06','DetroitDumpsterFires','DetroitDumpsterFire','MyChubbHurts21']];
const fmt1=n=>(Math.round((+n||0)*100)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
async function po(){
  const {state,lg,T}=await current();const st=lg.settings||{},pws=+st.playoff_week_start||15,last=+st.last_scored_leg||0;
  const leg=+(state.display_week||state.week||last+1);const wk=Math.max(leg,last+1);
  const [wb,lb,M]=await Promise.all([j('league/'+LEAGUE+'/winners_bracket').catch(()=>[]),j('league/'+LEAGUE+'/losers_bracket').catch(()=>[]),j('league/'+LEAGUE+'/matchups/'+wk).catch(()=>[])]);
  return {state,lg,T,pws,last,wk,wb:wb||[],lb:lb||[],M:M||[],post:lg.status==='post_season'||lg.status==='complete'||last>=pws-1};
}
function nm(T,rid){const t=T[rid];return t?esc(t.team):'TBD';}
function bracketHTML(P,br,title,emoji){
  const round=Math.max(1,P.wk-P.pws+1),ms=br.filter(m=>+m.r===round);
  const inBr={};br.forEach(m=>{if(m.t1!=null)inBr[m.t1]=1;if(m.t2!=null)inBr[m.t2]=1;});
  const playing={};ms.forEach(m=>{if(m.t1!=null)playing[m.t1]=1;if(m.t2!=null)playing[m.t2]=1;});
  const byes=Object.keys(inBr).map(Number).filter(r=>!playing[r]);
  const pts={};P.M.forEach(m=>{pts[m.roster_id]=+m.points||0;});
  const row=(rid,side)=>`<span class="po6-t${rid!=null&&P.T[rid]&&P.T[rid].wz?' wz':''}">${rid!=null?nm(P.T,rid):(side||'TBD')}${rid!=null&&pts[rid]?` <b>${fmt1(pts[rid])}</b>`:''}</span>`;
  return `<div class="po6-b"><h3>${emoji} ${title} · ROUND ${round} · WEEK ${P.wk}</h3>`+
    (byes.length&&round===1?`<div class="po6-byes">BYE: ${byes.map(r=>row(r)).join(' · ')}</div>`:'')+
    ms.map(m=>{const done=m.w!=null;return `<div class="po6-m">${row(m.t1,m.t1_from?'Winner TBD':'TBD')}<i>vs</i>${row(m.t2,m.t2_from?'Winner TBD':'TBD')}${done?`<small>W: ${nm(P.T,m.w)}</small>`:''}</div>`;}).join('')+`</div>`;
}
async function home(k){
  if(k!=='home')return;const v=document.getElementById('view');if(!v)return;
  let P;try{P=await po();}catch(e){return;}
  if(!P.post||!P.wb.length)return;
  // playoff story replaces the stale "playoff bubble"
  v.querySelectorAll('.hook').forEach(h=>{const t=h.querySelector('.hk-t');if(!t||!/PLAYOFF BUBBLE/.test(t.textContent))return;
    const r1=P.wb.filter(m=>+m.r===1);const txt=r1.map(m=>`${nm(P.T,m.t1)} vs ${nm(P.T,m.t2)}`).join(' · ');
    t.textContent='🏆 PLAYOFFS · WEEK '+P.wk;const val=h.querySelector('.hk-v'),l=h.querySelector('.hk-l');
    if(val)val.textContent='Round '+Math.max(1,P.wk-P.pws+1);if(l)l.innerHTML=(txt?txt+'. ':'')+'<a href="rooting.html">📣 Playoff Rooting Mode →</a>';h.setAttribute('href','#race');});
  if(v.querySelector('.po6'))return;
  const sec=document.createElement('section');sec.className='panel po6';
  sec.innerHTML=`<h2>🏆 2026 PLAYOFFS <small><a href="rooting.html">📣 ROOTING MODE</a></small></h2><div class="po6-g">${bracketHTML(P,P.wb,'Playoffs','🏆')}${P.lb.length?bracketHTML(P,P.lb,'Toilet Bowl','🚽'):''}</div>`+
    `<div class="hint"><a href="#race">Full brackets →</a> · <a href="rooting.html">📣 Playoff Rooting Mode: who to root for and against this week →</a></div>`;
  const st=v.querySelector('.panel .hooks')?v.querySelector('.hooks').closest('.panel'):null;
  if(st)st.insertAdjacentElement('beforebegin',sec);else v.insertAdjacentElement('afterbegin',sec);
}
function lockedHTML(){
  return `<div class="lock6"><b>🔒 2027 ROOKIE DRAFT: 1.01–1.06 ARE LOCKED</b><ol>${LOCKED.map(([s,h,t,via])=>`<li><b>${s}</b> @${esc(h)}${via?` <small>(via @${esc(via)})</small>`:''}</li>`).join('')}</ol><div class="hint">Non-playoff picks are final (lowest max PF). 1.07–1.12 depend on how the playoffs finish and are projections only.</div></div>`;
}
async function draftish(k){
  if(k!=='draft'&&k!=='whatif')return;const v=document.getElementById('view');if(!v)return;
  let P;try{P=await po();}catch(e){return;}if(!P.post)return;
  if(k==='draft'){const p=v.querySelector('section.panel');if(p&&!p.querySelector('.lock6')){const h=p.querySelector('h2');if(h)h.insertAdjacentHTML('afterend',lockedHTML());else p.insertAdjacentHTML('afterbegin',lockedHTML());}
    // mark locked slots in the mock list
    p&&p.querySelectorAll('.dn').forEach(d=>{if(/^1\.0[1-6]$/.test(d.textContent.trim())&&!d.querySelector('.lk'))d.insertAdjacentHTML('beforeend','<span class="lk" title="Locked">🔒</span>');});}
  if(k==='whatif'){
    // find the projected draft heading and insert the locked list above the round 1 list
    const hs=[...v.querySelectorAll('h2,h3')].find(h=>/PROJECTED 2027 ROOKIE DRAFT/i.test(h.textContent));
    if(hs&&!v.querySelector('.lock6'))hs.insertAdjacentHTML('afterend',lockedHTML());
    v.querySelectorAll('*').forEach(()=>{});
  }
}
function race(k){
  if(k!=='race')return;const v=document.getElementById('view');if(!v)return;
  v.querySelectorAll('.hint').forEach(h=>{const m=/remaining schedule \(weeks (\d+)–(\d+)\)/.exec(h.textContent);if(m&&+m[1]>+m[2])h.innerHTML=h.innerHTML.replace(/\d+ playoff spots\. 3,000 simulated finishes of the real remaining schedule \(weeks \d+–\d+\), each team scoring like it has so far \(shrunk toward the league average\)\./,'The regular season is over, so these are the final standings and the playoff field is set.');});
  const p=v.querySelector('section.panel');if(p&&!v.querySelector('.po6-link'))p.insertAdjacentHTML('afterend','<div class="po6-link panel"><a href="rooting.html">📣 <b>Playoff Rooting Mode</b>: which NFL games matter this week, and who to root for and against →</a></div>');
}
const prev=R.after;
R.after=function(k){if(prev)prev(k);try{Promise.resolve(home(k)).catch(e=>console.warn('hq6 home',e&&e.stack||e));}catch(e){console.warn('hq6 home',e)}try{draftish(k);}catch(e){console.warn('hq6 draft',e)}try{race(k);}catch(e){console.warn('hq6 race',e)}};
})();

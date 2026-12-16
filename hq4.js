'use strict';
// SHADYNASTY HQ round 4 ("premium"): data-health banners, stretch-run tools, navigation. Loaded after every other page script.
(function(){
// ---------------- values-unavailable banner (FantasyCalc down / stale) ----------------
const VPAGES=new Set(['power','analyzer','teams','team','fleece','trades','draft','tank']);
const vBanner=k=>{const v=$('#view');if(!v||!VPAGES.has(k)||!D.vState||D.vState==='ok'||v.querySelector('.vwarn.fc'))return;
  const when=D.vAt?new Date(D.vAt).toLocaleDateString('en-US',{month:'short',day:'numeric'}):'';
  v.insertAdjacentHTML('afterbegin',`<div class="vwarn fc" role="status">${D.vState==='none'
    ?'⚠️ <b>Dynasty values didn\'t load</b> (FantasyCalc isn\'t answering). Player and pick values show as 0, so value-based rankings, trade grades and ideas are off until it\'s back.'
    :`⚠️ <b>Dynasty values are from ${esc(when)}</b>. FantasyCalc isn't answering, so these are the last ones we saved.`} <button type="button" class="chip" data-vretry>↻ Retry</button></div>`)};
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-vretry]');if(b){try{localStorage.removeItem('sn:fc3')}catch(x){}fullRefresh()}});
{const _a=R.after;R.after=k=>{if(_a)_a(k);vBanner(k);setTimeout(()=>vBanner(k),1500)}}
})();
// ======================= STAGE B: STRETCH-RUN TOOLS =======================
(function(){
const pad2=n=>String(n).padStart(2,'0'),rec=t=>`${t.w}-${t.l}${t.t?'-'+t.t:''}`;
const seasonM=async()=>{const {lg}=await current();const pws=+lg.settings.playoff_week_start||15;
  return pool(Array.from({length:pws-1},(_,k)=>()=>jc('league/'+LEAGUE+'/matchups/'+(k+1)).catch(()=>[])),8)};
const ctx=async()=>{const c=await current(),st=c.lg.settings||{},pws=+st.playoff_week_start||15,last=Math.min(+st.last_scored_leg||0,pws-1),pt=+st.playoff_teams||6;
  const M=await seasonM();return{...c,M,pws,last,pt,n:Object.keys(c.T).length}};
// remaining regular-season games [{w,a,b,k}] (k = lock key used by tankodds.js)
const remGames=(M,last,pws)=>{const g=[];for(let w=last+1;w<pws;w++){const by={};(M[w-1]||[]).forEach(m=>{if(m.matchup_id!=null)(by[m.matchup_id]=by[m.matchup_id]||[]).push(m.roster_id)});
  Object.values(by).filter(p=>p.length===2).forEach(([a,b])=>g.push({w,a,b,k:w+':'+Math.min(a,b)+'-'+Math.max(a,b)}))}return g};
// ---- clinch / elimination: strict math (no guessing). A tie in wins could go either way on points for, so a tie never counts as safe.
function clinch(T,games,pt,locks){const ids=Object.keys(T).map(Number),W={},Rm={};ids.forEach(i=>{W[i]=T[i].w+(T[i].t||0)/2;Rm[i]=0});
  games.forEach(g=>{const L=locks&&locks[g.k];if(L!=null){W[+L]++}else{Rm[g.a]++;Rm[g.b]++}});
  const out={},ord=[...ids].sort((a,b)=>W[b]-W[a]||T[b].pf-T[a].pf);
  ids.forEach(i=>{const threats=ids.filter(j=>j!==i&&W[j]+Rm[j]>=W[i]).length,ahead=ids.filter(j=>j!==i&&W[j]>W[i]+Rm[i]).length;
    const o={W:W[i],R:Rm[i],po:threats<pt,bye:threats<2,one:threats<1,elim:ahead>=pt,byeOut:ahead>=2,pos:ord.indexOf(i)+1};
    // magic number vs the first team out (in-position teams) / elimination number vs the last team in (teams outside)
    const first=ord[pt],lastIn=ord[pt-1];
    if(!o.po&&!o.elim){if(o.pos<=pt&&first!=null){o.magic=Math.max(1,W[first]+Rm[first]-W[i]+1);o.vs=first}
      else if(lastIn!=null){o.tragic=Math.max(1,W[i]+Rm[i]-W[lastIn]+1);o.vs=lastIn}}
    out[i]=o});return out}
const chip=(c,T)=>c.one?'<span class="cl z" title="Clinched the #1 seed">🔒 #1 SEED</span>':c.bye?'<span class="cl y" title="Clinched a first-round bye">🔒 BYE</span>':c.po?'<span class="cl x" title="Clinched a playoff spot">✅ IN</span>':c.elim?'<span class="cl e" title="Mathematically eliminated from the playoffs">❌ OUT</span>':
  c.magic?`<span class="cl m" title="Any combination of ${c.magic} ${esc(T[c.vs]?T[c.vs].team:'')} losses + your wins locks a spot ahead of them">Magic # ${c.magic}</span>`:c.tragic?`<span class="cl t" title="Any combination of ${c.tragic} of your losses + ${esc(T[c.vs]?T[c.vs].team:'')} wins and you're out of the race with them">Elim # ${c.tragic}</span>`:'';
const badge=c=>c.one?'<sup class="clb z" title="Clinched #1 seed">z</sup>':c.bye?'<sup class="clb y" title="Clinched bye">y</sup>':c.po?'<sup class="clb x" title="Clinched playoffs">x</sup>':c.elim?'<sup class="clb e" title="Eliminated">e</sup>':'';
// expose for other modules / home
window.SNRace={ctx,remGames,clinch,chip,badge};


// Projected playoff + Toilet Bowl brackets for the Playoff Machine.
// Format comes from Sleeper: settings.playoff_teams / playoff_week_start / playoff_round_type
// (0 = one week per round) / playoff_type, plus the live winners_bracket and losers_bracket
// structures (rounds, byes, from-pointers, whether winners or losers advance). There is no
// loser_bracket_type field in the API; advancement is read from the losers_bracket itself.
// Seeding uses the Machine tiebreak (wins including ties as ½, then points for).
// Each seed is a distinct team in standings order (wins, then PF). A % is that team's chance of that seed.
const poWeek=(st,r)=>{const pws=+st.playoff_week_start||15;return (+st.playoff_round_type||0)===2?pws+(r-1)*2:pws+r-1};
const seedRank=T=>{const ids=Object.keys(T).map(Number).sort((a,b)=>(T[b].w+(T[b].t||0)/2)-(T[a].w+(T[a].t||0)/2)||T[b].pf-T[a].pf||a-b);const m={};ids.forEach((id,i)=>m[id]=i+1);return m};
const annotate=(br,sm)=>(br||[]).map(m=>({m:m.m,r:m.r,p:m.p,t1_from:m.t1_from,t2_from:m.t2_from,s1:m.t1!=null?sm[m.t1]:null,s2:m.t2!=null?sm[m.t2]:null}));
const standardSix=start=>[{m:1,r:1,s1:start+3,s2:start+4},{m:2,r:1,s1:start+5,s2:start+2},{m:3,r:2,s1:start,t2_from:{w:1}},{m:4,r:2,s1:start+1,t2_from:{w:2}},{m:5,r:2,p:5,t1_from:{l:1},t2_from:{l:2}},{m:6,r:3,p:1,t1_from:{w:3},t2_from:{w:4}},{m:7,r:3,p:3,t1_from:{l:3},t2_from:{l:4}}];
// One team per seed. Order is the scenario standings: wins (ties as ½, including picked games) then points for.
// Picking the modal team independently for each seed could put the same team in two seeds.
const likelySeeds=(T,S,CL,locked)=>{const ids=Object.keys(T).map(Number),out=[];
  const ord=[...ids].sort((a,b)=>CL[b].W-CL[a].W||T[b].pf-T[a].pf||a-b);
  ord.forEach((id,i)=>{const s=i+1,p=S[id]&&S[id].seed?S[id].seed[s-1]||0:0;out[s]={rid:id,p:locked?1:p,locked:!!locked||p>=0.995}});
  return out};
const avHTML=t=>t&&t.av?`<img class="av" src="${esc(t.av)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:'';
const brLab=(m,kind)=>m.p===1?(kind==='tb'?'🚽 TOILET BOWL FINAL':'🏆 CHAMPIONSHIP'):m.p?(kind==='tb'?'Consolation · ':'')+m.p+(m.p===3?'rd':'th')+' place':'';
const byeSeedsOf=br=>{const seen=new Set(),byes=[];(br||[]).slice().sort((a,b)=>a.r-b.r||a.m-b.m).forEach(m=>{if(m.r>1){if(m.s1&&!m.t1_from&&!seen.has(m.s1))byes.push(m.s1);if(m.s2&&!m.t2_from&&!seen.has(m.s2))byes.push(m.s2)}if(m.s1)seen.add(m.s1);if(m.s2)seen.add(m.s2)});return byes};
const winnersAdvance=br=>(br||[]).some(m=>(m.t1_from&&m.t1_from.w)||(m.t2_from&&m.t2_from.w));
function resolveSide(from,seed,br,seeds,T,picks,cache){
  if(from){const mid=from.w||from.l,src=(br||[]).find(x=>x.m===mid);if(!src)return null;
    const occ=resolveMatch(src,br,seeds,T,picks,cache);if(!occ.a||!occ.b)return null;
    const pick=picks[src.m];
    if(pick!=null){const w=occ.a.rid===pick?occ.a:occ.b.rid===pick?occ.b:null;if(!w)return null;const l=w===occ.a?occ.b:occ.a,x=from.w?w:l;return {rid:x.rid,seed:x.seed,chalk:false,t:T[x.rid]}}
    const hi=occ.a.seed<=occ.b.seed?occ.a:occ.b,lo=hi===occ.a?occ.b:occ.a,x=from.w?hi:lo;
    return {rid:x.rid,seed:x.seed,chalk:true,t:T[x.rid]}}
  if(seed){const s=seeds[seed],t=s&&T[s.rid];return t?{rid:t.rid,seed,chalk:false,t,p:s.p,locked:s.locked}:null}
  return null}
function resolveMatch(m,br,seeds,T,picks,cache){if(cache[m.m])return cache[m.m];cache[m.m]={a:null,b:null,m:m};
  cache[m.m].a=resolveSide(m.t1_from,m.s1,br,seeds,T,picks,cache);cache[m.m].b=resolveSide(m.t2_from,m.s2,br,seeds,T,picks,cache);return cache[m.m]}
function prunePicks(br,seeds,T,picks){const cache={},order=(br||[]).slice().sort((a,b)=>a.r-b.r||a.m-b.m);
  order.forEach(m=>{const occ=resolveMatch(m,br,seeds,T,picks,cache),w=picks[m.m];
    if(w!=null&&!((occ.a&&occ.a.rid===w)||(occ.b&&occ.b.rid===w)))delete picks[m.m]})}
function champOf(br,seeds,T,picks,adv){const fin=(br||[]).find(m=>m.p===1);if(!fin||picks[fin.m]==null)return null;
  const occ=resolveMatch(fin,br,seeds,T,picks,{}),w=picks[fin.m];
  const winner=(occ.a&&occ.a.rid===w)?occ.a:(occ.b&&occ.b.rid===w)?occ.b:null,loser=winner&&winner===occ.a?occ.b:occ.a;
  const champ=adv===false?loser:winner;return champ&&champ.t?champ:null}
function brPickRow(side,m,kind,picks,canPick){if(!side||!side.t)return '<div class="pm-bs tbd"><i>TBD</i></div>';
  const t=side.t,picked=picks[m.m],win=picked===t.rid,lose=picked!=null&&picked!==t.rid;
  const cls=['pm-bs',win?'win':'',lose?'lose':'',side.chalk&&picked==null?'chalk':''].filter(Boolean).join(' ');
  const pct=!side.chalk&&side.p!=null&&!side.locked?`<small class="pm-bp">${pc(side.p)}</small>`:'';
  const inner=`<span class="pm-bn">${avHTML(t)}<b>${esc(t.team)}</b></span><span class="pm-bm"><em>#${side.seed}</em>${pct}</span>`;
  return canPick?`<button type="button" class="${cls}" data-kind="${kind}" data-m="${m.m}" data-r="${t.rid}" aria-pressed="${win}">${inner}</button>`:`<div class="${cls}">${inner}</div>`}
function drawBracket(el,br,seeds,T,st,kind,picks,adv){picks=picks||{};if(!(br||[]).length){el.innerHTML='<div class="hint">Sleeper hasn\'t published this bracket yet.</div>';return}
  const cache={},rounds={};br.forEach(m=>(rounds[m.r]=rounds[m.r]||[]).push(m));const byes=byeSeedsOf(br);
  el.innerHTML=Object.keys(rounds).sort((a,b)=>a-b).map(r=>{const wk=poWeek(st,+r);
    const games=rounds[r].sort((a,b)=>(a.p||0)-(b.p||0)||a.m-b.m).map(m=>{const occ=resolveMatch(m,br,seeds,T,picks,cache),can=!!(occ.a&&occ.a.t&&occ.b&&occ.b.t);
      const cr=m.p===1&&picks[m.m]!=null&&occ.a&&occ.b?(()=>{const w=picks[m.m],winner=occ.a.rid===w?occ.a:occ.b,loser=winner===occ.a?occ.b:occ.a,champ=adv===false?loser:winner;if(!champ||!champ.t)return '';return kind==='tb'?`<div class="pm-crown tb">🚽 ${esc(champ.t.team)} ${adv===false?'takes the Toilet Bowl':'wins the Toilet Bowl'}</div>`:`<div class="pm-crown">👑 ${esc(champ.t.team)} is your projected champion</div>`})():'';
      return `<div class="pm-brm${m.p===1?' fin':''}"><div class="pm-brh">M${m.m}${brLab(m,kind)?' · '+brLab(m,kind):''}</div>${brPickRow(occ.a,m,kind,picks,can)}${brPickRow(occ.b,m,kind,picks,can)}${cr}</div>`}).join('');
    const byeBox=+r===1&&byes.length?`<div class="pm-bye"><strong>FIRST-ROUND BYES</strong>${byes.map(s=>{const x=seeds[s],t=x&&T[x.rid];return t?`<div class="pm-bs">${avHTML(t)}<span class="pm-bn"><b>${esc(t.team)}</b></span><span class="pm-bm"><em>#${s}</em>${x.locked?'':`<small class="pm-bp">${pc(x.p)}</small>`}<span class="cl y">BYE</span></span></div>`:`<div class="pm-bs tbd"><i>TBD · #${s}</i></div>`}).join('')}</div>`:'';
    return `<div class="pm-brc"><h4>ROUND ${r} · WEEK ${wk}</h4><div class="pm-brg">${games}${byeBox}</div></div>`}).join('')}
function paintChamp(el,br,seeds,T,picks,kind,adv){if(!el)return;const c=champOf(br,seeds,T,picks,adv);
  if(!c||!c.t){el.innerHTML='';el.hidden=true;return}el.hidden=false;
  if(kind==='tb'){el.className='pm-champ tb';el.innerHTML=`🚽 <b>${esc(c.t.team)}</b> ${adv===false?'takes the Toilet Bowl (losers advance)':'wins the Toilet Bowl'}`}
  else{el.className='pm-champ';el.innerHTML=`👑 <b>${esc(c.t.team)}</b> is your projected champion`}}

const slotLab=(r,n)=>r+'.'+String(n).padStart(2,'0');
function pickOwnerOf(tp,season,round,orig){const x=(tp||[]).find(p=>+p.season===+season&&+p.round===+round&&+p.roster_id===+orig);return x?+x.owner_id:+orig}
function projMaxOf(t,S,nRem){const cur=+(t&&t.max)||0;if(!nRem)return{v:cur,proj:false};const s=S&&t&&S[t.rid];if(s&&s.mu!=null&&s.gap!=null)return{v:cur+nRem*(s.mu+s.gap),proj:true};const g=Math.max(1,(t.w||0)+(t.l||0)+(t.t||0));return{v:cur+nRem*(cur/g),proj:true}}
function chalkFill(br,seeds,T,picks){const p=Object.assign({},picks),order=(br||[]).slice().sort((a,b)=>a.r-b.r||a.m-b.m);
  order.forEach(m=>{if(p[m.m]!=null)return;const occ=resolveMatch(m,br,seeds,T,p,{});if(occ.a&&occ.b)p[m.m]=occ.a.seed<=occ.b.seed?occ.a.rid:occ.b.rid});return p}
function placesFrom(br,seeds,T,picks){const p=chalkFill(br,seeds,T,picks),cache={},place={};
  (br||[]).forEach(m=>{if(m.p==null)return;const occ=resolveMatch(m,br,seeds,T,p,cache);if(!occ.a||!occ.b||p[m.m]==null)return;
    const w=p[m.m],winner=occ.a.rid===w?occ.a:occ.b,loser=winner===occ.a?occ.b:occ.a;if(winner)place[winner.rid]=m.p;if(loser)place[loser.rid]=m.p+1});return place}
function placeRanges(br,seeds,T,picks){const undone=(br||[]).slice().sort((a,b)=>a.r-b.r||a.m-b.m).filter(m=>picks[m.m]==null).map(m=>m.m),ranges={};
  if(undone.length>12)return ranges;
  (function rec(i,p){if(i>=undone.length){const place=placesFrom(br,seeds,T,p);Object.keys(place).forEach(rid=>{const pl=place[rid],r=ranges[rid];if(!r)ranges[rid]={lo:pl,hi:pl};else{r.lo=Math.min(r.lo,pl);r.hi=Math.max(r.hi,pl)}});return}
    const mid=undone[i],m=(br||[]).find(x=>x.m===mid),occ=resolveMatch(m,br,seeds,T,p,{});
    if(!occ.a||!occ.b){rec(i+1,p);return}[occ.a.rid,occ.b.rid].forEach(w=>{const np=Object.assign({},p);np[mid]=w;rec(i+1,np)})})(0,Object.assign({},picks));return ranges}
function draftSlots(seeds,T,S,pt,nRemOf,br,picks,projFn){const mxOf=rid=>(projFn||(id=>projMaxOf(T[id],S,nRemOf(id))))(rid);const ids=Object.keys(T).map(Number),n=ids.length,po=[],non=[];
  for(let s=1;s<=n;s++){const x=seeds[s];if(!x||!T[x.rid])continue;(s<=pt?po:non).push({rid:x.rid,seed:s,p:x.p,locked:x.locked})}
  non.sort((a,b)=>{const ma=mxOf(a.rid).v,mb=mxOf(b.rid).v;return ma-mb||((T[a.rid].max||0)-(T[b.rid].max||0))||a.rid-b.rid});
  const likely=placesFrom(br,seeds,T,picks),ranges=placeRanges(br,seeds,T,picks);
  po.forEach(t=>{if(likely[t.rid]==null)likely[t.rid]=t.seed});
  po.sort((a,b)=>(likely[b.rid]||99)-(likely[a.rid]||99)||b.seed-a.seed);
  return non.concat(po).map((t,i)=>{const slot=i+1,mx=mxOf(t.rid),isPo=t.seed<=pt;let lo=slot,hi=slot;
    if(isPo&&ranges[t.rid]){lo=n-ranges[t.rid].hi+1;hi=n-ranges[t.rid].lo+1}if(lo>hi){const z=lo;lo=hi;hi=z}
    return {rid:t.rid,seed:t.seed,slot,lo,hi,place:isPo?likely[t.rid]:null,non:!isPo,mx:mx.v,proj:mx.proj,locked:t.locked,p:t.p}})}
function draftPickHTML(rows,T,tp,season,me,fmtMax,tbNote){
  const owner=r=>pickOwnerOf(tp,season,r.round,r.orig),isMe=rid=>!!(T[rid]&&(T[rid].wz||T[rid].me||rid===me));
  const bits=[];for(let r=1;r<=2;r++)rows.forEach(row=>{const own=pickOwnerOf(tp,season,r,row.rid);if(!isMe(own))return;
    let s=slotLab(r,row.slot);if(row.lo!==row.hi)s+=' ('+slotLab(r,row.lo)+'–'+slotLab(r,row.hi)+')';
    if(own!==row.rid)s+=' (via '+(T[row.rid]?String(T[row.rid].team||'').trim():'Team '+row.rid)+')';bits.push(s)});
  if(tbNote&&tbNote.mine)bits.push('2.13 (Toilet Bowl)');
  const yours=bits.length?`<div class="pm-yours"><b>Your picks:</b> ${bits.map(esc).join(', ')}</div>`:`<div class="pm-yours mute">You don't currently own a 1st- or 2nd-round pick in this draft${tbNote&&tbNote.open?' — win the Toilet Bowl and you get 2.13':''}.</div>`;
  const rowHTML=(r,row)=>{const own=pickOwnerOf(tp,season,r,row.rid),O=T[own]||T[row.rid],orig=T[row.rid],via=own!==row.rid,range=row.lo!==row.hi,me=isMe(own);
    const slot=range?`<b>${slotLab(r,row.slot)}</b><small class="pm-dr">could be ${slotLab(r,row.lo)}–${slotLab(r,row.hi)}</small>`:`<b>${slotLab(r,row.slot)}</b>`;
    const pct=!row.locked&&row.p!=null&&row.p<0.995?`<small class="pm-bp">${pc(row.p)}</small>`:'';
    return `<li class="pm-di${me?' me':''}"><span class="pm-dk">${slot}</span><span class="pm-dn">${avHTML(O)}<span><b>${esc(O?O.team:'TBD')}</b>${via?`<small>via ${esc(orig?String(orig.team||'').trim():'')}</small>`:''}</span></span><span class="pm-dx">${pct}<em${row.proj?' title="Projected max PF (current + remainder)"':''}>${fmtMax(row.mx)}${row.proj?' <i>proj</i>':''}</em></span></li>`};
  return `${yours}<h4>ROUND 1</h4><ol class="pm-dl">${rows.map(row=>rowHTML(1,row)).join('')}</ol><h4>ROUND 2</h4><ol class="pm-dl">${rows.map(row=>rowHTML(2,row)).join('')}</ol>${tbNote?`<div class="hint pm-tb13">🚽 Toilet Bowl results don't change this order. The champ gets a supplemental <b>2.13</b>${tbNote.who?`: <b>${esc(tbNote.who)}</b>`:tbNote.open?' — pick the Toilet Bowl final to see who.':'.'}</div>`:''}`}

// ---------------- 🔮 WHAT IF (#whatif): remaining games, brackets, and projected 2027 draft order ----------------
const LK=()=>'sn:scen:'+LEAGUE;
const enc=(locks,G)=>G.filter(g=>locks[g.k]!=null).map(g=>g.w+'.'+g.a+'-'+g.b+'.'+locks[g.k]).join(',');
const dec=(s,G)=>{const L={};String(s||'').split(',').forEach(x=>{const m=/^(\d+)\.(\d+)-(\d+)\.(\d+)$/.exec(x);if(!m)return;const g=G.find(g=>g.w===+m[1]&&((g.a===+m[2]&&g.b===+m[3])||(g.a===+m[3]&&g.b===+m[2])));if(g&&(+m[4]===g.a||+m[4]===g.b))L[g.k]=+m[4]});return L};
R.whatif=async(el,arg)=>{const C=await ctx(),{T,M,pws,last,pt,lg,tp}=C;
  const over=!['in_season'].includes(lg.status)||last>=pws-1;
  const G=over?[]:remGames(M,last,pws),weeks=[...new Set(G.map(g=>g.w))];let locks=arg?dec(decodeURIComponent(arg),G):(LS.get(LK())||{});
  Object.keys(locks).forEach(k=>{if(!G.some(g=>g.k===k))delete locks[k]});
  const st=lg.settings||{},nTeam=Object.keys(T).length;
  const [wbRaw,lbRaw]=await Promise.all([jc('league/'+LEAGUE+'/winners_bracket').catch(()=>[]),jc('league/'+LEAGUE+'/losers_bracket').catch(()=>[])]);
  const sm=seedRank(T);let wb=annotate(wbRaw,sm),lb=annotate(lbRaw,sm);
  if(!wb.length||!wb.some(m=>m.s1||m.s2))wb=standardSix(1);
  if(!lb.length||!lb.some(m=>m.s1||m.s2))lb=standardSix(pt+1);
  const tbN=nTeam-pt,tbAdv=winnersAdvance(lbRaw.length?lbRaw:lb)?'winners advance':'losers advance';
  const rMax=Math.max(0,...wb.map(m=>m.r),...lb.map(m=>m.r)),wk0=poWeek(st,1),wkN=poWeek(st,rMax||3);
  let wk=weeks[0];const N=SNTank.N,base=SNTank.simTank(T,M,last,pws,pt,N),ppg=t=>t.pf/Math.max(1,t.w+t.l+t.t);
  const NEXT=String(+lg.season+1),has213=true;
  el.innerHTML=`<div class="pm-wrap"><nav class="pm-jump" aria-label="On this page">${over?'':'<button type="button" class="pmb" data-jump="wi-games">Games</button>'}<button type="button" class="pmb" data-jump="wi-table">Standings</button><button type="button" class="pmb" data-jump="wi-playoffs">Playoffs</button><button type="button" class="pmb" data-jump="wi-toilet">Toilet Bowl</button><button type="button" class="pmb" data-jump="wi-draft">Draft</button></nav>
    <section class="panel pm" id="wi-games"><h2>🔮 WHAT IF <small>${NEXT} SCENARIOS</small></h2><div class="hint">${over?'The regular season is over, so there\'s nothing left to pick. Brackets and the projected draft order below use the final seeds.':'Pick the winners of any remaining game, then tap teams in the playoff and Toilet Bowl brackets. The standings table, brackets, and projected '+NEXT+' rookie draft order all update from your scenario. Same '+N.toLocaleString()+'-run simulation as the <a href="#race">Playoff Race</a> and <a href="#tank">Tank Race</a>, with your picks forced. <b>Clinched / eliminated</b> is strict math: ties go to points for, so a tie never counts as safe. Share a scenario with the link button.'}</div>
    ${over?'':`<div class="pm-wk" role="tablist"></div><div class="pm-g"></div>
    <div class="pm-act"><button type="button" class="pmb" data-a="chalk">⭐ Favorites win this week</button><button type="button" class="pmb" data-a="clrw">Clear this week</button><button type="button" class="pmb" data-a="clr">Clear all</button><button type="button" class="pmb" data-a="share">🔗 Copy scenario link</button></div>`}</section>
    <section class="panel" id="wi-table"><h2>📊 WHAT YOUR PICKS DO</h2><div class="pm-sum hint"></div><div class="tw"><table class="pm-t"><thead><tr><th>#</th><th>TEAM</th><th>W-L</th><th>PLAYOFFS</th><th class="hs">BYE</th><th class="hs">#1</th><th>STATUS</th></tr></thead><tbody></tbody></table></div>
    <div class="hint">W-L includes your picks. Arrows compare to no picks. Magic # = your wins + their losses needed to finish ahead of the first team out; Elim # = your losses + their wins that knock you out of reach of the last team in.</div></section>
    <section class="panel pm-brx" id="wi-playoffs"><h2>🏆 PROJECTED PLAYOFF BRACKET</h2>
      <div class="hint">${pt}-team Sleeper bracket, ${rMax} round${rMax===1?'':'s'} in weeks ${wk0}–${wkN} (${(+st.playoff_round_type||0)===2?'two weeks per round':'one week per round'}). Seeds 1–2 get first-round byes. Seeded by wins, then points for — same tiebreak as the table. A % is that team's chance of that seed, and each seed is a different team. <b>Tap a team in any matchup to advance them</b> to the final. Unpicked games default to the higher seed, shown faintly in later rounds. Changing a seed or an earlier pick clears later picks that no longer fit.</div>
      <div class="pm-act pm-bact"><button type="button" class="pmb" data-a="resetpo">↺ Reset playoff bracket</button></div>
      <div class="pm-br" data-br="po" role="region" aria-label="Projected playoff bracket"></div>
      <div class="pm-champ" data-champ="po" hidden></div></section>
    <section class="panel pm-brx" id="wi-toilet"><h2>🚽 PROJECTED TOILET BOWL</h2>
      <div class="hint">${tbN}-team losers bracket from Sleeper (${tbAdv}; the champ earns the supplemental <b>2.13</b>). Same ${rMax}-round, first-round-bye format. Seeds ${pt+1}–${pt+2} (best of the misses) get byes. Tap a team to pick the game winner; the ${tbAdv==='winners advance'?'winner':'loser'} of the final is the Toilet Bowl champ.</div>
      <div class="pm-act pm-bact"><button type="button" class="pmb" data-a="resettb">↺ Reset Toilet Bowl bracket</button></div>
      <div class="pm-br" data-br="tb" role="region" aria-label="Projected Toilet Bowl bracket"></div>
      <div class="pm-champ tb" data-champ="tb" hidden></div></section>
    <section class="panel pm-draftx" id="wi-draft"><h2>🎓 PROJECTED ${NEXT} ROOKIE DRAFT</h2>
      <div class="hint">Non-playoff teams pick first, by <b>lowest max PF</b> (projected for the remaining regular-season weeks). Then playoff teams pick by finish: eliminated earliest first, champion last. Toilet Bowl results don't change this order — they only add SHADYNASTY's supplemental 2.13. Traded picks from Sleeper. Unpicked playoff games show the likeliest slot (higher seed) and the range that's still open.</div>
      <div class="pm-draft" data-draft></div></section></div>`;
  const root=el.querySelector('.pm-wrap');
  const wkEl=root.querySelector('.pm-wk'),gEl=root.querySelector('.pm-g'),tb=root.querySelector('.pm-t tbody'),sum=root.querySelector('.pm-sum'),draftEl=root.querySelector('[data-draft]');
  const poEl=root.querySelector('[data-br="po"]'),tbEl=root.querySelector('[data-br="tb"]');
  const poChamp=root.querySelector('[data-champ="po"]'),tbChamp=root.querySelector('[data-champ="tb"]');
  const tbAdvW=tbAdv==='winners advance';
  const BK=()=>'sn:brack:'+LEAGUE;
  let bpicks=(()=>{const p=LS.get(BK())||{};return {po:p.po&&typeof p.po==='object'?p.po:{},tb:p.tb&&typeof p.tb==='object'?p.tb:{}}})();
  let seedsNow=null,SNow=null;
  const saveBrack=()=>LS.set(BK(),{po:bpicks.po,tb:bpicks.tb});
  const nRemOf=rid=>G.filter(g=>g.a===rid||g.b===rid).length;
  const drawDraft=()=>{if(!draftEl||!seedsNow)return;
    const rows=draftSlots(seedsNow,T,SNow,pt,nRemOf,wb,bpicks.po);
    const c=champOf(lb,seedsNow,T,bpicks.tb,tbAdvW);
    const meStillIn=!c&&(lb||[]).some(m=>{const occ=resolveMatch(m,lb,seedsNow,T,bpicks.tb,{});return (occ.a&&T[occ.a.rid]&&T[occ.a.rid].wz)||(occ.b&&T[occ.b.rid]&&T[occ.b.rid].wz)});
    const tbNote=has213?{who:c&&c.t?c.t.team:null,mine:!!(c&&c.t&&c.t.wz),open:!c,inPlay:meStillIn}:null;
    draftEl.innerHTML=draftPickHTML(rows,T,tp,NEXT,null,fmt,tbNote)};
  const drawBrackets=()=>{if(!seedsNow)return;
    prunePicks(wb,seedsNow,T,bpicks.po);prunePicks(lb,seedsNow,T,bpicks.tb);saveBrack();
    if(poEl)drawBracket(poEl,wb,seedsNow,T,st,'po',bpicks.po,true);if(tbEl)drawBracket(tbEl,lb,seedsNow,T,st,'tb',bpicks.tb,tbAdvW);
    paintChamp(poChamp,wb,seedsNow,T,bpicks.po,'po',true);paintChamp(tbChamp,lb,seedsNow,T,bpicks.tb,'tb',tbAdvW);drawDraft()};
  const save=()=>{LS.set(LK(),locks);try{const s=enc(locks,G);history.replaceState(null,'','#whatif'+(s?'/'+s:''))}catch(e){}};
  const drawWeeks=()=>{if(!wkEl)return;wkEl.innerHTML=weeks.map(w=>{const n=G.filter(g=>g.w===w&&locks[g.k]!=null).length,t=G.filter(g=>g.w===w).length;return`<button type="button" role="tab" class="pmb${w===wk?' on':''}" data-w="${w}">WK ${w}${n?` <small>${n}/${t}</small>`:''}</button>`}).join('')};
  const drawGames=()=>{if(!gEl)return;gEl.innerHTML=G.filter(g=>g.w===wk).map(g=>{const A=T[g.a],B=T[g.b],L=locks[g.k];if(!A||!B)return'';
    const side=(X,o)=>`<button type="button" class="pm-s${L===X.rid?' win':L===o.rid?' lose':''}" data-k="${g.k}" data-r="${X.rid}" aria-pressed="${L===X.rid}"><b>${esc(X.team)}</b><small>${rec(X)} · ${fmt(ppg(X))}/wk</small></button>`;
    return`<div class="pm-m">${side(A,B)}<span class="pm-v">vs</span>${side(B,A)}</div>`}).join('')||'<div class="hint">No games that week.</div>'};
  const run=()=>{const S=Object.keys(locks).length?SNTank.simTank(T,M,last,pws,pt,N,locks):base,CL=clinch(T,G,pt,locks);
    const ids=Object.keys(T).map(Number).sort((a,b)=>S[b].po-S[a].po||S[b].seed[0]-S[a].seed[0]||CL[b].W-CL[a].W||T[b].pf-T[a].pf);
    const d=(a,b)=>{const x=Math.round((a-b)*100);return x>=1?`<span class="mv up">▲${x}</span>`:x<=-1?`<span class="mv dn">▼${-x}</span>`:''};
    const by=x=>x.seed[0]+x.seed[1];
    tb.innerHTML=ids.map((i,k)=>{const t=T[i],s=S[i],b=base[i],c=CL[i],wl=c.W-t.w-(t.t||0)/2;return`<tr class="${k<pt?'po':''}${t.wz?' wz':''}"><td>${k+1}</td><td class="tm"><a href="#team/${i}">${esc(t.team)}</a>${badge(c)}</td><td>${t.w+wl}-${t.l+(G.filter(g=>locks[g.k]!=null&&(g.a===i||g.b===i)&&locks[g.k]!==i).length)}</td><td><b>${pc(s.po)}</b> ${d(s.po,b.po)}</td><td class="hs">${pc(by(s))}</td><td class="hs">${pc(s.seed[0])}</td><td>${chip(c,T)}</td></tr>`}).join('');
    const n=Object.keys(locks).length,newly=ids.filter(i=>CL[i].po&&!clinch(T,G,pt,{})[i].po).map(i=>T[i].team),gone=ids.filter(i=>CL[i].elim&&!clinch(T,G,pt,{})[i].elim).map(i=>T[i].team);
    sum.innerHTML=n?`<b>${n}</b> game${n===1?'':'s'} picked.${newly.length?` ✅ Clinches: <b>${newly.map(esc).join(', ')}</b>.`:''}${gone.length?` ❌ Eliminates: <b>${gone.map(esc).join(', ')}</b>.`:''}${!newly.length&&!gone.length?' Nobody clinches or gets eliminated yet.':''}`:'No picks yet: these are the current odds. Tap a team to make them win.';
    SNow=S;seedsNow=likelySeeds(T,S,CL,!over&&n===G.length&&G.length>0);
    drawBrackets()};
  let tm=0;const later=()=>{clearTimeout(tm);tm=setTimeout(run,30)};
  root.addEventListener('click',e=>{const jp=e.target.closest('[data-jump]');if(jp){const t=root.querySelector('#'+jp.dataset.jump);if(t)t.scrollIntoView({behavior:'smooth',block:'start'});return}
    const bp=e.target.closest('button.pm-bs[data-m]');
    if(bp){e.stopPropagation();const kind=bp.dataset.kind,m=+bp.dataset.m,r=+bp.dataset.r,P=bpicks[kind]||(bpicks[kind]={});if(P[m]===r)delete P[m];else P[m]=r;drawBrackets();return}
    const s=e.target.closest('.pm-s');if(s){const k=s.dataset.k,r=+s.dataset.r;if(locks[k]===r)delete locks[k];else locks[k]=r;save();drawWeeks();drawGames();later();return}
    const w=e.target.closest('[data-w]');if(w){wk=+w.dataset.w;drawWeeks();drawGames();return}
    const a=e.target.closest('[data-a]');if(!a)return;const act=a.dataset.a;
    if(act==='resetpo'){bpicks.po={};drawBrackets();return}
    if(act==='resettb'){bpicks.tb={};drawBrackets();return}
    if(act==='chalk')G.filter(g=>g.w===wk).forEach(g=>{locks[g.k]=ppg(T[g.a])>=ppg(T[g.b])?g.a:g.b});
    if(act==='clrw')G.filter(g=>g.w===wk).forEach(g=>delete locks[g.k]);if(act==='clr')locks={};
    if(act==='share'){const u=location.href.split('#')[0]+'#whatif/'+enc(locks,G);(navigator.clipboard?navigator.clipboard.writeText(u):Promise.reject()).then(()=>toast('🔗 Scenario link copied')).catch(()=>toast('Copy this: '+esc(u),6000));return}
    save();drawWeeks();drawGames();later()});
  drawWeeks();drawGames();run()};


// ---------------- Race page: canonical odds in the table + 🧮 CLINCH WATCH ----------------
{const _r=R.race;R.race=async(el,arg)=>{await _r(el,arg);if(arg&&/^\d{4}$/.test(arg))return;const C=await ctx();if(C.lg.status!=='in_season')return;
  const G=remGames(C.M,C.last,C.pws),CL=clinch(C.T,G,C.pt,{}),T=C.T;
  const order=Object.keys(T).map(Number).sort((a,b)=>CL[a].pos-CL[b].pos);
  const ln=i=>{const c=CL[i],t=T[i];return`<li class="${t.wz?'wz':''}"><span class="cw-n"><b>${c.pos}.</b> <a href="#team/${i}">${esc(t.team)}</a> <small>${rec(t)} · ${c.R} left</small></span>${chip(c,T)||'<span class="cl">—</span>'}</li>`};
  const nX=order.filter(i=>CL[i].po).length,nE=order.filter(i=>CL[i].elim).length;
  const html=`<section class="panel cw" id="clinch"><h2>🧮 CLINCH WATCH</h2><div class="hint">Strict math with ${G.length/ (C.n/2)|0} week${G.length/(C.n/2)===1?'':'s'} left (weeks ${C.last+1}–${C.pws-1}). ${nX?`<b>${nX}</b> clinched`:'Nobody has clinched'}${nE?`, <b>${nE}</b> eliminated`:', nobody eliminated'}. Tiebreak is points for, so a tie in wins never counts as safe.</div>
    <ol class="cw-l">${order.map(ln).join('')}</ol><a class="cta" href="#whatif">🔮 Open What If: pick the rest of the season, the playoffs, and your draft slots →</a></section>`;
  const first=[...el.querySelectorAll('section.panel')].find(s=>/PLAYOFF RACE/.test(s.textContent));if(first)first.insertAdjacentHTML('afterend',html);else el.insertAdjacentHTML('afterbegin',html);
  // the race table shows the canonical odds (same sim as Tank Race / Playoff Machine)
  try{const S=SNTank.simTank(T,C.M,C.last,C.pws,C.pt,SNTank.N);const tbl=first&&first.querySelector('tbody');if(tbl){
    const rows=[...tbl.querySelectorAll('tr')];rows.forEach(tr=>{const a=tr.querySelector('a[href^="#team/"]');if(!a)return;const rid=+a.getAttribute('href').split('/')[1],s=S[rid];if(!s)return;const td=tr.querySelectorAll('td');
      if(td[3])td[3].innerHTML=`<b>${pc(s.po)}</b>`;if(td[4])td[4].textContent=pc(s.seed[0]);tr._k=[s.po,s.seed[0],T[rid].w,T[rid].pf];a.insertAdjacentHTML('afterend',badge(CL[rid]))});
    rows.sort((x,y)=>{const a=x._k||[0,0,0,0],b=y._k||[0,0,0,0];return b[0]-a[0]||b[1]-a[1]||b[2]-a[2]||b[3]-a[3]}).forEach((tr,i)=>{tr.classList.toggle('po',i<C.pt);const c0=tr.querySelector('td');if(c0&&/^\d+$/.test(c0.textContent.trim()))c0.textContent=i+1;tbl.appendChild(tr)});
    const h=first.querySelector('.hint');if(h)h.innerHTML=h.innerHTML.replace(/3,000 simulated finishes/,`${SNTank.N.toLocaleString()} simulated finishes`).replace('Arrows = playoff-odds change since last week.','Same simulation as the Tank Race and the Playoff Machine. Arrows = playoff-odds change since last week. x = clinched, y = bye, z = #1 seed, e = eliminated.')}}catch(e){console.warn(e)}}}

// ---------------- ⏳ TRADE DEADLINE (from Sleeper's trade_deadline week + ESPN's schedule for that week) ----------------
async function deadline(){if(deadline.p)return deadline.p;return deadline.p=(async()=>{const {lg,state}=await current(),w=+(lg.settings||{}).trade_deadline||0;
  if(!w||w>18||lg.status!=='in_season')return null;
  const k='sn:dl:'+LEAGUE+':'+w;let d=CST.get(k,1);
  if(!d||Date.now()-d.at>6*36e5){try{const sb=await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?week=${w}&seasontype=2&dates=${lg.season}`).then(r=>r.ok?r.json():null);
      const ev=(sb&&sb.events)||[];if(ev.length){const ks=ev.map(e=>+new Date(e.date)).sort((a,b)=>a-b),done=ev.every(e=>((e.competitions[0].status||e.status).type||{}).state==='post');
        d={at:Date.now(),w,lastKick:ks[ks.length-1],end:ks[ks.length-1]+3.5*36e5,done};CST.set(k,d,1)}}catch(e){}}
  if(!d){const cw=+state.week||0;return{w,end:0,passed:cw>w,approx:true}}
  return{w,end:d.end,lastKick:d.lastKick,passed:d.done||Date.now()>d.end}})().catch(()=>null)}
const ETF=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const left=ms=>{if(ms<=0)return'now';const d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4);return d?`${d}d ${h}h`:h?`${h}h ${m}m`:`${m}m`};
const dlLine=D0=>D0.passed?`Trades are locked (Week ${D0.w} deadline passed). They reopen when the league renews for next season.`:D0.end?`Trades lock when the last Week ${D0.w} game ends (kickoff ${ETF.format(new Date(D0.lastKick))} ET, so roughly ${ETF.format(new Date(D0.end))} ET).`:`Trades lock after Week ${D0.w}.`;
window.SNDeadline={deadline,left,dlLine};
setInterval(()=>document.querySelectorAll('[data-dl]').forEach(x=>{const e=+x.dataset.dl;x.textContent=e>Date.now()?left(e-Date.now()):'LOCKED'}),30000);

// ---------------- 📆 DEADLINE DESK (top of Fleece Factory): buyer / bubble / seller board, each linked to its Fleece ideas ----------------
{const _f=R.fleece;R.fleece=async(el,arg)=>{await _f(el,arg);const [C,D0,V]=await Promise.all([ctx(),deadline(),values()]);if(!D0||C.lg.status!=='in_season')return;
  const T=C.T,S=SNTank.simTank(T,C.M,C.last,C.pws,C.pt,SNTank.N),ids=Object.keys(T).map(Number);const P=await playersFor(ids.flatMap(i=>T[i].players));
  const PD=posData(T,V,P),n=ids.length;
  const age=p=>V.a[p]||0,pos=p=>((P[p]||{}).p||[])[0]||'',old=p=>{const a=age(p),ps=pos(p);return a&&(ps==='RB'?a>=26:ps==='QB'?a>=32:a>=28)};
  const role=s=>s.po>=0.8?['buy','🛒 BUYER','Contender. Push chips in.']:s.po>=0.2?['bub','🎲 BUBBLE','Buy or bail. Pick a lane.']:['sell','🏷️ SELLER','Cash vets for picks and youth.'];
  const rows=ids.sort((a,b)=>S[b].po-S[a].po||T[b].pf-T[a].pf).map(i=>{const t=T[i],s=S[i],[k,lbl,why]=role(s),rk=PD.rk[i]||{},weak=POS4.slice().sort((a,b)=>(rk[b]||0)-(rk[a]||0))[0];
    const vets=t.players.filter(old).sort((a,b)=>(V.p[b]||0)-(V.p[a]||0)).slice(0,2).filter(p=>(V.p[p]||0)>=1500);
    const tip=k==='sell'?(vets.length?`Sell high: <b>${vets.map(p=>esc((PL[p]||P[p]||{}).n||'')).join('</b>, <b>')}</b>`:'No aging stars to cash. Hold and tank.'):`Weak spot: <b>${weak}</b> (#${rk[weak]} of ${n})`;
    return`<tr class="${t.wz?'wz':''}"><td class="tm"><a href="#team/${i}">${esc(t.team)}</a><span class="ow dd-why">${why}</span><span class="ow dd-mob">${tip.replace(/<\/?b>/g,'')}</span></td><td><b>${pc(s.po)}</b></td><td><span class="role ${k}">${lbl}</span></td><td class="dd-tip">${tip}<br><a class="dd-go" href="#fleece/team=${i}">🧶 Fleece ideas →</a></td></tr>`}).join('');
  const box=document.createElement('section');box.className='panel dd';box.id='deadline';
  box.innerHTML=`<h2>📆 DEADLINE DESK</h2><div class="dd-cd">${D0.passed?'<b>🔒 TRADES LOCKED</b>':`⏳ <b data-dl="${D0.end||0}">${D0.end?left(D0.end-Date.now()):'Week '+D0.w}</b> <span>until the trade deadline</span>`}</div><div class="hint">${dlLine(D0)} Roles from the canonical playoff odds: 80%+ buy, under 20% sell, everybody in between is on the bubble.</div>
    ${D0.passed?'':`<div class="tw"><table class="dd-t"><thead><tr><th>TEAM</th><th>PLAYOFFS</th><th>ROLE</th><th>MOVE</th></tr></thead><tbody>${rows}</tbody></table></div>`}`;
  el.insertBefore(box,el.firstChild)}}
// deep link #fleece/team=<rid>: pre-filter the Fleece Factory to that team once the filter bar is wired
{const _a=R.after;R.after=k=>{if(_a)_a(k);if(k!=='fleece')return;const m=/team=(\d+)/.exec(location.hash);if(!m)return;
  const sel=document.querySelector('[data-tf="ff"] select[data-f="team"]');if(sel){sel.value=m[1];sel.dispatchEvent(new Event('change'));const box=document.querySelector('[data-fl="ff"]');if(box)setTimeout(()=>box.scrollIntoView({behavior:'smooth',block:'start'}),60)}}}

// ---------------- 👟🍺 THE SHOEY LEDGER (Recap): lowest regular-season score each week owes a shoey ----------------
async function ledger(){const C=await ctx(),{T,M,last}=C;const cur={};Object.values(T).forEach(t=>cur[t.uid]={t,n:0,w:[],all:0,allW:[]});
  for(let w=1;w<=last;w++){const ms=(M[w-1]||[]).filter(m=>T[m.roster_id]&&m.points!=null);if(!ms.length)continue;const lo=ms.reduce((a,b)=>+b.points<+a.points?b:a);const u=T[lo.roster_id].uid;if(cur[u]){cur[u].n++;cur[u].w.push([w,+lo.points])}}
  try{const S=await all();S.forEach(s=>{if(String(s.season)===String(C.lg.season))return;s.wk.forEach((wk,wi)=>{if(wi+1>=s.pws||!wk.length)return;const lo=wk.reduce((a,b)=>b[2]<a[2]?b:a),tm=s.teams[lo[0]];if(tm&&cur[tm.uid]){cur[tm.uid].all++;cur[tm.uid].allW.push(s.season+' wk '+(wi+1))}})})}catch(e){}
  const L=Object.values(cur);L.forEach(x=>x.all+=x.n);return{L,season:C.lg.season,last}}
const SLR=["{T} has chugged from the boot {n} times this season. The league should name the shoe.","{T}: {n} shoeys and counting. That's not a slump, that's a lifestyle.","{T} leads the league in shoeys owed ({n}). Somebody buy this man a bigger boot."];
function ledgerHTML(X){const L=[...X.L].sort((a,b)=>b.n-a.n||b.all-a.all||a.t.team.localeCompare(b.t.team)),top=L[0],boots=n=>n?'👟'.repeat(Math.min(n,6))+(n>6?'+':''):'—';
  return`<section class="panel ledger" id="ledger"><h2>👟🍺 THE SHOEY LEDGER · ${esc(X.season)}</h2><div class="hint">League-low score each regular-season week owes the league a shoey. Weeks 1–${X.last} this season; all-time counts every season since 2021 (by manager, so renamed teams keep their tab).</div>
   ${top&&top.n?`<div class="rl">${pickOf(SLR,'sl'+X.last).replace('{T}',`<b>${esc(top.t.team)}</b>`).replace('{n}',top.n)}</div>`:''}
   <div class="tw"><table><thead><tr><th>#</th><th>TEAM</th><th>${esc(X.season)}</th><th class="hs">WEEKS</th><th>ALL-TIME</th></tr></thead><tbody>${L.map((x,i)=>`<tr class="${x.t.wz?'wz':''}"><td>${i+1}</td><td class="tm"><a href="#team/${x.t.rid}">${esc(x.t.team)}</a>${tag(x.t)}<span class="ow">${boots(x.n)}</span></td><td><b>${x.n}</b></td><td class="hs">${x.w.map(([w,p])=>`<span title="${fmt(p)} pts">wk ${w}</span>`).join(', ')||'—'}</td><td title="${esc(x.allW.slice(-8).join(', '))}">${x.all}</td></tr>`).join('')}</tbody></table></div></section>`}
window.SNLedger={ledger,ledgerHTML};
{const _rc=R.recap;R.recap=async(el,arg)=>{await _rc(el,arg);const box=document.createElement('div');box.innerHTML=`<section class="panel" id="ledger">${SPIN('Counting the shoeys…')}</section>`;
  const a=el.querySelector('#sawards')||el.querySelector('#rcard')||el.querySelector('#awards');if(a)a.after(box);else el.appendChild(box);
  ledger().then(X=>{box.innerHTML=ledgerHTML(X)}).catch(e=>{console.warn(e);box.innerHTML=''})}}

// ---------------- Home: stretch-run strip (deadline + clinch + ledger) and clinch badges in the standings ----------------
{const _h=R.home;R.home=async(el,arg)=>{await _h(el,arg);
  // Stretch-run strip + clinch badges: same data as before, filled in after first paint so Home isn't held by ctx()/ledger()/all().
  const hx=el.querySelector('.hx'),st0=[...el.querySelectorAll('section.panel')].find(s=>/STANDINGS/.test((s.querySelector('h2')||{}).textContent||''));
  (async()=>{const C=await ctx().catch(()=>null);if(!C||C.lg.status!=='in_season')return;
    const G=remGames(C.M,C.last,C.pws),CL=clinch(C.T,G,C.pt,{}),T=C.T;
    const st=st0&&st0.isConnected?st0:[...document.querySelectorAll('#view section.panel')].find(s=>/STANDINGS/.test((s.querySelector('h2')||{}).textContent||''));
    if(st)st.querySelectorAll('tbody tr').forEach(tr=>{const a=tr.querySelector('a[href^="#team/"]');if(!a||a.parentElement.querySelector('.clb'))return;const c=CL[+a.getAttribute('href').split('/')[1]];if(c)a.insertAdjacentHTML('afterend',badge(c))});
    if(st){const h=st.querySelector('.hint');if(h&&!/What If/.test(h.innerHTML)&&!/Playoff Machine/.test(h.innerHTML))h.innerHTML+=' x = clinched · y = bye · z = #1 seed · e = eliminated. <a href="#whatif">What If →</a>'}
    const [D0,X]=await Promise.all([deadline(),ledger().catch(()=>null)]);
    const nX=Object.values(CL).filter(c=>c.po).length,nE=Object.values(CL).filter(c=>c.elim).length,bub=Object.keys(T).map(Number).filter(i=>!CL[i].po&&!CL[i].elim).length;
    const sl=X?[...X.L].sort((a,b)=>b.n-a.n)[0]:null;
    const cards=[D0?`<a class="sr sr-dl" href="#deadline">${D0.passed?'<span class="sr-k">🔒 TRADES LOCKED</span><span class="sr-v">Deadline passed</span>':`<span class="sr-k">⏳ TRADE DEADLINE</span><span class="sr-v" data-dl="${D0.end||0}">${D0.end?left(D0.end-Date.now()):'Wk '+D0.w}</span>`}<span class="sr-l">${D0.passed?'Reopens at renewal':'After Week '+D0.w+' · Deadline Desk →'}</span></a>`:'',
      `<a class="sr" href="#whatif"><span class="sr-k">🔮 WHAT IF</span><span class="sr-v">${bub} alive</span><span class="sr-l">${nX} clinched · ${nE} eliminated · pick games, playoffs, draft slots →</span></a>`,
      sl&&sl.n?`<a class="sr" href="#ledger" data-go="recap"><span class="sr-k">👟🍺 SHOEY LEDGER</span><span class="sr-v">${esc(sl.t.team)}</span><span class="sr-l">${sl.n} shoey${sl.n===1?'':'s'} owed this season</span></a>`:''].join('');
    const host=hx&&hx.isConnected?hx.parentNode:document.getElementById('view');
    if(!host||host.querySelector('.srs'))return;
    const strip=`<section class="srs" aria-label="Stretch run">${cards}</section>`;
    const hx2=hx&&hx.isConnected?hx:host.querySelector('.hx');
    if(hx2)hx2.insertAdjacentHTML('afterend',strip);else host.insertAdjacentHTML('afterbegin',strip)})().catch(e=>console.warn('home strip',e))}}
// #ledger / #deadline / #clinch are anchors inside pages: route them to their page, then scroll
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href="#ledger"],a[href="#deadline"],a[href="#clinch"]');if(!a)return;e.preventDefault();
  const id=a.getAttribute('href').slice(1),pg={ledger:'recap',deadline:'fleece',clinch:'race'}[id];location.hash='#'+pg;const t0=Date.now(),tick=()=>{const x=document.getElementById(id);if(x&&!x.querySelector('.spin'))x.scrollIntoView({behavior:'smooth',block:'start'});else if(Date.now()-t0<15000)setTimeout(tick,250)};setTimeout(tick,300)});
})();

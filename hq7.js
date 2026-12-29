// SHADYNASTY HQ · hq7 (Dec 2026): OFFSEASON MODE.
// Switches on by itself once the championship is decided, and never before:
//   - the winners-bracket final (p = 1) has a winner, or
//   - the league status is 'complete' (or 'pre_draft'), or
//   - the league is 'complete' and next season's renewal exists.
// 'post_season' alone does NOT switch it (the title game is still to be played).
// Preview / testing: ?mode=offseason forces it on, ?mode=season forces the in-season site.
// While off, this file only adds its own check and changes nothing on the page.
(function(){
'use strict';
if(!window.SNNav||typeof R==='undefined')return;
const QP=new URLSearchParams(location.search),MODE=(QP.get('mode')||'').toLowerCase();
const FORCE_ON=MODE==='offseason',FORCE_OFF=MODE==='season'||MODE==='inseason';
const NFL_DRAFT={start:'2027-04-29T20:00:00-04:00',label:'Thu Apr 29 – Sat May 1, 2027',where:'Washington, D.C.'};   // NFL.com, Jun 25 2026
const NEXT_OF=lg=>String(+lg.season+1);
const link=(rid,T)=>T[rid]?'<a href="#team/'+rid+'">'+esc(T[rid].team)+'</a>':'TBD';
const rec=t=>t.w+'-'+t.l+(t.t?'-'+t.t:'');


// Sleeper can lag in writing w/l onto the bracket (on Dec 29 the week-16 semifinal results were scored but the bracket still
// showed null). Fill missing results from that week's scored matchup points, round by round, so "decided" means decided.
async function fillBracket(lg,br){br=(br||[]).map(m=>Object.assign({},m));if(!br.length)return br;
  const pws=+lg.settings.playoff_week_start||15,last=+lg.settings.last_scored_leg||0,rounds=[...new Set(br.map(m=>+m.r))].sort((a,b)=>a-b),res={};
  for(const r of rounds){const wk=pws+r-1;let pts=null;if(wk<=last){const M=await jc('league/'+lg.league_id+'/matchups/'+wk).catch(()=>[]);pts={};(M||[]).forEach(m=>pts[m.roster_id]=+m.points||0)}
    for(const m of br.filter(m=>+m.r===r)){for(const side of ['t1','t2']){if(m[side]==null&&m[side+'_from']){const f=m[side+'_from'],src=res[f.w||f.l];if(src&&src.w!=null)m[side]=f.w?src.w:src.l}}
      if(m.w==null&&pts&&m.t1!=null&&m.t2!=null&&pts[m.t1]!=null&&pts[m.t2]!=null&&pts[m.t1]!==pts[m.t2]){const a=pts[m.t1]>pts[m.t2];m.w=a?m.t1:m.t2;m.l=a?m.t2:m.t1;m._pts=1}
      res[m.m]=m}}
  return br}

// ---------------- mode detection ----------------
let MODE_P=null;
async function finalWinner(lg){let wb=await j('league/'+lg.league_id+'/winners_bracket').catch(()=>null);if(!wb)return null;wb=await fillBracket(lg,wb);const f=wb.find(m=>m.p===1);return f&&f.w?f.w:null}
async function renewalExists(lg){try{const ls=await j('user/'+CFG.COMMISH+'/leagues/nfl/'+(+lg.season+1));return (ls||[]).some(l=>String(l.previous_league_id)===String(lg.league_id))}catch(e){return false}}
function detect(){if(MODE_P)return MODE_P;return MODE_P=(async()=>{
  if(FORCE_OFF)return{on:false,why:'forced season'};
  const c=await current(),lg=c.lg;let why='';
  const fw=await finalWinner(lg);if(fw)why='championship decided';
  if(!why&&(lg.status==='complete'||lg.status==='pre_draft'))why='league status '+lg.status;
  if(!why&&lg.status!=='in_season'&&lg.status!=='post_season'&&await renewalExists(lg))why='next season exists';
  if(!why&&lg.status==='complete'&&await renewalExists(lg))why='next season exists';
  const auto=!!why;
  if(FORCE_ON)return{on:true,preview:!auto,why:auto?why:'preview'};
  return{on:auto,preview:false,why}})().catch(e=>{console.warn('offseason detect',e);return{on:FORCE_ON,preview:FORCE_ON,why:'error'}})}

// ---------------- draft order (league rules) ----------------
// Non-playoff teams first, by lowest max PF; then playoff teams by playoff finish, worst finish first (champion picks last).
async function draftOrder(){
  const c=await current(),lg=c.lg,T=c.T,pt=+lg.settings.playoff_teams||6,ts=Object.values(T);
  const wb=await fillBracket(lg,await j('league/'+LEAGUE+'/winners_bracket').catch(()=>[])||[]);
  const seeds=[...ts].sort((a,b)=>b.w-a.w||b.pf-a.pf),po=seeds.slice(0,pt),non=seeds.slice(pt).sort((a,b)=>a.max-b.max||a.pf-b.pf);
  const place={};wb.forEach(m=>{if(m.p&&m.w){place[m.w]=m.p;place[m.l]=m.p+1}});
  const champM=wb.find(m=>m.p===1),done=!!(champM&&champM.w);
  // playoff teams with a final place, worst first; teams still alive have no place yet
  const placed=po.filter(t=>place[t.rid]).sort((a,b)=>place[b.rid]-place[a.rid]);
  const alive=po.filter(t=>!place[t.rid]);
  return{c,lg,T,tp:c.tp||[],pt,seeds,po,non,place,done,placed,alive,wb};
}
function ownerOf(tp,season,round,rid){const x=(tp||[]).find(p=>String(p.season)===String(season)&&+p.round===+round&&+p.roster_id===+rid);return x?+x.owner_id:+rid}

// slot list for round 1..RD: [{slot:'1.01', r, n, orig, owner, locked, note}]
function slotsFor(O,rounds){const NEXT=NEXT_OF(O.lg),out=[],nT=Object.keys(O.T).length;
  const order=[...O.non.map(t=>({t,locked:true})),...O.placed.map(t=>({t,locked:true})),...O.alive.map(t=>({t,locked:false}))];
  for(let r=1;r<=rounds;r++)order.forEach((x,i)=>{const orig=x.t.rid,own=ownerOf(O.tp,NEXT,r,orig);
    out.push({r,n:i+1,slot:r+'.'+String(i+1).padStart(2,'0'),orig,owner:own,locked:x.locked,pending:!x.locked,place:O.place[orig]||null,non:!O.po.includes(x.t)})});
  return out}

// ---------------- countdowns ----------------
async function rookieDraftInfo(lg){const NEXT=NEXT_OF(lg);
  const tryL=async id=>{try{return await j('league/'+id+'/drafts')||[]}catch(e){return[]}};
  let ds=(await tryL(lg.league_id)).filter(d=>String(d.season)===NEXT);
  if(!ds.length){try{const ls=await j('user/'+CFG.COMMISH+'/leagues/nfl/'+NEXT)||[];const nx=ls.find(l=>String(l.previous_league_id)===String(lg.league_id));if(nx)ds=(await tryL(nx.league_id)).filter(d=>String(d.season)===NEXT)}catch(e){}}
  ds=ds.filter(d=>d.status!=='complete'||d.start_time).sort((a,b)=>(b.settings&&b.settings.rounds||0)-(a.settings&&a.settings.rounds||0));
  const d=ds[0];return d&&d.start_time?{at:+d.start_time,status:d.status}:{at:0,status:d?d.status:''}}
function cdText(ms){if(ms<=0)return'Now';const d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4);return d+'d '+h+'h '+m+'m'}
function countdownsHTML(lg,RD){const nfl=Date.parse(NFL_DRAFT.start);
  return '<section class="panel os-cd"><h2>⏳ COUNTDOWNS</h2><div class="os-cdg">'+
   '<div class="os-cdc"><div class="os-cdk">🏈 '+NEXT_OF(lg)+' NFL DRAFT</div><div class="os-cdv" data-cd="'+nfl+'">'+cdText(nfl-Date.now())+'</div><div class="hint">'+NFL_DRAFT.label+' · '+NFL_DRAFT.where+'. Countdown to the start of Round 1 (8:00 PM ET).</div></div>'+
   '<div class="os-cdc"><div class="os-cdk">🎓 SHADYNASTY '+NEXT_OF(lg)+' ROOKIE DRAFT</div>'+(RD.at?'<div class="os-cdv" data-cd="'+RD.at+'">'+cdText(RD.at-Date.now())+'</div><div class="hint">Start time from Sleeper: '+esc(new Date(RD.at).toLocaleString('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))+' ET.</div>':'<div class="os-cdv tbd">TBD</div><div class="hint">No start time is set on Sleeper yet.</div>')+'</div>'+
   '</div></section>'}
setInterval(()=>{document.querySelectorAll('[data-cd]').forEach(e=>{e.textContent=cdText(+e.dataset.cd-Date.now())})},30000);

// ---------------- rookie rankings ----------------
function boardOK(lg){return typeof BOARD27!=='undefined'&&String(BOARD_YEAR)===NEXT_OF(lg)}
function rankingsHTML(lg,limit){const NEXT=NEXT_OF(lg);
  if(!boardOK(lg))return '<section class="panel" id="rookies"><h2>📋 '+NEXT+' ROOKIE RANKINGS</h2><div class="vwarn">Pending: no '+NEXT+' rookie board is loaded.</div></section>';
  const L=limit?BOARD27.slice(0,limit):BOARD27;
  return '<section class="panel" id="rookies"><h2>📋 '+NEXT+' ROOKIE RANKINGS</h2><div class="hint">Superflex rookie board: consensus of DraftSharks + Dynasty Nerds SF, <b>as of '+esc(BOARD_ASOF)+'</b>. FantasyCalc does not publish values for prospects before they are drafted, so this is the board the site already uses. It moves before the NFL Draft.</div>'+
   '<div class="tw"><table class="mini os-rk"><thead><tr><th>#</th><th>PLAYER</th><th>POS</th><th>SCHOOL</th></tr></thead><tbody>'+L.map((p,i)=>'<tr><td>'+(i+1)+'</td><td class="tm"><b>'+esc(p[0])+'</b></td><td>'+esc(p[1])+'</td><td>'+esc(p[2])+'</td></tr>').join('')+'</tbody></table></div>'+(limit&&BOARD27.length>limit?'<div class="hint"><a href="#rookies">Full board ('+BOARD27.length+') →</a></div>':'')+'</section>'}

// ---------------- order + inventory ----------------
function orderHTML(O){const S=slotsFor(O,1),NEXT=NEXT_OF(O.lg),T=O.T;
  const row=s=>{const o=T[s.owner],g=T[s.orig];
    if(s.pending)return '<li class="os-pend"><b>'+s.slot+'</b> <span>Pending playoff finish</span></li>';
    return '<li class="'+(o&&o.wz?'wz':'')+'"><b>'+s.slot+'</b> 🔒 '+link(s.owner,T)+(s.owner!==s.orig?' <small>(via '+esc(g?g.team:'')+')</small>':'')+' <small class="mute">· '+(s.non?'non-playoff · max PF '+fmt(g.max):'playoff finish #'+s.place)+'</small></li>'};
  // pending slots: list the teams still alive rather than guessing an order
  const pend=S.filter(s=>s.pending);
  return '<section class="panel" id="order"><h2>🔒 '+NEXT+' ROOKIE DRAFT ORDER</h2><div class="hint">League rules: non-playoff teams pick first, by <b>lowest max PF</b>; playoff teams follow by finish, worst first, so the champion picks last. 🔒 = locked. Traded picks from Sleeper.</div>'+
   '<ol class="os-ord">'+S.filter(s=>!s.pending).map(row).join('')+pend.map(row).join('')+'</ol>'+
   (pend.length?'<div class="hint">No final playoff place yet (their slots lock once the placement games and final are done): '+O.alive.map(t=>link(t.rid,T)).join(', ')+'.</div>':'<div class="hint">The order is final.</div>')+'</section>'}
function inventoryHTML(O){const NEXT=NEXT_OF(O.lg),T=O.T,RD=+O.lg.settings.draft_rounds||4,S1=slotsFor(O,1),slotOf={};S1.forEach(s=>slotOf[s.orig]=s);
  const own={};Object.values(T).forEach(t=>own[t.rid]=[]);
  for(let r=1;r<=RD;r++)Object.values(T).forEach(t=>{const o=ownerOf(O.tp,NEXT,r,t.rid);if(own[o])own[o].push({r,orig:t.rid})});
  const lab=p=>{const s=slotOf[p.orig];const sl=p.r===1&&s&&!s.pending?s.slot:p.r===1&&s&&s.pending?p.r+'.??':String(p.r)+'';return p.orig===undefined?'':(p.r===1?sl:'R'+p.r)+(p.orig!==undefined&&T[p.orig]?' <small>via '+esc(abbr(T[p.orig].team))+'</small>':'')};
  const ts=Object.values(T).sort((a,b)=>own[b.rid].filter(p=>p.r===1).length-own[a.rid].filter(p=>p.r===1).length||own[b.rid].length-own[a.rid].length);
  return '<section class="panel" id="picks"><h2>🎟️ '+NEXT+' PICK INVENTORY</h2><div class="hint">Who owns each '+NEXT+' pick, from Sleeper\'s traded picks. "via" = the team whose finish sets that pick. Round 1 shows the locked slot; 1.?? = slot still pending the playoff finish.</div>'+
   '<div class="tw"><table class="mini os-inv"><thead><tr><th>TEAM</th>'+Array.from({length:RD},(_,i)=>'<th>R'+(i+1)+'</th>').join('')+'<th>#</th></tr></thead><tbody>'+
   ts.map(t=>'<tr class="'+(t.wz?'wz':'')+'"><td class="tm">'+link(t.rid,T)+'</td>'+Array.from({length:RD},(_,i)=>{const L=own[t.rid].filter(p=>p.r===i+1);return '<td>'+(L.length?L.map(p=>'<span class="'+(p.orig!==t.rid?'via':'')+'">'+(p.r===1?((slotOf[p.orig]&&!slotOf[p.orig].pending)?slotOf[p.orig].slot:'1.??'):'R'+p.r)+(p.orig!==t.rid?' <small>via '+esc(abbr(T[p.orig].team))+'</small>':p.r>1?' <small>own</small>':'')+'</span>').join('<br>'):'–')+'</td>'}).join('')+'<td><b>'+own[t.rid].length+'</b></td></tr>').join('')+
   '</tbody></table></div></section>'}

// ---------------- mock draft ----------------
let MOCK=null;
function mockHTML(O){const NEXT=NEXT_OF(O.lg);
  if(!boardOK(O.lg))return '<section class="panel" id="mock"><h2>📝 MOCK DRAFT</h2><div class="vwarn">Pending: no '+NEXT+' rookie board is loaded.</div></section>';
  const S=slotsFor(O,2);
  return '<section class="panel" id="mock"><h2>📝 '+NEXT+' MOCK DRAFT · ROUNDS 1–2</h2><div class="hint">Tap a player to draft him for the team on the clock, or use <b>Best available</b>. Slots marked pending belong to teams still in the playoffs; the pick still goes to whoever owns that team\'s pick. Nothing is saved.</div>'+
   '<div class="os-mockctl"><button class="chip" id="mk-bpa" type="button">⭐ Best available</button> <button class="chip" id="mk-auto" type="button">⏩ Auto-fill rest</button> <button class="chip" id="mk-reset" type="button">↺ Reset</button></div>'+
   '<div id="mk-clock" class="os-clock"></div><div class="os-mockg"><div id="mk-board" class="os-board"></div><ol id="mk-picks" class="os-mp"></ol></div></section>'}
function mockInit(O){const box=document.getElementById('mk-picks');if(!box||!boardOK(O.lg))return;MOCK={O,S:slotsFor(O,2),picks:[],avail:BOARD27.map((p,i)=>({i,p}))};mockPaint()}
function mockPaint(){if(!MOCK)return;const {O,S,picks,avail}=MOCK,T=O.T,k=picks.length,cur=S[k];
  const clk=document.getElementById('mk-clock');if(clk)clk.innerHTML=cur?'On the clock: <b>'+cur.slot+'</b> '+link(cur.owner,T)+(cur.owner!==cur.orig?' <small>(via '+esc(T[cur.orig].team)+')</small>':'')+(cur.pending?' <span class="pill">slot pending</span>':''):'<b>Mock complete.</b>';
  const bd=document.getElementById('mk-board');if(bd)bd.innerHTML=avail.slice(0,24).map(a=>'<button type="button" class="chip mk-pl" data-i="'+a.i+'"'+(cur?'':' disabled')+'>'+(a.i+1)+'. '+esc(a.p[0])+' <small>'+esc(a.p[1])+'</small></button>').join('');
  const mp=document.getElementById('mk-picks');if(mp)mp.innerHTML=S.map((s,i)=>{const pk=picks[i];return '<li class="'+(i===k?' on':'')+(s.pending?' os-pend':'')+'"><b>'+s.slot+'</b> <span>'+link(s.owner,T)+(s.owner!==s.orig?' <small>(via '+esc(T[s.orig].team)+')</small>':'')+'</span> <em>'+(pk?esc(pk.p[0])+' <small>'+esc(pk.p[1])+'</small>':'')+'</em></li>'}).join('')}
function mockTake(i){if(!MOCK||MOCK.picks.length>=MOCK.S.length)return;const a=MOCK.avail.findIndex(x=>x.i===i);if(a<0)return;MOCK.picks.push(MOCK.avail.splice(a,1)[0]);mockPaint()}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('#mk-bpa,#mk-auto,#mk-reset,.mk-pl');if(!b||!MOCK)return;
  if(b.classList.contains('mk-pl'))mockTake(+b.dataset.i);
  else if(b.id==='mk-bpa'){if(MOCK.avail[0])mockTake(MOCK.avail[0].i)}
  else if(b.id==='mk-auto'){while(MOCK.picks.length<MOCK.S.length&&MOCK.avail.length)mockTake(MOCK.avail[0].i)}
  else if(b.id==='mk-reset'){MOCK.picks=[];MOCK.avail=BOARD27.map((p,i)=>({i,p}));mockPaint()}});

// ---------------- team values, sellers ----------------
async function valueRows(){const c=await current(),V=await values();const TV=teamValue(c.T,V,c.tp,c.lg);
  const ros=[...new Set(Object.values(c.T).flatMap(t=>t.players||[]))];const P=await playersFor(ros);
  const W=windowData(c.T,V,c.tp,c.lg);const wz={};W.ts.forEach(x=>wz[x.t.rid]=x);
  const rows=Object.values(c.T).map(t=>({t,pv:TV[t.rid].pv,kv:TV[t.rid].kv,tot:TV[t.rid].tot,age:wz[t.rid]?wz[t.rid].age:0,zone:wz[t.rid]?wz[t.rid].z:''}));
  return{c,V,P,rows,none:D.vState==='none'}}
function valuesHTML(X,NEXT){if(X.none)return '<section class="panel" id="values"><h2>📊 '+NEXT+' TEAM VALUE POWER RANKINGS</h2><div class="vwarn">Pending: FantasyCalc values are unavailable right now.</div></section>';
  const R1=[...X.rows].sort((a,b)=>b.tot-a.tot),top=R1[0].tot||1;
  return '<section class="panel" id="values"><h2>📊 '+NEXT+' TEAM VALUE POWER RANKINGS</h2><div class="hint">Total dynasty value = roster (FantasyCalc superflex) + owned draft picks for the next three rookie drafts. Value-weighted roster age alongside.</div>'+
   '<div class="tw"><table class="mini"><thead><tr><th>#</th><th>TEAM</th><th>TOTAL</th><th>PLAYERS</th><th>PICKS</th><th>AGE</th><th></th></tr></thead><tbody>'+
   R1.map((x,i)=>'<tr class="'+(x.t.wz?'wz':'')+'"><td>'+(i+1)+'</td><td class="tm">'+link(x.t.rid,X.c.T)+'<div class="os-bar"><i style="width:'+Math.round(100*x.tot/top)+'%"></i></div></td><td><b>'+int(x.tot)+'</b></td><td>'+int(x.pv)+'</td><td>'+int(x.kv)+'</td><td>'+(x.age?x.age.toFixed(1):'–')+'</td><td>'+esc(x.zone)+'</td></tr>').join('')+'</tbody></table></div></section>'}
function sellersHTML(X,NEXT){if(X.none)return '<section class="panel" id="sellers"><h2>🏷️ WHO\'S SELLING</h2><div class="vwarn">Pending: FantasyCalc values are unavailable right now.</div></section>';
  const {V,P,c}=X;const old=p=>{const a=V.a[p]||0,ps=((P[p]||{}).p||[])[0]||'';return a&&(ps==='RB'?a>=26:ps==='QB'?a>=32:a>=28)};
  const rows=X.rows.map(x=>{const vets=x.t.players.filter(p=>old(p)&&(V.p[p]||0)>=1000).sort((a,b)=>(V.p[b]||0)-(V.p[a]||0));
    const vetVal=vets.reduce((s,p)=>s+(V.p[p]||0),0);return{...x,vets,vetShare:x.pv?vetVal/x.pv:0}});
  // sellers: rebuilding zones (Rebuild / Purgatory), most veteran-heavy first; older contenders are listed as likely buyers of veterans
  const sell=rows.filter(x=>x.zone==='Rebuild'||x.zone==='Purgatory').sort((a,b)=>b.vetShare-a.vetShare||b.age-a.age);
  const buy=rows.filter(x=>x.zone==='Contender').sort((a,b)=>b.tot-a.tot);
  const card=(x,kind)=>'<div class="os-sell '+(x.t.wz?'wz':'')+'"><div><b>'+link(x.t.rid,c.T)+'</b> <span class="pill">'+esc(x.zone)+'</span></div><div class="hint">Roster value '+int(x.pv)+' · age '+(x.age?x.age.toFixed(1):'–')+' · '+Math.round(x.vetShare*100)+'% of player value in aging veterans</div>'+
    (kind==='sell'?'<div>'+(x.vets.length?'Likely trade chips: '+x.vets.slice(0,3).map(p=>'<b>'+pn(p)+'</b> <small>('+esc(((P[p]||{}).p||[])[0]||'')+', '+(V.a[p]||'?')+', '+int(V.p[p]||0)+')</small>').join(', '):'No aging veterans with real value. Selling means picks and youth.')+'</div>':'')+
    '<div><a href="#fleece/team='+x.t.rid+'">🧶 Fleece ideas →</a></div></div>';
  return '<section class="panel" id="sellers"><h2>🏷️ WHO\'S SELLING</h2><div class="hint">From roster value and value-weighted age (the same zones as Teams → Roster Age &amp; Window): <b>Rebuild</b> and <b>Purgatory</b> teams are the likely sellers, sorted by how much of their value sits in aging veterans (RB 26+, QB 32+, WR/TE 28+). Aging = candidates, not confirmed sellers.</div>'+
   (sell.length?sell.map(x=>card(x,'sell')).join(''):'<div class="hint">No team is in a rebuild zone right now.</div>')+
   '<h3>🛒 LIKELY BUYERS</h3><div class="hint">Contender zone: loaded and older.</div>'+(buy.length?buy.map(x=>card(x,'buy')).join(''):'<div class="hint">None right now.</div>')+'</section>'}

// ---------------- champion + awards ----------------
async function seasonGames(lg,T,throughPO){const last=+lg.settings.last_scored_leg||0,pws=+lg.settings.playoff_week_start||15,upto=throughPO?last:Math.min(last,pws-1);
  const M=await pool(Array.from({length:upto},(_,k)=>()=>jc('league/'+LEAGUE+'/matchups/'+(k+1)).catch(()=>[])),8);
  const G=[],X=[];M.forEach((w,wi)=>{const by={};w.forEach(m=>{if(!T[m.roster_id])return;const x={rid:m.roster_id,w:wi+1,pts:+m.points||0,po:wi+1>=pws};X.push(x);if(m.matchup_id!=null)(by[m.matchup_id]=by[m.matchup_id]||[]).push(x)});
    Object.values(by).forEach(g=>{if(g.length!==2)return;const [a,b]=g[0].pts>=g[1].pts?g:[g[1],g[0]];if(a.pts===b.pts)return;G.push({w:a,l:b,m:a.pts-b.pts,po:a.po})})});
  return{G,X,upto,pws}}
async function awardsHTML(lg,T){
  const rs=await seasonGames(lg,T,false);if(!rs.G.length)return '<section class="panel"><h2>🏅 SEASON AWARDS</h2><div class="hint">Pending.</div></section>';
  const mx=(a,f)=>a.length?a.reduce((b,x)=>f(x)>f(b)?x:b):null;
  const W=rs.G.map(g=>g.w),L=rs.G.map(g=>g.l);
  const blow=mx(rs.G,g=>g.m),unl=mx(L,x=>x.pts),luck=mx(W,x=>-x.pts);
  const ts=Object.values(T),mostPF=[...ts].sort((a,b)=>b.pf-a.pf)[0],leastPF=[...ts].sort((a,b)=>a.pf-b.pf)[0],mostPA=[...ts].sort((a,b)=>b.pa-a.pa)[0];
  // unluckiest season: wins vs all-play record
  const ap={};ts.forEach(t=>ap[t.rid]={w:0,n:0});
  const byWk={};rs.X.forEach(x=>(byWk[x.w]=byWk[x.w]||[]).push(x));
  Object.values(byWk).forEach(wk=>{wk.forEach(x=>{wk.forEach(y=>{if(x===y)return;ap[x.rid].n++;if(x.pts>y.pts)ap[x.rid].w++})})});
  const unluckyT=ts.map(t=>({t,exp:ap[t.rid].n?ap[t.rid].w/ap[t.rid].n*(t.w+t.l+t.t):0})).sort((a,b)=>(b.exp-b.t.w)-(a.exp-a.t.w))[0];
  let best='';try{const [S,V]=await Promise.all([all(),values()]);const TL=tradeList(S,T,V).filter(t=>String(t.season)===String(lg.season));const b=rankTrades(TL).best[0];if(b&&typeof tradeCard==='function')best=tradeCard(b,'fl')}catch(e){console.warn('best trade',e)}
  const nm=rid=>link(rid,T);
  const cards=[
   ['👑','MOST POINTS',nm(mostPF.rid),fmt(mostPF.pf)+' PF · regular season'],
   ['🥶','FEWEST POINTS',nm(leastPF.rid),fmt(leastPF.pf)+' PF · regular season'],
   ['💥','BIGGEST BLOWOUT',blow?nm(blow.w.rid):'',blow?fmt(blow.w.pts)+'–'+fmt(blow.l.pts)+' vs '+esc(T[blow.l.rid].team)+' · wk '+blow.w.w:''],
   ['🚨','UNLUCKIEST LOSS',unl?nm(unl.rid):'',unl?fmt(unl.pts)+' pts in a loss · wk '+unl.w:''],
   ['🍀','LUCKIEST WIN',luck?nm(luck.rid):'',luck?fmt(luck.pts)+' pts in a win · wk '+luck.w:''],
   ['🧲','MOST POINTS AGAINST',nm(mostPA.rid),fmt(mostPA.pa)+' PA'],
   ['🎲','UNLUCKIEST SEASON',unluckyT?nm(unluckyT.t.rid):'',unluckyT?rec(unluckyT.t)+' actual vs '+unluckyT.exp.toFixed(1)+' expected by all-play':'']];
  return '<section class="panel sawp" id="osawards"><h2>🏅 '+esc(lg.season)+' SEASON AWARDS</h2><div class="hint">Regular season (weeks 1–'+(rs.pws-1)+'), straight from Sleeper\'s box scores.</div><div class="awg">'+
   cards.filter(c=>c[2]).map(c=>'<div class="aw"><div class="awh"><span class="awi">'+c[0]+'</span><b>'+c[1]+'</b></div><div class="awt">'+c[2]+'</div><div class="aws">'+c[3]+'</div></div>').join('')+'</div>'+
   '<h3>🤝 BEST TRADE OF '+esc(lg.season)+'</h3>'+(best||'<div class="hint">Pending: no graded two-team trade yet.</div>')+'</section>'}

async function championHTML(){
  const O=await draftOrder(),lg=O.lg,T=O.T,wb=O.wb;
  const lb=await fillBracket(lg,await j('league/'+LEAGUE+'/losers_bracket').catch(()=>[])||[]);
  const fin=wb.find(m=>m.p===1),champ=fin&&fin.w?T[fin.w]:null,runner=fin&&fin.w?T[fin.l]:null;
  const tbf=lb.find(m=>m.p===1&&m.w),tb=tbf?T[tbf.w]:null;
  const pws=+lg.settings.playoff_week_start||15;
  const last=+lg.settings.last_scored_leg||0,sc={};await Promise.all([0,1,2].map(async k=>{const wk=pws+k;if(wk>last)return;const M=await jc('league/'+LEAGUE+'/matchups/'+wk).catch(()=>[]);sc[wk]={};M.forEach(m=>sc[wk][m.roster_id]=+m.points||0)}));
  let score='';if(champ&&fin){const wk=pws+2,a=sc[wk]||{};if(a[fin.w]!=null&&a[fin.l]!=null)score=fmt(a[fin.w])+'–'+fmt(a[fin.l])}
  const hero=champ?'<div class="os-champ"><div class="os-crown">👑</div><div class="os-cy">'+esc(lg.season)+' SHADYNASTY CHAMPION</div><div class="os-cn">'+(champ.av?'<img class="av" src="'+esc(champ.av)+'" alt="" referrerpolicy="no-referrer">':'')+esc(champ.team)+'</div><div class="hint">@'+esc(champ.owner)+' · '+rec(champ)+' regular season'+(runner?' · beat '+esc(runner.team)+(score?' '+score:''):'')+'</div></div>'
   :'<div class="os-champ pend"><div class="os-crown">🏆</div><div class="os-cy">'+esc(lg.season)+' CHAMPIONSHIP</div><div class="os-cn">Pending</div><div class="hint">The title game hasn\'t been decided yet. '+wb.filter(m=>m.p===1).map(m=>(m.t1&&T[m.t1]?esc(T[m.t1].team):'TBD')+' vs '+(m.t2&&T[m.t2]?esc(T[m.t2].team):'TBD')).join(' · ')+'</div></div>';
  const tbName_=tbName(lg.season,lg);
  return '<section class="panel os-chp"><h2>👑 '+esc(lg.season)+' CHAMPION</h2>'+champBan(lg)+hero+'</section>'+
   '<section class="panel"><h2>🏆 FINAL PLAYOFF BRACKET</h2><div class="br">'+bracketHTML(wb,T,sc,pws,'po')+'</div></section>'+
   '<section class="panel tbowl"><h2>🚽 THE '+esc(lg.season)+' TOILET BOWL</h2><div class="tb-ban'+(tbName_?'':' tba')+'">'+esc(tbName_||TB_TBA)+'</div>'+
   (tb?'<div class="tb-ch">👑 <b>'+esc(tb.team)+'</b> wins the Toilet Bowl and the supplemental 2.13.</div>':'<div class="hint">Toilet Bowl result: pending.</div>')+'<div class="br">'+bracketHTML(lb,T,sc,pws,'tb')+'</div></section>'+
   await awardsHTML(lg,T)}

// ---------------- storylines (home) ----------------
async function storylines(){
  const O=await draftOrder(),lg=O.lg,T=O.T,out=[];
  const wb=O.wb,fin=wb.find(m=>m.p===1);
  if(fin&&fin.w)out.push(['#champion','👑',lg.season+' CHAMPION',T[fin.w].team,esc(T[fin.w].team)+' won the title'+(T[fin.l]?' over '+esc(T[fin.l].team):'')+'.']);
  else{const f=wb.filter(m=>m.p===1);out.push(['#champion','🏆','TITLE GAME PENDING','Week '+(+lg.settings.playoff_week_start+2),f.map(m=>(T[m.t1]?esc(T[m.t1].team):'TBD')+' vs '+(T[m.t2]?esc(T[m.t2].team):'TBD')).join(' · ')||'The final is not set yet.'])}
  // playoff knockouts: teams that made the playoffs and lost a non-placement game or finished below the final
  const ko=[];wb.forEach(m=>{if(m.l&&T[m.l]&&(!m.p||m.p!==3))ko.push({t:T[m.l],r:m.r,p:m.p})});
  const seeds=O.seeds.slice(0,O.pt);const topSeed=seeds[0];
  if(topSeed&&ko.some(k=>k.t.rid===topSeed.rid)){const k=ko.find(k=>k.t.rid===topSeed.rid);out.push(['#team/'+topSeed.rid,'💔','KNOCKED OUT AFTER THE TOP SEED',topSeed.team,esc(topSeed.team)+' went '+rec(topSeed)+' in the regular season ('+fmt(topSeed.pf)+' PF) and lost in playoff round '+k.r+'.'])}
  const seenKO=new Set(topSeed&&ko.some(k=>k.t.rid===topSeed.rid)?[topSeed.rid]:[]);ko.filter(k=>!(topSeed&&k.t.rid===topSeed.rid)).filter(k=>{if(seenKO.has(k.t.rid))return false;seenKO.add(k.t.rid);return true}).forEach(k=>out.push(['#team/'+k.t.rid,'🚪','ELIMINATED',k.t.team,esc(k.t.team)+' ('+rec(k.t)+') is out of the playoffs.']));
  const S1=slotsFor(O,1),one=S1[0];if(one)out.push(['#order','🎓','THE 1.01',T[one.owner]?T[one.owner].team:'',(T[one.owner]?esc(T[one.owner].team):'')+(one.owner!==one.orig?' (via '+esc(T[one.orig].team)+')':'')+' holds the locked 1.01.']);
  const pf=[...Object.values(T)].sort((a,b)=>b.pf-a.pf)[0];if(pf)out.push(['#champion','👑','MOST POINTS',pf.team,fmt(pf.pf)+' regular-season points.']);
  try{const X=await valueRows();if(!X.none){const v=[...X.rows].sort((a,b)=>b.tot-a.tot)[0];out.push(['#values','📊','TOP DYNASTY VALUE',v.t.team,int(v.tot)+' total value (players + picks).']);
    const sell=X.rows.filter(x=>x.zone==='Rebuild'||x.zone==='Purgatory');if(sell.length)out.push(['#sellers','🏷️','REBUILD WATCH',sell.length+' team'+(sell.length>1?'s':''),sell.map(x=>esc(x.t.team)).join(', ')+' sit in a rebuild zone by value and age.'])}}catch(e){}
  return out}
async function storyHTML(limit){const S=await storylines();const L=limit?S.slice(0,limit):S;
  return '<section class="panel" id="storylines"><h2>🗞️ OFFSEASON STORYLINES</h2><div class="hooks">'+L.map(([h,i,t,v,l])=>'<a class="hook" href="'+h+'"><span class="hk-t">'+i+' '+esc(t)+'</span><span class="hk-v">'+esc(v)+'</span><span class="hk-l">'+l+'</span></a>').join('')+'</div></section>'}

// ---------------- pages ----------------
const heroMini=()=>'<section class="hx os-hx">'+heroImg()+'<div class="hc"><svg class="shoey hx-s" viewBox="0 0 120 96" aria-hidden="true"><use href="#shoey"/></svg><h1 class="hx-h">SHADYNASTY</h1><div class="hx-t">Est. 2021 · Dynasty. Degeneracy. Shoeys.</div><div class="hx-k"><div class="os-off">OFFSEASON</div></div><div class="hx-c"><a href="#champion">👑 Champion</a><a href="#draft">🎓 Rookie Draft</a><a href="#fleece">🧶 Fleece</a></div></div></section>';
R.champion=async el=>{el.innerHTML=await championHTML()};
R.storylines=async el=>{el.innerHTML=await storyHTML()};
R.order=async el=>{el.innerHTML=orderHTML(await draftOrder())};
R.picks=async el=>{el.innerHTML=inventoryHTML(await draftOrder())};
R.rookies=async el=>{const c=await current();el.innerHTML=rankingsHTML(c.lg)};
R.mock=async el=>{const O=await draftOrder();el.innerHTML=mockHTML(O)};
R.sellers=async el=>{const X=await valueRows();el.innerHTML=sellersHTML(X,NEXT_OF(X.c.lg))};
R.values=async el=>{const X=await valueRows();el.innerHTML=valuesHTML(X,NEXT_OF(X.c.lg))};

// ---------------- nav ----------------
const OFFNAV=[
 ['off','🏆','OFFSEASON','Champion, storylines and the season in review.','history',[['home','🏠','HOME'],['champion','👑','CHAMPION'],['storylines','🗞️','STORYLINES'],['recap','📰','RECAP'],['power','⚡','POWER']]],
 ['rook','🎓','ROOKIE DRAFT','Locked order, pick owners, rookie board and a mock.','draft',[['draft','🎓','DRAFT HUB'],['order','🔒','ORDER'],['picks','🎟️','PICKS'],['rookies','📋','RANKINGS'],['mock','📝','MOCK']]],
 ['dyn','💎','TRADES','Fleece, analyzer, trade history, sellers and team value.','fleece',[['fleece','🧶','FLEECE'],['analyzer','⚖️','ANALYZER'],['trades','🔁','TRADES'],['sellers','🏷️','SELLERS'],['values','📊','VALUES'],['teams','👥','TEAMS']]],
 ['hist','📚','HISTORY','Champions, records, rivalries and the Hall of Shame.','history',[['history','🏛️','HISTORY'],['records','📕','RECORDS'],['rivalry','⚔️','RIVALRIES'],['shame','🍺','SHAME']]],
 ['fun','🎉','FUN','The arcade, league videos, the song jukebox and the League Office.','arcade',[['arcade','🕹️','ARCADE'],['videos','🎬','VIDEOS'],['jukebox','🎵','JUKEBOX'],['office','📜','OFFICE']]]];
const SEASON_NAV=SNNav.NAV.map(g=>g.slice());
const REDIR={race:'champion',odds:'champion',playoffs:'champion',clinch:'champion',tank:'order',whatif:'draft',scenarios:'draft',machine:'draft',matchups:'storylines'};
let ON=false;
function setNav(off){const N=SNNav.NAV;N.splice(0,N.length,...(off?OFFNAV:SEASON_NAV).map(g=>g.slice()));
  const grp=document.getElementById('grp');if(grp)grp.innerHTML=N.map(g=>'<a href="#'+g[5][0][0]+'" data-g="'+g[0]+'"><span>'+g[1]+'</span><b>'+g[2]+'</b></a>').join('');
  const tabs=document.getElementById('tabs');if(tabs)tabs.dataset.g='';SNNav.paint()}
function previewBar(m){let b=document.getElementById('os-prev');if(!m.preview){if(b)b.remove();return}if(b)return;b=document.createElement('div');b.id='os-prev';b.innerHTML='👀 Offseason preview: the season isn\'t over, so everyone else still sees the in-season site. <a href="'+location.pathname+'">Back to season mode</a>';document.body.insertBefore(b,document.body.firstChild)}

// retired pages redirect (keep any sub-path off, they are in-season views)
for(const k in REDIR){const orig=R[k];R[k]=(el,arg)=>{if(!ON)return orig(el,arg);let to=REDIR[k];if((k==='race')&&arg&&/^\d{4}$/.test(arg))to='history';location.replace('#'+to);return new Promise(()=>{})}}

// draft hub in offseason: existing mock + order, inventory, rankings, mock, countdowns
{const _d=R.draft;R.draft=async(el,arg)=>{await _d(el,arg);if(!ON)return;try{const O=await draftOrder();const RD=await rookieDraftInfo(O.lg);
  el.insertAdjacentHTML('afterbegin',countdownsHTML(O.lg,RD)+orderHTML(O)+inventoryHTML(O));el.insertAdjacentHTML('beforeend',rankingsHTML(O.lg)+mockHTML(O))}catch(e){console.warn('offseason draft',e)}}}

// home in offseason
{const _h=R.home;R.home=async(el,arg)=>{if(!ON)return _h(el,arg);const c=await current(),O=await draftOrder(),RD=await rookieDraftInfo(c.lg);
  const wb=O.wb,fin=wb.find(m=>m.p===1),champ=fin&&fin.w?c.T[fin.w]:null;
  el.innerHTML=heroMini()+
   '<section class="panel os-chp"><h2>👑 '+esc(c.lg.season)+' '+(champ?'CHAMPION':'CHAMPIONSHIP')+'</h2>'+champBan(c.lg)+(champ?'<div class="os-champ"><div class="os-crown">👑</div><div class="os-cn">'+esc(champ.team)+'</div></div>':'<div class="os-champ pend"><div class="os-cn">Champion pending</div><div class="hint">The title game hasn\'t been decided.</div></div>')+'<div class="hint"><a href="#champion">Champion page: bracket, Toilet Bowl and awards →</a></div></section>'+
   countdownsHTML(c.lg,RD)+await storyHTML(6)+
   '<section class="panel"><h2>🗺️ OFFSEASON HQ</h2><div class="cards os-links">'+[['#champion','👑','CHAMPION'],['#order','🔒','DRAFT ORDER'],['#picks','🎟️','PICK INVENTORY'],['#rookies','📋','ROOKIE RANKINGS'],['#mock','📝','MOCK DRAFT'],['#fleece','🧶','FLEECE'],['#analyzer','⚖️','ANALYZER'],['#trades','🔁','TRADES'],['#sellers','🏷️','WHO\'S SELLING'],['#values','📊','TEAM VALUE'],['#history','🏛️','HISTORY']].map(([h,i,n])=>'<a class="chip" href="'+h+'">'+i+' '+n+'</a>').join('')+'</div></section>'}}

// history archive: once the title is decided, file the season as complete
{const _hi=R.history;R.history=async(el,arg)=>{await _hi(el,arg);if(!ON)return;try{const O=await draftOrder();if(!O.done)return;const lg=O.lg,T=O.T;
  const det=[...el.querySelectorAll('details.ssn')].find(d=>((d.querySelector('summary b')||{}).textContent||'')===String(lg.season));
  const champ=T[O.wb.find(m=>m.p===1).w];if(!det||!champ||det.querySelector('.os-arch'))return;
  const sm=det.querySelector('summary');if(sm&&/in progress/.test(sm.textContent))sm.innerHTML='<b>'+esc(lg.season)+'</b> · champion: <b class="gold">'+esc(champ.team)+'</b> <small>@'+esc(champ.owner)+'</small>';
  const lb=await fillBracket(lg,await j('league/'+LEAGUE+'/losers_bracket').catch(()=>[])||[]);const tbf=lb.find(m=>m.p===1&&m.w);
  const order=slotsFor(O,1);
  sm.insertAdjacentHTML('afterend','<div class="os-arch champ">📚 <b>'+esc(lg.season)+' archived.</b> 🏆 Champion: <b>'+esc(champ.team)+'</b>'+(tbf&&T[tbf.w]?' · 🚽 Toilet Bowl: <b>'+esc(T[tbf.w].team)+'</b>':'')+'. <a href="#champion">Champion page →</a><br>'+NEXT_OF(lg)+' rookie draft order: '+order.map(s=>s.slot+' '+(s.pending?'pending':esc((T[s.owner]||{}).team||''))).join(' · ')+'</div>')}catch(e){console.warn('archive',e)}}}

// after render: strip in-season playoff/rooting bits, fix retired links
const prevAfter=R.after;
R.after=function(k){if(prevAfter)prevAfter(k);if(!ON)return;const v=document.getElementById('view');if(!v)return;
  const clean=()=>{if(k==='draft'||k==='whatif')v.querySelectorAll('.lock6').forEach(e=>e.remove());v.querySelectorAll('.po6,.po6-link').forEach(e=>e.remove());v.querySelectorAll('a[href*="rooting.html"]').forEach(a=>{const p=a.closest('.hook');if(p)p.remove();else a.remove()});
    v.querySelectorAll('a[href^="#"]').forEach(a=>{const h=a.getAttribute('href').slice(1).split('/')[0];if(REDIR[h])a.setAttribute('href','#'+REDIR[h])});
    if(k==='home')v.querySelectorAll('.hx-c a[href="#champion"]').forEach(()=>{});};
  if((k==='mock'||k==='draft')&&document.getElementById('mk-picks')&&(!MOCK||!document.getElementById('mk-picks').children.length))draftOrder().then(mockInit).catch(e=>console.warn('mock',e));
  clean();setTimeout(clean,800);setTimeout(clean,2500);SNNav.paint()};

// ---------------- boot ----------------
const ready=detect().then(m=>{ON=m.on;window.SN_OFFSEASON=m;if(ON){document.body.classList.add('offseason');setNav(true);previewBar(m);
   const h=(location.hash||'#home').slice(1).split('/')[0];if(REDIR[h])location.replace('#'+REDIR[h]);}return m});
window.SNOffseason={detect,ready,OFFNAV,REDIR};
// If the first route ran before detection finished, re-route once we know.
let firstDone=false;
const _route=route;
route=async function(){const m=await ready;if(m.on){const h=(location.hash||'#home').slice(1).split('/')[0];if(REDIR[h]&&!(h==='race'&&/^\d{4}$/.test((location.hash||'').split('/')[1]||''))){location.replace('#'+REDIR[h]);return}}return _route()};
ready.then(()=>{if(ON)route()});
})();

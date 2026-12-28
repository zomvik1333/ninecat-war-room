/* Nine Cat War Room, Pickups and Trades tab.
   Reads the daily Yahoo scan in data/scan.json, the weekly snapshot in data/scan_week.json, the NBA schedule, last season's numbers and the board's own player model.
   Everything here is read only. It never talks to Yahoo. All numbers are model estimates. */
(function(){
'use strict';
// this same file also runs inside background workers that score trades. There is no page there, so the board is replaced by a small stand in
const INW=typeof window==='undefined';
const NK={};
const B=INW?(self.NCW={nkey:n=>NK[n]||String(n||'').toLowerCase(),esc:x=>String(x),PLAYERS:[],STATS:{},JOSH:{},LEAGUE_DRAFT:[],LEAGUE_TEAMS:{}}):window.NCW; if(!B) return;
const SELF_SRC=(!INW && document.currentScript && document.currentScript.src)||'';
const $=id=>document.getElementById(id);
const esc=B.esc;
const CATS=['FG%','FT%','3PM','PTS','REB','AST','STL','BLK','TO'];
const CATWORD=['field goal percentage','free throw percentage','threes','points','rebounds','assists','steals','blocks','turnovers'];
const CK=['tpm','pts','reb','ast','stl','blk','to'];
const TK=['fgm','fga','ftm','fta','tpm','pts','reb','ast','stl','blk','to'];
const SLOTS=['PG','SG','G','SF','PF','F','C','C','Util','Util'];
const KAP={tpm:1.3,pts:2.6,reb:1.3,ast:1.3,stl:1.1,blk:1.2,to:1.1};
const LEGEND=new Set(['lebron james','stephen curry','kevin durant','giannis antetokounmpo','nikola jokic','joel embiid','kawhi leonard','james harden','damian lillard','kyrie irving','anthony davis','luka doncic','jimmy butler','paul george','victor wembanyama','shai gilgeous alexander','jayson tatum','anthony edwards']);
// players who are never traded or dropped, and players held from trades until a date. These are the defaults. data/plan.json can replace them without a code change
const NEVER=new Set(['kyrie irving']);
// 26.62. noDrop in data/plan.json. A player he will trade but never drop. No pickup, IL return or trade names him as the man to cut. The best 15 is still picked freely, since forcing him in gave every deal that sent him about a point it had not earned
const NODROP=new Set();
const HOLD={'cameron boozer':'2027-01-15'};
/* Vikas, Dec 18 2026, version 26.54. Two block lists in data/plan.json.
   noOffer, players he will not offer in a trade right now (Kevin Porter Jr., held by choice). Unlike hold it needs no end date and it does not touch the drop rules.
   noDeal, managers he cannot deal with right now, by team id. Each entry may carry until, a day, and why. With no until the block stays until the entry is taken out.
   A blocked player or manager leaves the Best trades list, the manager searches and the pivots. checkOffer still scores the deal and names the block as a stop */
const NOOFFER={}, NODEAL={};
const blockOn=(u,today)=>!u || !today || today<=u;
const noOffer=(p,today)=>{ const k=B.nkey(p.name); return (k in NOOFFER) && blockOn(NOOFFER[k],today); };
const noDealT=(o,today)=>{ const k=String(o); return (k in NODEAL) && blockOn(NODEAL[k],today); };
const TRADELAG=2;
const REPL_LINE={mp:22,fgm:3.2,fga:7.2,ftm:1.2,fta:1.6,tpm:1.0,pts:8.6,reb:3.6,ast:2.0,stl:0.7,blk:0.4,to:1.1};
const PALIAS={'nic claxton':'nicolas claxton','alex sarr':'alexandre sarr','bub carrington':'carlton carrington','herb jones':'herbert jones','cam johnson':'cameron johnson','bones hyland':'nahshon hyland','gg jackson':'gregory jackson','moe wagner':'moritz wagner'};
/* how much each cat counts when a move is judged. Order is FG%, FT%, 3PM, PTS, REB, AST, STL, BLK, TO.
   Trades lean on the seven solid cats. The waiver wire is closer to normal. This week's matchup, the league table and every win chance on screen use normal scoring. */
const WT=[0.5,0.65,1,1,1,1,1,1,1];
const WP=[0.8,0.9,1,1,1,1,1,1,1];
const KEY='ncw_moves_v1';
const ME='11';
const D={};
// the Tracking tab shows only with ?track=1 in the address, or once it is open
const TRACKTAB=()=>{ try{ return /[?&]track=1/.test(location.search) || ST.trTab==='track'; }catch(e){ return false; } };
let ST={marks:[],small:false,at:'',plan:null,planMade:'',pin:'',lead:'',showSkip:false,showMine:false,showTrend:false,tteam:'',trTab:'best',pkTab:'week',showFail:false};
// a saved state that is damaged is cleaned on load, so one bad entry can never break the tab
const okMark=m=>!!m && typeof m==='object' && ((m.type==='add' && typeof m.add==='string' && m.add!=='') || (m.type==='trade' && m.withTeam!=null && Array.isArray(m.give) && Array.isArray(m.get)));
try{ const j=JSON.parse(localStorage.getItem(KEY)||'null'); if(j && typeof j==='object'){ ST.marks=Array.isArray(j.marks)?j.marks.filter(okMark):[]; ST.small=j.small===true; ST.at=typeof j.at==='string'?j.at:''; ST.plan=Array.isArray(j.plan)?j.plan:null; ST.planMade=typeof j.planMade==='string'?j.planMade:''; ST.pin=typeof j.pin==='string'?j.pin:''; ST.lead=typeof j.lead==='string'?j.lead:''; ST.showSkip=j.showSkip===true; ST.showMine=j.showMine===true; ST.showTrend=j.showTrend===true; ST.showFail=j.showFail===true; ST.trTab=j.trTab==='mgr'?'mgr':'best'; ST.pkTab=j.pkTab==='wav'?'wav':j.pkTab==='chips'?'chips':'week'; ST.sellTab=j.sellTab==='rise'?'rise':j.sellTab==='cy'?'cy':'sell'; if(typeof location!=='undefined' && location.hash==='#mgr') ST.trTab='mgr'; ST.tteam=typeof j.tteam==='string' && /^\d{1,2}$/.test(j.tteam)?j.tteam:''; } }catch(e){}
const save=()=>{ try{ localStorage.setItem(KEY,JSON.stringify(ST)); }catch(e){} };
/* private manager notes. Vikas keeps notes on the other managers in his own notes folder and can load them on his own device.
   They are kept in this browser's storage only and never travel with the site, which is public. The code here holds no names and no notes.
   They change only how a trade is pitched, how hard the sell is rated and which deals look most likely, on this device. Without them the page is the same for everyone */
const MGKEY='ncw_mgr_v1', WIN_ONLY=3, BOTH_MIN=0.3, IDEA_MAX=150, IDEAKEY='ncw_idea_v1', SLIP_MAX=3; let MG=null;
const MGSTYLE=['cats','ai','simple','numbers','explain'], MGREPLY=['normal','days','slow'];
function okMgr(j){
  if(!j || typeof j!=='object' || Array.isArray(j) || !j.teams || typeof j.teams!=='object') return null;
  const arr=(x,m)=>Array.isArray(x)?x.filter(v=>typeof v==='string' && v.trim()).slice(0,m).map(v=>v.trim().slice(0,200)):[];
  const keys=x=>arr(x,30).map(v=>B.nkey(v)), o={made:typeof j.made==='string'?j.made.slice(0,10):'',teams:{}};
  Object.keys(j.teams).forEach(id=>{ const t=j.teams[id]; if(!/^\d{1,2}$/.test(id) || id===ME || !t || typeof t!=='object' || Array.isArray(t)) return;
    o.teams[id]={name:(typeof t.name==='string' && t.name.trim()?t.name.trim().slice(0,30):'This manager'),ease:isFinite(+t.ease)?clamp(+t.ease,-2,2):0,
      reply:MGREPLY.indexOf(t.reply)>=0?t.reply:'normal',style:MGSTYLE.indexOf(t.style)>=0?t.style:'',edge:t.edge===true,callout:t.callout===true,noTwo:t.noTwo===true,byDraft:t.valueBy==='draft',pairs:t.pairs===true,noLate:t.noLate===true,
      // Vikas, Nov 11 2026, version 26.19. deal says how you deal with this manager. fair is a manager who trades straight, so his page also shows the deals that lift both teams.
      // win is a manager you only deal with when you clearly win, so a deal with him shows only when your gain is WIN_ONLY points or more
      deal:t.deal==='fair'||t.deal==='win'?t.deal:'',
      needPos:arr(t.needPos,5).filter(p=>/^(PG|SG|SF|PF|C)$/.test(p)),needCats:arr(t.needCats,9).map(c=>CATS.indexOf(c)).filter(c=>c>=0),
      keep:keys(t.keep),prize:keys(t.prize),like:keys(t.like),dislike:keys(t.dislike),refuse:keys(t.refuse),doubt:keys(t.doubt),
      // Vikas, Nov 6 2026, version 26.16. move is the players he has said he would move. A plain name under yes counts the same, that is how some notes were written
      move:keys(t.move).concat(Array.isArray(t.yes)?keys(t.yes.filter(x=>typeof x==='string')):[]).filter((x,i,a)=>a.indexOf(x)===i),
      yes:(Array.isArray(t.yes)?t.yes:[]).slice(0,10).filter(y=>y && typeof y==='object' && Array.isArray(y.give) && Array.isArray(y.get)).map(y=>({give:keys(y.give).slice(0,3),get:keys(y.get).slice(0,3),at:isDay(y.at)?y.at:''})).filter(y=>y.give.length && y.get.length),
      talks:(Array.isArray(t.talks)?t.talks:[]).slice(0,20).filter(y=>y && typeof y==='object' && Array.isArray(y.give) && Array.isArray(y.get)).map(y=>({give:keys(y.give).slice(0,4),get:keys(y.get).slice(0,4),at:isDay(y.at)?y.at:'',level:['yes','maybe','no'].indexOf(y.level)>=0?y.level:'maybe',note:typeof y.note==='string'?y.note.trim().slice(0,200):''})).filter(y=>y.give.length && y.get.length),
      // Vikas, Nov 11 2026, version 26.20. ideas are deals you had checked with this manager, any shape up to three players a side. His page scores each one again on every load
      ideas:(Array.isArray(t.ideas)?t.ideas:[]).slice(0,IDEA_MAX).filter(y=>y && typeof y==='object' && Array.isArray(y.give) && Array.isArray(y.get)).map(y=>({give:keys(y.give).slice(0,3),get:keys(y.get).slice(0,3),at:isDay(y.at)?y.at:'',note:typeof y.note==='string'?y.note.trim().slice(0,200):''})).filter(y=>y.give.length && y.get.length),
      tips:arr(t.tips,30)};
    // a yes in principle is also a deal in talks
    const tm=o.teams[id], same=(a,b)=>a.length===b.length && a.every(x=>b.indexOf(x)>=0);
    tm.yes.forEach(y=>{ if(!tm.talks.some(z=>same(z.give,y.give) && same(z.get,y.get))) tm.talks.push({give:y.give,get:y.get,at:y.at,level:'yes',note:''}); });
    // Vikas, Nov 4 2026. open is a deal the manager himself has said he would do, in the same give and get order as talks. What a manager says he wants
    // beats the value scale, so it shows under In talks even when the scale says it is light for him
    (Array.isArray(t.open)?t.open:[]).slice(0,10).filter(y=>y && typeof y==='object' && Array.isArray(y.give) && Array.isArray(y.get)).forEach(y=>{ const g=keys(y.give).slice(0,4), h=keys(y.get).slice(0,4); if(!g.length || !h.length || tm.talks.some(z=>same(z.give,g) && same(z.get,h))) return;
      tm.talks.push({give:g,get:h,at:isDay(y.at)?y.at:'',level:'maybe',open:true,note:typeof y.note==='string'?y.note.trim().slice(0,200):'his own idea'}); });
    // the newest date anywhere in his notes, so a page can say when they are getting old
    tm.at=[isDay(t.at)?t.at:'',o.made].concat(tm.talks.map(z=>z.at)).filter(isDay).sort().pop()||''; });
  return Object.keys(o.teams).length?o:null; }
/* Vikas, Nov 17 2026, version 26.26. Hard no players. On a manager's page he unchecks a player that manager will not trade, and every deal that asks for that player is
   hidden, on that page and on Best trades. The list is kept in this browser under its own key, by team and player name. It is not part of the manager notes and
   never changes them */
const OFFKEY='ncw_mgr_off_v1'; let OFF={};
function loadOff(){ OFF={}; try{ const j=JSON.parse(localStorage.getItem(OFFKEY)||'{}'); if(j && typeof j==='object' && !Array.isArray(j)) Object.keys(j).forEach(t=>{ if(/^\d{1,2}$/.test(t) && Array.isArray(j[t])){ const a=j[t].filter(x=>typeof x==='string' && x).slice(0,30); if(a.length) OFF[t]=a; } }); }catch(e){ OFF={}; } }
function saveOff(){ try{ localStorage.setItem(OFFKEY,JSON.stringify(OFF)); }catch(e){} }
const offHas=(o,p)=>!!(p && OFF[o] && OFF[o].indexOf(B.nkey(p.name))>=0);
// Vikas, Nov 18 2026, version 26.29. The checklist picks who he wants. A deal stays when at least one player he would get is still ticked, and the others can be anyone,
// so ticking only one player shows every deal that brings that player back, whoever comes with him. A deal is out only when every player he would get is unticked
// 26.30. A tick or untick redraws the page at once and keeps it where it was, nothing is searched again
// 26.32. A player you would get who is hot while a starter at his spot is out is counted lower from that starter's return date. See fillRole
// 26.31. Every trade card shows the floor, the gain if the players you get cool off to halfway between this season and last season. See floorOf
const offRedraw=()=>{ const y=window.scrollY; render(); window.scrollTo(0,y); requestAnimationFrame(()=>window.scrollTo(0,y)); };
const offOut=(o,get)=>!!(OFF[o] && OFF[o].length && get.length && get.every(p=>offHas(o,p)));
function loadMg(){ loadOff(); MG=null; try{ MG=okMgr(JSON.parse(localStorage.getItem(MGKEY)||'null')); }catch(e){ MG=null; } }
function setMg(text){ let j=null; try{ j=JSON.parse(text); }catch(e){ return 'That is not a valid notes file.'; } const m=okMgr(j); if(!m) return 'That file has no manager notes in it.'; try{ localStorage.setItem(MGKEY,JSON.stringify(j)); }catch(e){ return 'This browser would not save the notes.'; } MG=m; return ''; }
function clearMg(){ try{ localStorage.removeItem(MGKEY); }catch(e){} MG=null; }
const sameSet=(a,b)=>a.length===b.length && a.every(x=>b.indexOf(x)>=0);
const mgYes=(m,t)=>m.yes.find(y=>sameSet(y.give,t.give.map(p=>B.nkey(p.name))) && sameSet(y.get,t.get.map(p=>B.nkey(p.name))))||null;
// a deal this manager has talked about, said yes to, is considering, or turned down
const mgTalk=(m,t)=>{ const g=t.give.map(p=>B.nkey(p.name)), h=t.get.map(p=>B.nkey(p.name)); return (m.talks||[]).find(y=>sameSet(y.give,g) && sameSet(y.get,h))||null; };
// how the notes change one trade. Starts from the site's own sell rating and moves it for what this manager has said and needs
function mgOf(t){ const m=MG && MG.teams[t.o]; if(!m) return null;
  const k=p=>B.nkey(p.name), N=m.name, why=[]; let s=t.sell==='easy'?2:t.sell==='fair'?1:0, force=null; const s0=s;
  if(m.ease>0) why.push(N+' is open to trading'); else if(m.ease<0) why.push(N+' is a tough sell in general'); s+=m.ease;
  t.get.forEach(p=>{ if(m.keep.indexOf(k(p))>=0){ force=0; why.push(N+' said '+p.name+' is not for trade'); } else if(m.prize.indexOf(k(p))>=0){ s-=1; why.push(N+' rates '+p.name+' highly'); } });
  t.give.forEach(p=>{ if(m.refuse.indexOf(k(p))>=0){ force=0; why.push(N+' said he does not want '+p.name); } else if(m.dislike.indexOf(k(p))>=0){ s-=1; why.push(N+' does not rate '+p.name); } else if(m.doubt.indexOf(k(p))>=0){ s-=0.5; why.push(N+' has doubts about '+p.name); } else if(m.like.indexOf(k(p))>=0){ s+=1; why.push(N+' likes '+p.name); } });
  if(m.needPos.length){ const fit=t.give.filter(p=>p.pos.some(x=>m.needPos.indexOf(x)>=0)); if(fit.length){ s+=1; why.push('it gives '+N+' '+fit[0].name+' at a spot '+N+' needs'); } else if(m.needPos.indexOf('C')>=0 && t.get.some(isC) && !t.give.some(isC)){ s-=0.5; why.push('it takes a center from '+N+', who wants one'); } else { s-=0.5; why.push('it gives '+N+' nothing at the spots '+N+' needs'); } }
  if(m.needCats.length){ const up=m.needCats.filter(c=>t.dop[c]>=1.5), dn=m.needCats.filter(c=>t.dop[c]<=-1.5); if(up.length){ s+=0.5; why.push('it helps '+listWords(up.map(c=>CATS[c]))+', which '+N+' is chasing'); } if(dn.length){ s-=1; why.push('it costs '+N+' in '+listWords(dn.map(c=>CATS[c]))+', which '+N+' is chasing'); } }
  if(m.edge && (t.face||faceOf(t.give,t.get)).look<1.02){ s-=1; why.push(N+' wants a small visible edge and this looks even or light'); }
  if(m.callout && (t.face||faceOf(t.give,t.get)).look<(t.face||faceOf(t.give,t.get)).need){ force=0; why.push('it looks light to '+N+', who calls out lowballs in the group chat'); }
  if(m.noTwo && t.two){ force=0; why.push(N+' has no roster room for a two for one right now'); }
  const tk=mgTalk(m,t), no=!!(tk && tk.level==='no'), maybe=!!(tk && tk.level==='maybe');
  if(no){ force=0; why.unshift(N+' already said no to this'+(tk.at?' on '+nice(tk.at):'')); }
  let lv=force!=null?force:clamp(Math.round(s),0,2); const yes=!no && mgYes(m,t);
  if(yes){ lv=2; why.unshift(N+' already said yes in principle'+(yes.at?' on '+nice(yes.at):'')); }
  else if(maybe){ lv=Math.max(lv,1); why.unshift(N+' is considering this'+(tk.at?' since '+nice(tk.at):'')); }
  const rf=m.reply==='slow'?0.4:m.reply==='days'?0.9:1; if(m.reply==='slow') why.push(N+' is slow to answer, so the odds are low for now'); else if(m.reply==='days') why.push(N+' takes a few days to decide');
  return {m,lv,adj:s-s0,force:force===0,yes:!!yes,no,maybe,rf,sell:lv===2?'easy':lv===1?'fair':'hard',chance:Math.max(maybe?0.55:0,Math.min(0.9,(lv===2?0.7:lv===1?0.45:0.2)*rf*(yes?1.25:1))),why}; }
/* Vikas, Nov 6 2026, version 26.16. Profile fit, 0 to 100, how well a deal matches what this manager has told you. He gets a player he said he likes, 30 each up to 60.
   You get a player he said he would move, 20 each up to 40. It helps a cat he is chasing, 15 each up to 30. It gives him a player at a spot he needs, 10.
   A player he does not rate on your side takes 30 off. At 50 or more the deal fits his notes. Such a deal sits higher in every list, may lose by Josh's ranks by
   half again the usual margin, and needs 4 points less on the value scale, because he has told you what he wants. The room band and the box score never soften for it.
   The search runs without his cat needs, since their change is only known once a deal is scored, and the card has the full number */
const FIT_ON=50;
// the part of the notes the search needs, handed to the workers. Likes, players he would move, cats and spots he needs, players he does not rate
function slimMg(){ if(!MG) return null; const o={}; Object.keys(MG.teams).forEach(t=>{ const m=MG.teams[t]; o[t]={like:m.like,move:m.move,needCats:m.needCats,needPos:m.needPos,dislike:m.dislike,deal:m.deal}; }); return o; }
function fitOf(o,give,get,dop){ const m=MG && MG.teams[o]; if(!m) return null; const k=p=>B.nkey(p.name), why=[]; let f=0; const A=x=>Array.isArray(x)?x:[];
  const liked=give.filter(p=>A(m.like).indexOf(k(p))>=0); if(liked.length){ f+=Math.min(60,30*liked.length); why.push('he gets '+listWords(liked.map(p=>p.name))+', who he said he likes'); }
  const mv=get.filter(p=>A(m.move).indexOf(k(p))>=0); if(mv.length){ f+=Math.min(40,20*mv.length); why.push('you get '+listWords(mv.map(p=>p.name))+', who he said he would move'); }
  if(dop && A(m.needCats).length){ const up=A(m.needCats).filter(c=>dop[c]>=1.5); if(up.length){ f+=Math.min(30,15*up.length); why.push('it helps him in '+listWords(up.map(c=>CATS[c]))+', which he is chasing'); } }
  if(A(m.needPos).length && give.some(p=>p.pos.some(x=>m.needPos.indexOf(x)>=0))){ f+=10; why.push('it gives him a player at a spot he needs'); }
  const dis=give.filter(p=>A(m.dislike).indexOf(k(p))>=0); if(dis.length){ f-=30*dis.length; why.push('he does not rate '+listWords(dis.map(p=>p.name))); }
  return {fit:clamp(Math.round(f),0,100),on:f>=FIT_ON,why}; }
// a deal that fits his notes needs 4 points less on the value scale. The caps stay
const softFair=(fair,fit)=>{ if(!fit || !fit.on || fair.soft) return fair; const f=Object.assign({},fair); f.soft=true; f.need=fair.need-0.04; f.ok=f.look>=f.need && f.look<=f.cap; f.ask=!f.ok && f.look<f.need && f.look>=f.need-ASKROOM; f.str=!f.ok && !f.ask && f.look<f.need && f.look>=f.need-STRETCHROOM; return f; };

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
/* the chance a manager says yes to one trade, for the team by team list. It starts from the numbers every manager can see.
   How the deal looks to him on the value scale, what it does to his own team's average week, Josh's ranks and whether he has to drop a player.
   Then, when your private notes have this manager, it moves for what he has told you, the same things the notes rating reads.
   It is a rough guide to sort by, not a forecast */
function acceptOf(t){
  // a rough base from how the deal looks on face value. Most fair offers in a league still get a no, so even an easy one starts near a third
  const fc=t.face||faceOf(t.give,t.get), mv=t.mview, look=mv?mv.look:fc.look, need=mv?1.0:fc.need, why=[]; let c=mv?(mv.ok?(look>=1.06?0.35:look>=1.02?0.28:0.22):(look>=0.9?0.10:0.04)):(look>=1.06?0.35:look>=1.0?0.28:look>=need?0.22:look>=need-FACE_ASK?0.10:0.04);
  if(t.oGain>=1){ c+=0.1; why.push('his team gets better'); } else if(t.oGain<=-6){ c-=0.15; why.push('his team gets clearly worse'); } else if(t.oGain<=-3){ c-=0.08; why.push('his team gets a little worse'); }
  if(t.weakHelp && t.weakHelp.length){ c+=0.05; why.push('it helps a cat he is short in'); }
  if(t.jside==='win'){ c-=0.05; why.push('he loses by Josh\'s ranks'); }
  if(t.cut){ c-=0.1; why.push('he has to drop a player'); }
  const g=mgOf(t);
  if(g){ c+=0.18*clamp(g.adj,-4,4); c*=g.rf; if(g.force) c=Math.min(c,0.04); if(g.yes) c=Math.max(c,0.8); else if(g.maybe) c=Math.max(c,0.55); }
  return {c:clamp(c,0.02,0.85),why,g}; }
const PHI=x=>1/(1+Math.exp(-1.702*x));
// a weighted cat is pulled toward a coin flip, so a 10 point edge in a half weight cat counts as 5
const wPr=(pr,w)=>pr.map((p,c)=>0.5+w[c]*(p-0.5));
const pWin5=probs=>{ let dp=[1]; for(const p of probs){ const nx=new Array(dp.length+1).fill(0); for(let k=0;k<dp.length;k++){ nx[k]+=dp[k]*(1-p); nx[k+1]+=dp[k]*p; } dp=nx; } let s=0; for(let k=5;k<dp.length;k++) s+=dp[k]; return s; };
const r0=x=>Math.round(x), r1=x=>Math.round(x*10)/10;
const pc=x=>Math.round(100*x);
// signed numbers in words, so page text never shows a hyphen as a minus sign. A score badge uses the true minus sign instead
const updn=x=>(r1(x)>=0?'up ':'down ')+Math.abs(r1(x)), bsg=x=>(r1(x)>=0?'+':'\u2212')+Math.abs(r1(x));

/* dates, all in US Eastern because that is how the NBA and Yahoo count game days */
function etParts(dt){ const f=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(dt); const o={}; f.forEach(x=>o[x.type]=x.value); return {date:o.year+'-'+o.month+'-'+o.day,hour:(+o.hour)%24,min:+o.minute||0}; }
const nowDate=()=>(!INW && window.NCW_NOW)?new Date(window.NCW_NOW):new Date();
const addDays=(s,n)=>{ const d=new Date(s+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
const dayList=(a,b)=>{ const o=[]; for(let d=a; d<=b; d=addDays(d,1)) o.push(d); return o; };
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const nice=iso=>{ const m=+iso.slice(5,7), d=+iso.slice(8,10); return MON[m-1]+' '+d; };
function waiverDate(code){ const m=String(code||'').match(/^W([A-Za-z]{3})(\d{1,2})$/); if(!m) return null; const mo=MON.indexOf(m[1]); if(mo<0) return null; return (mo>=7?seasonYear():seasonYear()+1)+'-'+String(mo+1).padStart(2,'0')+'-'+String(+m[2]).padStart(2,'0'); }

/* stat lines */
const zLine=l=>{ const fgp=l.fga>0?100*l.fgm/l.fga:48.5, ftp=l.fta>0?100*l.ftm/l.fta:80.5;
  return [0.010226*(fgp-48.5)*l.pts+0.008824*(fgp-48.5)-0.12296, 0.0075475*(ftp-80.5)*l.pts-0.0061865*(ftp-80.5)+0.02054, 1.004*l.tpm-1.689, 0.169*l.pts-2.850, 0.440*l.reb-2.621, 0.495*l.ast-1.872, 2.823*l.stl-3.004, 2.065*l.blk-1.446, -1.274*l.to+2.406]; };
const valOf=l=>zLine(l).reduce((a,b)=>a+b,0);
function lineFromZ(z,mp){
  const pts=Math.max(2,(z[3]+2.850)/0.169), tpm=Math.max(0,(z[2]+1.689)/1.004), reb=Math.max(0.5,(z[4]+2.621)/0.440), ast=Math.max(0.3,(z[5]+1.872)/0.495), stl=Math.max(0.1,(z[6]+3.004)/2.823), blk=Math.max(0,(z[7]+1.446)/2.065), to=Math.max(0.3,(2.406-z[8])/1.274);
  const fgp=clamp(48.5+(z[0]+0.12296)/(0.010226*pts+0.008824),38,68), ftp=clamp(80.5+(z[1]-0.02054)/(0.0075475*pts-0.0061865),50,93);
  const fta=0.22*pts, ftm=fta*ftp/100, fgm=Math.max(0.5,(pts-ftm-tpm)/2), fga=fgm/(fgp/100);
  return {mp:mp||28,fgm,fga,ftm,fta,tpm,pts,reb,ast,stl,blk,to};
}
const lineOfPrior=a=>({mp:a[1],fgm:a[2],fga:a[3],ftm:a[4],fta:a[5],tpm:a[6],pts:a[7],reb:a[8],ast:a[9],stl:a[10],blk:a[11],to:a[12]});
const scaleLine=(l,f)=>{ const o={mp:l.mp}; TK.forEach(k=>o[k]=l[k]*f); return o; };
const mixLine=(a,b,w)=>{ const o={mp:a.mp*(1-w)+b.mp*w}; TK.forEach(k=>o[k]=a[k]*(1-w)+b[k]*w); return o; };
function priorOf(name){ if(!D.prior) return null; const k=B.nkey(name); return D.prior.p[k]||D.prior.p[PALIAS[k]]||null; }

const pickOf={}; (B.LEAGUE_DRAFT||[]).forEach((nm,i)=>{ pickOf[B.nkey(nm)]=i+1; });
// days from the first day of the fantasy season to the day of the scan, in US Eastern
const seasonAge=scan=>{ const L=D.league, t=Date.parse(scan&&scan.at); if(!L || !Array.isArray(L.weeks) || !L.weeks.length || !isFinite(t)) return 999; return (Date.parse(etParts(new Date(t)).date+'T12:00:00Z')-Date.parse(L.weeks[0].start+'T12:00:00Z'))/864e5; };
/* board players by exact name only, so Jaylin Williams is never read as Jalen Williams */
const BALIAS={'nicolas claxton':'nic claxton','alexandre sarr':'alex sarr','carlton carrington':'bub carrington','herbert jones':'herb jones','cameron johnson':'cam johnson','nahshon hyland':'bones hyland','guilherme santos':'gui santos'};
const BIDX={}; B.PLAYERS.forEach(p=>{ if(!p.stub) BIDX[B.nkey(p.name)]=p; });
const boardOf=name=>{ const k=B.nkey(name); return BIDX[k]||BIDX[BALIAS[k]]||null; };

/* Josh Lloyd's category calls, from data/josh_cats.json. His rank still decides how much a player is worth.
   These calls decide which cats that value sits in. m is the change to last season per game, FG% and FT% in points then seven multipliers.
   mp is the minutes he projects. A call with no last season number next to it, mpu, can only raise minutes. */
const JCI={};
function loadJC(){ Object.keys(JCI).forEach(k=>delete JCI[k]); const j=D.jc&&D.jc.p; if(!j || typeof j!=='object') return;
  const cats=a=>Array.isArray(a)?a.filter(c=>Number.isInteger(c)&&c>=0&&c<9):[];
  const str=x=>typeof x==='string'?x.trim().replace(/\.+$/,''):'';
  Object.keys(j).forEach(k=>{ const r=j[k]; if(!r || !Array.isArray(r.m) || r.m.length!==9 || r.m.some(x=>x===null||x===''||typeof x==='boolean')) return; const m=r.m.map(Number); if(!m.every(isFinite)) return; const mp=Number(r.mp);
    JCI[B.nkey(r.n||k)]={n:String(r.n||k),m,mp:isFinite(mp)&&mp>0?mp:0,mpu:r.mpu?1:0,why:str(r.why),why0:r.why0==null?null:str(r.why0),help:cats(r.help),hurt:cats(r.hurt)}; }); }
const hasJC=()=>Object.keys(JCI).length>0;
/* Josh's newest ranks, from data/josh_live.json. One entry per player he has moved since the draft. Each field is checked by itself, so a damaged file can not break the tab.
   A board player's new rank is handed to the board, which calibrates again. A player who is not on the board keeps the rank here, for how he looks to other managers */
const JLI={};
function loadJL(){ Object.keys(JLI).forEach(k=>delete JLI[k]); const j=D.jl&&D.jl.p;
  if(j && typeof j==='object' && !Array.isArray(j)) Object.keys(j).forEach(k=>{ const r=j[k]; if(!r || typeof r!=='object' || Array.isArray(r) || !Number.isInteger(r.rank) || r.rank<1 || r.rank>400) return;
    const str=(x,m)=>typeof x==='string' && x.trim()?x.trim().slice(0,m):'', int=x=>Number.isInteger(x) && x>=1 && x<=400?x:null;
    JLI[B.nkey(typeof r.n==='string' && r.n?r.n:k)]={rank:r.rank,was:int(r.was),base:int(r.base),at:typeof r.at==='string' && /^\d{4}-\d{2}-\d{2}$/.test(r.at) && !isNaN(Date.parse(r.at+'T12:00:00Z'))?r.at:'',show:str(r.show,60),note:str(r.note,200).replace(/\.+$/,''),soft:r.soft===true}; });
  // the board spells a few names its own way, so each entry is handed over under both spellings
  if(!INW && typeof B.applyJosh==='function'){ const m=Object.create(null); Object.keys(JLI).forEach(k=>{ m[k]=JLI[k]; if(typeof BALIAS[k]==='string') m[BALIAS[k]]=JLI[k]; }); try{ B.applyJosh(m); }catch(e){} } }
const jlOf=name=>aliasIn(JLI,B.nkey(name));
// one line on a player Josh has moved since the draft
const joshMove=p=>{ const u0=p.jl; if(!u0) return ''; const u=(p.b && p.b.jlive && p.b.jlive.rank)?Object.assign({},u0,{rank:p.b.jlive.rank}):u0; const from=u.was||u.base; return 'Josh '+(from && from!==u.rank?'moved '+p.name+' from '+from+' to '+u.rank:'has '+p.name+' at '+u.rank)+(u.at?' on '+nice(u.at):'')+(u.note?'. '+u.note:'')+'.'; };
const aliasIn=(T,k)=>{ const has=x=>typeof x==='string' && Object.prototype.hasOwnProperty.call(T,x); return has(k)?T[k]:has(BALIAS[k])?T[BALIAS[k]]:has(PALIAS[k])?T[PALIAS[k]]:null; };
const jcOf=name=>aliasIn(JCI,B.nkey(name));
/* ref is last season's own line, given only when l is a blend of two seasons. A call is written as a change to last season.
   On a blended line it goes only as far as it takes to reach the number the call points at, so a fluke the blend already took out is not taken out twice.
   It never moves a cat further than the call itself would, and never the other way from what the call says */
function applyJC(l,jc,useMin,ref){
  const o={mp:l.mp}; TK.forEach(k=>o[k]=l[k]); const m=jc.m;
  if(useMin && jc.mp>0 && l.mp>5){ let r=jc.mp/l.mp; if(jc.mpu && r<1) r=1; r=clamp(r,0.7,2.2); if(Math.abs(r-1)>=0.04){ const f=Math.pow(r,0.9); TK.forEach(k=>o[k]*=f); o.mp=l.mp*r; } }
  const rel=(k,v)=>{ const x=clamp(v,0.6,1.5); if(ref && ref[k]>0 && l[k]>0) return clamp(x*ref[k]/l[k],Math.min(1,x),Math.max(1,x)); return x; };
  const mul=(k,v)=>{ if(v>0 && v!==1) o[k]*=rel(k,v); };
  if(m[3]>0 && m[3]!==1){ const v=rel('pts',m[3]); o.pts*=v; o.fgm*=v; o.fga*=v; o.ftm*=v; o.fta*=v; }
  mul('tpm',m[2]); mul('reb',m[4]); mul('ast',m[5]); mul('stl',m[6]); mul('blk',m[7]); mul('to',m[8]);
  const shift=(old,d,a,b)=>d>0?Math.min(Math.max(old,b),old+d):Math.max(Math.min(old,a),old+d);
  const dOf=(d,mk,ak)=>{ d=clamp(d,-5,5); if(ref && ref[ak]>0 && l[ak]>0) d=clamp(100*ref[mk]/ref[ak]+d-100*l[mk]/l[ak],Math.min(0,d),Math.max(0,d)); return d; };
  if(m[0] && o.fga>0){ const d=dOf(m[0],'fgm','fga'); if(d){ const fg=shift(100*o.fgm/o.fga,d,30,75), nm=o.fga*fg/100; o.pts+=2.1*(nm-o.fgm); o.fgm=nm; } }
  if(m[1] && o.fta>0){ const d=dOf(m[1],'ftm','fta'); if(d){ const ft=shift(100*o.ftm/o.fta,d,40,96), nm=o.fta*ft/100; o.pts+=nm-o.ftm; o.ftm=nm; } }
  if(o.tpm>o.fgm) o.tpm=o.fgm;
  return o;
}
// Vikas, Oct 28 2026. Nobody plays more than 40 minutes a game over a season, so no projection goes above it
const MPMAX=40;
/* Vikas, Nov 11 2026, version 26.18. Game by game box scores, data/games.json, read from ESPN each night by scan/fetch-games.js.
   Yahoo gives a season line and a two week line, so a role change shows only once it has moved an average. The last few games show it sooner.
   The log is used gently. A player's projection moves only when his minutes over his last five games, three at least, sit 12 percent or more away from the
   minutes the projection already uses (with five games the highest and lowest are left out), and at least two of his last three games sit on that same side by 10 percent, so one blowout or one foul trouble
   night moves nothing. The move follows the minutes and is capped at 15 percent either way. A player who is out or on IL is left alone.
   A free agent Yahoo's lists gave no numbers for gets his line from his games in the log, three at least in the last 14 days.
   Only games before the day of the clock are read, so a replay of an older scan never sees games that had not been played yet */
const GL_MIN=3, GL_GAP=0.12, GL_SIDE=0.10, GL_CAP=0.15, GL_DAYS=12;
let GLDAY='';
const glSet=()=>{ GLDAY=etParts(nowDate()).date; };
// the games in the box scores over the same 14 days Yahoo's two week split covers, the 14 days before the scan's own day
function gl14At(id,scan){ const G=D.games && D.games.p && D.games.p[id], t=Date.parse(scan && scan.at); if(!Array.isArray(G) || !isFinite(t)) return null; const day=etParts(new Date(t)).date, from=addDays(day,-14);
  const g=G.filter(x=>Array.isArray(x) && typeof x[0]==='string' && x[0]>=from && x[0]<day && x[1]>0); if(!g.length) return null;
  const o={mp:g.reduce((a,x)=>a+x[1],0)/g.length}; TK.forEach((k,i)=>{ o[k]=g.reduce((a,x)=>a+(+x[2+i]||0),0)/g.length; }); return {n:g.length,line:o}; }
function glOf(id){ const G=D.games && D.games.p && D.games.p[id]; if(!Array.isArray(G) || !GLDAY) return null;
  const g=G.filter(x=>Array.isArray(x) && typeof x[0]==='string' && x[0]<GLDAY && x[1]>0).sort((a,b)=>a[0]<b[0]?1:-1); if(!g.length) return null;
  const since=addDays(GLDAY,-GL_DAYS), rec=g.filter(x=>x[0]>=since).slice(0,5), in14=g.filter(x=>x[0]>=addDays(GLDAY,-14)), avg=a=>a.reduce((t,x)=>t+x[1],0)/a.length;
  // with five games the highest and the lowest are left out of the minutes, so an early exit with an injury or one overtime game does not carry it
  const mid=a=>{ if(a.length<5) return avg(a); const m=a.map(x=>x[1]).sort((x,y)=>x-y).slice(1,-1); return m.reduce((t,x)=>t+x,0)/m.length; };
  const lineOf=a=>{ const o={mp:avg(a)}; TK.forEach((k,i)=>{ o[k]=a.reduce((t,x)=>t+(+x[2+i]||0),0)/a.length; }); return o; };
  return {n:rec.length,m5:rec.length?mid(rec):null,m3:rec.length?avg(rec.slice(0,3)):null,last:rec.map(x=>x[1]),starts:rec.filter(x=>x[13]===1).length,n14:in14.length,line14:in14.length?lineOf(in14):null,newest:g[0][0]}; }
/* Vikas, Dec 28 2026, version 26.62. A player just back from a long injury on a minutes limit was held at those limited minutes for the rest of the season. Boozer was counted at 20 a night after
   averaging 31 before his ankle, so every deal that sent him away read too good. Last season the 20 players who came back on a limit after 18 days or more played 29.9 before, 21.2 in the first
   three games and 27.6 after that, so the season now counts 93 percent of what he played before, and the limited minutes only run for two weeks from his return */
const LIM_GAP=18, LIM_KEEP=0.93, LIM_DAYS=14;
function limBack(id,S,gp){ const J=D.games, G=J && J.p && J.p[id]; if(!S || !(S.mp>0) || !Array.isArray(G) || !GLDAY) return null;
  const a=G.filter(x=>Array.isArray(x) && typeof x[0]==='string' && x[0]<GLDAY && x[1]>0).sort((x,y)=>x[0]<y[0]?1:-1), gap=(x,y)=>(Date.parse(x+'T12:00:00Z')-Date.parse(y+'T12:00:00Z'))/864e5; if(!a.length) return null;
  let n=0; for(let i=0;i<a.length;i++){ const prev=i+1<a.length?a[i+1][0]:(isDay(J.from)?J.from:null); if(prev && gap(a[i][0],prev)>=LIM_GAP){ n=i+1; break; } }
  if(!n || n>8 || gp-n<5) return null; const run=a.slice(0,n), sum=run.reduce((t,x)=>t+x[1],0), pre=(S.mp*gp-sum)/(gp-n); if(!(pre>=20) || sum/n>=0.88*pre) return null;
  const two=run.slice(0,2); return {n,pre,post:sum/n,now:two.reduce((t,x)=>t+x[1],0)/two.length,to:LIM_KEEP*pre,until:addDays(run[n-1][0],LIM_DAYS)}; }
function project(p,scan){
  const b=p.b, pr=priorOf(p.name); let prior=null, pb='none'; p.f=1; p.av=0.85;
  const jc=jcOf(p.name); p.jc=jc; p.jcOn=false; p.jcMin=false; let mpPlain=null, mpSoft=false;
  if(b){
    const st=B.STATS[b.name]; const zk=!!(st&&st.z&&!st.rookie); const av0=clamp(b.av||0.85,0.45,0.96);
    const useRef=!!pr && pr[0]>=20 && !b.rookie && !(st&&st.rookie) && (!st || st.src==='2025 26');
    const mp=st&&st.line&&(st.line.match(/([\d.]+) min/)||[])[1];
    // the board moves each player 50 percent of the way to Josh's rank (70 before Nov 4 2026). Carry that same change in value over here,
    // as a small change in per game volume, so stat lines stay believable.
    // The board reaches a spot by scaling or shifting his nine numbers. Scaling makes a sum that is below zero more negative, so the plain sum can read a move up as a move down.
    // The board value itself always moves the right way, so the direction is read from it and the size stays what the nine numbers say.
    // Since Nov 4 2026 a rank no longer changes the games share at all, see below
    const ezs1=b.ez.reduce((a,v)=>a+v,0);
    const v1=(b.ezs0!=null && b.bv0!=null && b.bv1!=null)?b.ezs0+(b.bv1>b.bv0?1:b.bv1<b.bv0?-1:0)*Math.abs(ezs1-b.ezs0):ezs1;
    if(useRef || zk){
      // a line blended from two seasons has no minutes of its own. Last season's minutes come from the short sample, so they are not used as its label.
      // Josh's minutes number is used when he gave one. Without it the label is soft. It shows last season's minutes until he has played this season,
      // then this season's own minutes take its place and the usual check against the last two weeks runs from there
      const blend=!useRef && !!st && st.src==='blend', jmp=blend && jc && jc.mp>0;
      if(blend && !mp && !jmp) mpSoft=true;
      const base0=useRef?lineOfPrior(pr):lineFromZ(st.z,mp?+mp:(jmp?jc.mp:(pr?pr[1]:28)));
      // a category call never moves how many games a player is given
      const Z0=zk?st.z.reduce((a,v)=>a+v,0):valOf(base0);
      // Vikas, Nov 4 2026. The share of games comes from the games he really plays, never from where Josh ranks him. A rank above or below his numbers now moves
      // only his per game volume, inside the same limits as before. This season's games played are blended in once the league is built, in build()
      const av=av0;
      const Z1=(v1+2.25*(1-av))/av;
      const dvOf=l=>Math.max(5,1.004*l.tpm+0.169*l.pts+0.440*l.reb+0.495*l.ast+2.823*l.stl+2.065*l.blk-1.274*l.to);
      // a minutes number from Josh widens how far the rank may move the volume, toward his number and no further. Only for a real last season
      let ms=1; if(jc && useRef && jc.mp>0 && base0.mp>5){ let r=jc.mp/base0.mp; if(jc.mpu && r<1) r=1; r=clamp(r,0.7,2.2); if(Math.abs(r-1)>=0.04) ms=Math.pow(r,0.9); }
      const lo=Math.min(0.88,ms), hi=Math.max(1.15,ms);
      const f0=clamp(1+(Z1-Z0)/dvOf(base0),lo,hi);
      // his category calls bend the line. The rank may give back at most 5 percent of volume to make up for them, so a big call really changes the player
      const base=jc?applyJC(base0,jc,false,blend&&pr?lineOfPrior(pr):null):base0; if(jc) p.jcOn=true;
      const Z=Z0+(jc?valOf(base)-valOf(base0):0);
      p.av=av; p.dz=Z1-Z; p.f=jc?clamp(clamp(1+(Z1-Z)/dvOf(base),f0-0.05,f0+0.05),lo,hi):f0;
      prior=scaleLine(base,p.f);
      if(ms!==1){ const want=base0.mp*Math.pow(p.f,1/0.9); prior.mp=ms>1?clamp(want,base0.mp,Math.min(jc.mp,base0.mp*2.2)):clamp(want,Math.max(jc.mp,base0.mp*0.7),base0.mp); p.jcMin=Math.abs(prior.mp/base0.mp-1)>=0.04; if(p.jcMin) mpPlain=base0.mp; }
      pb=useRef?'last':'older';
    } else {
      // no usable season on file, a rookie or a player the board only graded by eye
      const zs=b.z, Z=zs.reduce((a,v)=>a+v,0), v0=av0*Z-2.25*(1-av0), sh=clamp((v1-v0)/av0/9,-0.6,0.6); p.av=av0; p.dz=sh*9;
      prior=lineFromZ(zs.map(v=>v+sh),mp?+mp:(pr?pr[1]:26)); pb='est';
      if(jc){ prior=applyJC(prior,jc,false); p.jcOn=true; }
    }
  } else if(pr){ prior=lineOfPrior(pr); if(jc){ prior=applyJC(prior,jc,pr[0]>=20); p.jcOn=true; p.jcMin=Math.abs(prior.mp/pr[1]-1)>=0.04; if(p.jcMin) mpPlain=pr[1]; } p.av=clamp(pr[0]/78,0.6,0.93); pb='last'; }
  // the depth chart, see DBAND
  p.dep=null; p.mpNoDepth=prior?prior.mp:null; const dp=depthOf(p.id); p.ds=dp?dp.s:null; p.dsWas=dp?dp.was:null; p.dsSince=dp?dp.since:null;
  if(prior && dp && prior.mp>3 && !mpSoft && !(jc && jc.mp>0)){
    const bd=DBAND[Math.min(dp.s,3)], m0=prior.mp; let r=clamp(clamp(m0,bd[0],bd[1])/m0,1-DCAP,1+DCAP);
    if(r<1 && hurt(p)) r=1;
    if(Math.abs(r-1)>=0.03){ let fv=Math.pow(r,0.9); const pf=p.f||1; if(fv>1 && pf>1) fv=Math.max(1,fv/pf); else if(fv<1 && pf<1) fv=Math.min(1,fv/pf);
      if(Math.abs(fv-1)>=0.01){ prior=scaleLine(prior,fv); prior.mp=m0*r; p.dep={s:dp.s,from:m0,to:m0*r,f:fv}; } } }
  const s=scan.stats&&scan.stats[p.id]; let cur=null, gp=0; p.g14=null; p.m14=null; p.v14=null;
  if(s){ gp=s[1]||0; cur={mp:s[2]||0}; TK.forEach((k,i)=>cur[k]=s[3+i]||0); p.g14=s[14]; p.m14=s[15]; p.v14=s[16]; }
  if(cur&&gp<1) cur=null;
  // Vikas, Nov 22 2026, version 26.42. This season's line is no longer the Yahoo season average alone. It is the season average at 35 percent, the last 30 days at 30,
  // the last 14 at 20 and the last 7 at 15, from the box scores, each short window pulled toward the season line when it has few games. Every trade gain, floor,
  // lock check and pickup score is built on it. Last season still fades out as this season's games add up, the same as before
  p.winSrc=null; p.seasonLine=null; let curS=null; if(cur && gp>=3 && s && s[0]==='s'){ const wb=winBlend(p.id,cur); if(wb){ p.seasonLine=cur; curS=cur; cur=wb.line; p.winSrc=wb.n; } }
  // a player with no numbers from Yahoo's lists gets his line from the box scores, his games in the last 14 days
  const GLp=glOf(p.id); p.glLine=false;
  if(!cur && GLp && GLp.n14>=GL_MIN && GLp.line14){ cur=GLp.line14; gp=GLp.n14; p.g14=GLp.n14; p.m14=cur.mp; p.v14=valOf(cur); p.glLine=true; }
  // Vikas, Nov 18 2026, version 26.27. Yahoo fills its two week split team by team after midnight. A read in the middle of that can show one game fewer with the same
  // total minutes, so a player reads a quarter to a third too many minutes (Diabate 41.7 for a real 31.3 on Nov 18). When the box scores hold more games in the same
  // 14 days than Yahoo shows, the box score line is used. Fewer games in the box scores is left alone, the log only lists games he played
  p.g14box=false;
  if(cur && p.g14!=null && !p.glLine){ const bx=gl14At(p.id,scan); if(bx && bx.n>p.g14){ p.g14=bx.n; p.m14=bx.line.mp; p.v14=valOf(bx.line); p.g14box=true; } }
  // in the first 14 days of the season every game he has played is inside the last two weeks. Yahoo's two week split can lag a night behind
  // its season numbers, so when it is missing or shows fewer games, the season line stands in for it
  p.l14null=false;
  if(cur && seasonAge(scan)<=14 && (p.g14==null || p.g14<gp)){ p.g14=gp; p.m14=cur.mp; p.v14=valOf(cur); }
  // Vikas, Nov 5 2026, version 26.13. Later in the season a two week line Yahoo left empty is filled from the season line too, so the minutes check still runs,
  // but it is marked as not shown, so it never counts as real two week proof, a role change or a breakout
  else if(cur && p.g14==null){ p.g14=gp; p.m14=cur.mp; p.v14=valOf(cur); p.l14null=true; }
  let w=0, line=null, mpReal=false; const soft0=mpSoft;
  // Vikas, Nov 4 2026. This season counts more. A real last season now counts like 7 games (was 12), an older one like 6 (was 9) and a rookie guess like 4 (was 6),
  // so by game 7 this season is half of a veteran's line. Shooting percentages are mostly luck over a few games, so FG% and FT% lean on the old line one and a half times as long (twice until v26.11)
  // Vikas, Dec 15 2026, version 26.52. Minutes and output a minute are now projected apart and multiplied, see trendLine. The plain blend below runs only for a player
  // with no Yahoo season line of his own
  let trDone=false;
  if(cur && curS){ const pp=prior||REPL_LINE, K=!prior?4:pb==='est'?4:pb==='older'?6:7, t=trendLine(p.id,curS,pp,gp,K,mpSoft); if(t){ line=t.line; w=t.w; trDone=true; p.trBlend=t.lab; if(mpSoft && curS.mp>5){ mpSoft=false; mpReal=true; } } }
  if(cur && trDone){}
  else if(cur){ const pp=prior||REPL_LINE, K=!prior?4:pb==='est'?4:pb==='older'?6:7; w=gp/(gp+K); line=mixLine(pp,cur,w);
    { const wp=gp/(gp+1.5*K), sh=(m,a)=>{ if(!(line[a]>0) || !(pp[a]>0) || !(cur[a]>0)) return; const want=line[a]*((pp[m]/pp[a])*(1-wp)+(cur[m]/cur[a])*wp), d=want-line[m]; line[m]=want; line.pts+=(m==='fgm'?2:1)*d; };
      sh('fgm','fga'); sh('ftm','fta'); if(line.pts<0) line.pts=0; }
    if(mpSoft && cur.mp>5){ line.mp=cur.mp; mpSoft=false; mpReal=true; }
    // minutes settle much faster than per minute rates, so real minutes count from the first game, a game weighing like a quarter of the starting guess
    if(!mpReal && cur.mp>5 && line.mp>5 && pp.mp>5){ const wm=gp/(gp+3), want=pp.mp*(1-wm)+cur.mp*wm, r=clamp(want/line.mp,0.75,1.25);
      if(Math.abs(r-1)>=0.03){ const m0=line.mp; line=scaleLine(line,Math.pow(r,0.9)); line.mp=m0*r; } } } else line=prior;
  // Vikas, Nov 22 2026, version 26.43. The two minutes checks below are measured against the minutes the plain season line would give, the way they were before the
  // 26.42 blend. The blended line sits closer to his recent minutes, so measured against it the 12 and 15 percent gaps were no longer met and a player whose minutes
  // had clearly moved lost the full move (Okongwu at 34 to 36 minutes a night was counted at 31.5). The blend can now only add recent form, never take it away
  let mpP=line?line.mp:null;
  if(curS && cur && line){ const pp=prior||REPL_LINE; let m=pp.mp*(1-w)+curS.mp*w;
    if(soft0 && cur.mp>5) m=curS.mp;
    else if(curS.mp>5 && m>5 && pp.mp>5){ const wm=gp/(gp+3), want=pp.mp*(1-wm)+curS.mp*wm, r=clamp(want/m,0.75,1.25); if(Math.abs(r-1)>=0.03) m=m*r; }
    mpP=m; }
  p.role='';
  // real minutes over the last two weeks beat any projection. The up or down tag is judged against the minutes without Josh's call, so playing last season's minutes is never tagged as a change
  // a short two week sample with overtime games read 48 minutes for some players, so the two week minutes are capped at 40 before they are used
  const m14c=p.m14==null?null:Math.min(p.m14,MPMAX);
  if(line && mpSoft && m14c!=null && p.g14>=3){ line=scaleLine(line,1); line.mp=m14c; mpP=m14c; }
  else if(line && m14c!=null && p.g14>=3 && line.mp>5){ const ref=(curS && mpP>5)?mpP:line.mp, r=m14c/line.mp, rP=m14c/ref; const mp0=mpPlain==null?ref:(cur?mpPlain*(1-w)+(curS||cur).mp*w:mpPlain), r0=m14c/mp0;
    // 26.62. With the season box scores on file neither short run below moves his minutes any more. Over two seasons the plain blend missed the next 45 days by 2.5 minutes and these two rules by 2.8
    if(Math.abs(rP-1)>=0.15 && !curS){ if(!curS || (r-1)*(rP-1)>0){ const f=Math.pow(clamp(r,0.6,1.5),0.9); line=scaleLine(line,f); line.mp=m14c; } p.jcMin=false; mpP=m14c; }
    if(Math.abs(r0-1)>=0.15 && !p.l14null) p.role=r0>1?'up':'down'; }
  // the box scores, see GL_MIN. Minutes over his last games against the minutes this line uses
  p.gl=null;
  if(GLp && GLp.n>=1){ const g={n:GLp.n,m5:GLp.m5,m3:GLp.m3,last:GLp.last,starts:GLp.starts,dir:'',from:null,to:null};
    // 26.59. A player with an injury tag never gets a raise from it. Allen left a game after 8 minutes, that game was dropped as his lowest, and he was raised from 28.9 to 32.6 minutes
    const tagged=!!(p.status && !/^P$/i.test(p.status)) || !!(p.news && /^day/i.test(p.news.st||''));
    if(line && line.mp>5 && GLp.n>=GL_MIN && !hurt(p) && !(tagged && GLp.m5>line.mp) && !p.glLine){ const ref=(curS && mpP>5)?mpP:line.mp, r=GLp.m5/ref, up=r>1, side=GLp.last.slice(0,3).filter(m=>up?m>=ref*(1+GL_SIDE):m<=ref*(1-GL_SIDE)).length;
      if(Math.abs(r-1)>=GL_GAP && side>=2 && !curS){ const rc=clamp(r,1-GL_CAP,1+GL_CAP), m0=line.mp, to=ref*rc, ra=to/m0; if(up?ra>1:ra<1){ line=scaleLine(line,Math.pow(ra,0.9)); line.mp=to; g.dir=up?'up':'down'; g.from=m0; g.to=line.mp; } } }
    p.gl=g; }
  p.lim=null; { const L=curS?limBack(p.id,curS,gp):null; if(L && line && line.mp>5 && line.mp<L.to && !hurt(p)){ const m0=line.mp, at=(to)=>{ const l=scaleLine(line,to/m0); l.mp=to; return l; }; L.line=at(Math.min(L.now,L.to)); line=at(L.to); p.lim=L; } }
  // and any line that still sits above 40 minutes, from the season blend, is brought down to 40 with its numbers
  if(line && line.mp>MPMAX){ const m0=line.mp; line=scaleLine(line,Math.pow(MPMAX/m0,0.9)); line.mp=MPMAX; }
  // the contract year bump. Playing for a deal is scaled by how good he is, a typical rostered player near 6 percent and a star at 7. Off unless data/contracts.json is switched on
  // Vikas, Oct 24 2026. The bump is a trial for his first 5 games. From game 6 on it stays only while his own numbers this season are at or above his usual
  // level, the line he was expected to play to before the season. A player still below it loses the bump, and gets it back if he climbs above it later
  p.cy=null; { const lv=line?cyOf(p.name):null; if(lv){ let on=true, st='trial'; if(gp>=CYTEST){ const vc=cur?valOf(cur):null, vp=prior?valOf(prior):null; on=vc!=null && (vp==null || vc>=vp); st=on?'kept':'off'; }
    const sk=clamp((valOf(line)+2)/8,0,1), f=on?1+(lv==='deal'?0.06+0.01*sk:0.03):1; if(on) line=cyBump(line,f); p.cy={level:lv,f,state:st}; } }
  p.proj=line; p.w=w; p.gp=gp; p.prior=prior;
  p.trend=trendOf(p,p.seasonLine);
  p.basis=!line?'none':gp<2?pb:w>=0.75?'now':'blend';
  p.val=line?valOf(line):-12;
  p.el=elig(p.pos);
  return p;
}
function elig(pos){ const s=[]; SLOTS.forEach((sl,i)=>{ if(sl==='Util' || (sl==='G'&&(pos.includes('PG')||pos.includes('SG'))) || (sl==='F'&&(pos.includes('SF')||pos.includes('PF'))) || pos.includes(sl)) s.push(i); }); return s; }
const isIL=p=>/^IL/.test(p.slot||'');
/* Vikas, Dec 25 2026, version 26.61. A player tagged out who is due back within a couple of days was cut 20 to 25 percent on the room score, the box score and the value scale, the same as
   a player with no date at all, while one out for a month lost less. Doncic fell from second in the league to sixth over a two day thigh bruise, so Mitchell for him read near fair.
   Now a return date with nothing missed counts as an ordinary day to day tag */
const soonBack=p=>!!p.ret && isOut(p);
const isOut=p=>/^(O|OUT|INJ|NA|SUSP|OFS|IR)$/i.test(p.status||'');
const isDoubt=p=>/^(D|DOUBT|DOUBTFUL)$/i.test(p.status||'');
// a game time call or day to day, the mildest tag
const isGTD=p=>/^(GTD|DTD)$/i.test(p.status||'');
// a tag this code does not know is read as questionable, never as healthy
// a player the news lists as out with a return date counts as out on every day before that date
const outYet=(p,day)=>!!(p.ret && day && day<p.ret);
/* Vikas, Nov 25 2026, version 26.46. A player Yahoo tags out used to count zero for the whole week, even when the news had him back midweek, so the week chance
   jumped on the day his tag changed (Fox in week 6, 80 to 69 overnight). Now a player tagged out, on the bench or on IL, whose news has a return date counts
   again from that date at the questionable share. Over weeks 2 to 5 the players tagged out on a Monday who did come back that week played 70 percent of the
   week's games. Before the date he still counts zero. A player tagged out with no return date still counts zero all week, and a player on IL who is no longer
   tagged out is unchanged, the pickups card already asks for him to be moved back */
/* Vikas, Dec 8 2026, version 26.51. His rule for every matchup forecast. A hurt player with a return date in the news is assumed back and playing from that
   date, the same as a healthy player (96 percent a game), on his team and on the other team alike. A hurt player with no return date still counts zero. Before
   this a returning player counted 60 percent a game, which read the other team lighter than it could turn out. Lineups never came into it, each team's best
   ten are picked from the whole roster every day, so a player parked on the bench or in IL is counted the day he can play */
const RET_PCT=0.96;
/* Vikas, Dec 18 2026, version 26.54. The same rule now covers every tag, not only out. A player tagged questionable, doubtful or day to day whose news gives
   a return date sits before that date and counts as playing from it. Curry was questionable on Dec 18 with that day as his return date and counted 60 percent,
   which read the week 66 where the rule says 61. A tagged player with no return date keeps the old shares, and a player on IL with no out tag still counts zero */
const pNow=(p,day)=>outYet(p,day)?0:isOut(p)?(p.backDay && day && day>=p.backDay?RET_PCT:0):isIL(p)?0:!p.status?0.96:/^P$/i.test(p.status)?0.9:(p.tagBack && day)?(day>=p.tagBack?RET_PCT:0):isDoubt(p)?0.25:isGTD(p)?0.75:0.6;
// Pickups take a further cut for a tag, for the risk that the add is wasted while he sits. It is the cut for a one week stream. A keep takes half of it.
// A tag this code does not know is cut like questionable. Probable and out take none. Out is handled by the return date instead
const tagCut=p=>!p.status||/^P$/i.test(p.status)||isOut(p)?0:isDoubt(p)?0.60:isGTD(p)?0.10:0.25;
// The better the player, the less a tag should scare you off. Inside the top 60 of the blended rank the cut is nothing, from 140 on it is all of it, and it slides one rank at a time between
const RANK0=60, RANK1=140;
const rankShare=r=>Math.min(1,Math.max(0,((r||RANK1)-RANK0)/(RANK1-RANK0)));
// the share of each game the tag counts, in whole percent, for the words on the card
const tagPct=p=>Math.round(100*(/^P$/i.test(p.status||'')?0.9:isDoubt(p)?0.25:isGTD(p)?0.75:0.6));
// after his return date the games he is expected to play are packed into the days that are left, so the missed time is not counted twice
/* age. Players 33 and older are counted for a few percent fewer games over the rest of the season, for rest days, small injuries and late season shutdowns.
   3 percent at the start of the season, growing to 8 percent by the playoff weeks, and half again as much at 36 and older.
   Per game numbers are left alone, since last season's line already shows most of the slide, and this week's numbers are left alone too.
   It is kept small because Josh's ranks and the injury history already carry some of this */
const AGE0=33, AGE_OLD=36, AGEC0=0.03, AGEC1=0.08, AGR={};
const ageRamp=day=>{ const d=day||etParts(nowDate()).date; if(AGR[d]!=null) return AGR[d]; const L=D.league; let r=0.5;
  if(L && Array.isArray(L.weeks) && L.weeks.length){ const a=Date.parse(L.weeks[0].start+'T12:00:00Z'), po=L.weeks.find(w=>w.n>(L.lastRegularWeek||18)), b=Date.parse((po?po.start:L.weeks[L.weeks.length-1].start)+'T12:00:00Z');
    r=clamp((Date.parse(d+'T12:00:00Z')-a)/Math.max(1,b-a),0,1); if(!isFinite(r)) r=0.5; }
  return AGR[d]=r; };
const ageCut=(p,day)=>!(p.age>=AGE0)?0:(AGEC0+(AGEC1-AGEC0)*ageRamp(day))*(p.age>=AGE_OLD?1.5:1);
// Vikas, Nov 5 2026, version 26.13. The 60 percent hedge for a player on IL who is out applies only when the news has no return date. With a date his absence is already
// counted up to that day, and after it he plays his usual share, so Tatum back on Friday is not read as a 60 percent player for the season
const LAPSE_DAYS=7;
/* Vikas, Dec 25 2026, version 26.59. Three fixes to how many games a player is counted for over the season. A later return date used to raise his share of the games left, so waiting
   longer made him worth more (Smith 34.8 games back on Dec 26, 35.1 on Jan 2). Now a later date only costs games. ESPN dates run early, in 63 past cases a player of this league was back
   by the date 44 percent of the time and missed 3.6 more games on average, so the season view waits RET_SLIP days more. The week forecast still uses the date itself, his Dec 8 rule.
   And the gap between a player who never misses and one who often does was about twice what it turned out to be, so avS keeps half of it. p.av itself stays for his injury risk checks */
const RET_SLIP=7, AV_MID=0.85, AV_KEEP=0.5, outYetS=(p,day)=>!!(p.ret && day && day<addDays(p.ret,RET_SLIP)), avS=p=>AV_MID+AV_KEEP*((isFinite(p.av)?p.av:AV_MID)-AV_MID);
const pROS=(p,day)=>outYetS(p,day)?0:avS(p)*(isIL(p)&&isOut(p)&&!p.ret&&!p.retLapsed?0.6:1)*(1-ageCut(p,day));
/* depth charts. ESPN's order at each position, read each morning into data/depth.json. Spot 0 is a starter, 1 is first off the bench at his best position.
   Each spot has a usual range of minutes. A line from last season whose minutes sit outside that range moves toward it, at most 15 percent either way.
   Josh's minutes number wins where he gave one, a player tagged out is never marked down for being moved down while he is hurt, and where the rank already
   moved his volume the same way only the part beyond that counts, so one piece of news is never counted twice.
   This only shapes the line from before the season. It fades as games come in, and real minutes over the last two weeks beat it outright.
   A chart more than 10 days old is not used */
const DBAND=[[24,38],[15,30],[8,22],[0,14]], DCAP=0.15, DFRESH=10, DFILL=1.3;
let DP=null;
const dPlus=(day,n)=>new Date(Date.parse(day+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
function loadDepth(){ DP=null; const d=D.depth; if(!d || typeof d!=='object' || !d.p || typeof d.p!=='object' || !d.t || typeof d.t!=='object' || !isDay(d.day)) return;
  const age=(Date.parse(etParts(nowDate()).date+'T12:00:00Z')-Date.parse(d.day+'T12:00:00Z'))/864e5; if(age>DFRESH || age<-2) return; DP=d; }
// a team whose own chart is more than 10 days old is not used, even when the file itself is fresh
const teamFresh=code=>{ const d=DP && DP.td && DP.td[code]; if(!isDay(d)) return true; const age=(Date.parse(etParts(nowDate()).date+'T12:00:00Z')-Date.parse(d+'T12:00:00Z'))/864e5; return age<=DFRESH; };
const depthOf=id=>{ const a=DP && DP.p[id]; return Array.isArray(a) && Number.isInteger(a[1]) && a[1]>=0 && teamFresh(a[0])?{t:a[0],s:a[1],was:Number.isInteger(a[2])?a[2]:null,since:isDay(a[3])?a[3]:null}:null; };
// Vikas, Dec 18 2026, version 26.54. An IL slot is a fantasy roster spot, not an NBA injury. A player parked there counts as hurt only while he still carries
// a tag or the news lists him, so a healthy player on someone's IL no longer turns his NBA backup into a fill in (Conley for Derrick White on Dec 18)
const hurt=p=>!!(p.ret || isOut(p) || (isIL(p) && (!!p.status || !!(p.news && p.news.st))));
// the line a player brings on one day. A backup who steps in for an injured starter brings his bigger line on the days before that starter is due back
const lineOn=(p,day)=>(p.fill && day && day<p.fill.until)?p.fill.line:(p.lim && day && day<p.lim.until)?p.lim.line:p.proj;
/* the next man up. When a starter is out, the first healthy player behind him at that position who is not a starter somewhere else takes about half
   of the minutes between the two of them, at most 30 percent more than his own, until the starter's return date. With no return date it runs one week
   and the next morning's scan looks again. If the next man is someone the site does not track, the minutes go to him and nobody here moves.
   A backup whose real minutes already show the jump is left alone */
function depthFill(ctx){
  Object.values(ctx.U).forEach(p=>{ p.fill=null; }); if(!DP) return;
  const today=etParts(nowDate()).date;
  Object.keys(DP.t).forEach(code=>{ const T=DP.t[code]; if(!Array.isArray(T) || !teamFresh(code)) return;
    T.forEach(list=>{ if(!Array.isArray(list) || !list[0]) return; const sp=ctx.U[list[0]]; if(!sp || !sp.proj || sp.team!==code || !hurt(sp)) return;
      const until=sp.ret || sp.dtdRet || dPlus(today,7);
      for(let i=1;i<list.length;i++){ const id=list[i]; if(!id) return; const q=ctx.U[id], dq=depthOf(id);
        if(!q || !q.proj || q.team!==code) return;
        if(dq && dq.s===0) continue;
        if(hurt(q)) continue;
        const m0=q.proj.mp, ms=sp.proj.mp; if(!(m0>3) || ms<=m0) return;
        const want=m0+0.5*(ms-m0); if(q.m14!=null && q.g14>=3 && q.m14>=0.9*want) return;
        const r=clamp(want/m0,1,DFILL); if(r<1.03) return;
        if(!q.fill || q.fill.r<r){ const ln=scaleLine(q.proj,Math.pow(r,0.9)); ln.mp=m0*r; q.fill={line:ln,until,who:sp,r,from:m0}; }
        return; } }); }); }

/* daily lineup, best players first, each one placed if a legal slot can be found for him */
const _own=new Int16Array(10), _seen=new Int32Array(10); let _stamp=0;
function _try(ps,i){ const el=ps[i].el; for(let k=0;k<el.length;k++){ const s=el[k]; if(_seen[s]===_stamp) continue; _seen[s]=_stamp; if(_own[s]<0 || _try(ps,_own[s])){ _own[s]=i; return true; } } return false; }
// seats the list in order, marks each seated player with _st and returns how many were seated
function seat(ps){ _own.fill(-1); let n=0; if(_stamp>2e9){ _seen.fill(0); _stamp=0; } for(let i=0;i<ps.length;i++){ ps[i]._st=false; if(n<10){ _stamp++; if(_try(ps,i)){ ps[i]._st=true; n++; } } } return n; }
function lineup(ps){ seat(ps); return ps.filter(p=>p._st); }
const zeroT=()=>({fgm:0,fga:0,ftm:0,fta:0,tpm:0,pts:0,reb:0,ast:0,stl:0,blk:0,to:0,g:0,s:0});
const addT=(T,l,m)=>{ T.fgm+=l.fgm*m; T.fga+=l.fga*m; T.ftm+=l.ftm*m; T.fta+=l.fta*m; T.tpm+=l.tpm*m; T.pts+=l.pts*m; T.reb+=l.reb*m; T.ast+=l.ast*m; T.stl+=l.stl*m; T.blk+=l.blk*m; T.to+=l.to*m; T.g+=m; };
const sumT=(a,b)=>{ const o=zeroT(); TK.forEach(k=>o[k]=a[k]+b[k]); o.g=a.g+b.g; o.s=(a.s||0)+(b.s||0); return o; };
const scaleT=(a,f)=>{ const o=zeroT(); TK.forEach(k=>o[k]=a[k]*f); o.g=a.g*f; o.s=(a.s||0)*f; return o; };
const playsOn=(team,day)=>{ const s=D.gset[team]; return !!s && s.has(day); };
/* one day of games. ps holds the players who play that day, best first by per game value, each with his chance to play in _pr.
   The best players are seated first, so a questionable star keeps his spot and is credited for the share of the time he is fit.
   When a starter sits, the best bench player who plays that day steps in. Only a spot that is still empty after that is covered,
   part of the time, by a waiver level fill in, the same idea the draft board uses. T.s counts lineup starts, T.g counts player games credited */
const _vd=new Float64Array(12);
function dayAdd(T,ug,ps,w,repl,rho){
  const n=seat(ps); if(!n) return;
  _vd.fill(0); _vd[0]=1; let m=0;
  for(let i=0;i<ps.length;i++){ const p=ps[i]; if(!p._st) continue; const q=1-p._pr;
    if(q>1e-12){ for(let k=m+1;k>=1;k--) _vd[k]=_vd[k]*(1-q)+_vd[k-1]*q; _vd[0]*=(1-q); m++; }
    addT(T,p._ln||p.proj,p._pr*w); if(ug) ug.set(p.id,(ug.get(p.id)||0)+w); }
  T.s+=n*w;
  if(!m) return;
  // _vd[k] is the chance that k starting spots are open. Bench players take them in order when they are fit
  for(let i=0;i<ps.length;i++){ const p=ps[i]; if(p._st) continue; const open=1-_vd[0]; if(open<1e-9) break; const a=p._pr, c=a*open;
    addT(T,p._ln||p.proj,c*w); if(ug) ug.set(p.id,(ug.get(p.id)||0)+c*w);
    for(let k=1;k<=m;k++){ _vd[k-1]+=a*_vd[k]; _vd[k]*=(1-a); } }
  if(repl){ let left=0; for(let k=1;k<=m;k++) left+=k*_vd[k]; if(left>1e-9) addT(T,repl,left*rho*w); }
}
function totalsOver(ros,days,prob,fill,dayW){
  const T=zeroT(), ug=new Map(), rho=fill?fill.rho:0, repl=fill?fill.line:null;
  if(!ros) return {T,ug};
  for(const day of days){
    const w=dayW&&dayW[day]!=null?dayW[day]:1;
    const play=[];
    for(const p of ros){ if(!p.proj || !playsOn(p.team,day)) continue; if(p._from && (p._old?day>=p._from:day<p._from)) continue; if(p._to && day>=p._to) continue; const pr=prob(p,day); if(pr<=0) continue; p._pr=pr; p._ln=lineOn(p,day); play.push(p); }
    if(!play.length) continue;
    play.sort((a,b)=>b.val-a.val);
    dayAdd(T,ug,play,w,repl,rho);
  }
  return {T,ug};
}
/* rest of season totals for one team after a roster change, worked out with the same daily lineups as totalsOver.
   Each team's list of players for every day is built once, best first, so thousands of trades can be scored exactly.
   outs leave the roster, ins join it. Days where none of them plays reuse the totals already worked out for that day */
/* Vikas, Nov 5 2026, version 26.13. The season view counts each team at 15 active players, the roster Yahoo really lets him play. The Nov 5 audit found the
   average week swinging with the roster count, 62.7 with 17 players, 57.7 with 16 and 46.2 with 15, because a 16th player added his whole line while an empty
   lineup spot earned nothing. So a team with more than 15 players counts its best 15 by value and games share, and the rest sit out as if dropped, which is
   what happens when the IL players come back. A roster change keeps the count at 15. A player who leaves lets the best player sitting out step back in, and
   a player who joins pushes the weakest out. A two for one that is filled this way gets no streamer credit, since the spot is filled from his own bench */
const ACTIVE=15;
// a player's worth to the season view, his value times the share of the days left he is expected to play, so a player back from IL tomorrow is not read as absent
/* Vikas, Dec 21 2026, version 26.55. The counted 15. A roster spot used to be scored against an empty spot (value plus 14), so a durable waiver level player
   outranked a better player who misses more games. Stirtz (minus 2.9, 95 percent of games) sat inside the counted 15 and Holiday (minus 1.5, 74 percent) sat outside,
   so any move that took Stirtz off the roster let Holiday back in and read as a gain. Quickley and Stirtz for Garland read plus 2.3 while Quickley for Garland read
   minus 1.6, and dropping Stirtz alone read plan week 69 to 72. A spot is now scored against what an open spot really gets, the waiver level line at the fill rate.
   A thrown in or dropped waiver level player no longer adds to a deal */
const capRef=ctx=>{ if(ctx._capRef==null){ const v0=valOf(zeroT()), r=ctx.fillR; ctx._capRef=(r&&r.line)?v0+r.rho*(valOf(r.line)-v0):-14; } return ctx._capRef; };
const capScore=(ctx,p)=>{ if(p.capS==null){ const days=ctx.tdays||[]; let sh=0; for(const d of days) sh+=pROS(p,d); p.capS=((p.val!=null?p.val:-12)-capRef(ctx))*(days.length?sh/days.length:pROS(p,ctx.now.date)); } return p.capS; };
function capRoster(ctx){ ctx.kept={}; ctx.ex={};
  Object.keys(ctx.ros).forEach(t=>{ const all=ctx.ros[t].filter(p=>p.proj).sort((a,b)=>capScore(ctx,b)-capScore(ctx,a)); ctx.kept[t]=all.slice(0,ACTIVE); ctx.ex[t]=all.slice(ACTIVE); }); }
function capFix(ctx,tid,outs,ins){ const K=ctx.kept[tid]||[], EX=ctx.ex[tid]||[];
  let outs2=outs.filter(p=>K.indexOf(p)>=0), ins2=ins.filter(p=>K.indexOf(p)<0), count=K.length-outs2.length+ins2.length, promoted=0;
  if(count>ACTIVE){ const cand=K.filter(p=>outs2.indexOf(p)<0).concat(ins2).sort((a,b)=>capScore(ctx,a)-capScore(ctx,b)); for(const p of cand){ if(count<=ACTIVE) break; if(ins2.indexOf(p)>=0) ins2=ins2.filter(x=>x!==p); else outs2.push(p); count--; } }
  else if(count<ACTIVE){ for(const p of EX){ if(count>=ACTIVE) break; if(outs.indexOf(p)>=0 || ins2.indexOf(p)>=0) continue; ins2.push(p); promoted++; count++; } }
  return {outs:outs2,ins:ins2,promoted}; }
/* Vikas, Nov 18 2026, version 26.26. Open spots. A streamer is credited only for a roster spot that is really open after the deal. When players sit out of the
   counted 15 (a hurt player, the weakest bench) a two for one that throws one of them in opens nothing, his roster is still full. Before this the thrown in
   player earned a streamer anyway and the deal read about 10 points of average week better than it is */
const openSpots=(ctx,tid,give,get)=>{ const all=(ctx.kept[tid]||[]).concat(ctx.ex[tid]||[]), ids=new Set(all.map(p=>p.id)); return Math.max(0,ACTIVE-(all.length-give.filter(p=>ids.has(p.id)).length+get.length)); };
function seasonPrep(ctx){
  const days=ctx.tdays; ctx.dl={}; ctx.dT={}; ctx.pd=new Map();
  Object.keys(ctx.ros).forEach(t=>{ ctx.dl[t]=days.map(d=>ctx.kept[t].filter(p=>pROS(p,d)>0 && playsOn(p.team,d)).sort((a,b)=>b.val-a.val)); ctx.dT[t]=new Array(days.length).fill(null); });
}
function playDays(ctx,p){ let a=ctx.pd.get(p.id); if(!a){ a=new Uint8Array(ctx.tdays.length); if(p.proj) for(let d=0;d<a.length;d++) if(playsOn(p.team,ctx.tdays[d]) && pROS(p,ctx.tdays[d])>0) a[d]=1; ctx.pd.set(p.id,a); } return a; }
/* Vikas, Dec 23 2026, version 26.57. A free player never hurts a team. When a move brings a team more players than its counted 15 can hold, the new player used to push
   out whoever ranked just under him, even a better fit. Harris thrown into Mitchell for Murray pushed Dillon Brooks out for the other manager, so his points fell from 815 to 789 a week,
   he read down 5.3 in place of 4.2 and the gain here read 3.2 in place of 2.9. No manager plays it that way, he benches the extra. So the team is now scored with the new
   players counted and with them benched, and the way that is best for that team stands. It lives here, under every trade, pickup and drop number, so no path can skip it.
   engineCheck tests the rule on the real rosters, and the nightly scan runs it */
function teamWeek(ctx,tid,T,ov){ const Tw=scaleT(T,1/ctx.tweeks); if(tid===ME) return planWeekOf(ctx,myView(ctx,Tw,ov).prs,planOf(),false);
  const typ=Object.assign({},ctx.typ,ov||{}); typ[tid]=Tw; return strength(ctx,tid,typ).week; }
/* Vikas, Dec 24 2026, version 26.58. The self test flagged four deals by 0.2 to 0.3. Who sits for the other team was picked against his roster before the deal and then scored
   against his roster after it, so ov now hands over his totals after the deal. A new player is counted for a team only when he helps it by a tenth of a point or more */
/* Vikas, Dec 25 2026, version 26.59. The best 15 for his team is found by trying who sits, before and after every deal, on the team's own plan week. Until now players were
   ranked one at a time by general value, so Thybulle stayed in and Eason sat, and dropping Thybulle for nothing read plus 2.5. fitScore ranks each player by what he adds to
   the cats this team can still win, which picks the few worth trying, and every one of those is then scored in full. T.sit names who sits */
const SITN=4;
function fitGrad(ctx){ if(ctx._fg) return ctx._fg; const pl=planOf(), T0=ctx.typ[ME], w=T=>planWeekOf(ctx,myView(ctx,T).prs,pl,false), b=w(T0), g={};
  TK.forEach(k=>{ const h=Math.max(0.5,0.01*(T0[k]||0)), T=scaleT(T0,1); T[k]+=h; g[k]=(w(T)-b)/h; }); ctx._fg=g; ctx._fs=new Map(); return g; }
function fitScore(ctx,p){ const g=fitGrad(ctx); let v=ctx._fs.get(p.id); if(v!=null) return v; const r=ctx.fillR, L=p.proj; let one=0; if(L) TK.forEach(k=>{ one+=g[k]*((L[k]||0)-((r&&r.line)?r.rho*(r.line[k]||0):0)); });
  let sh=0; (ctx.tdays||[]).forEach(d=>{ if(playsOn(p.team,d)) sh+=pROS(p,d); }); v=one*sh; ctx._fs.set(p.id,v); return v; }
const noDropP=p=>!!p && NODROP.has(B.nkey(p.name)), sitScore=(ctx,p)=>noDropP(p)?1e9:fitScore(ctx,p);
function bestSit(ctx,outs,ins,ov){ const id=l=>l.map(p=>(p && ctx.U[p.id])||p), K=ctx.kept[ME]||[], EX=ctx.ex[ME]||[]; outs=id(outs); ins=id(ins);
  const seen=new Set(), F=[]; K.concat(EX).filter(p=>outs.indexOf(p)<0).concat(ins).forEach(p=>{ if(p && p.proj && !seen.has(p.id)){ seen.add(p.id); F.push(p); } });
  const run=sit=>{ const L=F.filter(p=>sit.indexOf(p)<0), T=seasonExact(ctx,ME,K.filter(p=>L.indexOf(p)<0),L.filter(p=>K.indexOf(p)<0)); T.promoted=L.filter(p=>EX.indexOf(p)>=0).length; T.sit=sit; return T; };
  const k=F.length-ACTIVE; if(k<=0) return run([]);
  const pool=F.slice().sort((a,b)=>fitScore(ctx,a)-fitScore(ctx,b)).slice(0,SITN+k-1); ins.concat(EX).forEach(p=>{ if(F.indexOf(p)>=0 && pool.indexOf(p)<0) pool.push(p); });
  let best=null, bw=-1; const go=(i,cur)=>{ if(cur.length===k){ const T=run(cur), w=teamWeek(ctx,ME,T,ov); if(w>bw+1e-9){ bw=w; best=T; } return; } for(let j=i;j<pool.length;j++) go(j+1,cur.concat([pool[j]])); }; go(0,[]); return best; }
// who really has to leave when he takes back more players than he sends. The man the best 15 leaves out, never an IL player, who holds no active spot. Null when a spot is open
function roomDrop(ctx,T,give,get){ const act=ctx.ros[ME].filter(p=>!isIL(p) && give.indexOf(p)<0); if(act.length+get.length<=ACTIVE) return null;
  const by=(a,b)=>sitScore(ctx,a)-sitScore(ctx,b), sat=(T.sit||[]).filter(p=>!isIL(p)).sort(by); return sat[0]||act.concat(get).filter(p=>p.proj).sort(by)[0]||null; }
// 26.60. A quick look at a deal, a guess at who sits, first with the other team left as it is and then with his change counted. A deal far under the bar on this look is skipped. Of 5,974 random deals that clear the bar, one was skipped, a gain of 0.5
const QMARG=4, QMARG2=2;
function quickGain(ctx,give,get,b0,pl,o){ const K=ctx.kept[ME]||[], EX=ctx.ex[ME]||[], F=K.concat(EX).filter(p=>p.proj && give.indexOf(p)<0).concat(get.filter(p=>p.proj)), k=Math.max(0,F.length-ACTIVE);
  const S0=k?F.slice().sort((a,b)=>fitScore(ctx,a)-fitScore(ctx,b)):F, vw=(Tm,ov)=>100*(planWeekOf(ctx,myView(ctx,Tm,ov).prs,pl,false)-b0), tm=L=>{ const T=seasonExact(ctx,ME,K.filter(p=>L.indexOf(p)<0),L.filter(p=>K.indexOf(p)<0)), Tm=scaleT(T,1/ctx.tweeks); for(let i=F.length;i<ACTIVE && i<K.length;i++) TK.forEach(q=>Tm[q]+=ctx.stream[q]); return Tm; };
  let Tb=tm(S0.slice(k)), g=vw(Tb); if(k) get.forEach(p=>{ const i=S0.indexOf(p); if(i>=k && i<k+6 && g<0.5-QMARG2){ const T2=tm(S0.filter((x,j)=>j>=k-1 && x!==p)), g2=vw(T2); if(g2>g){ g=g2; Tb=T2; } } }); if(!o || g<0.5-QMARG) return g; const ov={}; ov[o]=scaleT(seasonTotals(ctx,o,get,give,{[ME]:Tb}),1/ctx.tweeks); return vw(Tb,ov); }
function seasonTotals(ctx,tid,outs,ins,ov){ if(tid===ME) return bestSit(ctx,outs,ins,ov); const T=seasonSum(ctx,tid,outs,ins), K=ctx.kept[tid]||[], has=(l,p)=>!!p && l.some(x=>x.id===p.id);
  const fresh=ins.filter(p=>p && !has(K,p)), n=Math.min(fresh.length,K.length-K.filter(p=>has(outs,p)).length+fresh.length-ACTIVE); if(n<=0) return T;
  const opts=[[0,T]]; for(let m=1;m<(1<<fresh.length);m++){ const sit=fresh.filter((p,i)=>m&(1<<i)); if(sit.length<=n) opts.push([sit.length,seasonSum(ctx,tid,outs,ins.filter(p=>sit.indexOf(p)<0))]); }
  opts.sort((a,b)=>b[0]-a[0]); let best=null, bw=-1; opts.forEach(o=>{ const w=teamWeek(ctx,tid,o[1],ov); if(!best || w>bw+0.001){ best=o[1]; bw=w; } });
  return best; }
function seasonSum(ctx,tid,outs,ins){
  // Vikas, Nov 18 2026, version 26.27. Players are matched by id, so a player object from the other context still counts as the same player
  outs=outs.map(p=>(p && ctx.U[p.id])||p); ins=ins.map(p=>(p && ctx.U[p.id])||p);
  const cf=capFix(ctx,tid,outs,ins), T=seasonExact(ctx,tid,cf.outs,cf.ins); T.promoted=cf.promoted; return T; }
function seasonExact(ctx,tid,outs,ins){
  // 26.32. A player you would get in a trade who is hot while a starter at his spot is out is counted at the cut line from the day that starter is due back
  // 26.59. Only the floor counts him lower. It was taken off the gain because it only ever hit the players he gets, never the ones he sends, and it did not make the forecast better
  const cutM=new Map(); if(tid===ME && FILL_LOW) ins.forEach(p=>{ if(p && p.own && p.own!==ME){ const r=fillRole(ctx,p)||builtRole(ctx,p); if(r) cutM.set(p,r); } });
  const T=zeroT(), L=ctx.dl[tid], C=ctx.dT[tid], repl=ctx.fillR.line, rho=ctx.fillR.rho, nd=ctx.tdays.length;
  const insS=ins.slice().sort((a,b)=>b.val-a.val), po=outs.map(p=>playDays(ctx,p)), pi=insS.map(p=>playDays(ctx,p));
  for(let d=0;d<nd;d++){
    let hit=false; for(let j=0;j<po.length;j++) if(po[j][d]){ hit=true; break; } if(!hit) for(let j=0;j<pi.length;j++) if(pi[j][d]){ hit=true; break; }
    const base=L[d];
    if(!hit){ let c=C[d]; if(!c){ c=C[d]=zeroT(); for(let i=0;i<base.length;i++){ base[i]._pr=pROS(base[i],ctx.tdays[d]); base[i]._ln=lineOn(base[i],ctx.tdays[d]); } dayAdd(c,null,base,1,repl,rho); }
      T.fgm+=c.fgm; T.fga+=c.fga; T.ftm+=c.ftm; T.fta+=c.fta; T.tpm+=c.tpm; T.pts+=c.pts; T.reb+=c.reb; T.ast+=c.ast; T.stl+=c.stl; T.blk+=c.blk; T.to+=c.to; T.g+=c.g; T.s+=c.s; continue; }
    const list=[]; let ii=0;
    for(let i=0;i<base.length;i++){ const p=base[i]; if(outs.indexOf(p)>=0) continue; while(ii<insS.length && insS[ii].val>p.val){ if(pi[ii][d]) list.push(insS[ii]); ii++; } list.push(p); }
    while(ii<insS.length){ if(pi[ii][d]) list.push(insS[ii]); ii++; }
    for(let i=0;i<list.length;i++){ const fr=cutM.size?cutM.get(list[i]):null; list[i]._pr=pROS(list[i],ctx.tdays[d]); list[i]._ln=(fr && ctx.tdays[d]>=fr.from)?(FILL_LOW?fr.low:fr.cut):lineOn(list[i],ctx.tdays[d]); }
    dayAdd(T,null,list,1,repl,rho);
  }
  return T;
}
/* Vikas, Dec 25 2026, version 26.59. The season odds ran too sure the same way the week odds did. Rebuilt for the first eight Mondays, cats called 75 were won 71 percent of the time and cats
   called 85 were won 78. The pull that fits best is 1.26 (1.16 to 1.38), so every season view divides by SEACAL. The week forecast keeps its own factor, fitted live in weekCalls */
const SEACAL=1.25;
function catProbs(A,B2,u,up,s){ s=s||1;
  const at=A.tot||A, bt=B2.tot||B2, ar=A.rest||at, br=B2.rest||bt, out=new Array(9);
  const pv=(t,r,m,a,d)=>{ const p=t[a]>0?t[m]/t[a]:d; const v=t[a]>0?(r[a]*p*(1-p))/(t[a]*t[a])+Math.pow(r[a]/t[a]*up,2):0.0009; return [p,v]; };
  const fa=pv(at,ar,'fgm','fga',0.47), fb=pv(bt,br,'fgm','fga',0.47); out[0]=PHI((fa[0]-fb[0])/Math.sqrt(fa[1]+fb[1]+1e-9)/s);
  const ta=pv(at,ar,'ftm','fta',0.78), tb=pv(bt,br,'ftm','fta',0.78); out[1]=PHI((ta[0]-tb[0])/Math.sqrt(ta[1]+tb[1]+1e-9)/s);
  for(let i=0;i<CK.length;i++){ const k=CK[i]; const v=KAP[k]*(ar[k]+br[k])+u*u*(ar[k]*ar[k]+br[k]*br[k])+1e-6; let z=(at[k]-bt[k])/Math.sqrt(v); if(k==='to') z=-z; out[i+2]=PHI(z/s); }
  return out;
}

const vr=r=>100*Math.exp(-(Math.max(1,r)-1)/40); const REPLV=vr(140);
// Josh's value for a player, from his overall rank. A player he does not rank falls back on how the league sees him
function vj(p,ctx){ const b=p.b; if(!b) return Math.max(0,vr(p.jr||p.seenRank||185)-REPLV); return Math.max(0,vr(b.josh||b.tgt||b.rank)-REPLV); }
const dw=arr=>arr.slice().sort((a,b)=>b-a).reduce((s,x,i)=>s+x*([1,0.75,0.5][i]||0.4),0);
const isC=p=>p.pos.includes('C');
// a center who can play now. The center minimums in trades count only these, so a center on IL or out does not hold up a roster
const isCA=p=>isC(p) && !/^IL/.test(p.slot||'') && !/^(O|OUT|INJ|NA|SUSP|OFS|IR)$/i.test(p.status||'');
/* the game plan. Every cat has one role.
   A lock is a cat you count on. A build cat is one you are trying to add, and you need enough of them to reach five with your locks.
   A bonus cat is nice to win and can be spent. A low cat counts half. A punt is written off and frozen at today's value, so no move is paid for adding it or blamed for losing it.
   A swing cat counts in full but is never chased. Order is FG%, FT%, 3PM, PTS, REB, AST, STL, BLK, TO */
const ROLES=['lock','build','bonus','low','punt','swing'];
const PLAN0=['low','bonus','lock','build','build','build','lock','punt','lock'];
const ROLEW={lock:1,build:1,swing:1,bonus:0.65,low:0.5,punt:0};
const ROLEWORD={lock:'Lock',build:'Build',bonus:'Bonus',low:'Low',punt:'Punt',swing:'Swing'};
/* Vikas, Dec 25 2026, version 26.59. One meaning for a lock, used by the plan table, the trade search, the checker and his checks. A lock is a cat you win 65 percent of an average week or
   better. Solid is 75 or better. A build cat is on target at 60. Before this the plan said 60 and 7 of 9 teams, his checks said 65 and the pivots allowed 57 */
const FLOOR=0.65, TARGET=0.60, SOLID=0.75, FILLER=1.25, floorFor=(pl,c)=>pl.roles[c]==='lock'?FLOOR:TARGET;
const okPlan=a=>Array.isArray(a) && a.length===9 && a.every(r=>ROLES.indexOf(r)>=0) && a.filter(r=>r==='lock').length<=5 && a.some(r=>r==='lock'||r==='build');
function mkPlan(roles){ const pl={roles:roles.slice(),lock:[],build:[],bonus:[],low:[],punt:[],swing:[]}; roles.forEach((r,c)=>pl[r].push(c)); pl.w=roles.map(r=>ROLEW[r]); pl.wp=roles.map(r=>r==='bonus'||r==='low'?1:ROLEW[r]);
  // you need five cats. The locks count first and the build pool has to supply the rest, as far as it can
  pl.need=Math.min(pl.build.length,Math.max(0,5-pl.lock.length)); pl.shy=Math.max(0,5-pl.lock.length-pl.build.length); pl.start=roles.every((r,c)=>r===PLAN0[c]); return pl; }
// the plan you chose on this device comes first, then the plan saved for every device in data/plan.json, then the starting plan
const planSig=()=>(D.plan && okPlan(D.plan.roles))?String(D.plan.made||'')+'|'+D.plan.roles.join(','):'';
// one trade can be pinned, the trade behind a pivot you adopted, so it stays on the list after the plan changes
const pinKey=(o,give,get)=>o+'|'+give.map(p=>p.id).sort().join('+')+'|'+get.map(p=>p.id).sort().join('+');
function planOf(){ const file=(D.plan && okPlan(D.plan.roles))?D.plan:null;
  // a plan picked on this device is kept only while the plan saved for every device is the very one it was picked over. A saved plan with a new date or new roles wins.
  // A saved plan that failed to load changes nothing, so one bad connection never throws your pick away
  if(!INW && ST.plan!=null && (!okPlan(ST.plan) || (file && (ST.planMade||'')!==planSig()))){ ST.plan=null; ST.planMade=''; ST.pin=''; save(); }
  return mkPlan(okPlan(ST.plan)?ST.plan:file?file.roles:PLAN0); }
// a punt cat stays at today's chance against that team. Every other cat is pulled toward a coin flip by its weight. piv counts bonus and low cats in full, which is how a pivot toward one of them is judged
const planPr=(pr,base,pl,piv)=>{ const w=piv?pl.wp:pl.w, o=new Array(9); for(let c=0;c<9;c++) o[c]=pl.roles[c]==='punt'?base[c]:0.5+w[c]*(pr[c]-0.5); return o; };
/* my chances against every other team with weekly totals T. over swaps in new totals for a team that changed. Returns the nine chances against each team, the weighted average for each cat,
   how many teams I am favored against in each cat, and the plain chance to win an average week */
function myView(ctx,T,over){ const w=ctx.myW, per=new Array(9).fill(0), fav=new Array(9).fill(0), prs={}; let weekN=0;
  for(const o in w){ const pr=catProbs(T,(over&&over[o])||ctx.typ[o],ctx.u,ctx.up,SEACAL); prs[o]=pr; weekN+=w[o]*pWin5(pr); for(let c=0;c<9;c++){ per[c]+=w[o]*pr[c]; if(pr[c]>0.5) fav[c]++; } }
  return {prs,per,fav,weekN}; }
function planWeekOf(ctx,prs,pl,piv){ const w=ctx.myW; let s=0; for(const o in prs) s+=w[o]*pWin5(planPr(prs[o],ctx.vs0[o],pl,piv)); return s; }
const catVal=(T,c)=>c===0?(T.fga>0?T.fgm/T.fga:0):c===1?(T.fta>0?T.ftm/T.fta:0):c===8?-T.to:T[CK[c-2]];
// place of a team in one cat among the ten, 1 is best. over swaps in new totals for teams that changed
function rankIn(ctx,tid,T,c,over){ let r=1; const v=catVal(T,c); for(const x in ctx.typ){ if(x===tid) continue; if(catVal((over&&over[x])||ctx.typ[x],c)>v+1e-12) r++; } return r; }
const ORD=['1st','2nd','3rd','4th','5th','6th','7th','8th','9th','10th'];
const ordW=n=>ORD[n-1]||(n+'th');
// every way to pick the build cats you still need from the build pool. With three locks that is every pair of the pool
function routeSets(pl){ const b=pl.build, k=Math.min(pl.need,b.length); if(k<=0) return []; if(k>=b.length) return [b.slice()]; const o=[]; const rec=(i,cur)=>{ if(cur.length===k){ o.push(cur.slice()); return; } for(let j=i;j<b.length;j++){ cur.push(b[j]); rec(j+1,cur); cur.pop(); } }; rec(0,[]); return o; }
const routeName=R=>listWords(R.map(c=>CATWORD[c]));
// a move serves a route when the route's cats rise by 2 points or more together and none of them falls by more than 1
const fitsRoute=(R,d)=>{ let s=0, mn=1e9; for(const c of R){ s+=d[c]; if(d[c]<mn) mn=d[c]; } return s>=2 && mn>=-1; };
// a pickup moves less than a trade, so it serves a route when the route's cats rise by 1 point together and none falls by more than half a point
const pickFits=(R,d)=>{ let s=0, mn=1e9; for(const c of R){ s+=d[c]; if(d[c]<mn) mn=d[c]; } return s>=1 && mn>=-0.5; };
/* where the plan stands today, one row for each cat */
function planTable(ctx,pl){ const v=ctx.view0, rows=[];
  for(let c=0;c<9;c++){ const role=pl.roles[c], p=v.per[c], fav=v.fav[c]; let st;
    if(role==='lock') st=p>=FLOOR?'Holding':'At risk'; else if(role==='build') st=p>=TARGET?'On target':p>=0.5?'Near 60':'Under 50'; else st=role==='bonus'?'Nice to win':role==='low'?'Counts half':role==='punt'?'Written off':'Counts, not chased';
    rows.push({c,role,p,fav,rank:ctx.rank[ME][c],st,room:role==='lock'?100*(p-FLOOR):null}); }
  const locks=rows.filter(r=>r.role==='lock'), builds=rows.filter(r=>r.role==='build'), on=builds.filter(r=>r.p>=TARGET);
  const risk=locks.filter(r=>r.st==='At risk');
  const week=planWeekOf(ctx,v.prs,pl,false);
  return {rows,hit:locks.filter(r=>r.p>=FLOOR).length+Math.min(pl.need,on.length),of:locks.length+pl.need,set:pl.need>0 && on.length>=pl.need,risk,week,weekN:v.weekN,critical:week<0.5 || risk.length>=2}; }

/* how a player looks to the other managers. Five things are blended as ranks. This season's production, last season's, where he went in this league's draft,
   Josh Lloyd's rank and a small part Yahoo's own rank. The weights are in seenNew below, the words for the page in seenWords.
   Picks 81 to 99 get a mix of the early pick and late pick weights, a little more of the late pick weights with each pick, so two players drafted one spot apart are never valued by different rules */
const LATE0=80, LATE1=100;
function realOf(p,scan){ const pr=priorOf(p.name), b=p.b, st=b?B.STATS[b.name]:null, s=scan.stats&&scan.stats[p.id], gp=s?(s[1]||0):0;
  let cur=null; if(s && gp>=1){ cur={mp:s[2]||0}; TK.forEach((k,i)=>cur[k]=s[3+i]||0); }
  let prev=null, pb=''; if(pr && pr[0]>=20){ prev=lineOfPrior(pr); pb='last'; } else if(st && st.z && !st.rookie){ prev=lineFromZ(st.z,pr?pr[1]:28); pb='older'; } else if(pr){ prev=lineOfPrior(pr); pb='short'; }
  return {cur,gp,prev,pb,lastG:pr?pr[0]:null}; }
function seenValues(ctx){ const all=Object.values(ctx.U), tg={}, most={};
  // games each NBA team has played so far. The NBA schedule up to the day before the scan is the count. A player traded in with more games than that can not stretch it.
  // Only when the schedule has nothing for a team is the most any of its players has played used
  const sday=(()=>{ const t=Date.parse(ctx.scan.at); return isFinite(t)?etParts(new Date(t)).date:''; })();
  all.forEach(p=>{ const s=ctx.scan.stats&&ctx.scan.stats[p.id], g=s?(s[1]||0):0; if(g>(most[p.team]||0)) most[p.team]=g; });
  Object.keys(most).forEach(t=>{ const sc=D.sched&&D.sched.games&&Array.isArray(D.sched.games[t])?D.sched.games[t]:null, n=sc&&sday?sc.filter(d=>d<sday).length:0; tg[t]=n>0?n:most[t]; });
  all.forEach(p=>{ const r=p.rl=realOf(p,ctx.scan);
    p.cv0=r.cur?valOf(r.cur):null; p.lv0=r.prev?valOf(r.prev):null;
    // the share of games he played. This season against his team's games so far, last season against 72, and a season before that counts as 6 games in 10
    p.avC=r.cur?clamp(r.gp/Math.max(1,tg[p.team]||r.gp),0.3,1):null;
    p.avL=r.prev?(r.pb!=='older' && r.lastG!=null?clamp(r.lastG/72,0.3,1):0.6):null;
    p.prone=proneOf(p,tg[p.team]);
    // an older season and an old player both make a manager trust the numbers less
    let m=1, mc=1; const why=[], early=r.gp<20;
    if(r.pb==='older' || r.pb==='short'){ m*=1.15; if(early) why.push('his numbers come from before last season'); }
    if(p.age>=32){ m*=1.08; mc*=1.08; why.push('he is '+p.age); }
    if(r.pb==='last' && r.lastG!=null && r.lastG<50 && early) why.push('he played only '+r.lastG+' games last season');
    p.seenMult=m; p.seenMultC=mc; p.seenWhy=why; p.lastRank=null; p.curRank=null; });
  // each season is ranked by what he was worth above a replacement player, times the share of games he played. Half a season of star numbers is not a star season
  const rankBy=(vk,ak,rk)=>{ const have=all.filter(p=>p[vk]!=null); if(!have.length) return; const R=have.slice().sort((a,b)=>b[vk]-a[vk])[Math.min(have.length-1,139)][vk];
    have.forEach(p=>{ p.tv=p[vk]>R?R+(p[vk]-R)*p[ak]:p[vk]; }); have.sort((a,b)=>b.tv-a.tv||(a.id<b.id?-1:1)).forEach((p,i)=>{ p[rk]=i+1; }); };
  rankBy('lv0','avL','lastRank'); rankBy('cv0','avC','curRank');
  // Vikas, Nov 4 2026, version 26.11. How other managers see a player is led by this season. This season's share climbs and levels off. The rest is split
  // Josh 47, last season 21, Yahoo's preseason rank 17 and draft spot 15. This season's piece is three quarters the site's own nine cat rank from this season's
  // line and a quarter Yahoo's current rank once he has 5 games. A breakout, 20 or more spots above his draft spot with 5 games and 26 minutes over two weeks,
  // fades the draft spot to nothing by 60 spots and last season by half, and that weight moves to this season.
  // Vikas, Nov 5 2026, version 26.13. The Nov 5 audit found the scale selling his established players short after a cold start. Randle read as the 115th player
  // after 8 games and 58 players carried the down tag. So this season now climbs at half speed, 85 percent of (1 minus e to the minus games over 20), about
  // 25 at game 7, 45 at 15 and 66 at 30, and a player far below his draft spot loses it only after 15 games, with his two week minutes read over 3 games or more
  all.forEach(p=>{ const k=B.nkey(p.name), b=p.b, parts=[], gp=p.rl.gp||0, W=seenNew(gp,pickOf[k]); p.breakout=null;
    const yc=(p.cur && gp>=5)?p.cur:null;
    const curR=(p.curRank && gp>=1)?Math.min(260,yc?0.75*p.curRank*p.seenMultC+0.25*yc:p.curRank*p.seenMultC):null;
    const pick=pickOf[k]; let wc=W.cur, wd=W.draft, wl=W.last;
    if(curR && pick && gp>=5){ const d=pick-curR, up=d>0, m14ok=p.g14>=3 && !p.l14null && (p.m14||0)>=26; if((up && m14ok) || (!up && gp>=15)){ const bk=clamp((Math.abs(d)-20)/40,0,1); if(bk>0){ wc+=wd*bk+wl*0.5*bk; wd*=1-bk; wl*=1-0.5*bk; p.breakout={dir:up?'up':'down',by:Math.round(Math.abs(d)),share:bk}; } } }
    if(curR && wc>0) parts.push([wc,curR]);
    if(p.lastRank) parts.push([wl,Math.min(260,p.lastRank*p.seenMult)]);
    parts.push(pick?[wd,pick]:[wd/2,165]);
    const jr=(b && b.josh)||p.jr||null; if(jr) parts.push([W.josh,jr]);
    if(p.pre) parts.push([W.yahoo,p.pre]);
    const ws=parts.reduce((a,x)=>a+x[0],0); p.seenRank=parts.reduce((a,x)=>a+x[0]*x[1],0)/ws;
    const pts=p.proj?p.proj.pts:0;
    // the curve never reaches zero, so two bench players can not read as a blowout
    let v=(100*Math.exp(-(Math.max(1,p.seenRank)-1)/45)+3)*(LEGEND.has(k)?1.15:1)*(pts>=25?1.10:pts>=20?1.05:1);
    if(p.v14!=null && p.g14>=3) v*=1+clamp((p.v14-p.val)/40,-0.08,0.08);
    // a return date costs value by the share of the rest of the season it takes away, from nothing for a date before opening night to three quarters for a player who is done for the year
    const miss=(p.ret && ctx.tdays && ctx.tdays.length)?ctx.tdays.filter(d=>d<p.ret).length/ctx.tdays.length:0;
    if(miss>0) v*=1-0.75*miss; else if(soonBack(p)) v*=0.96; else if(isOut(p)) v*=0.75; else if(p.status && !/^P$/i.test(p.status)) v*=0.96;
    // Vikas, Nov 4 2026. Injury prone, from games played over the last two seasons (last 60 percent, the one before 40) blended with this season.
    // Under about 65 of 82 games is prone, and managers mark him down for it, up to 10 percent at 50 of 82 or fewer (the divisor was 0.29 until v26.13, which reached the full cut at 41 games)
    const pr=p.prone; if(pr && pr.on) v*=1-0.10*clamp((PRONE0-pr.share)/(15/82),0,1);
    p.mv=v; });
}
// the games share over two seasons and this one, and whether that makes a player injury prone. Kept on the player as p.prone
const PRONE0=65/82;
function proneOf(p,tg){ const pr=priorOf(p.name), k=B.nkey(p.name), P2=D.prior2&&D.prior2.p, p2=P2?(P2[k]||P2[PALIAS[k]]||null):null;
  const g1=pr&&pr[0]!=null?+pr[0]:null, g2=p2&&p2[0]!=null?+p2[0]:null;
  let share=null; if(g1!=null && g2!=null) share=(0.6*g1+0.4*g2)/82; else if(g1!=null) share=g1/82; else if(g2!=null) share=g2/82;
  if(share==null) return null;
  const gp=p.rl&&p.rl.gp||0, tgN=Math.max(gp,tg||gp); if(tgN>0){ const w=tgN/(tgN+25); share=share*(1-w)+(gp/tgN)*w; }
  return {g1,g2,share:clamp(share,0,1),on:share<PRONE0}; }
// a late pick, after 80 or not drafted, is one manager's reach, so half its draft weight moves to Josh and Yahoo, fully so from pick 100
function seenNew(gp,pick){ const cur=0.85*(1-Math.exp(-(gp||0)/20)), r=1-cur, L=pick?clamp((pick-LATE0)/(LATE1-LATE0),0,1):1, mv=0.15*r*0.5*L;
  return {cur,josh:0.47*r+0.6*mv,yahoo:0.17*r+0.4*mv,last:0.21*r,draft:0.15*r-mv}; }
/* does an offer look fair to them. A is what they get, B is what they give, both on the value above. Small deals are judged by the gap, not the ratio,
   so the gap is measured against at least 40 points of value, about one good starter. Two bench players can then never read as a blowout.
   An offer has to look even or better to them. If they give the best player in the deal they expect to be paid for it.
   It never hands them more than 15 percent extra value, 10 if you give the best player and 5 if he is clearly the best, so you do not sell low.
   When you give the clearly best player the offer may lean up to 8 percent your way, because the side that gets the star usually feels it won.
   An offer that falls just short of looking fair is kept apart as an opening ask. It is never listed by itself */
const FAIRLOW=0.98, ASKROOM=0.12, STRETCHROOM=0.27, BENCHV=20;
function fairOf(give,get){ const A=dw(give.map(p=>p.mv)), Bv=dw(get.map(p=>p.mv)), look=1+(A-Bv)/Math.max(Bv,40);
  const bg=Math.max.apply(null,give.map(p=>p.mv)), br=Math.max.apply(null,get.map(p=>p.mv)), best=br>bg*1.25?2:br>bg*1.02?1:0, mine=bg>br*1.25?2:bg>br*1.02?1:0;
  const need=best===2?1.10:best===1?1.02:mine===2?0.92:FAIRLOW, cap=mine===2?1.05:mine===1?1.10:1.15, ok=look>=need && look<=cap;
  const ask=!ok && look<need && look>=need-ASKROOM;
  // a stretch. Light to them by more than an opening ask, up to about 25 percent. Only for the team by team list, where it sits at the bottom and leans on your pitch
  return {A,B:Bv,look,best,mine,need,cap,ok,ask,str:!ok && !ask && look<need && look>=need-STRETCHROOM}; }

/* face value. How a player looks to a normal manager, who goes by the box score and the name, not by minutes or nine cat math.
   It is a box score rating that leads with points the way managers do. Points count 1, rebounds 0.8, assists 1, threes half, steals 1.5 and blocks 1.
   It starts from last season, or the season before for a player who missed last season, or the projection for a rookie.
   This season moves it fast only when the start backs up the record. A hot start from a player who was solid last season is believed,
   and so is a cold start from a player who was weak. A hot start from a weak player, or a cold start from a solid one, reads as one good
   or bad night and moves it slowly. Missed games, age, injuries and a big name move it a little */
const fpOf=l=>l?l.pts+0.8*l.reb+l.ast+0.5*l.tpm+1.5*l.stl+l.blk:0;
const FACE_FAST=4, FACE_SLOW=15, FACE_SOLID=120;
/* Vikas, Nov 6 2026, version 26.16. Yahoo's rostered percent is status. A player rostered in nearly every Yahoo league is a real player to every manager, and a waiver
   pickup rostered in one league in five is nobody to them, whatever his line says. So the percent from the scan moves face value and the room score both.
   100 percent carries 5 percent more, 75 percent is even, 50 percent carries 5 less and 20 percent carries 11 less. No number from the scan means no change */
const ROST_W=0.20, rostOf=p=>(p.pct==null || !isFinite(+p.pct))?1:0.85+ROST_W*clamp(+p.pct,0,100)/100;
function faceValues(ctx){ const all=Object.values(ctx.U), P2=D.prior2&&D.prior2.p;
  all.forEach(p=>{ const pr=priorOf(p.name), k=B.nkey(p.name), p2=P2?(P2[k]||P2[PALIAS[k]]||null):null; let L=null, src='', g=null, m=1;
    if(pr && pr[0]>=20){ L=lineOfPrior(pr); src='last'; g=pr[0]; }
    else if(p2 && p2[0]>=20){ L=lineOfPrior(p2); src='two'; g=p2[0]; m*=0.9; }
    else if(p.prior){ L=p.prior; src='proj'; m*=0.9; }
    else if(p.proj){ L=p.proj; src='proj'; m*=0.85; }
    p.fvBase=L; p.fvSrc=src; p.fvG=g; p.fvL=L?fpOf(L)*m*(g!=null?0.85+0.15*Math.min(1,g/65):1):0; });
  // the line between a solid player and a weak one is the 120th best record in the league
  const ls=all.map(p=>p.fvL).filter(x=>x>0).sort((a,b)=>b-a), solid=ls[Math.min(ls.length-1,FACE_SOLID-1)]||25; ctx.fvSolid=solid;
  all.forEach(p=>{ const k=B.nkey(p.name), cur=p.rl&&p.rl.cur, gp=p.rl?p.rl.gp:0; let v=p.fvL; p.fvC=cur?fpOf(cur):null; p.fvTrend='';
    if(cur && gp>=1 && p.fvL>0){ const hot=p.fvC>p.fvL*1.1, cold=p.fvC<p.fvL*0.9, weak=p.fvL<solid, real=(hot && !weak) || (cold && weak) || (!hot && !cold);
      const wc=Math.min(0.75,gp/(gp+(real?FACE_FAST:FACE_SLOW))); v=p.fvL*(1-wc)+p.fvC*wc;
      p.fvTrend=hot?(real?'hot, backed by his record':'hot, but his record says one good stretch'):cold?(real?'cold, in line with his record':'cold, but his record says it will pass'):'in line with his record'; }
    else if(cur && gp>=1){ v=p.fvC*Math.min(0.75,gp/(gp+FACE_FAST)); }
    if(p.age>=36) v*=0.9; else if(p.age>=33) v*=0.95;
    if((pickOf[k] && pickOf[k]<=40) || LEGEND.has(k)) v*=1.06;
    v*=rostOf(p);
    const miss=(p.ret && ctx.tdays && ctx.tdays.length)?ctx.tdays.filter(d=>d<p.ret).length/ctx.tdays.length:0;
    if(miss>0) v*=1-0.6*miss; else if(soonBack(p)) v*=0.97; else if(isOut(p)) v*=0.8; else if(isIL(p)) v*=0.9; else if(p.status && !/^P$/i.test(p.status)) v*=0.97;
    p.fv=Math.max(1,v); });
  const fs=all.map(p=>p.fv).sort((a,b)=>b-a); ctx.fvStar=fs[Math.min(fs.length-1,29)]||42; }
/* does an offer look fair to them on face value. A is what they get, B is what they give, best player weighted most, the same way as the value scale.
   It has to look even to them, a little better when they give the best player. A deal under 80 percent of even is an insult and is never shown anywhere.
   It never hands them more than 10 percent extra, so you do not sell low (20 until version 26.14, which the Nov 5 veto showed was too loose) */
const FACE_INSULT=0.80, FACE_ASK=0.06, FACE_CAP=1.10;
function faceOf(give,get){ const A=sideOf(give,'fv'), Bv=sideOf(get,'fv'), look=A/Math.max(1,Bv);
  const bg=Math.max.apply(null,give.map(p=>p.fv)), br=Math.max.apply(null,get.map(p=>p.fv)), best=br>bg*1.25?2:br>bg*1.05?1:0, mine=bg>br*1.25?2:bg>br*1.05?1:0;
  const need=best===2?1.05:best===1?1.0:mine>=1?0.93:0.96, cap=FACE_CAP, ok=look>=need && look<=cap;
  return {A,B:Bv,look,best,mine,need,cap,ok,insult:look<FACE_INSULT,ask:!ok && look<need && look>=need-FACE_ASK}; }

/* Vikas, Nov 5 2026, version 26.14. The room. The league vetoed Mitchell and Randle for Murray and Robinson as unfair to Vikas, a deal the site had listed as fair
   for his build. So every deal is now also judged the way the room judges it, and a deal is only called fair when it is fair both ways on that view.
   Since 26.23 the room score counts all nine cats, see rpOf below. Before that it was points, rebounds and assists a game with steals at three quarters and threes at a quarter
   (26.15) and nothing for turnovers, percentages or blocks. It starts from last season the same way face value does, and this season moves it faster than the value scale,
   about 58 percent at game 7 (26.15), because the room looks at the current line. On top of that the name. A player in the top 10 of the league on that
   line, last season or this season, carries 15 percent more than his line, top 25 carries 10 more and top 50 carries 5 more, because the room asks why would you trade
   the second best player on the net. A high draft pick or a legend carries 6 more, age and missed games cut it as they cut face value, and each teammate on his NBA team
   due back from injury cuts a role player 8 percent, up to 16, since the room sees the role shrinking. A top 50 name is not cut for that.
   Fair to the room is 94 to 106 percent both ways. 100 to 106 their way is an easy sell. Over 106 their way is an overpay, never called fair, shown with a veto warning.
   From 112 the room calls it unfair to Vikas and vetoes it, so such a deal is never listed. Under 94 it looks light to them. Giving the biggest name in the deal for players nowhere near
   him, none within 85 percent of his room score, is star for parts, the room says you should get more, and that deal is never listed either, whichever side gives the star.
   Star means a top 50 name on the room line. Two role players far apart are only light */
/* Vikas, Nov 12 2026, version 26.23. The room line now counts all nine cats. He saw Randle, Tatum and Dunn for Wembanyama and Durant read 102, fair,
   because the old line was points, rebounds and assists with a little for steals and threes, and nothing for blocks, turnovers or the percentages.
   Wembanyama blocks 4.6 a game and none of it counted. The six big cats lead, points 1, rebounds 1.2, assists 1.5, threes 1, steals 4 and blocks 4 a game.
   The three smaller cats count a little less, a turnover costs 1, and each percentage counts as makes above or below a league average shooter on his own
   attempts, 1.5 a make, with field goals at 47 percent and free throws at 78. Everything else about the room is unchanged, the name, the draft pick, age,
   rostered percent, missed games, teammates due back, the fair band and the veto line */
const ROOM_FG=0.47, ROOM_FT=0.78;
const rpOf=l=>l?Math.max(0,l.pts+1.2*l.reb+1.5*l.ast+(l.tpm||0)+4*(l.stl||0)+4*(l.blk||0)-(l.to||0)+1.5*((l.fgm||0)-ROOM_FG*(l.fga||0))+1.5*((l.ftm||0)-ROOM_FT*(l.fta||0))):0;
const ROOM_LO=0.94, ROOM_HI=1.06, ROOM_VETO=1.12, ROOM_STAR=0.85, ROOM_BACK=0.08, ROOM_LIST_LO=0.86, ROOM_GIVE_MAX=1.40;
/* Vikas, Nov 12 2026, version 26.24. Throw ins. He sent Randle, Hayes and Mitchell for Booker, Anunoby and Reid and the room read 111, an overpay, where the same
   deal without Hayes read 99. His point, a waiver level extra is a sweetener. The room sees a waiver pick as a waiver pick until he proves himself, so adding him
   moves the number by a point, two at most, and taking him off must not flip a deal. So the best player on each side always counts in full, and every other
   player counts by how proven he is. One of your own trade only or floating players counts in full and one in your droppable tier counts as a throw in. Anyone
   else goes by his place on the room line, in full inside the top 90, fading to a throw in by 130, so no player sits on a cliff. What a side loses that way comes
   back only as a small allowance, at most 1.5 percent of the proven pieces for one such player and 2 percent for two or more. The room score and the box score
   check both work this way. A waiver level player traded alone is the best player on his side and is weighed in full */
/* Vikas, Nov 13 2026, version 26.25. His place on the room line is now his real place, rvAt, the rank of his whole room score with the name, the draft pick, age
   and rostered percent counted and before any injury cut. It used to be rvRank, the better of his two season ranks on the bare line, so Duncan Robinson, a waiver
   pickup with 11 hot games, stood 76th and counted in full where his real place is past 100. And one rule for both rosters. Your own floating players go by
   their real place too, the way the room sees them, so Larsson at 154 is a throw in like any other waiver level player and no longer counts in full beside
   one of theirs who does not. Your trade only players still count in full and your droppable tier is still always a throw in */
const THROW_IN=90, THROW_OUT=130, THROW_ONE=0.015, THROW_ALL=0.02, DW=[1,0.75,0.5];
const provenOf=p=>{ if(!p) return 0; if(p.own===ME){ const t=tierKey(p); if(t==='trade') return 1; if(t==='drop') return 0; } return clamp((THROW_OUT-(p.rvAt||p.rvRank||999))/(THROW_OUT-THROW_IN),0,1); };
// the players on one side that count as throw ins, never the best player on that side
const throwsIn=(ps,key)=>{ key=key||'rv'; const s=ps.slice().sort((a,b)=>b[key]-a[key]); return s.slice(1).filter(p=>provenOf(p)<0.5); };
const sideOf=(ps,key)=>{ const s=ps.slice().sort((a,b)=>b[key]-a[key]); let real=0, lost=0, n=0;
  s.forEach((p,i)=>{ const w=(DW[i]||0.4)*p[key], f=i===0?1:provenOf(p); real+=w*f; lost+=w*(1-f); if(f<1) n++; });
  return real+Math.min(lost,(n>1?THROW_ALL:THROW_ONE)*real); };
function roomValues(ctx){ const all=Object.values(ctx.U);
  all.forEach(p=>{ const L=p.fvBase, g=p.fvG, m=p.fvSrc==='last'?1:p.fvSrc==='two'?0.9:p.fvSrc==='proj'?0.85:0; p.rvL=L?rpOf(L)*m*(g!=null?0.85+0.15*Math.min(1,g/65):1):0;
    const cur=p.rl&&p.rl.cur, gp=p.rl?p.rl.gp:0; p.rvC=(cur && gp>=1)?rpOf(cur):null; });
  const ls=all.map(p=>p.rvL).filter(x=>x>0).sort((a,b)=>b-a); ctx.rvSolid=ls[Math.min(ls.length-1,FACE_SOLID-1)]||20;
  // name status. His rank on that line last season among every player the site knows, and this season among players with 5 games. The better of the two counts
  const rankOf=(key,min)=>{ const s=all.filter(p=>p[key]>0 && (min==null || (p.rl && p.rl.gp>=min))).sort((a,b)=>b[key]-a[key]), r={}; s.forEach((p,i)=>{ r[p.id]=i+1; }); return r; };
  const rL=rankOf('rvL'), rC=rankOf('rvC',5), nameOf=r=>r<=10?1.15:r<=25?1.10:r<=50?1.05:1;
  all.forEach(p=>{ const k=B.nkey(p.name), gp=p.rl?p.rl.gp:0; let v=p.rvL;
    if(p.rvC!=null && p.rvL>0){ const hot=p.rvC>p.rvL*1.1, cold=p.rvC<p.rvL*0.9, weak=p.rvL<ctx.rvSolid, real=(hot && !weak) || (cold && weak) || (!hot && !cold);
      // this season counts more in the room than on the value scale, about 58 percent at game 7, whatever his record says. The room looks at the current line
      const wc=Math.min(0.8,gp/(gp+5)); v=p.rvL*(1-wc)+p.rvC*wc; }
    else if(p.rvC!=null){ v=p.rvC*Math.min(0.8,gp/(gp+5)); }
    p.rvRank=Math.min(rL[p.id]||999,rC[p.id]||999); p.rvName=nameOf(p.rvRank); v*=p.rvName;
    // draft order counts in the room. A top 10 pick carries 10 percent, a top 40 pick or a legend 6
    if(pickOf[k] && pickOf[k]<=10) v*=1.10; else if((pickOf[k] && pickOf[k]<=40) || LEGEND.has(k)) v*=1.06;
    // the room trend, this season against last on the room line, for the chips. up is 10 percent or more above, down 10 or more below
    p.rvTrend=(p.rvC!=null && p.rvL>0 && gp>=3)?(p.rvC>=p.rvL*1.1?'up':p.rvC<=p.rvL*0.9?'down':'same'):null;
    if(p.age>=36) v*=0.9; else if(p.age>=33) v*=0.95;
    // Vikas, Nov 6 2026, version 26.16. Rostered percent is status in the room
    p.rvRost=rostOf(p); v*=p.rvRost;
    // 26.25. His room score before any cut for missed games or a teammate due back. His real place on the room line is ranked on this
    p.rvH=v;
    const miss=(p.ret && ctx.tdays && ctx.tdays.length)?ctx.tdays.filter(d=>d<p.ret).length/ctx.tdays.length:0;
    if(miss>0) v*=1-0.6*miss; else if(soonBack(p)) v*=0.97; else if(isOut(p)) v*=0.8; else if(isIL(p)) v*=0.9; else if(p.status && !/^P$/i.test(p.status)) v*=0.97;
    // the teammate cut is for role players. The room does not mark a top 50 name down because a teammate is coming back
    // Vikas, Nov 6 2026, version 26.16. And only a teammate at his own spot, a guard coming back does not cut a center
    p.rvBack=p.rvRank<=50?0:teammatesBack(ctx,p,true).length; if(p.rvBack) v*=1-Math.min(0.16,ROOM_BACK*p.rvBack);
    p.rv=Math.max(1,v); });
  all.slice().sort((a,b)=>(b.rvH||0)-(a.rvH||0)).forEach((p,i)=>{ p.rvAt=i+1; }); }
/* how an offer looks to the room. A is what they get, B is what they give, best player weighted most, the same as face value. look over 1 is their way */
function roomOf(give,get){ const A=sideOf(give,'rv'), Bv=sideOf(get,'rv'), look=Math.round(100*A/Math.max(1,Bv))/100; // judged on the whole number the card shows, so 108 on the card is always a veto
  const bg=give.slice().sort((a,b)=>b.rv-a.rv)[0], br=get.slice().sort((a,b)=>b.rv-a.rv)[0];
  // star for parts needs a real name, a top 50 player on the room line. Two role players far apart are only light, not a veto
  const star=bg.rv>br.rv && bg.rvRank<=50 && br.rv<bg.rv*ROOM_STAR?{p:bg,side:'you'}:br.rv>bg.rv && br.rvRank<=50 && bg.rv<br.rv*ROOM_STAR?{p:br,side:'them'}:null;
  const veto=look>=ROOM_VETO-0.001, over=look>ROOM_HI+0.001 && !veto, light=look<ROOM_LO-0.001, ok=!star && !veto && !over && !light, easy=ok && look>=0.999;
  const words=veto?'the room will call it unfair to you, they get '+pc(look)+' percent of what they give on all nine cats with the name counted, and veto it':
    star?(star.side==='you'?'star for parts, '+star.p.name+' is the biggest name in the deal and nobody coming back is within 85 percent of him, so the room will say you should get more':
      'star for parts, '+star.p.name+' is the biggest name in the deal and nobody they get is within 85 percent of him, so the room may call it unfair to them'):
    over?'you overpay in the room\'s eyes, they get '+pc(look)+' percent on all nine cats with the name counted, so it is not called fair and the room may veto it':
    light?'light to the room, they get '+pc(look)+' percent on all nine cats with the name counted':
    'fair to the room, they get '+pc(look)+' percent on all nine cats with the name counted';
  /* Vikas, Nov 26 2026, version 26.47. Giving more is allowed. His words, if I give a lot, who cares, they are going to accept it, as long as I am gaining, no lock
     breaks, the floor holds and I am not taking on more injury risk. So a deal that reads over the fair band their way (an overpay or the old veto zone, up to
     ROOM_GIVE_MAX) is no longer stopped by the room. It is flagged instead, the room will see it as unfair to you. A star for parts is still a stop, and so is a
     deal that is light for them */
  const giveMore=(veto || over) && !star && look<=ROOM_GIVE_MAX+0.001;
  return {A,B:Bv,look,ok,easy,veto,over,light,star,giveMore,words}; }


/* Vikas, Nov 5 2026, version 26.13. Plain words when a deal costs him market value even though it passes the caps. Box score 6 percent or more their way, or the value scale
   6 points above what they need. Both are shown on the card and in checkOffer, so a deal that fits his cats still says what it costs */
const OVER_FACE=1.06, OVER_SCALE=0.06;
function overpay(give,get,fair,face){ const o=[]; fair=fair||fairOf(give,get); face=face||faceOf(give,get);
  if(face.look>=OVER_FACE) o.push('you overpay on the box score, they get '+pc(face.look)+' percent of what they give');
  if(fair.look>=fair.need+OVER_SCALE) o.push('you overpay on the value scale, '+r0(100*(fair.look-fair.need))+' points more than they need');
  return o; }
/* a news entry is only trusted field by field. Anything that is not the right kind of value is dropped, so a damaged news file can never break a card or move a number */
const isDay=x=>{ if(typeof x!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false; const d=new Date(x+'T12:00:00Z'); return !isNaN(d) && d.toISOString().slice(0,10)===x; };
function cleanNews(nw){ if(!nw || typeof nw!=='object' || Array.isArray(nw)) return null; const str=(x,m)=>typeof x==='string' && x.trim()?x.trim().slice(0,m):null;
  const o={st:nw.st==='Out'||nw.st==='Day-To-Day'?nw.st:null,part:str(nw.part,40),ret:isDay(nw.ret)?nw.ret:null,at:isDay(nw.at)?nw.at:null,dir:nw.dir==='good'||nw.dir==='bad'||nw.dir==='neutral'?nw.dir:null,note:str(nw.note,200),tagAt:isDay(nw.tagAt)?nw.tagAt:null,tagSrc:str(nw.tagSrc,30)};
  return (o.st || o.note)?o:null; }
/* Vikas, Nov 5 2026, version 26.13. A hot start while a starter on his NBA team is out is trusted less. Duncan Robinson ran 19 points a game with Jalen Duren out
   and the model took half of it for the rest of the season. While a starter on his team is out with a return date, a player whose line this season beats his
   preseason line is moved a third of the way back toward the preseason line. The next scan after the starter returns lets the real games speak again */
const HOTBACK=0.35;
function hotWhile(ctx){ if(!DP) return; const today=etParts(nowDate()).date;
  Object.values(ctx.U).forEach(p=>{ p.hotWhile=null; if(!p.proj || !p.prior || !(p.gp>=1) || !p.team || !Array.isArray(DP.t[p.team])) return;
    const s=ctx.scan.stats&&ctx.scan.stats[p.id]; if(!s) return; const cur={mp:s[2]||0}; TK.forEach((k,i)=>cur[k]=s[3+i]||0); if(!(valOf(cur)>valOf(p.prior)+1)) return;
    const back=[]; DP.t[p.team].forEach(list=>{ const id=Array.isArray(list)?list[0]:null, sp=id&&ctx.U[id]; if(sp && sp!==p && sp.ret && sp.ret>today && back.indexOf(sp)<0) back.push(sp); });
    if(!back.length) return;
    p.proj=mixLine(p.proj,p.prior,HOTBACK); p.val=valOf(p.proj); p.capS=null; p.hotWhile=back.map(q=>q.name+' back about '+nice(q.ret)); }); }
/* build the league from a scan */
function build(scan,opt){
  // lag is the days before a roster change can count. Trades take about two days to clear Yahoo's review, so the trade league starts its season totals that much later
  const ctx={scan,U:{},ros:{},avail:[],teams:{},lag:(opt&&opt.lag)||0};
  const P=(D.players&&D.players.p)||{};
  const today0=etParts(nowDate()).date, NW=(D.news&&D.news.p)||{}, AG=(D.ages&&D.ages.p)||{};
  const mk=id=>{ if(ctx.U[id]) return ctx.U[id]; const a=P[id]||['Player '+id,'','',null]; const p={id,name:a[0],team:a[1],pos:String(a[2]||'').split(',').filter(Boolean),pre:a[3],own:null,slot:'',status:'',fa:''};
    // news and age are optional extras. A player ESPN lists as out with a return date still ahead is counted as out until that date
    p.news=cleanNews(NW[id]); p.ret=(p.news && p.news.st==='Out' && p.news.ret && p.news.ret>today0)?p.news.ret:null;
    // Vikas, Nov 18 2026, version 26.27. A return date that has come or passed in the last week, with the news still saying out, means he is due any day. He keeps his full
    // share over the season and is never dropped to the 60 percent hedge, so the counted 15 and every trade gain stay put until the next scan brings a new date
    p.retLapsed=!!(p.news && p.news.st==='Out' && p.news.ret && p.news.ret<=today0 && (Date.parse(today0+'T12:00:00Z')-Date.parse(p.news.ret+'T12:00:00Z'))/864e5<=LAPSE_DAYS);
    // a day to day player with a return date still ahead. He is not counted out, but the date sets his injury class and how long a backup fills in
    p.dtdRet=(p.news && p.news.st==='Day-To-Day' && p.news.ret && p.news.ret>today0)?p.news.ret:null;
    // version 26.46. The day the news has a hurt player back in games, used by the week forecast for a player Yahoo still tags out. Today or later is taken as it
    // stands. A date that passed in the last week with the news still listing him means he is due any day, so he counts from tomorrow
    { const n=p.news; p.backDay=null; if(n && (n.st==='Out' || n.st==='Day-To-Day') && n.ret){ if(n.ret>=today0) p.backDay=n.ret; else if((Date.parse(today0+'T12:00:00Z')-Date.parse(n.ret+'T12:00:00Z'))/864e5<=LAPSE_DAYS) p.backDay=addDays(today0,1); } }
    // 26.54. The day the news has a tagged player back, for a tag that is not out. Only a date that is today or still ahead counts. A date that has passed with the
    // tag still on says nothing, so he keeps the usual share for his tag
    { const n=p.news; p.tagBack=(n && (n.st==='Out' || n.st==='Day-To-Day') && n.ret && n.ret>=today0)?n.ret:null; }
    // a hand written note from before opening night is preseason context. It keeps its words on the card but no longer moves a score
    { const L0=D.league && Array.isArray(D.league.weeks) && D.league.weeks[0] && D.league.weeks[0].start; if(p.news && p.news.tagAt && L0 && p.news.tagAt<L0 && today0>=L0) p.news.pre=true; }
    p.jl=jlOf(p.name); p.jr=p.jl?p.jl.rank:null;
    const ag=AG[B.nkey(p.name)]; p.age=(Array.isArray(ag) && Number.isInteger(ag[0]) && ag[0]>=15 && ag[0]<=60)?ag[0]:null;
    ctx.U[id]=p; return p; };
  // wins, losses and ties are read as numbers, so a record saved as text can never turn the win counts into nonsense
  (scan.teams||[]).forEach(t=>{ if(t && t.id!=null) ctx.teams[t.id]=Object.assign({},t,{w:+t.w||0,l:+t.l||0,t:+t.t||0}); });
  Object.keys(scan.rosters||{}).forEach(tid=>{ ctx.ros[tid]=scan.rosters[tid].map(e=>{ const p=mk(e[0]); p.own=tid; p.slot=e[1]||'BN'; p.status=e[2]||''; return p; }); if(!ctx.teams[tid]) ctx.teams[tid]={id:tid,name:(D.league&&D.league.teams[tid]&&D.league.teams[tid].name)||('Team '+tid),w:0,l:0,t:0}; });
  Object.keys((D.league&&D.league.teams)||{}).forEach(t=>{ if(!ctx.ros[t]){ ctx.ros[t]=[]; if(!ctx.teams[t]) ctx.teams[t]={id:t,name:D.league.teams[t].name,w:0,l:0,t:0}; } });
  Object.keys(scan.avail||{}).forEach(id=>{ const p=mk(id); if(p.own) return; p.fa=scan.avail[id][0]||'F'; p.status=scan.avail[id][1]||''; ctx.avail.push(p); });
  Object.keys(scan.q||{}).forEach(id=>{ const p=ctx.U[id]; if(p){ p.cur=scan.q[id][0]; p.pct=scan.q[id][1]; } });
  // moves you marked since the last scan. A replay of an older scan (NCW_NOW set) ignores them, so the Monday call is built from what was known then
  // Vikas, Nov 5 2026, version 26.13. A marked trade counts for this week only from the day Yahoo processes it, two days after the mark unless the mark says otherwise.
  // Until then the players you give still play for you this week and the players you get still play for them. The season view moves them at once
  ctx.lagOut={}; const marks=(!INW && window.NCW_NOW)?[]:ST.marks;
  for(const m of marks){
    if(m.type==='add'){ const a=mk(m.add); if(a.own && a.own!==ME) continue; if(!a.own){ ctx.avail=ctx.avail.filter(x=>x!==a); a.own=ME; a.slot='BN'; a.fa=''; ctx.ros[ME].push(a); }
      if(m.il){ const q=ctx.U[m.il]; if(q && q.own===ME) q.slot='IL'; }
      if(m.drop){ const d=ctx.U[m.drop]; if(d && d.own===ME){ ctx.ros[ME]=ctx.ros[ME].filter(x=>x!==d); d.own=null; d.slot=''; d.fa='W'; ctx.avail.push(d); } } }
    if(m.type==='trade'){ const o=m.withTeam; if(!ctx.ros[o]) continue; const from=isDay(m.from)?m.from:null;
      m.give.forEach(id=>{ const p=ctx.U[id]; if(p&&p.own===ME){ ctx.ros[ME]=ctx.ros[ME].filter(x=>x!==p); p.own=o; p.slot='BN'; ctx.ros[o].push(p); if(from){ p._from=from; (ctx.lagOut[ME]=ctx.lagOut[ME]||[]).push(p); } } });
      m.get.forEach(id=>{ const p=ctx.U[id]; if(p&&p.own===o){ ctx.ros[o]=ctx.ros[o].filter(x=>x!==p); p.own=ME; p.slot='BN'; ctx.ros[ME].push(p); if(from){ p._from=from; (ctx.lagOut[o]=ctx.lagOut[o]||[]).push(p); } } });
      if(m.cut){ const c=ctx.U[m.cut]; if(c && c.own===o){ ctx.ros[o]=ctx.ros[o].filter(x=>x!==c); c.own=null; c.slot=''; c.fa='W'; ctx.avail.push(c); } }
      // Vikas, Nov 6 2026, version 26.16. A one for two marked as made drops your own player too
      if(m.myCut){ const c=ctx.U[m.myCut]; if(c && c.own===ME){ ctx.ros[ME]=ctx.ros[ME].filter(x=>x!==c); c.own=null; c.slot=''; c.fa='W'; ctx.avail.push(c); } } }
  }
  let gsum=0, gn=0; glSet();
  Object.values(ctx.U).forEach(p=>{ p.b=boardOf(p.name); project(p,scan); if(p.own){ gsum+=p.gp; gn++; } });
  ctx.avgGP=gn?gsum/gn:0;
  let ws=0, wn=0; Object.keys(ctx.ros).forEach(t=>ctx.ros[t].forEach(p=>{ if(p.proj){ ws+=p.w; wn++; } }));
  ctx.wbar=wn?ws/wn:0; ctx.u=0.06+0.07*(1-ctx.wbar); ctx.up=0.006+0.008*(1-ctx.wbar);

  // waiver level in this league, the average of the free agents ranked 3rd to 10th right now
  // the waiver level is made of players you can really add, so your own drops from the last 7 days are left out
  ctx.now=etParts(nowDate()); const gone0=myRecentDrops(ctx);
  const fas=ctx.avail.filter(p=>p.proj&&!isOut(p)&&!gone0.has(p.id)).sort((a,b)=>b.val-a.val).slice(2,10); const rl=zeroT(); if(fas.length>=4) fas.forEach(p=>addT(rl,p.proj,1/fas.length)); else addT(rl,REPL_LINE,1);
  ctx.repl=rl; ctx.fillR={rho:0.8,line:rl}; ctx.fillW={rho:0.5,line:rl};
  // Vikas, Nov 4 2026. This season's share of games joins his games share for the rest of the season, slowly, like 25 games of the old figure. A player out with
  // a return date already counts zero until then, so his missed games here count half, so one injury is not counted twice
  { const sday=(()=>{ const t=Date.parse(ctx.scan.at); return isFinite(t)?etParts(new Date(t)).date:''; })(), most={}, tg={};
    Object.values(ctx.U).forEach(p=>{ const s=ctx.scan.stats&&ctx.scan.stats[p.id], g=s?(s[1]||0):0; if(g>(most[p.team]||0)) most[p.team]=g; });
    Object.keys(most).forEach(t=>{ const sc=D.sched&&D.sched.games&&Array.isArray(D.sched.games[t])?D.sched.games[t]:null, n=sc&&sday?sc.filter(d=>d<sday).length:0; tg[t]=n>0?n:most[t]; });
    /* Vikas, Dec 18 2026, version 26.54. One closed absence is counted once. The share used to be games played over every team game of the season, so a player who
       signed late or sat out one long injury read as a part time player for good (Porter 46 percent, Harris 53), fell out of the counted 15, and every deal that
       sent him cost nothing. data/avail.json now gives games played and missed from the box scores. Games before his first game count as one closed run, 10 at
       most, and every closed run of 3 or more missed games counts half, the same half an absence already gets while he is still out, so the number no longer
       drops on the day he comes back. Scattered missed games count in full. The file is used only when it is within 3 days of the scan */
    const AVL=(D.avail && D.avail.p && isDay(D.avail.day) && sday && Math.abs((Date.parse(D.avail.day+'T12:00:00Z')-Date.parse(sday+'T12:00:00Z'))/864e5)<=3)?D.avail.p:null;
    Object.values(ctx.U).forEach(p=>{ const s=ctx.scan.stats&&ctx.scan.stats[p.id], gp=s?(s[1]||0):0; if(!(gp>=1) || !isFinite(p.av)) return;
      { const a=AVL && AVL[p.id]; if(Array.isArray(a) && a[0]>=1){ const g=a[0], pre=a[1]||0, lg=a[2]||0, sh=a[3]||0, tr=a[4]||0, n=g+pre+lg+sh+tr, share=clamp((g+0.5*(pre+lg)+((p.ret||isOut(p))?0.5*tr:0))/n,0.3,1), K1=(pre+lg+sh+tr)===0?15:25; p.av0=p.av; p.av=clamp((p.av*K1+share*n)/(K1+n),0.45,0.96); p.avSrc='avail'; return; } }
      const tgN=Math.max(gp,tg[p.team]||gp), miss=tgN-gp, share=clamp((p.ret||isOut(p))?(gp+0.5*miss)/tgN:gp/tgN,0.3,1);
      // Vikas, Nov 4 2026. A player who has played every one of his team's games has shown he is healthy, so his record counts faster, like 15 games of the old guess instead of 25
      const K0=miss===0?15:25; p.av0=p.av; p.av=clamp((p.av*K0+share*tgN)/(K0+tgN),0.45,0.96); }); }
  timeline(ctx);
  hotWhile(ctx);
  seenValues(ctx); faceValues(ctx); roomValues(ctx); Object.values(ctx.U).forEach(p=>{ p.jv=vj(p,ctx); });
  Object.values(ctx.U).forEach(p=>{ p.avRet=0; if(p.ret && ctx.tdays.length){ const nd=ctx.tdays.length, na=ctx.tdays.filter(d=>d>=p.ret).length; if(na>0 && na<nd) p.avRet=clamp(p.av*nd/na,p.av,0.9); } });
  depthFill(ctx);
  typical(ctx);
  return ctx;
}
function timeline(ctx){
  const L=D.league, now=etParts(nowDate()), weeks=L.weeks;
  let wk=weeks.find(w=>w.end>=now.date)||weeks[weeks.length-1];
  const sc=ctx.scan, m=sc.matchup; let from, act=null;
  const has=m && m.week===wk.n && m.rows && m.rows.length===2 && m.rows.some(r=>r.pts!=null);
  ctx.dayW=null;
  if(has){ const se=etParts(new Date(sc.at)), t=se.hour+se.min/60; from=se.date;
    // a scan taken while that night's games are being played already holds part of them, so that day counts only for the part still to come.
    // Late games run past midnight Eastern, so the day is never written off while they may still be on
    if(t>=19){ ctx.dayW={}; ctx.dayW[se.date]=clamp(0.95-0.2*(t-19),0.15,0.95); }
    else if(t<2){ const y=addDays(se.date,-1); if(y>=wk.start){ from=y; ctx.dayW={}; ctx.dayW[y]=0.1; } }
    act={}; m.rows.forEach(r=>{ const tt=zeroT(); TK.forEach(k=>tt[k]=r[k]||0); act[r.tid]=tt; });
    // Vikas, Nov 11 2026, version 26.18. The live scores of the other matchups, when the scan carries them for this week
    { const lv=sc.live; if(lv && lv.week===wk.n && lv.rows && typeof lv.rows==='object') Object.keys(lv.rows).forEach(t=>{ if(act[t] || !ctx.ros[t]) return; const tt=zeroT(), r=lv.rows[t]||{}; TK.forEach(k=>tt[k]=+r[k]||0); act[t]=tt; }); } }
  else from=now.date;
  if(from<wk.start) from=wk.start;
  // the week has started but the scan holds no score for it, so the days already played are unknown and only the days left can be counted
  ctx.partial=!has && from>wk.start && from<=wk.end;
  let addDay=now.hour>=19?addDays(now.date,1):now.date; if(addDay<from) addDay=from;
  ctx.now=now; ctx.wk=wk; ctx.from=from; ctx.act=act; ctx.addDay=addDay;
  ctx.days=from<=wk.end?dayList(from,wk.end):[];
  const oppOf=w=>{ const g=w.games.find(x=>x.includes(ME)); return g?(g[0]===ME?g[1]:g[0]):null; };
  ctx.opp=oppOf(wk);
  // playoff weeks are not in the saved schedule, so read the opponent from the scan's matchup
  if(!ctx.opp && m && m.week===wk.n && m.rows){ const r=m.rows.find(x=>String(x.tid)!==ME && ctx.ros[x.tid]); if(r) ctx.opp=String(r.tid); }
  // the week a new pickup can still help
  if(addDay<=wk.end){ ctx.pwk=wk; ctx.pdays=ctx.days; ctx.pact=act; ctx.popp=ctx.opp; }
  else { const nx=weeks.find(w=>w.n===wk.n+1); if(nx){ ctx.pwk=nx; ctx.pdays=dayList(nx.start,nx.end); ctx.pact=null; ctx.popp=oppOf(nx); if(addDay<nx.start) ctx.addDay=nx.start; } else { ctx.pwk=wk; ctx.pdays=[]; ctx.pact=act; ctx.popp=ctx.opp; } }
  // with no adds left this week a pickup can only help from next week on, so the list is scored for next week
  ctx.addsNow=addsLeft(ctx,wk); ctx.noAdds=false;
  // The same holds late on the last day of the week, when the list has already moved on by the clock. Yahoo still counts an add made that night against this week
  if(ctx.addsNow<=0 && now.date>=wk.start && now.date<=wk.end){ const nx=weeks.find(w=>w.n===wk.n+1); if(nx && (ctx.pwk===wk || ctx.pwk===nx)){ ctx.noAdds=true; ctx.pwk=nx; ctx.pdays=dayList(nx.start,nx.end); ctx.pact=null; ctx.popp=oppOf(nx); ctx.addDay=nx.start; } }
  // every day from now to the last day of the fantasy playoffs, used for the rest of season numbers. Nothing after the final counts
  const last=weeks[weeks.length-1].end;
  const t0=ctx.lag?addDays(from,ctx.lag):from; ctx.tdays=t0<=last?dayList(t0,last):[]; ctx.tweeks=Math.max(1,ctx.tdays.length/7);
  // who each team still has to play in the regular season
  ctx.rem={}; Object.keys(ctx.ros).forEach(t=>ctx.rem[t]={});
  weeks.filter(w=>w.n>=wk.n && w.n<=(L.lastRegularWeek||18)).forEach(w=>w.games.forEach(gm=>{ const a=gm[0], b=gm[1]; if(ctx.rem[a]&&ctx.rem[b]){ ctx.rem[a][b]=(ctx.rem[a][b]||0)+1; ctx.rem[b][a]=(ctx.rem[b][a]||0)+1; } }));
}
function typical(ctx){
  ctx.typ={}; ctx.ug={}; capRoster(ctx);
  Object.keys(ctx.ros).forEach(tid=>{ const r=totalsOver(ctx.kept[tid],ctx.tdays,pROS,ctx.fillR); ctx.typ[tid]=scaleT(r.T,1/ctx.tweeks); r.ug.forEach((v,id)=>{ ctx.ug[id]=v/ctx.tweeks; }); });
  // Vikas, Nov 18 2026, version 26.27. The streamer plays 2.9 games a week at the share a waiver level fill in gets through the daily lineup, about 2.3 games, so the
  // credit matches what a real waiver player in that spot adds through the lineup. At 2.9 full games it ran about 1.5 points of average week high
  ctx.stream=scaleT(ctx.repl,2.9*ctx.fillR.rho);
  ctx.base={}; Object.keys(ctx.ros).forEach(t=>ctx.base[t]=strength(ctx,t,ctx.typ));
  // my own picture against every team, and every team's place in each cat. The plan, the floors and the talking points all read from these
  ctx.myW=oppWeights(ctx,ME); ctx.view0=myView(ctx,ctx.typ[ME]); ctx.vs0=ctx.view0.prs;
  ctx.rank={}; Object.keys(ctx.typ).forEach(t=>{ ctx.rank[t]=CATS.map((_,c)=>rankIn(ctx,t,ctx.typ[t],c)); });
  seasonPrep(ctx);
  // 26.59. His own starting point is the best 15 too, so every gain is measured from the team he would really play
  for(let i=0;i<3;i++){ const T=bestSit(ctx,[],[]); if(!T.sit || !T.sit.length || (ctx.ex[ME].length===T.sit.length && T.sit.every(p=>ctx.ex[ME].indexOf(p)>=0))) break;
    const all=ctx.kept[ME].concat(ctx.ex[ME]); ctx.kept[ME]=all.filter(p=>T.sit.indexOf(p)<0); ctx.ex[ME]=T.sit.slice(); const r=totalsOver(ctx.kept[ME],ctx.tdays,pROS,ctx.fillR); ctx.typ[ME]=scaleT(r.T,1/ctx.tweeks); all.forEach(p=>{ ctx.ug[p.id]=0; }); r.ug.forEach((v,id)=>{ ctx.ug[id]=v/ctx.tweeks; });
    Object.keys(ctx.ros).forEach(t=>ctx.base[t]=strength(ctx,t,ctx.typ)); ctx.view0=myView(ctx,ctx.typ[ME]); ctx.vs0=ctx.view0.prs; Object.keys(ctx.typ).forEach(t=>{ ctx.rank[t]=CATS.map((_,c)=>rankIn(ctx,t,ctx.typ[t],c)); }); ctx._fg=null; seasonPrep(ctx); }
}
function oppWeights(ctx,tid){ const w={}; let s=0; Object.keys(ctx.ros).forEach(o=>{ if(o===tid) return; w[o]=0.5+((ctx.rem[tid]||{})[o]||0); s+=w[o]; }); Object.keys(w).forEach(o=>w[o]/=s); return w; }
function strength(ctx,tid,typ,wt){
  const w=oppWeights(ctx,tid); let week=0, weekN=0; const per=new Array(9).fill(0), vs={};
  Object.keys(w).forEach(o=>{ const pr=catProbs(typ[tid],typ[o],ctx.u,ctx.up,SEACAL); const pn=pWin5(pr); vs[o]=pn; weekN+=w[o]*pn; week+=w[o]*(wt?pWin5(wPr(pr,wt)):pn); for(let c=0;c<9;c++) per[c]+=w[o]*pr[c]; });
  return {week,weekN,per,vs};
}
/* a cat is gained when it goes from under to over 50 percent by at least 5 points, and lost when it goes the other way by at least 2 */
function flipNet(before,after,w){ let n=0; const up=[], dn=[]; for(let c=0;c<9;c++){ const b=before[c]>0.5, a=after[c]>0.5; if(!b && a && after[c]-before[c]>=0.05){ n+=w[c]; up.push(c); } else if(b && !a && before[c]-after[c]>=0.02){ n-=w[c]; dn.push(c); } } return {n,up,dn}; }
/* position balance. A spot with 3 or fewer eligible players is thin, 6 or more is crowded. Each player counts once, at the spot where he matters.
   A player who can play a thin spot fills it. A player is only crowding when every spot he can play is crowded, because otherwise he can be slotted somewhere with room.
   Going out works the same way in reverse. A move that helps balance lifts its score 5 to 8 percent, one that hurts it cuts the score the same way */
function balance(ctx,outs,ins){
  const c={PG:0,SG:0,SF:0,PF:0,C:0}; ctx.ros[ME].forEach(p=>{ if(isIL(p)) return; p.pos.forEach(x=>{ if(x in c) c[x]++; }); });
  const elig=p=>(p.pos||[]).filter(x=>x in c), thinOf=ps=>ps.filter(x=>c[x]<=3).sort((a,b)=>c[a]-c[b])[0], allFull=ps=>ps.length>0 && ps.every(x=>c[x]>=6);
  const tn={}, cin=[], cout=[];
  ins.forEach(p=>{ const ps=elig(p), t=thinOf(ps); if(t) tn[t]=(tn[t]||0)+1; else if(allFull(ps)) cin.push(ps); });
  outs.forEach(p=>{ const ps=elig(p), t=thinOf(ps); if(t) tn[t]=(tn[t]||0)-1; else if(allFull(ps)) cout.push(ps); });
  const uniq=a=>[...new Set([].concat(...a))], order=['PG','SG','SF','PF','C'], srt=a=>a.sort((x,y)=>order.indexOf(x)-order.indexOf(y));
  const filled=srt(Object.keys(tn).filter(x=>tn[x]>0)), thin=srt(Object.keys(tn).filter(x=>tn[x]<0)), cn=cout.length-cin.length;
  const crowd=cn<0?srt(uniq(cin)):[], eased=cn>0?srt(uniq(cout)):[];
  const b=Object.keys(tn).reduce((s,x)=>s+tn[x],0)+cn;
  return {b,good:srt(uniq([filled,eased])),bad:srt(uniq([crowd,thin])),crowd,thin,mult:b>=2?1.08:b>=1?1.05:b<=-2?0.92:b<=-1?0.95:1};
}

/* this week against the real opponent, with the live score once the week has started */
// the players who count for a team this week. Players traded away in a marked trade still play for the old team until the day Yahoo processes it
/* Vikas, Dec 28 2026, version 26.62. The week used to play everyone on the roster, so when two players came off IL all 17 counted and the week read 63 in place of about 55.
   Yahoo makes him cut someone the day each one is activated. So from that day the weakest man is off the roster, for both teams. A player he will not drop is never the one, and a returning
   player who would be the weakest himself stays on IL */
function legalRos(ctx,tid,ros){ try{ const act=ros.filter(p=>!isIL(p)), back=ros.filter(p=>isIL(p) && isOut(p) && p.backDay && p.proj && !p._old).sort((a,b)=>a.backDay<b.backDay?-1:a.backDay>b.backDay?1:(b.val||0)-(a.val||0)); if(!back.length || act.length+back.length<=ACTIVE) return ros;
    const EX=(ctx.ex && ctx.ex[tid])||[], sc=p=>!p.proj?-1e9:tid===ME?(EX.some(x=>x.id===p.id)?-1e6:0)+sitScore(ctx,p):capScore(ctx,p), S=new Map(act.concat(back).map(p=>[p,sc(p)])), on=act.slice(), cut=new Map(), stay=new Set();
    back.forEach(b=>{ if(on.length<ACTIVE){ on.push(b); return; } const w=on.concat([b]).sort((x,y)=>S.get(x)-S.get(y))[0]; if(w===b){ stay.add(b); return; } cut.set(w,b.backDay); on.splice(on.indexOf(w),1); on.push(b); });
    return ros.map(p=>cut.has(p)?Object.assign({},p,{_to:cut.get(p)}):stay.has(p)?Object.assign({},p,{_from:'9999-12-31'}):p); }catch(e){ return ros; } }
const weekRos=(ctx,tid)=>legalRos(ctx,tid,ctx.ros[tid]).concat(((ctx.lagOut||{})[tid]||[]).map(p=>Object.assign({},p,{_old:true})));
function weekProj(ctx,ros,tid,days,act,prob){ const r=totalsOver(ros,days,prob||pNow,ctx.fillW,ctx.dayW); const a=act&&act[tid]; return {tot:a?sumT(a,r.T):r.T,rest:r.T,ug:r.ug,games:r.T.g}; }
/* version 26.46. How far one injury call can move the week. Every player on either side with a game left who is tagged, or tagged out with a return date inside
   the week, is tried both ways, playing for sure and sitting for sure, one player at a time. The lowest and highest week chance found are the band, and the
   players who move it most are named. due lists the players counted from a return date */
function weekSwing(ctx,base){
  try{ const days=ctx.days||[], opp=ctx.opp; if(!base || !opp || !days.length) return null;
    const ros={}; ros[ME]=weekRos(ctx,ME); ros[opp]=weekRos(ctx,opp);
    const proj={}; proj[ME]=weekProj(ctx,ros[ME],ME,days,ctx.act); proj[opp]=weekProj(ctx,ros[opp],opp,days,ctx.act);
    const winOf=(a,b)=>pWin5(calP(catProbs(a,b,ctx.u,ctx.up)));
    const who=[], due=[]; let lo=base.win, hi=base.win;
    [ME,opp].forEach(t=>ros[t].forEach(u=>{ if(!u.proj || u._old) return; const dd=days.filter(d=>playsOn(u.team,d) && !(u._from && d<u._from) && !(u._to && d>=u._to)); if(!dd.length) return;
      const part=dd.filter(d=>{ const q=pNow(u,d); return q>0 && (q<0.95 || (isOut(u)?!!u.backDay:!!u.tagBack)); }); if(!part.length) return; // 26.51, a returning player counts in full now, he is still tried both ways
      if(isOut(u)?!!u.backDay:(!!u.tagBack && !/^P$/i.test(u.status||''))) due.push({name:u.name,mine:t===ME,day:isOut(u)?u.backDay:u.tagBack,g:part.length});
      const run=v=>{ const T=weekProj(ctx,ros[t],t,days,ctx.act,(p,day)=>p.id===u.id?(pNow(p,day)>0?v:0):pNow(p,day)); return t===ME?winOf(T,proj[opp]):winOf(proj[ME],T); };
      const a=run(0.96), b=run(0), l=Math.min(a,b), h=Math.max(a,b); lo=Math.min(lo,l); hi=Math.max(hi,h); who.push({name:u.name,mine:t===ME,d:h-l}); }));
    who.sort((a,b)=>b.d-a.d);
    return {lo,hi,who:who.filter(x=>x.d>=0.02).slice(0,3),due};
  }catch(e){ return null; } }
/* Vikas, Dec 18 2026, version 26.54. The lineup helper. The week forecast seats each day's best ten by overall value and never looks at which cats are still
   open against this opponent. For every day left where more players have a game than the lineup can seat, this tries every legal way to sit the extras and keeps
   the one with the best chance to win the week, which is driven by the cats still in play. Days are settled in order, each on top of the days before it.
   It names who to start and who to sit, with the week chance for that call and for the plain by value call. Read only, nothing on the site changes its numbers */
function lineupHelp(ctx){ ctx=ctx||CTX; if(!ctx || !ctx.opp || !ctx.ros[ME] || !ctx.ros[ctx.opp] || !ctx.now) return null; if(ctx._lu) return ctx._lu;
  const first=ctx.now.hour>=19?addDays(ctx.now.date,1):ctx.now.date, days=(ctx.days||[]).filter(d=>d>=first), ros=weekRos(ctx,ME), sit={};
  const op=weekProj(ctx,weekRos(ctx,ctx.opp),ctx.opp,ctx.days,ctx.act), prob=(p,day)=>(sit[day] && sit[day].has(p.id))?0:pNow(p,day);
  const run=()=>{ const me=weekProj(ctx,ros,ME,ctx.days,ctx.act,prob), raw=catProbs(me,op,ctx.u,ctx.up), pr=calP(raw); return {win:pWin5(pr),pr,raw,me}; };
  const base=run(), out={base:base.win,inPlay:[],days:[]}; base.pr.forEach((p,c)=>{ if(p>=0.2 && p<=0.8) out.inPlay.push(CATS[c]); });
  for(const day of days){
    const play=ros.filter(p=>p.proj && !p._old && playsOn(p.team,day) && pNow(p,day)>0 && !(p._from && day<p._from) && !(p._to && day>=p._to)).sort((a,b)=>b.val-a.val);
    const row={day,n:play.length,start:[],sit:[],byValue:[],win:null,winByValue:null}; out.days.push(row); if(!play.length) continue;
    const seated=lineup(play.map(p=>Object.assign({},p))).map(p=>p.id), dflt=play.filter(p=>seated.indexOf(p.id)<0); row.byValue=dflt.map(p=>p.name);
    if(!dflt.length){ row.start=play.map(p=>p.name); continue; }
    const k=dflt.length, idx=[]; let tried=0; sit[day]=new Set(dflt.map(p=>p.id)); const dv=run(); row.winByValue=dv.win; let best={win:dv.win,s:sit[day]};
    const rec=i0=>{ if(idx.length===k){ const s=new Set(idx.map(i=>play[i].id)), rest=play.filter(p=>!s.has(p.id)).map(p=>Object.assign({},p)); if(lineup(rest).length<rest.length) return; sit[day]=s; const r=run(); tried++; if(r.win>best.win+1e-9) best={win:r.win,s}; return; }
      for(let i=i0;i<play.length && tried<=4000;i++){ idx.push(i); rec(i+1); idx.pop(); } };
    rec(0); row.cut=tried>4000; sit[day]=best.s; row.win=best.win; row.sit=play.filter(p=>best.s.has(p.id)).map(p=>p.name); row.start=play.filter(p=>!best.s.has(p.id)).map(p=>p.name); }
  { const z=run(); out.win=z.win; out.pr=z.pr; out.raw=z.raw; out.me=z.me; } ctx._lu=out; return out; }
const lineupWords=lu=>{ if(!lu) return ''; const d=lu.days.filter(r=>r.sit.length); if(!d.length) return lu.days.length?'Lineup, every player with a game fits on each day left, start them all.':'';
  return 'Lineup, with '+(lu.inPlay.length?listWords(lu.inPlay)+' still in play':'no cat close')+'. '+d.map(r=>nice(r.day)+' sit '+listWords(r.sit)+' and start the other '+r.start.length+(r.sit.join('|')!==r.byValue.join('|')?' (worth '+r1(100*(r.win-r.winByValue))+' points of week chance over sitting '+listWords(r.byValue)+' by plain value)':'')+(r.cut?' (too many lineups to try them all, best of the first 4000)':'')).join('. ')+'.'; };
const swingWords=sw=>!sw || !sw.who.length || pc(sw.hi)-pc(sw.lo)<3?'':'One injury call can move it between '+pc(sw.lo)+' and '+pc(sw.hi)+' percent, most on '+listWords(sw.who.map(x=>x.name))+'.';
const dueWords=(sw,oppName)=>{ if(!sw || !sw.due.length) return ''; const f=a=>listWords(a.map(x=>x.name+' from '+nice(x.day)));
  const m=sw.due.filter(x=>x.mine), o=sw.due.filter(x=>!x.mine); return 'Tagged but due back, so he counts as playing from the day the news has him back, '+[m.length?f(m)+' for you':'',o.length?f(o)+' for '+oppName:''].filter(Boolean).join(' and ')+'.'; };
function thisWeek(ctx){
  if(!ctx.opp || !ctx.ros[ctx.opp] || !ctx.ros[ME]) return null;
  const me=weekProj(ctx,weekRos(ctx,ME),ME,ctx.days,ctx.act), op=weekProj(ctx,weekRos(ctx,ctx.opp),ctx.opp,ctx.days,ctx.act);
  let raw=catProbs(me,op,ctx.u,ctx.up), probs=calP(raw); const winPlain=pWin5(probs); let meB=me;
  // 26.59. The number at the top is for the lineup the page tells him to play, not the plain by value one
  try{ const lu=lineupHelp(ctx); if(lu && lu.me && lu.win>winPlain){ meB=lu.me; raw=lu.raw; probs=lu.pr; } }catch(e){}
  const out={me:meB,op,raw,probs,winPlain,win:pWin5(probs),fav:probs.filter(x=>x>0.5).length,exp:probs.reduce((a,b)=>a+b,0)};
  { const f=t=>weekRos(ctx,t), g=l=>({cut:l.filter(p=>p._to).map(p=>({name:p.name,day:p._to})),stay:l.filter(p=>p._from==='9999-12-31').map(p=>p.name)}); out.legal={mine:g(f(ME)),theirs:g(f(ctx.opp))}; }
  // Vikas, Dec 18 2026, version 26.54. A player sitting on IL with no injury tag counts zero in the number above, since he cannot play until he is moved back.
  // The week with those players activated is worked out apart and shown beside it, never folded in. No drop is counted for the move, the back from IL line has that
  try{ const park=t=>ctx.ros[t].filter(p=>p.proj && isIL(p) && !p.status && !outYet(p,ctx.now.date) && (ctx.days||[]).some(d=>playsOn(p.team,d) && !outYet(p,d)));
    const pm=park(ME), po=park(ctx.opp);
    if(pm.length || po.length){ const act=t=>weekProj(ctx,weekRos(ctx,t),t,ctx.days,ctx.act,(p,day)=>(isIL(p) && !p.status && !outYet(p,day))?0.96:pNow(p,day)), w=(a,b)=>pWin5(calP(catProbs(a,b,ctx.u,ctx.up)));
      out.park={mine:pm.map(p=>p.name),theirs:po.map(p=>p.name),winMine:pm.length?w(act(ME),op):null,winTheirs:po.length?w(me,act(ctx.opp)):null,winBoth:(pm.length && po.length)?w(act(ME),act(ctx.opp)):null}; } }catch(e){}
  return out;
}
const legalWords=wk=>{ const L=wk&&wk.legal&&wk.legal.mine; if(!L || !(L.cut.length+L.stay.length)) return ''; const a=[]; if(L.cut.length) a.push('Only 15 can be active when your IL players come back, so this counts '+listWords(L.cut.map(x=>x.name+' as dropped on '+nice(x.day)))); if(L.stay.length) a.push((L.cut.length?'and ':'Only 15 can be active, so this counts ')+listWords(L.stay)+' as '+(L.stay.length===1?'the one':'the ones')+' without a spot'); return a.join(', ')+'.'; };
const parkWords=(wk,oppName)=>{ const k=wk&&wk.park; if(!k) return ''; const a=[];
  if(k.theirs.length) a.push(listWords(k.theirs)+(k.theirs.length===1?' sits':' sit')+' on the IL of '+oppName+' with no injury tag and counts for nothing above. If '+oppName+' moves '+(k.theirs.length===1?'him':'them')+' back the week reads '+pc(k.winTheirs)+' percent.');
  if(k.mine.length) a.push(listWords(k.mine)+(k.mine.length===1?' sits':' sit')+' on your IL with no injury tag. Moved back with nobody dropped the week reads '+pc(k.winMine)+' percent'+(k.winBoth!=null?', and '+pc(k.winBoth)+' with both sides moved back':'')+'. The back from IL line under Pickups counts the drop.');
  return a.join(' '); };

/* Vikas, Nov 4 2026. The week forecast, steady and checked against real results.
   It is always a forecast for Sunday night, the live score plus every day left. The Monday call is the same forecast worked out from the first scan of
   the week (data/starts.json), with only the news known by then, so it stays put all week and today's number shows how far things have moved from it.
   Every finished week is checked. The Monday calls for all five matchups in the league are compared with the final scores in data/results.json, and one
   factor is fitted that makes the chances as sure as they have really been. While there are few results the factor is held close to 1 */
// CALV is the code version. The past week checks are kept in this browser under it, so change it with any change to how players are projected
const CALV='26.59', CALKEY='ncw_cal_'+CALV, CAL0=90;
// the checks of older versions are cleared from this browser, so the keys do not pile up
try{ Object.keys(localStorage).filter(k=>/^ncw_cal_/.test(k) && k!==CALKEY).forEach(k=>localStorage.removeItem(k)); }catch(e){}
let CAL={s:1,fit:1,n:0,weeks:[],hit:0,calls:0,cat:[],weak:[]}, WK0=null;
const PINV=p=>Math.log(p/(1-p))/1.702;
const calP=pr=>CAL.s===1?pr.slice():pr.map(p=>PHI(PINV(clamp(p,1e-4,1-1e-4))/CAL.s));
// who wins each cat between two score lines. 1 the first, 0 the second, null a tie
function catWin(a,b){ const r=(x,y)=>x>y?1:x<y?0:null, pct=(m,t)=>t>0?m/t:0;
  return [r(pct(a.fgm,a.fga),pct(b.fgm,b.fga)),r(pct(a.ftm,a.fta),pct(b.ftm,b.fta)),r(a.tpm,b.tpm),r(a.pts,b.pts),r(a.reb,b.reb),r(a.ast,b.ast),r(a.stl,b.stl),r(a.blk,b.blk),r(b.to,a.to)]; }
// cats you lead on the live score right now
function leadNow(ctx){ const a=ctx.act; if(!a || !a[ME] || !ctx.opp || !a[ctx.opp]) return null; const w=catWin(a[ME],a[ctx.opp]); return {lead:w.filter(x=>x===1).length,trail:w.filter(x=>x===0).length,w}; }
// build the league as it stood at an older scan, with the clock and the news set back to that moment
function atScan(sc,fn){ const keepNow=window.NCW_NOW, keepNews=D.news;
  try{ window.NCW_NOW=sc.at;
    if(D.news && D.news.p){ const day=etParts(new Date(sc.at)).date, p={}; Object.keys(D.news.p).forEach(i=>{ const n=D.news.p[i]; const okN=!n.at || n.at<=day, okT=!!(n.tagAt && n.tagAt<=day);
        if(okN || okT) p[i]=Object.assign({},n,okN?{}:{st:null,fs:null,ret:null,part:null,at:null},okT?{}:{dir:null,note:null,tagAt:null,tagSrc:null}); }); D.news=Object.assign({},D.news,{p}); }
    return fn(build(sc)); }
  finally{ window.NCW_NOW=keepNow; D.news=keepNews; } }
function weekCalls(){
  WK0=null; CAL={s:1,fit:1,n:0,weeks:[],hit:0,calls:0,cat:[],weak:[]};
  const st=(D.starts&&D.starts.weeks)||{}, rs=(D.results&&D.results.weeks)||{}, now=CTX&&CTX.wk?CTX.wk.n:0;
  let cache={}; try{ cache=JSON.parse(localStorage.getItem(CALKEY)||'{}')||{}; }catch(e){ cache={}; }
  const recs=[];
  Object.keys(st).map(Number).filter(w=>w<now && rs[w] && Object.keys(rs[w]).length===10 && st[w] && !st[w].late).sort((a,b)=>a-b).forEach(w=>{
    const sc=st[w], key=w+'|'+sc.at+'|'+(D.results.updated||''); let r=cache[w]&&cache[w].k===key&&Array.isArray(cache[w].r)?cache[w].r:null;
    if(!r){ r=[]; try{ atScan(sc,c=>{ if(!c.wk || c.wk.n!==w) return; const days=dayList(c.wk.start,c.wk.end);
        c.wk.games.forEach(g=>{ const a=String(g[0]), b=String(g[1]); if(!c.ros[a] || !c.ros[b] || !rs[w][a] || !rs[w][b]) return;
          const pr=catProbs(weekProj(c,c.ros[a],a,days,null),weekProj(c,c.ros[b],b,days,null),c.u,c.up), y=catWin(rs[w][a],rs[w][b]);
          pr.forEach((p,k)=>{ if(y[k]!=null) r.push([Math.round(p*1e4)/1e4,y[k],k]); }); }); }); }catch(e){ r=[]; }
      cache[w]={k:key,r}; }
    if(r.length){ CAL.weeks.push(w); r.forEach(x=>recs.push(x)); } });
  try{ localStorage.setItem(CALKEY,JSON.stringify(cache)); }catch(e){}
  if(recs.length){ const ll=s=>recs.reduce((a,x)=>{ const p=clamp(PHI(PINV(clamp(x[0],1e-4,1-1e-4))/s),1e-4,1-1e-4); return a-(x[1]?Math.log(p):Math.log(1-p)); },0);
    let best=1, bl=ll(1); for(let s=0.5;s<=2.5001;s+=0.02){ const l=ll(s); if(l<bl){ bl=l; best=s; } }
    CAL.fit=best; CAL.n=recs.length; CAL.s=Math.exp(Math.log(best)*recs.length/(recs.length+CAL0));
    const called=recs.filter(x=>Math.abs(x[0]-0.5)>=0.1); CAL.calls=called.length; CAL.hit=called.filter(x=>(x[0]>0.5)===(x[1]===1)).length;
    // Vikas, Nov 18 2026, version 26.27. The same check cat by cat, after the factor. A cat whose calls score worse than a plain 50 percent guess is named as weak
    CAL.cat=CATS.map(()=>({n:0,calls:0,hit:0,b:0})); recs.forEach(x=>{ const C=CAL.cat[x[2]]; if(!C) return; const p=PHI(PINV(clamp(x[0],1e-4,1-1e-4))/CAL.s); C.n++; C.b+=(p-x[1])*(p-x[1]); if(Math.abs(p-0.5)>=0.1){ C.calls++; if((p>0.5)===(x[1]===1)) C.hit++; } });
    CAL.weak=CAL.cat.map((C,i)=>({c:CATS[i],n:C.n,calls:C.calls,hit:C.hit,b:C.n?C.b/C.n:0})).filter(x=>x.n>=10 && x.b>0.25); }
  const sw=st[now];
  if(sw){ try{ WK0=atScan(sw,c=>{ if(!c.wk || c.wk.n!==now) return null; const w=thisWeek(c); return w?{win:w.win,probs:w.probs,fav:w.fav,at:sw.at,late:!!sw.late}:null; }); }catch(e){ WK0=null; } }
}
function calWords(){ if(!CAL.n) return 'No finished week has been checked yet, so the chances are as the model gives them.';
  const d=CAL.s>1.02?'the raw chances were too sure, so they are pulled toward even':CAL.s<0.98?'the raw chances were not sure enough, so they are pushed further out':'the raw chances were about right';
  return 'Checked against '+CAL.n+' cat results from week'+(CAL.weeks.length>1?'s ':' ')+listWords(CAL.weeks.map(String))+' across the league, '+d+'. Cats it called at 60 percent or more went its way '+CAL.hit+' of '+CAL.calls+' times.'+((CAL.weak||[]).length?' Weak so far, no better than a 50 percent guess, '+listWords(CAL.weak.map(x=>x.c+' (called right '+x.hit+' of '+x.calls+')'))+', so read '+(CAL.weak.length===1?'that chance':'those chances')+' loosely.':''); }

/* pickups */
function myProtected(ctx){
  const mine=ctx.ros[ME]; const today=ctx.now.date; const set=new Set();
  mine.filter(p=>p.proj).slice().sort((a,b)=>(b.val+14)*pROS(b)-(a.val+14)*pROS(a)).slice(0,8).forEach(p=>set.add(p.id));
  mine.forEach(p=>{ const k=B.nkey(p.name); if(NEVER.has(k)) set.add(p.id); if(HOLD[k] && today<HOLD[k]) set.add(p.id); });
  return set;
}
/* who may be dropped, Vikas's rules from Oct 21.
   Top picks (rounds 1 to 4) go only when out for the season. Mid picks (rounds 5 to 12) never go for a stream. They go for a long term add only when
   slumping, out for the season, or out more than 6 weeks with no IL spot. Late picks (rounds 13 to 15) and players picked up off waivers can go for
   any clear upgrade. Injuries are sorted by the return date in the news. Under 2 weeks he is kept and moved to IL, 2 to 6 weeks a late pick may go when
   no IL spot is open, over 6 weeks a late pick may go, and out for the season anyone may go */
const TIER_TOP=40, TIER_MID=120, PICKNOW=1.0;
// players Vikas has said he wants to keep, never suggested as a drop for a pickup. Trades can still include them
const KEEP=new Set(['rui hachimura']);
// Vikas's own roster tiers from data/plan.json, set Oct 24 2026. Trade only players move only in trades. They are never dropped unless out for the season,
// or out more than 6 weeks with no IL spot open. Floating players are earning their spot. They are never dropped for a stream and go for a long term add
// only in a slump or a long injury. Droppable players go for any clear upgrade, and a player on no list, such as a new pickup, counts as droppable.
// review names the games after which a player's spot is checked again, with a note for anything else to watch
const TTRADE=new Set(), TFLOAT=new Set(), TDROP=new Set(), REVIEW={}, TNAME={};
// contract years from data/contracts.json, used only while its on flag is true. Vikas's numbers from Oct 24 2026, lowered the same night. A normal player in the last
// year of his deal is counted 3 percent better, and one clearly playing for a new deal 6 to 7 percent, more for a better player. Turnovers and minutes are left alone
const CY={};
function loadCY(){ Object.keys(CY).forEach(k=>delete CY[k]); const j=D.cy; if(!j || j.on!==true || !j.p || typeof j.p!=='object') return;
  Object.keys(j.p).forEach(n=>{ const v=j.p[n], lv=typeof v==='string'?v:(v && typeof v==='object'?v.level:''); if(lv==='normal' || lv==='deal') CY[B.nkey(n)]=lv; }); }
const cyOf=name=>CY[B.nkey(name)]||null, CYTEST=6;
const cyChip=p=>!p.cy?'':p.cy.state==='off'?'<span class="chip muted">Contract year, no bump</span>':'<span class="chip gem">Contract year'+(p.cy.state==='trial'?', on trial':'')+'</span>';
const cyBump=(l,f)=>{ const o=Object.assign({},l); ['fgm','fga','ftm','fta','tpm','pts','reb','ast','stl','blk'].forEach(k=>{ if(typeof o[k]==='number') o[k]*=f; }); return o; };
const tierKey=p=>{ const k=B.nkey(p.name); return NEVER.has(k)||TTRADE.has(k)?'trade':TFLOAT.has(k)?'float':TDROP.has(k)?'drop':'none'; };
// rules from data/plan.json. never and keep are lists of names, hold maps a name to the day the hold ends. A missing or damaged field keeps the default
function setRules(j){ if(!j || typeof j!=='object') return; Object.keys(TNAME).forEach(k=>delete TNAME[k]); { const tt=(j.tiers && typeof j.tiers==='object' && !Array.isArray(j.tiers))?j.tiers:{}; [tt.trade,tt.float,tt.drop,(j.review && typeof j.review==='object' && !Array.isArray(j.review))?Object.keys(j.review):null].forEach(a=>{ if(Array.isArray(a)) a.forEach(s=>{ if(typeof s==='string' && s.trim()) TNAME[B.nkey(s)]=s.trim(); }); }); } const names=x=>Array.isArray(x)?x.filter(s=>typeof s==='string' && s.trim()).map(s=>B.nkey(s)):null;
  { const nd=names(j.noDrop); NODROP.clear(); if(nd) nd.forEach(k=>NODROP.add(k)); }
  const nv=names(j.never); if(nv){ NEVER.clear(); nv.forEach(k=>NEVER.add(k)); }
  { const blk=(src,into,key)=>{ Object.keys(into).forEach(k=>delete into[k]); if(!src || typeof src!=='object') return;
      (Array.isArray(src)?src.map(n=>[n,'']):Object.keys(src).map(n=>[n,src[n]])).forEach(x=>{ const n=(typeof x[0]==='number')?String(x[0]):x[0], v=x[1]; if(typeof n!=='string' || !n.trim()) return; const u=typeof v==='string'?v:(v && typeof v==='object' && typeof v.until==='string'?v.until:''); into[key(n)]=isDay(u)?u:''; }); };
    blk(j.noOffer,NOOFFER,n=>B.nkey(n)); blk(j.noDeal,NODEAL,n=>String(n).trim()); }
  const kp=names(j.keep); if(kp){ KEEP.clear(); kp.forEach(k=>KEEP.add(k)); }
  if(j.hold && typeof j.hold==='object' && !Array.isArray(j.hold)){ const h={}; Object.keys(j.hold).forEach(n=>{ if(isDay(j.hold[n])) h[B.nkey(n)]=j.hold[n]; }); Object.keys(HOLD).forEach(k=>delete HOLD[k]); Object.assign(HOLD,h); }
  const tr=(j.tiers && typeof j.tiers==='object' && !Array.isArray(j.tiers))?j.tiers:null;
  if(tr) [[TTRADE,tr.trade],[TFLOAT,tr.float],[TDROP,tr.drop]].forEach(x=>{ const n=names(x[1]); if(n){ x[0].clear(); n.forEach(k=>x[0].add(k)); } });
  if(j.review && typeof j.review==='object' && !Array.isArray(j.review)){ Object.keys(REVIEW).forEach(k=>delete REVIEW[k]);
    Object.keys(j.review).forEach(n=>{ const r=j.review[n]; if(!r || typeof r!=='object') return; const g=Number.isInteger(r.games) && r.games>0 && r.games<=82?r.games:null;
      REVIEW[B.nkey(n)]={games:g,note:typeof r.note==='string'?r.note.replace(/[<>]/g,'').slice(0,160):''}; }); }
  if(j.ask && typeof j.ask==='object' && !Array.isArray(j.ask)){ Object.keys(ASK).forEach(k=>delete ASK[k]); Object.keys(j.ask).forEach(n=>{ if(j.ask[n]==='own'){ ASK[B.nkey(n)]='own'; return; } const v=+j.ask[n]; if(Number.isFinite(v) && v>=1 && v<=200) ASK[B.nkey(n)]=Math.round(v); }); } }
/* Vikas, Nov 4 2026. Asking prices from data/plan.json, ask maps a player to a rank. A trade that sends him must bring back at least one player who ranks
   that high or better on the value scale, which is how the other managers see players. Cameron Boozer 40 is a round four player or better */
const ASK={};
// Vikas, Nov 11 2026, version 26.19. A price of own means equal value. The player may go, but one player ranked as high as him or better on the value scale has to come back.
// It moves with his rank, so nothing needs resetting as the season goes on. A player with no rank yet has no price
const askOf=p=>{ const a=ASK[B.nkey(p.name)]; return a==='own'?(p.seenRank!=null?Math.round(p.seenRank):null):(a||null); };
// Vikas, Nov 6 2026, version 26.15. The price is per player. Each priced player you give needs his own match at or above the price on the other side,
// so Yaxel at 30 can no longer walk out for Hart because Murray happened to be in the same deal
function askMatch(give,get){ const priced=give.filter(p=>askOf(p)!=null).sort((a,b)=>askOf(a)-askOf(b)), used=new Set(), miss=[];
  for(const p of priced){ const a=askOf(p); const x=get.filter(x=>!used.has(x.id) && x.seenRank!=null && x.seenRank<=a).sort((u,v)=>v.seenRank-u.seenRank)[0]; if(x) used.add(x.id); else miss.push(p); } return miss; }
function askOK(give,get){ return askMatch(give,get).length===0; }
function askMiss(give,get){ return askMatch(give,get).map(p=>p.name+(ASK[B.nkey(p.name)]==='own'?' needs equal value, a player ranked '+askOf(p)+' or better back':' needs his own player ranked '+askOf(p)+' or better back')); }
// names in the plan's tiers or reviews who are no longer on your roster, Vikas Oct 28 2026
const staleTiers=ctx=>{ const on=new Set(((ctx&&ctx.ros&&ctx.ros[ME])||[]).map(p=>B.nkey(p.name))); return Object.keys(TNAME).filter(k=>!on.has(k)).map(k=>TNAME[k]); };
const tierOf=p=>{ const k=pickOf[B.nkey(p.name)]; return !k?'pickup':k<=TIER_TOP?'top':k<=TIER_MID?'mid':'late'; };
const tierWord=t=>t==='top'?'a top pick':t==='mid'?'a mid round pick':t==='late'?'a late pick':'a waiver pickup';
const seasonEndOf=()=>{ const L=D.league; const w=L&&Array.isArray(L.weeks)?L.weeks.find(x=>x.n===(L.lastRegularWeek||18)):null; return (w&&w.end)||null; };
function injClass(ctx,p){ const out=isOut(p)||(isIL(p) && hurt(p)), n=p.news||{}, txt=String((n.note||'')+' '+(n.part||'')), se=seasonEndOf(), ret=p.ret||((n.st==='Out'&&n.ret)?n.ret:null)||p.dtdRet||null;
  if(out && (/out for the (rest of the )?season|season[ -]ending/i.test(txt) || (ret && se && ret>se))) return 'season';
  if(!out) return '';
  if(!ret) return 'mid';
  const wks=(Date.parse(ret+'T12:00:00Z')-Date.parse(ctx.now.date+'T12:00:00Z'))/(7*864e5);
  return wks<2?'short':wks<=6?'mid':'long'; }
// a slump needs two weeks of real games, and two of three signs
function slumpOf(ctx,p){ const why=[]; if(!(p.gp>=6)) return {on:false,why};
  // 26.52. A bad stretch with his minutes intact is not a slump, it usually bounces back. Losing minutes counts as one of the two reasons
  const tl=trendLab(p); if(tl==='bad stretch') return {on:false,why:['in a bad stretch with his minutes intact']}; if(tl==='losing minutes') why.push('his minutes are falling');
  if(p.v14!=null && p.g14>=4 && p.v14<p.val-4) why.push('his last two weeks are well below his projection');
  const u=p.jl; if(u){ const from=u.was||u.base, to=(p.b&&p.b.jlive&&p.b.jlive.rank)||u.rank; if(from && to && to-from>=15) why.push('Josh moved him down from '+from+' to '+to); }
  if(p.cur && p.pre && p.cur-p.pre>=30) why.push('his Yahoo rank fell from '+p.pre+' to '+p.cur);
  return {on:why.length>=2,why}; }
// may this player of yours be dropped, for a stream or for a long term add
function dropOK(ctx,d,kind,ilOpen){ const k=B.nkey(d.name), t=tierOf(d), inj=injClass(ctx,d), mineD=TDROP.has(k), low=mineD||t==='late'||t==='pickup', tw=mineD?'on your droppable list':tierWord(t);
  if(NEVER.has(k)) return {ok:false,why:'never dropped'};
  if(NODROP.has(k)) return {ok:false,why:'yours to trade, never to drop'};
  if(KEEP.has(k)) return {ok:false,why:'on your keep list'};
  // your trade only and floating lists come before the draft round rules
  if(TTRADE.has(k) || TFLOAT.has(k)){ const fl=TFLOAT.has(k), w=fl?'floating, earning his spot':'on your trade only list';
    if(inj==='season') return {ok:true,why:'out for the season',inj:true,t};
    if(inj==='long' && !ilOpen && kind!=='stream' && t!=='top') return {ok:true,why:w+' but out more than 6 weeks with no IL spot open',inj:true,t};
    if(inj) return {ok:false,why:w+', keep him on IL',t};
    if(kind==='stream') return {ok:false,why:w+', never dropped for a stream',t};
    if(fl){ const sl=slumpOf(ctx,d); if(sl.on) return {ok:true,why:'floating and slumping, '+sl.why.join(' and '),t}; }
    return {ok:false,why:fl?w:w+', trade him instead',t}; }
  if(inj==='season') return {ok:true,why:'out for the season',inj:true,t};
  if(inj==='short') return {ok:false,why:'short injury, move him to IL instead',t};
  if(inj==='mid') return low && !ilOpen?{ok:true,why:tw+' out 2 to 6 weeks with no IL spot open',inj:true,t}:{ok:false,why:'out 2 to 6 weeks, keep him on IL',t};
  if(inj==='long') return low?{ok:true,why:tw+' out more than 6 weeks',inj:true,t}:(t==='mid' && !ilOpen && kind!=='stream')?{ok:true,why:'a mid round pick out more than 6 weeks with no IL spot open',inj:true,t}:{ok:false,why:'out a while, keep him on IL',t};
  if(low && kind==='stream' && recentAdds(ctx).has(d.id)) return {ok:false,why:'added in the last 7 days, not dropped for a stream',t};
  // 26.52. A player in a bad stretch with his minutes intact is not dropped for a stream unless he is on your droppable list
  if(low && !mineD && kind==='stream' && trendLab(d)==='bad stretch' && d.val>-4) return {ok:false,why:'in a bad stretch with his minutes intact, not dropped for a stream',t};
  if(low) return {ok:true,why:tw,t};
  if(kind==='stream') return {ok:false,why:tierWord(t)+', never dropped for a stream',t};
  if(t==='mid'){ const sl=slumpOf(ctx,d); if(sl.on) return {ok:true,why:'a mid round pick who is slumping, '+sl.why.join(' and '),t}; }
  return {ok:false,why:tierWord(t)+', protected',t}; }
// proof that a free agent is for real. Two weeks of real production, more minutes than before, or filling in for an injured starter
// Vikas, Nov 11 2026, version 26.18. More minutes over his last games in the box scores is proof too, three games is enough
const glUp=p=>!!(p.gl && p.gl.dir==='up'), glDown=p=>!!(p.gl && p.gl.dir==='down');
const proofOf=p=>(p.gp>=6 && p.g14>=4 && !p.l14null && p.v14!=null && p.v14>=p.val-1) || p.role==='up' || glUp(p) || !!p.fill;
// your own drops from the last 7 days are never suggested back to you
function myRecentDrops(ctx,sign){ const out=new Set(), now=Date.parse(ctx.now.date+'T12:00:00Z'), sg=sign||'-';
  (ctx.scan.tx||[]).forEach(t=>{ if(String(t[1])!==ME) return; const m=String(t[0]).match(/^([A-Za-z]{3})(\d{1,2})$/); if(!m) return; const mo=MON.indexOf(m[1]); if(mo<0) return;
    const d=Date.parse((mo>=7?seasonYear():seasonYear()+1)+'-'+String(mo+1).padStart(2,'0')+'-'+String(+m[2]).padStart(2,'0')+'T12:00:00Z'); if(now-d>7*864e5) return;
    String(t[2]||'').split(',').forEach(x=>{ if(x[0]===sg) out.add(x.slice(1)); }); });
  return out; }
// a player you added in the last 7 days is never churned for a stream
const recentAdds=ctx=>ctx._radd||(ctx._radd=myRecentDrops(ctx,'+'));
function pickups(ctx){
  const mine=ctx.ros[ME], prot=myProtected(ctx), days=ctx.pdays; let opp=ctx.popp, standIn=false;
  // no matchup set yet, as in the fantasy playoffs, so measure against the strongest other team
  if(!opp || !ctx.ros[opp]){ opp=Object.keys(ctx.ros).filter(t=>t!==ME).sort((a,b)=>ctx.base[b].week-ctx.base[a].week)[0]||null; standIn=!!opp; }
  const out={list:[],note:'',adds:addsLeft(ctx,ctx.pwk),free:0,ilMove:null,week:ctx.pwk,opp,standIn};
  out.outNoDate=ctx.avail.filter(p=>p.proj && isOut(p) && !p.ret && !p.backDay).sort((a,b)=>b.val-a.val).map(p=>p.name);
  out.wait=Math.round((new Date(ctx.addDay+'T12:00:00Z')-new Date(ctx.now.date+'T12:00:00Z'))/864e5);
  if(!opp || !days.length){ out.note='No games left to add for.'; return out; }
  const active=mine.filter(p=>!isIL(p)); out.free=Math.max(0,15-active.length);
  // Vikas, Nov 5 2026, version 26.13. The IL move named first is the player out longest, season, then long, mid and short
  const ilUsed=mine.filter(isIL).length; const ilRank={season:0,long:1,mid:2,short:3}; const ilCand=active.filter(p=>isOut(p)).sort((a,b)=>(ilRank[injClass(ctx,a)]??4)-(ilRank[injClass(ctx,b)]??4)); if(ilUsed<2 && ilCand.length) out.ilMove=ilCand[0];
  const drops=active.filter(p=>!prot.has(p.id) && !(out.ilMove&&p===out.ilMove));
  // 26.59. When the drop rules let nobody go, every pickup used to vanish and the page said there was no free agent to score. Now the player who adds least to his best 15 stands in,
  // never one from the trade only, never or keep lists, and the page says plainly that the drop is his call
  const soft=new Set(); if(out.free<=0 && !out.ilMove && !drops.some(d=>dropOK(ctx,d,'long',ilUsed+ilCand.length<2).ok || dropOK(ctx,d,'stream',ilUsed+ilCand.length<2).ok)){
    drops.filter(d=>tierKey(d)!=='trade' && !NODROP.has(B.nkey(d.name)) && !KEEP.has(B.nkey(d.name)) && !injClass(ctx,d)).sort((a,b)=>fitScore(ctx,a)-fitScore(ctx,b)).slice(0,1).forEach(d=>soft.add(d.id));
    out.softDrop=drops.filter(d=>soft.has(d.id)).map(d=>d.name); }
  const dOK=(d,kind,il)=>{ const k=dropOK(ctx,d,kind,il); return k.ok || !soft.has(d.id)?k:{ok:true,why:'floating, your call',t:k.t,soft:true}; };
  const act=ctx.pact;
  const opT=weekProj(ctx,weekRos(ctx,opp),opp,days,act), lagMe=((ctx.lagOut||{})[ME]||[]).map(p=>Object.assign({},p,{_old:true}));
  // a new player only counts from the first day he can play, today for a free agent, the day he clears for a waiver player
  const split={};
  const mk=(ros,start)=>{ let sp=split[start]; if(!sp) sp=split[start]={post:days.filter(d=>d>=start),preT:totalsOver(legalRos(ctx,ME,mine).concat(lagMe),days.filter(d=>d<start),pNow,ctx.fillW,ctx.dayW).T};
    const r=totalsOver(legalRos(ctx,ME,ros).concat(lagMe),sp.post,pNow,ctx.fillW,ctx.dayW); const rest=sumT(sp.preT,r.T); const a=act&&act[ME]; return {tot:a?sumT(a,rest):rest,rest,ug:r.ug}; };
  const base=mk(mine,ctx.addDay), bp=catProbs(base,opT,ctx.u,ctx.up), bw=pWin5(calP(bp)), bwW=bw; // 26.59. The week gain on a card is worked out the same way as the header and the what if, so the three agree. The cards read about half again too high before
  // Vikas, Nov 5 2026, version 26.13. The week chances the cards print are calibrated the same way as the header, so one page never shows two starting chances
  out.base={probs:bp,win:pWin5(bp),winCal:pWin5(calP(bp))};
  const myCn=active.filter(isC).length, pl=planOf(), b0p=planWeekOf(ctx,ctx.view0.prs,pl,false), rts=routeSets(pl); out.plan=pl;
  // Vikas, Nov 4 2026. A player on IL who is no longer tagged out counts for nothing until he is moved back, and Yahoo may block adds while he sits there.
  // For each one, the drop the rules allow that costs the least over the season, then the week chance with all of them back
  out.ilBack=[]; out.ilBackWin=null;
  { const back=mine.filter(p=>isIL(p) && !isOut(p) && !isDoubt(p) && !outYet(p,ctx.now.date)).sort((a,b)=>(b.val||0)-(a.val||0));
    if(back.length){ const used=new Set(); let cn=myCn, nAct=active.length;
      const seasonLoss=d=>{ const T=scaleT(seasonTotals(ctx,ME,[d],[]),1/ctx.tweeks), v=myView(ctx,T); return 100*(planWeekOf(ctx,v.prs,pl,false)-b0p); };
      back.forEach(b=>{ let best=null; const room=nAct<15; if(room) nAct++;
        // a return from IL forces a spot, the way Vikas planned it on Nov 2 (Sheppard for Caruso, Portis for Kyrie), so a floating player may go here too. Trade only, never, keep and hold may not
        if(!room) active.forEach(d=>{ if(used.has(d.id) || prot.has(d.id)) return; if(isC(d) && !isC(b) && cn<=3) return; const k=dropOK(ctx,d,'long',false); if(!k.ok && !TFLOAT.has(B.nkey(d.name))) return;
          const l=seasonLoss(d); if(!best || l>best.l) best={d,l}; });
        if(best){ used.add(best.d.id); if(isC(best.d) && !isC(b)) cn--; }
        out.ilBack.push({p:b,drop:best?best.d:null,loss:best?best.l:0,blocked:!room && !best}); });
      const ros=mine.filter(p=>!used.has(p.id)).map(p=>back.indexOf(p)>=0?Object.assign({},p,{slot:'BN'}):p);
      const t=mk(ros,ctx.addDay), pr=catProbs(t,opT,ctx.u,ctx.up); out.ilBackWin={win:pWin5(pr),probs:pr}; } }
  // the rest of season lift, with your daily lineups set again for the changed roster, so a player who cannot get into your lineup adds little.
  // It is counted the way the game plan counts cats, so the punt earns nothing here. The week part below uses the real scoreboard against that week's opponent
  // Vikas, Nov 18 2026, version 26.27. A free player can never make him worse, he can always sit him. The counted 15 is picked by general value, not by his plan, so a
  // pickup could push a better fit for the plan out of the 15 (Huerter pushed Allen out and read minus 2.4). The season lift is the better of the pickup counted and the
  // pickup sitting, and sitting is never read as a gain, only as the cost of the drop
  const rosOne=(inP,outP)=>{ const T=scaleT(seasonTotals(ctx,ME,outP?[outP]:[],inP?[inP]:[]),1/ctx.tweeks), v=myView(ctx,T); return {g:100*(planWeekOf(ctx,v.prs,pl,false)-b0p),ds:v.per.map((x,c)=>100*(x-ctx.view0.per[c]))}; }, sitR=new Map();
  const rosLift=(inP,outP)=>{ const a=rosOne(inP,outP); if(!inP) return a; const k=outP?outP.id:''; let b=sitR.get(k); if(!b){ b=rosOne(null,outP); sitR.set(k,b); } const sg=Math.min(0,b.g); return sg>a.g+1e-9?{g:sg,ds:b.g<=0?b.ds:b.ds.map(()=>0),sat:true}:a; };
  // a player who is out can still be worth keeping, but only when the news gives a return date. He is never a stream
  const mineGone=myRecentDrops(ctx);
  // 26.54. An out player whose return date is today, or passed in the last week, or whose news lists him day to day, has a day back (backDay) but no date still ahead.
  // He used to be left off the list (7 available players on Dec 18). Only an out player with no date at all is left off now, and those are named in outNoDate
  const cands=ctx.avail.filter(p=>p.proj && p.team && (!isOut(p) || p.ret || p.backDay) && !mineGone.has(p.id));
  const openSpot=out.free>0 || !!out.ilMove;
  // an IL spot nobody is using or about to use, counting every out player of yours who is not on IL yet. An out free agent goes there, so nothing is dropped until he is back.
  // Failing that, an open roster spot or a pending IL move of your own lets you add him without a drop for now
  const ilOpen=ilUsed+ilCand.length<2, noDrop=ilOpen||openSpot;
  const rows=[];
  for(const c of cands){
    const wd=waiverDate(c.fa), start=wd&&wd>ctx.addDay?wd:ctx.addDay; const gl=days.filter(d=>d>=start&&playsOn(c.team,d)).length;
    let best=null;
    if(isOut(c)){
      // the season lift is counted with the player he would replace once he is back. With an IL spot open the week costs nothing, without one the drop costs its games this week
      for(const d of drops){
        if(isC(d) && !isC(c) && myCn<=3) continue;
        // the player he replaces once he is back has to be a drop your rules allow, even when no drop is needed today
        const dk=dOK(d,'long',ilOpen); if(!dk.ok) continue;
        const lr=rosLift(c,d); let gW=0, gWt=0, pr=bp, use=0;
        if(!noDrop){ const t=mk(mine.filter(p=>p!==d).concat([c]),start); pr=catProbs(t,opT,ctx.u,ctx.up); gW=100*(pWin5(calP(pr))-bwW); gWt=gW; use=t.ug.get(c.id)||0; }
        // he has no week of his own, so the score is the whole rest of season lift, less 40 percent of what a drop costs that week when one is needed now.
        // A stash is a season move. Scored on the 40 and 60 split of a normal keep, one week of a bench player's games would hide a star who is back in two weeks
        const g=0.4*gW+lr.g;
        if(!best || g>best.g) best={drop:noDrop?null:d,later:d,stash:ilOpen,gW,gWt,gR:lr.g,g,kind:'hold',pr,use,ds:lr.ds,dropWhy:noDrop?null:dk};
      }
      // marking the add puts him on IL when that is the plan, or moves your own out player there first when that is what opens the spot
      if(best) rows.push(Object.assign({p:c,gl:0,wd,il:best.stash?c.id:(!best.drop && !out.free && out.ilMove)?out.ilMove.id:null,away:true},best));
      continue;
    }
    const opts=openSpot?[null]:drops;
    for(const d of opts){
      if(d && isC(d) && !isC(c) && myCn<=3) continue; // never drop below three centers
      const ros=mine.filter(p=>p!==d && !(out.ilMove && !out.free && p===out.ilMove)).concat([c]);
      const t=mk(ros,start), pr=catProbs(t,opT,ctx.u,ctx.up), gW=100*(pWin5(calP(pr))-bwW), gWt=gW;
      const lr=rosLift(c,d), gR=lr.g;
      // a stream still costs the player you drop for good, so any rest of season loss counts in full against it. A stream may win the week, never at the cost of the season.
      // Vikas prefers streams who also last, Oct 24 2026, so 30 percent of any rest of season lift is added, and a stream who helps the season ranks ahead of one who does not
      const hold=0.4*gW+0.6*gR, stream=0.85*gW+(gR<0?gR:0.3*gR);
      // the drop rules. A stream may only drop a late pick or a pickup, a long term add follows the full rules
      let okH=true, okS=true, dk=null; if(d){ const kh=dOK(d,'long',ilOpen), ks=dOK(d,'stream',ilOpen); okH=kh.ok; okS=ks.ok; dk=kh.ok?kh:ks; }
      const g=Math.max(okH?hold:-Infinity, okS?stream:-Infinity); if(!isFinite(g)) continue;
      if(!best || g>best.g) best={drop:d,gW,gWt,gR,g,kind:(okH && (hold>=stream || !okS))?'hold':'stream',pr,use:t.ug.get(c.id)||0,ds:lr.ds,dropWhy:dk};
    }
    if(!best) continue;
    rows.push(Object.assign({p:c,gl,wd,il:(!best.drop && !out.free && out.ilMove)?out.ilMove.id:null},best));
  }
  rows.sort((a,b)=>b.g-a.g);
  // out players ride along with the 40 best fit players. They never push one out and never count as a similar player sitting there
  const top=rows.filter(r=>!r.away).slice(0,40).concat(rows.filter(r=>r.away).slice(0,10));
  const urgent=mine.filter(p=>(prot.has(p.id) || tierKey(p)==='trade') && (isOut(p)));
  for(const r of top){
    const p=r.p, b=p.b; let need=100*(1-Math.exp(-Math.max(0,r.g)/3.5)); const why=[];
    if(p.role==='up'){ need+=6; why.push('minutes are up'); } else if(glUp(p)){ need+=4; why.push('minutes are up over his last '+p.gl.n+' games'); } else if((p.g14>=3 && !p.l14null && (p.m14||0)>=28) || (p.gp<3 && p.mpNoDepth>=28)){ need+=4; why.push('steady starter minutes'); }
    if(p.v14!=null && p.g14>=3 && p.role!=='up' && p.v14-p.val>4){ need-=6; why.push('hot stretch without extra minutes'); }
    // 26.37. The riser read feeds the pickup score. A real riser moves up, a fill in, a pinned or a fake riser moves down, a cooling player a little
    { const rs=riseOf(ctx,p); if(rs && rs.dir==='up'){ need+=6; why.push('rising for real'); } else if(rs && (rs.dir==='fill'||rs.dir==='watch'||rs.dir==='fake')){ need-=6+(p.role==='up'?6:glUp(p)?4:0); why.push(rs.dir==='fill'?'filling in for an injured starter':rs.dir==='watch'?'rose while a teammate sat, pinned':'faded once the team was healthy'); } else if(rs && rs.dir==='down'){ need-=4; why.push('cooling'); } }
    r.josh=0; if(b && b.josh){ const yr=p.cur||p.pre||200; if(yr-b.josh>=25){ need+=6; r.josh=1; } else if(b.josh-yr>=30){ need-=6; r.josh=-1; } }
    if(b && (b.upside||b.gem)) need+=3;
    r.cover=null; for(const u of urgent){ if(u.pos.some(x=>p.pos.includes(x))){ need+=8; r.cover=u; break; } }
    const sim=r.away?0:top.filter(o=>o!==r && !o.away && o.g>=0.8*r.g && r.g>0.3).length; r.sim=sim; if(sim>=4) need-=8; else if(sim>=2) need-=4;
    // a waiver date before today means he has cleared and is a free agent. On the clear day itself he still shows as a waiver claim, Vikas Oct 28 2026,
    // because the nightly scan reads Yahoo before the claims run and another manager may claim him first
    if(r.wd && r.wd<ctx.now.date) r.wd=null;
    r.waiver=!!r.wd || p.fa==='W'; if(r.waiver) need-=6;
    if(out.adds<=0) need-=20; else if(out.adds===1 && ctx.pdays.length>=4) need-=4;
    if(out.wait>2) need-=Math.min(15,3*(out.wait-2));
    { const bd=r.away?r.later:r.drop; r.bal=balance(ctx,bd?[bd]:[],[p]); } need*=r.bal.mult;
    r.need=clamp(Math.round(need),0,99);
    const dc=r.pr.map((x,c)=>100*(x-bp[c])); r.dc=dc;
    const bestCat=dc.map((v,c)=>[v,c]).sort((a,b)=>b[0]-a[0])[0];
    // what the pickup is for. A card can carry both labels. Stream for games when the week alone moves by 2 points or more or the score came from the week,
    // Keep long term when your season gets better with him or the score came from the hold reading
    r.pure=!r.away && !r.cover && r.kind==='stream' && r.gR<0.2;
    // the label of the reading that gave the score is always there, so the chips never disagree with the words on the card
    r.labels=[]; if(!r.away && (r.gW>=2 || r.kind==='stream')) r.labels.push('Stream for games'); if(r.gR>=0.3 || r.kind==='hold') r.labels.push('Keep long term');
    // 26.52. A long term add has to be rising or steady. Losing minutes never reads as a keep, and a hot streak on the same minutes or a fill in is a stream only
    { const tl=trendLab(p), fillIn=!!p.fill || (riseOf(ctx,p)||{}).dir==='fill'; r.trendCap='';
      if(tl==='losing minutes' || tl==='hot' || tl==='more minutes, output down' || fillIn){ const i=r.labels.indexOf('Keep long term'); if(i>=0 && !r.away){ r.labels.splice(i,1); if(!r.labels.length) r.labels.push('Stream for games'); }
        if(r.kind==='hold' && !r.away){ r.trendCap=tl==='losing minutes'?'losing minutes, not a keep':fillIn?'a fill in, a stream only':'a hot streak on the same minutes, a stream only'; } } }
    r.tag=r.away?(r.stash?'Stash on IL':'Out for now'):r.cover?'Covers an injury':(!r.pure&&b&&(b.upside||b.rookie)&&r.gW<0.5)?'Stash for upside':('Boosts '+CATS[bestCat[1]]);
    r.early=r.pure && out.wait>3; if(r.early) r.need=Math.min(r.need,60);
    // the tag cut. Full for a stream, half for a keep, and scaled down for a player ranked inside the top 140. A cut that rounds to under 1 percent is no cut
    r.need0=r.need; r.cut0=tagCut(p); r.share=rankShare(p.seenRank); r.cut=r.cut0*r.share*(r.kind==='stream'?1:0.5); if(Math.round(100*r.cut)<1) r.cut=0; if(r.cut>0) r.need=clamp(Math.round(r.need*(1-r.cut)),0,99);
    // Vikas's rules for the top band. A pure stream tops out at 80. Must add needs a season lift of 1 or more, no loss this week, and proof in real games
    // or a new role, except when it replaces a long term injury. Nothing but an injury fill in reaches it in the first two weeks of the season
    // an injury fill in, either the drop is hurt long term or the add uses the IL spot of a player out 2 weeks or more
    const ilc=(!r.drop && r.il && out.ilMove && r.il===out.ilMove.id)?injClass(ctx,out.ilMove):'';
    r.proof=proofOf(p); r.injRep=!!(r.dropWhy && r.dropWhy.inj) || ilc==='mid' || ilc==='long' || ilc==='season'; const early=ctx.wk.n<=2;
    if(r.kind==='stream' && !(r1(r.gR)>=PICKNOW)) r.need=Math.min(r.need,80);
    r.mustOK=!r.away && !(r.dropWhy && r.dropWhy.soft) && r1(r.gR)>=PICKNOW && r.gW>=0 && (r.injRep || (!early && r.proof)) && trendLab(p)!=='losing minutes';
    if(r.trendCap) r.need=Math.min(r.need,trendLab(p)==='losing minutes'?49:64);
    if(!r.mustOK) r.need=Math.min(r.need,84);
    r.band=r.need>=85?'must':r.need>=65?'strong':r.need>=50?'helps':'skip';
    // a pickup only counts as building the plan when the season, counted the plan's way, really gets better with him on the roster
    const lifts=r.gR>=0.3; r.routes=lifts?rts.filter(R=>pickFits(R,r.ds)):[]; r.built=lifts?pl.build.filter(c=>r.ds[c]>=0.7).sort((x,y)=>r.ds[y]-r.ds[x]):[];
    r.why=why;
  }
  // an out player has to score 50 or more to be listed at all
  out.list=top.filter(r=>r.g>0.05 && !(r.away && r.need<50)).sort((a,b)=>b.need-a.need||b.g-a.g).slice(0,14);   if(!out.list.length && !out.note) out.note=rows.length?'No free agent here adds anything to your week or your season right now.':'No free agent to score right now.';
  return out;
}
/* the waiver wire, the longer term view. A claim takes days to clear and a free agent you add is meant to stay, so these are scored on the rest of the
   season only, counted the way your plan counts cats, so your punt earns nothing. This week's games do not count here, that is the Pickups tab.
   Every player on waivers right now is shown, even one who does not help, with who dropped him and when, so nothing is left out without a word */
const WPICK=1.0;
function waivers(ctx){
  const mine=ctx.ros[ME], prot=myProtected(ctx), active=mine.filter(p=>!isIL(p)), free=Math.max(0,15-active.length);
  const ilUsed=mine.filter(isIL).length, ilOpen=ilUsed+active.filter(p=>isOut(p)).length<2, mineGone=myRecentDrops(ctx);
  const drops=active.filter(p=>!prot.has(p.id) && dropOK(ctx,p,'long',ilOpen).ok), myCn=active.filter(isC).length, pl=planOf(), b0p=planWeekOf(ctx,ctx.view0.prs,pl,false);
  // Vikas, Nov 18 2026, version 26.27. A free player can never make him worse, he can always sit him. The counted 15 is picked by general value, not by his plan, so a
  // pickup could push a better fit for the plan out of the 15 (Huerter pushed Allen out and read minus 2.4). The season lift is the better of the pickup counted and the
  // pickup sitting, and sitting is never read as a gain, only as the cost of the drop
  const liftOne=(inP,outP)=>{ const T=scaleT(seasonTotals(ctx,ME,outP?[outP]:[],inP?[inP]:[]),1/ctx.tweeks), v=myView(ctx,T); return {g:100*(planWeekOf(ctx,v.prs,pl,false)-b0p),ds:v.per.map((x,c)=>100*(x-ctx.view0.per[c]))}; }, sitW=new Map();
  const lift=(inP,outP)=>{ const a=liftOne(inP,outP); if(!inP) return a; const k=outP?outP.id:''; let b=sitW.get(k); if(!b){ b=liftOne(null,outP); sitW.set(k,b); } const sg=Math.min(0,b.g); return sg>a.g+1e-9?{g:sg,ds:b.g<=0?b.ds:b.ds.map(()=>0),sat:true}:a; };
  // the newest drop of each player in the league's transaction lines, which come newest first
  const by={}; (ctx.scan.tx||[]).forEach(t=>String(t[2]||'').split(',').forEach(x=>{ if(x[0]==='-'){ const id=x.slice(1); if(!by[id]) by[id]={team:String(t[1]),day:String(t[0])}; } }));
  // 26.54. An out player whose return date is today, or passed in the last week, or whose news lists him day to day, has a day back (backDay) but no date still ahead.
  // He used to be left off the list (7 available players on Dec 18). Only an out player with no date at all is left off now, and those are named in outNoDate
  const cands=ctx.avail.filter(p=>p.proj && p.team && (!isOut(p) || p.ret || p.backDay) && !mineGone.has(p.id));
  const rows=[];
  for(const c of cands){
    let best=null;
    for(const d of (free>0?[null]:drops)){ if(d && isC(d) && !isC(c) && myCn<=3) continue; const l=lift(c,d); if(!best || l.g>best.gR) best={drop:d,gR:l.g,ds:l.ds}; }
    if(!best) continue;
    const wd0=waiverDate(c.fa), wd=wd0 && wd0>=ctx.now.date?wd0:null, onW=!!wd || c.fa==='W';
    const r=Object.assign({p:c,wd,waiver:onW,by:by[c.id]||null},best); r.dropWhy=best.drop?dropOK(ctx,best.drop,'long',ilOpen):null;
    let need=100*(1-Math.exp(-Math.max(0,r.gR)/3.5)); const b=c.b; r.josh=0;
    if(b && b.josh){ const yr=c.cur||c.pre||200; if(yr-b.josh>=25){ need+=6; r.josh=1; } else if(b.josh-yr>=30){ need-=6; r.josh=-1; } }
    r.cut=tagCut(c)*rankShare(c.seenRank)*0.5; if(Math.round(100*r.cut)<1) r.cut=0; if(r.cut>0) need*=1-r.cut;
    r.need=clamp(Math.round(need),0,99); r.band=r.gR>=1.5?'strong':r.gR>=0.7?'helps':r.gR>=0.3?'small':'none';
    r.built=r.gR>=0.3?pl.build.filter(k=>r.ds[k]>=0.7).sort((x,y)=>r.ds[y]-r.ds[x]):[];
    r.hurt=pl.lock.concat(pl.build).filter(k=>r.ds[k]<=-0.7);
    rows.push(r);
  }
  // the call on each player. Pick up now only when the season lift is worth a roster spot and does not hang on minutes he has not shown yet.
  // A player with no real games yet who is not a starter on the depth chart is tested again at lower minutes, to find the minutes he needs.
  // If he clears the bar even at 18 minutes the minutes do not matter. Otherwise the card says Watch and names the minutes to look for
  const setMp=(p,mp)=>{ const o=p.proj, f=mp/o.mp, q={}; for(const k in o) q[k]=typeof o[k]==='number'?o[k]*f:o[k]; q.mp=mp; p.proj=q; return o; };
  for(const r of rows){ const p=r.p; r.need=null;
    if(r1(r.gR)<WPICK){ r.call='skip'; continue; }
    if(isOut(p)){ r.call='watch'; r.watch='back'; continue; }
    const shown=(p.g14>=3 && p.m14!=null && !p.l14null) || p.ds===0;
    if(shown || !(p.proj.mp>18)){ r.call='pick'; continue; }
    let need=null; const o=p.proj;
    try{ for(let mp=18; mp<=Math.ceil(o.mp); mp+=2){ setMp(p,Math.min(mp,o.mp)); if(lift(p,r.drop).g>=WPICK){ need=Math.min(mp,Math.ceil(o.mp)); break; } p.proj=o; } } finally { p.proj=o; }
    if(need!=null && need<=18) r.call='pick'; else { r.call='watch'; r.watch='mins'; r.need=need||Math.ceil(o.mp); }
  }
  // a pick up now also needs proof in real games or a new role, unless it replaces a long term injury. Nothing else in the first two weeks
  const early=ctx.wk.n<=2;
  for(const r of rows){ if(r.call!=='pick') continue; const inj=!!(r.dropWhy && r.dropWhy.inj); if(inj) continue; if(early){ r.call='watch'; r.watch='early'; } else if(!proofOf(r.p)){ r.call='watch'; r.watch='proof'; } }
  const order={pick:0,watch:1,skip:2};
  rows.sort((a,b)=>order[a.call]-order[b.call] || b.gR-a.gR);
  // players on waivers who cannot be scored still get a line, so you can see the site looked at them
  const inC=new Set(cands), skipped=ctx.avail.filter(p=>!inC.has(p) && !mineGone.has(p.id) && ((waiverDate(p.fa)||'')>ctx.now.date || p.fa==='W')).map(p=>({p,by:by[p.id]||null,why:/^NA$/i.test(p.status||'')||!p.team?'is not with an NBA team right now':isOut(p)?'is out with no return date in the news':'has no projection yet'}));
  return {plan:pl,free,skipped,onW:rows.filter(r=>r.waiver),longer:rows.filter(r=>!r.waiver && r.gR>=0.3).slice(0,10),n:cands.length};
}
/* trade chips. A free agent whose stock is rising, picked up to hold for a week or two and use in a trade, even when he does not fit the plan.
   Six parts, weighted the way Vikas set them on Oct 21. The spike 25, his track record over the last two seasons 20, his role and how long it lasts 20,
   market heat on Yahoo 15, how many managers in the league would pay for him 10, and what he does for you while you hold him 10.
   One game counts 40 percent of a spike, two 60, three 80, four 90 and five or more in full, so one hot night cannot carry a player.
   The drop follows the stream rules, so only a late pick or a waiver pickup that was not just added, never a protected player */
const CHW={spike:25,track:20,role:20,heat:15,appeal:10,fit:10};
const SAMPLE=[0,0.4,0.6,0.8,0.9,1];
let SEASONRANK=null;
function seasonRanks(){ if(SEASONRANK) return SEASONRANK; const one=(P,minG)=>{ const r={}; if(!P) return r; Object.keys(P.p).map(k=>[k,P.p[k]]).filter(x=>Array.isArray(x[1]) && x[1][0]>=minG).map(x=>[x[0],valOf(lineOfPrior(x[1]))]).sort((a,b)=>b[1]-a[1]).forEach((x,i)=>{ r[x[0]]=i+1; }); return r; };
  SEASONRANK={last:one(D.prior,15),two:one(D.prior2,15)}; return SEASONRANK; }
const seasonLine=(P,k)=>{ const a=P&&(P.p[k]||P.p[PALIAS[k]]); return Array.isArray(a)?a:null; };
function chips(ctx){
  const mine=ctx.ros[ME], prot=myProtected(ctx), active=mine.filter(p=>!isIL(p)), ilOpen=mine.filter(isIL).length+active.filter(p=>isOut(p)).length<2, gone=myRecentDrops(ctx);
  const drops=active.filter(p=>!prot.has(p.id) && dropOK(ctx,p,'stream',ilOpen).ok), myCn=active.filter(isC).length, pl=planOf(), b0p=planWeekOf(ctx,ctx.view0.prs,pl,false);
  // Vikas, Nov 18 2026, version 26.27. A free player can never make him worse, he can always sit him. The counted 15 is picked by general value, not by his plan, so a
  // pickup could push a better fit for the plan out of the 15 (Huerter pushed Allen out and read minus 2.4). The season lift is the better of the pickup counted and the
  // pickup sitting, and sitting is never read as a gain, only as the cost of the drop
  const liftOne=(inP,outP)=>{ const T=scaleT(seasonTotals(ctx,ME,outP?[outP]:[],inP?[inP]:[]),1/ctx.tweeks), v=myView(ctx,T); return 100*(planWeekOf(ctx,v.prs,pl,false)-b0p); }, sitC=new Map();
  const lift=(inP,outP)=>{ const a=liftOne(inP,outP); if(!inP) return a; const k=outP?outP.id:''; let b=sitC.get(k); if(b==null){ b=liftOne(null,outP); sitC.set(k,b); } return Math.max(a,Math.min(0,b)); };
  const R=seasonRanks(), prevQ=(D.prev&&D.prev.q)||{}, day=ctx.addDay, now=ctx.now.date;
  const cands=ctx.avail.filter(p=>p.proj && p.team && !isOut(p) && !gone.has(p.id) && p.gp>=1);
  const rows=cands.map(p=>{ const k=B.nkey(p.name), why={};
    // the spike, real games against what he was expected to do
    const w=SAMPLE[Math.min(5,p.gp||0)], base=p.prior?p.prior.mp:p.proj.mp;
    const sv=(p.v14!=null && p.g14>=1)?clamp((p.v14-p.val)/5,0,1):0, sm=(p.m14!=null && p.g14>=1)?clamp((p.m14-base)/8,0,1):0;
    const spike=w*(0.7*sv+0.3*sm);
    // track record, his best of the last two seasons by rank, from games he actually played
    const l1=seasonLine(D.prior,k), l2=seasonLine(D.prior2,k), r1s=R.last[k]||R.last[PALIAS[k]]||null, r2s=R.two[k]||R.two[PALIAS[k]]||null;
    const best=Math.min(r1s||999,r2s||999), track=best<999?clamp((220-best)/180,0,1):0.3;
    // role, the depth chart, more minutes, filling in for a starter, and the news
    let role=p.ds===0?1:p.ds===1?0.6:p.ds===2?0.35:p.ds==null?0.3:0.15; if(p.role==='up') role+=0.25; else if(glUp(p)) role+=0.15; if(glDown(p)) role-=0.1; if(p.fill) role+=0.25;
    if(p.news && !p.news.pre && p.news.dir==='good') role+=0.1; if(p.news && !p.news.pre && p.news.dir==='bad') role-=0.25; role=clamp(role,0,1);
    // market heat, his Yahoo rank this season and whether more teams are picking him up
    const pct=p.pct||0, pq=prevQ[p.id], pct0=Array.isArray(pq)?(pq[1]||0):pct;
    // Yahoo's own rank for this season is noise for the first few games and lags a night behind, so it counts only from his third game
    const heat=0.4*(p.cur && p.gp>=3?clamp((150-p.cur)/140,0,1):0)+0.3*clamp(pct/50,0,1)+0.3*clamp((pct-pct0)/8,0,1);
    // who in the league would pay for him. A manager who counts waiver pickups as nothing is never a buyer
    const z=zLine(p.proj), buyers=[]; if(MG) Object.keys(MG.teams).forEach(t=>{ const m=MG.teams[t]; if(m.noLate) return; let sc=0; if(m.needPos.some(x=>p.pos.indexOf(x)>=0)) sc++; if(m.needCats.some(c=>z[c]>0.5)) sc++; if(m.dislike.indexOf(k)>=0) sc=0; if(sc>0) buyers.push(m.name); });
    const general=clamp((p.proj.pts-8)/14,0,1), appeal=0.5*general+0.5*(MG?Math.min(1,buyers.length/2):0.5);
    const pre=CHW.spike*spike+CHW.track*track+CHW.role*role+CHW.heat*heat+CHW.appeal*appeal;
    return {p,k,spike,track,role,heat,appeal,buyers,pre,l1,l2,r1s,r2s,best,pct,pct0,w}; });
  rows.sort((a,b)=>b.pre-a.pre);
  const top=rows.slice(0,12);
  for(const r of top){ let best=null; for(const d of drops){ if(isC(d) && !isC(r.p) && myCn<=3) continue; const g=lift(r.p,d); if(!best || g>best.g) best={d,g}; }
    // a waiver claim can first play the day he clears, not tonight
    const wd=waiverDate(r.p.fa); r.wd=wd && wd>=now?wd:null; r.day=r.wd && r.wd>day?r.wd:day;
    r.drop=best?best.d:null; r.gR=best?best.g:null; r.tom=playsOn(r.p.team,r.day);
    r.fit=clamp(0.7*clamp(((r.gR==null?-1.5:r.gR)+1.5)/3,0,1)+(r.tom?0.3:0),0,1);
    r.score=Math.round(r.pre+CHW.fit*r.fit);
    const hot=r.spike>=0.35 || r.heat>=0.5;
    // a chip that costs your season more than 2 points to hold is a trade piece at best, never a grab tonight
    r.costly=r.gR!=null && r.gR<-2;
    r.call=(r.score>=60 && hot && r.drop && !r.costly)?'grab':r.score>=45?'watch':'pass';
    r.bail=Math.max(20,Math.round((r.p.m14||r.p.proj.mp)-3)); }
  top.sort((a,b)=>b.score-a.score);
  return {list:top.filter(r=>r.call!=='pass').slice(0,3),all:top,hasMg:!!MG,day}; }
function addsLeft(ctx,week){ const L=D.league, wk=week||ctx.wk, tx=ctx.scan.tx||[]; let used=0;
  tx.forEach(x=>{ if(x[1]!==ME) return; const m=String(x[0]).match(/^([A-Za-z]{3})(\d{1,2})$/); if(!m) return; const mo=MON.indexOf(m[1]); if(mo<0) return; const d=(mo>=7?seasonYear():seasonYear()+1)+'-'+String(mo+1).padStart(2,'0')+'-'+String(+m[2]).padStart(2,'0'); if(d>=wk.start && d<=wk.end) used+=(String(x[2]).match(/\+/g)||[]).length; });
  // an add you marked counts the same way a scanned one does, only when its day falls inside that week
  used+=ST.marks.filter(m=>m.type==='add' && (m.day?(m.day>=wk.start && m.day<=wk.end):(wk.n===ctx.wk.n && ctx.now.date>=wk.start))).length; return Math.max(0,(L.adds||4)-used); }

/* trades */
/* trades. The scoring of every fair offer is the slow part, so it runs in background workers when the browser allows it, one or more opponents to each worker.
   If workers are not available the same scoring runs on the page itself, pausing often so the page still answers taps. Both paths run the very same code */
function tradeEnv(ctx,pl){
  const today=ctx.now.date, pt=planTable(ctx,pl), routes=routeSets(pl), w=ctx.myW, v0=ctx.view0, per0=v0.per, fav0=v0.fav;
  // your gain is the change in your chance to win five or more cats in an average week, counted the way the plan counts cats. The pivot number counts bonus and low cats in full
  const basePlan=planWeekOf(ctx,v0.prs,pl,false), basePiv=planWeekOf(ctx,v0.prs,pl,true);
  // the cats that must hold. Your locks, and once enough build cats are on target, those too
  const guard=pl.lock.concat(pt.set?pl.build.filter(c=>per0[c]>=TARGET):[]);
  // a guarded cat is broken when it ends under its floor. One that is already under its floor is broken when it falls further
  const hit=(c,pa)=>{ const f=floorFor(pl,c); return per0[c]>=f?pa<f:pa<per0[c]-0.01; };
  const shapeOk=d=>{ if(!routes.length || pt.set) return true; for(const R of routes) if(fitsRoute(R,d)) return true; return pl.build.every(c=>d[c]>=-1); };
  // Vikas, Nov 6 2026, version 26.15. Production is the room's business, not the plan's. A deal that gives up points is judged by the room band, which is how the
  // league sees it, and not turned into a pivot. The plan keeps judging cats by win chance. (A production guard was tried here and taken out on his word the same night)
  const myTm=scaleT(seasonTotals(ctx,ME,[],[]),1/ctx.tweeks);
  // Vikas, Nov 5 2026, version 26.13. A player of his who is out, on IL or waiting on a return date is never offered. Tatum is trade only and is not sold while hurt
  const mine=ctx.ros[ME].filter(p=>p.proj && !hurt(p) && !NEVER.has(B.nkey(p.name)) && !(HOLD[B.nkey(p.name)] && today<HOLD[B.nkey(p.name)]) && !noOffer(p,today) && !isIL(p));
  return {today,pt,routes,w,v0,per0,fav0,basePlan,basePiv,guard,hit,shapeOk,mine,spotV:0,pin:'',myTm};
}
// An open roster spot is worth something on its own, and you can open one any day by dropping your least useful player for a streamer.
// So a two for one is credited only for what it adds beyond that, whoever the two outgoing players are
function spotValue(ctx,pl,env){ let b=0; ctx.ros[ME].forEach(p=>{ const k=B.nkey(p.name); if(!(p.proj && !isIL(p) && !NEVER.has(k) && !(HOLD[k] && env.today<HOLD[k]))) return;
  // Vikas, Nov 18 2026, version 26.27. Only a drop that really opens a spot earns a streamer, the same rule as the deals. Dropping a player who sits outside the counted 15 opens nothing
  const T0=seasonTotals(ctx,ME,[p],[]), T=scaleT(T0,1/ctx.tweeks); if(!T0.promoted && openSpots(ctx,ME,[p],[])>0) TK.forEach(q=>T[q]+=ctx.stream[q]); b=Math.max(b,100*(planWeekOf(ctx,myView(ctx,T).prs,pl,false)-env.basePlan)); }); return b; }
/* Vikas, Nov 6 2026, version 26.15. No filler. In a two for two each swap has to stand on its own. When the lesser player you give is worth 25 percent or more
   above the lesser player you get on the box score, that second swap is a straight downgrade bolted on to keep a lock, and the deal is never listed.
   Vikas, Nov 6 2026, version 26.16. And the other way. When the lesser player you get is worth 25 percent or more above the lesser player you give, in the room's
   eyes with the name and the rostered percent counted, that second swap is an insult to him, Larsson for Reid, whatever the totals say. Never listed either.
   The swaps are paired by room score, best for best and lesser for lesser, and every card shows them that way */
function swapsOf(give,get){ const g=give.slice().sort((a,b)=>b.rv-a.rv), r=get.slice().sort((a,b)=>b.rv-a.rv), o=[];
  for(let i=0;i<Math.max(g.length,r.length);i++){ const a=g[i]||null, b=r[i]||null; o.push({give:a,get:b,look:(a&&b)?Math.round(100*a.rv/Math.max(1,b.rv)):null}); } return o; }
/* Vikas, Nov 13 2026, version 26.25. Gap match. He saw Mitchell and Kyrie for Jamal Murray and Duncan Robinson shown as fair and said a step down is fine, but what he
   steps down on one swap has to be about what he steps up on the other, a little here and there. On the room's own scores he stepped up 5.7 from Mitchell to Murray
   and down 14.3 from Kyrie to Robinson. The room total hid that, since the second player counts three quarters and 6 points on a 100 point side reads 6 percent.
   So in a two for two the swaps are paired best for best and lesser for lesser by room score, and the two steps have to cancel within GAP_OK room points either way.
   This takes the place of the flat rule that any second swap 25 percent down on the box score is never listed. The other half of 26.16 stays, a second swap that is
   an insult to him is never listed whatever the totals say. With a manager the notes mark win only the rule guards your side alone, since a deal with him is
   one you make only when you clearly win, so coming out ahead on the swaps does not hide it */
const GAP_OK=3, winOnly=o=>!!(o!=null && MG && MG.teams && MG.teams[o] && MG.teams[o].deal==='win');
function fillerOf(give,get,o){ if(give.length!==2 || get.length!==2) return null;
  const sw=swapsOf(give,get), a=sw[0], b=sw[1], ua=a.get.rv-a.give.rv, ub=b.get.rv-b.give.rv, net=ua+ub;
  if(Math.abs(net)>GAP_OK+1e-9 && !(net>0 && winOnly(o))){ const mixed=(ua>0 && ub<0) || (ua<0 && ub>0), up=ua>0?a:b, dn=ua>0?b:a;
    return {kind:'gap',side:net<0?'you':'them',mixed,a,b,up,dn,stepUp:Math.abs(ua>0?ua:ub),stepDn:Math.abs(ua>0?ub:ua),net:Math.abs(net)}; }
  if(b.get.rv>b.give.rv*FILLER) return {kind:'insult',p:b.give,q:b.get,pct:b.look,side:'them'};
  return null; }
/* Vikas, Nov 16 2026, version 26.26. Draft spot. It is a warning, never a gate. The room score may call first round pick for second round pick fair when the later pick
   is playing like a top player, but he wants to see that he may be paying more than he needs to. Swaps are paired best for best by room score. A swap is flagged
   when the player he gives went in the first five rounds and a full round, 10 picks, or more ahead of the player he gets, or that player was not drafted */
const nthW=n=>n+(n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th');
const draftWarn=(give,get)=>{ const out=[]; swapsOf(give,get).forEach(x=>{ if(!x.give || !x.get) return; const a=pickOf[B.nkey(x.give.name)], b=pickOf[B.nkey(x.get.name)]; if(a && a<=50 && (!b || b-a>=10)) out.push(x.give.name+' went '+nthW(a)+' in your draft and '+x.get.name+(b?' went '+nthW(b):' was not drafted')+', so you may be paying more than you need to on draft spot'); }); return out; };
const fillerWords=f=>{ if(f.kind==='insult') return 'the second swap, '+f.p.name+' for '+f.q.name+', is an insult to him, '+f.p.name+' is '+f.pct+' percent of '+f.q.name+' in the room\'s eyes, so this is never listed';
  if(f.mixed) return 'the swaps do not match, you step up '+r1(f.stepUp)+' room points from '+f.up.give.name+' to '+f.up.get.name+' and step down '+(f.side==='you'?'':'only ')+r1(f.stepDn)+' from '+f.dn.give.name+' to '+f.dn.get.name+', '+
    (f.side==='you'?r1(f.net)+' more than you get back':'so he comes out '+r1(f.net)+' short')+', and this is never listed';
  return 'the swaps do not match, '+f.a.give.name+' for '+f.a.get.name+' and '+f.b.give.name+' for '+f.b.get.name+' both lean '+(f.side==='you'?'his':'your')+' way, '+r1(f.net)+' room points in all, and this is never listed'; };
const combos2=(arr,k)=>{ if(k===1) return arr.map(x=>[x]); const o=[]; for(let i=0;i<arr.length;i++) for(let j=i+1;j<arr.length;j++) o.push([arr[i],arr[j]]); return o; };
// by Josh's overall ranks, do you give up clearly more than you get. Such a deal is never shown, so it is not scored either
// Vikas, Nov 6 2026, version 26.16. soft widens the losing margin by half, for a deal that fits the manager's notes
const joshSide=(give,get,soft)=>{ const gJ=dw(give.map(p=>p.jv)), rJ=dw(get.map(p=>p.jv)), j=rJ-gJ, m=soft?1.5:1; return j<-m*Math.max(6,0.2*gJ)?'lose':j>Math.max(4,0.15*Math.max(gJ,rJ))?'win':'even'; };
function* scoreOffers(ctx,pl,env,opps){
  const {w,per0,basePlan,basePiv,guard,hit,shapeOk,pt}=env, gives={1:combos2(env.mine,1),2:combos2(env.mine,2)}, out=[], seenBy={}; let seen=0;
  // Vikas, Nov 6 2026, version 26.16. One for two. You get two players for one, so one of yours is dropped to make room, your least useful player that the drop rules
  // allow, the same rule as a long term pickup. The keep list, the tiers and injuries all hold. The deal is scored with that drop made, and the card names him
  const clock=()=>(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now(); let t0=clock();
  const viewOf=prs=>{ const per=new Array(9).fill(0), fav=new Array(9).fill(0); let weekN=0; for(const x in prs){ const pr=prs[x]; weekN+=w[x]*pWin5(pr); for(let c=0;c<9;c++){ per[c]+=w[x]*pr[c]; if(pr[c]>0.5) fav[c]++; } } return {per,fav,weekN}; };
  for(const o of opps){
    const their=ctx.ros[o].filter(p=>p.proj), gets={1:combos2(their,1),2:combos2(their,2)};
    // Vikas, Nov 5 2026, version 26.13. The player they drop in a two for one is an active player, never one on their IL, and nobody when they have an open spot
    const worst=their.filter(p=>!isIL(p)).sort((a,b)=>(a.val+14)*(ctx.ug[a.id]||0)-(b.val+14)*(ctx.ug[b.id]||0)), thAct=ctx.ros[o].filter(p=>!isIL(p)).length;
    const myCs=ctx.ros[ME].filter(isCA).length, thCs=ctx.ros[o].filter(isCA).length; let k=0;
    for(const sh of [[1,1],[2,2],[2,1],[1,2]]){
      for(const give of gives[sh[0]]) for(const get of gets[sh[1]]){
        // it has to look fair to them before anything else. Nothing here asks whether it really helps them.
        // Two checks. Face value, the box score and the name, which is how most managers judge a trade, and the value scale, which also carries the draft and Josh.
        // An offer that would insult them on face value is never scored at all
        // Vikas, Nov 6 2026, version 26.16. A deal that fits his notes needs 4 points less on the value scale and may lose a little more by Josh. Nothing else softens
        // Vikas, Nov 16 2026, version 26.26. The room score is the one fairness test. The box score check and the value scale are still worked out for the card, but neither hides a deal
        const fit=fitOf(o,give,get,null), fair=softFair(fairOf(give,get),fit);
        const face=faceOf(give,get);
        // Vikas, Nov 5 2026, version 26.14. The room. A deal the room would veto as unfair to Vikas, a star for parts, or one far too light for them is never scored at all
        const room=roomOf(give,get); if(room.veto || room.star || room.over || room.look<ROOM_LIST_LO) continue;
        if(fillerOf(give,get,o)) continue;
        // one for two. The drop is your least useful player the drop rules allow who is not in the deal. No such player, no deal
        const oneTwo=sh[0]<sh[1]; let myCut=null;
        if(myCs-give.filter(isCA).length+get.filter(isCA).length<3) continue;
        if(thCs-get.filter(isCA).length+give.filter(isCA).length<2) continue;
        if(joshSide(give,get,fit&&fit.on)==='lose') continue;
        if(!askOK(give,get)) continue;
        seen++; seenBy[sh[0]+'for'+sh[1]]=(seenBy[sh[0]+'for'+sh[1]]||0)+1;
        if(clock()-t0>40){ yield seen; t0=clock(); }
        // every offer that gets this far is scored exactly, with both teams' daily lineups set again for the new rosters. No shortcut decides what is dropped
        const two=sh[0]>sh[1]; let cut=null, credit=0;
        if(two) cut=thAct>=ACTIVE?(worst.find(p=>!get.includes(p))||null):null;
        // the streamer and the open spot credit apply only when the spot is really open. When his own bench fills it (seasonTotals promoted a player sitting out) neither applies
        const T0=seasonTotals(ctx,ME,give,get), Tm=scaleT(T0,1/ctx.tweeks), streamed=two && !T0.promoted && openSpots(ctx,ME,give,get)>0;
        // 26.59. The man who leaves is the one the best 15 leaves out. When that is one of the two he gets, the second player adds nothing and the deal is not listed
        if(oneTwo){ myCut=roomDrop(ctx,T0,give,get); if(myCut && (get.includes(myCut) || tierKey(myCut)==='trade' || KEEP.has(B.nkey(myCut.name)))) continue; if(myCut && myCs-give.filter(isCA).length+get.filter(isCA).length-(isCA(myCut)?1:0)<3) continue; } if(streamed){ const s=ctx.stream; TK.forEach(q=>Tm[q]+=s[q]); credit=env.spotV; }
        // your chance against every other team is known once your side is set. Against this team it can be at most 100 percent, so an offer that cannot reach the bar even then is dropped here
        const prs={}; let sP=0, sV=0;
        for(const x in w){ if(x===o) continue; const pr=catProbs(Tm,ctx.typ[x],ctx.u,ctx.up,SEACAL); prs[x]=pr; sP+=w[x]*pWin5(planPr(pr,ctx.vs0[x],pl,false)); sV+=w[x]*pWin5(planPr(pr,ctx.vs0[x],pl,true)); }
        if(100*(sP+w[o]-basePlan)-credit<0.3 && 100*(sV+w[o]-basePiv)-credit<0.3) continue;
        const T0o=seasonTotals(ctx,o,get,give,{[ME]:Tm}), To=scaleT(T0o,1/ctx.tweeks);
        // in a one for two they are left with an open spot, filled with a streamer, the same as the bigger ask. Version 26.27, only when the spot really opens
        if(oneTwo && !T0o.promoted && openSpots(ctx,o,get,give)>0) TK.forEach(q=>To[q]+=ctx.stream[q]);
        const pro=catProbs(Tm,To,ctx.u,ctx.up,SEACAL); prs[o]=pro;
        const planGain=100*(sP+w[o]*pWin5(planPr(pro,ctx.vs0[o],pl,false))-basePlan)-credit, pivGain=100*(sV+w[o]*pWin5(planPr(pro,ctx.vs0[o],pl,true))-basePiv)-credit;
        if(planGain<0.3 && pivGain<0.3) continue;
        const v=viewOf(prs), dme=v.per.map((x,c)=>100*(x-per0[c]));
        const broke=guard.filter(c=>hit(c,v.per[c],v.fav[c]));
        // On plan means no guarded cat breaks and the trade builds toward a route or at least leaves the build cats alone.
        // A pivot gives up one guarded cat, or leans on a cat the plan counts low. More than one broken cat is a rebuild and only shows at a critical moment.
        // The two numbers above only decide what is kept. A pivot's real gain is worked out later, under the exact plan it would turn into
        let kind=null;
        if(!broke.length){ if(planGain>=0.3 && (shapeOk(dme) || (env.pin && pinKey(o,give,get)===env.pin))) kind='plan'; else if(pivGain>=0.3 && pivGain>planGain+0.5) kind='pivot'; }
        else if(broke.length===1) kind='pivot';
        else if(pt.critical) kind='rebuild';
        if(!kind) continue;
        // listed only when it is fair on face value and the value scale does not call it more than a little light. Anything else is a long shot for the By manager tab.
        // A near miss on both is an opening ask, a place to start talking that you fall back from
        const ok2=room.ok, opening=!ok2 && room.light && room.look>=ROOM_LO-0.04;
        out.push({o,k:k++,give,get,fair,face,room,fit,ratio:face.look,planGain,pivGain,myGain:kind==='plan'?planGain:pivGain,weekN:v.weekN,per:v.per,fav:v.fav,dme,broke,kind,cut,myCut,credit,two,oneTwo,streamed,Tm,To,ask:!ok2,str:!ok2 && !opening});
      }
    }
  }
  return {out,seen,seenBy};
}
let LIVEW=[];
function trades(ctx,done,live){
  LIVEW.forEach(x=>{ try{ x.terminate(); }catch(e){} }); LIVEW=[];
  const pl=planOf(), env=tradeEnv(ctx,pl), {pt,routes,per0,basePlan,guard,hit}=env;
  const res={list:[],pivots:[],routes:[],alt:[],count:0,kept:0,hidden:0,pass:0,base:ctx.base[ME],plan:pl,pt,how:''}; const L=D.league;
  if(L.tradeDeadline && env.today>L.tradeDeadline){ res.note='The trade deadline has passed.'; done(res); return; }
  const opps=Object.keys(ctx.ros).filter(t=>t!==ME && !noDealT(t,env.today));
  const W={}; Object.keys(ctx.ros).forEach(t=>W[t]=oppWeights(ctx,t));
  env.spotV=spotValue(ctx,pl,env); env.pin=(!pl.start && typeof ST.pin==='string')?ST.pin:'';
  let out=[], seen=0, seenBy={};
  // the plan a pivot would turn into, with its own starting point and its own value for an open roster spot. Worked out once for each new plan
  const npc={}; const newPlan=roles=>{ const k=roles.join(','); if(!npc[k]){ const np=mkPlan(roles), base=planWeekOf(ctx,env.v0.prs,np,false); npc[k]={pl:np,base,spot:spotValue(ctx,np,{today:env.today,basePlan:base})}; } return npc[k]; };
  // the full picture for an offer that passed, from the totals already worked out for it
  const exact=t=>{
    const o=t.o, typ=Object.assign({},ctx.typ); typ[ME]=t.Tm; typ[o]=t.To; const so=strength(ctx,o,typ);
    t.oGain=100*(so.week-ctx.base[o].week); t.dop=so.per.map((x,c)=>100*(x-ctx.base[o].per[c])); t.oafter=so.week; t.after=t.weekN;
    // Vikas, Nov 6 2026, version 26.16. The full profile fit, now that their change in each cat is known
    t.fit=fitOf(o,t.give,t.get,t.dop); t.swaps=swapsOf(t.give,t.get);
    const over={}; over[ME]=t.Tm; t.orank=ctx.rank[o].slice(); t.orankA=t.orank.map((r,c)=>rankIn(ctx,o,t.To,c,over));
    const f=flipNet(per0,t.per,pl.w); t.up=f.up; t.dn=f.dn;
    // the cats they are short in. A trade that helps one of those is easier to sell
    const weak=[]; for(let c=0;c<9;c++) if(ctx.base[o].per[c]<0.45 || ctx.rank[o][c]>=7) weak.push(c);
    t.weakHelp=weak.filter(c=>t.dop[c]>=1.5).sort((a,b)=>t.dop[b]-t.dop[a]);
    // their week in each cat before and after, for the sell lines. Percent cats as a share, turnovers as a negative so up is always better
    t.owk=[]; for(let c=0;c<9;c++) t.owk.push([catVal(ctx.typ[o],c),catVal(t.To,c)]);
    // their roster shape before and after. Centers, guards and forwards
    const shp=(f)=>{ const b=ctx.ros[o].filter(f).length; return [b,b-t.get.filter(f).length+t.give.filter(f).length-(t.cut&&f(t.cut)?1:0)]; };
    t.oC=shp(isCA); t.oGd=shp(p=>p.pos.some(x=>x==='PG'||x==='SG'||x==='G')); t.oFw=shp(p=>p.pos.some(x=>x==='SF'||x==='PF'||x==='F'));
    t.built=pl.build.filter(c=>t.dme[c]>=2).sort((a,b)=>t.dme[b]-t.dme[a]); t.spent=guard.filter(c=>t.dme[c]<=-1.5).sort((a,b)=>t.dme[a]-t.dme[b]);
    t.routes=routes.filter(R=>fitsRoute(R,t.dme));
    if(t.kind!=='plan'){ // the plan this trade would turn into. The cat that breaks becomes a swing cat. A low or bonus cat that jumps becomes a build cat
      const nr=pl.roles.slice(); t.broke.forEach(c=>{ nr[c]='swing'; }); let bc=-1, bv=5; for(let c=0;c<9;c++) if((pl.roles[c]==='bonus'||pl.roles[c]==='low') && t.dme[c]>=bv){ bv=t.dme[c]; bc=c; } if(bc>=0) nr[bc]='build'; t.newRoles=nr; t.target=bc;
      // the gain shown for a pivot is the gain under that new plan, the same number you would see after tapping Make this my plan
      const np=newPlan(nr), ov={}; ov[o]=t.To; t.myGain=100*(planWeekOf(ctx,myView(ctx,t.Tm,ov).prs,np.pl,false)-np.base)-(t.streamed?np.spot:0); }
  };
  const score=t=>{
    const top=t.get.some(p=>(pickOf[B.nkey(p.name)]||99)<=20 || LEGEND.has(B.nkey(p.name))); t.top=top;
    const gJ=dw(t.give.map(p=>p.jv)), rJ=dw(t.get.map(p=>p.jv)); t.josh=rJ-gJ; t.jside=joshSide(t.give,t.get);
    t.bal=balance(ctx,t.give,t.get);
    // how hard the sell is. It starts from how the deal looks to them, gets easier if you give the clearly best player, then gets harder if they give the best player, if you ask for a player they prize,
    // if it does nothing for a cat they are short in, or if they would have to drop someone. Two weak cats helped makes it easier
    // judged on face value, the box score and the name, which is what the other manager actually looks at
    const fc=t.face||faceOf(t.give,t.get); t.face=fc; t.overpay=overpay(t.give,t.get,t.fair,fc);
    // Vikas, Nov 5 2026, version 26.14. The room view sits beside face value. Easy sell needs 100 to 106 their way on both, a fair ask needs both inside the fair band,
    // and over 106 their way on either is an overpay the room may veto, which is never called fair however good it is for his cats
    const rm=t.room||roomOf(t.give,t.get); t.room=rm;
    const look=rm.look; let lv=rm.easy?2:rm.ok?1:0; if(fc.mine===2) lv++; if(fc.best===2) lv--; if(top) lv--; if(!t.weakHelp.length) lv--; if(t.cut) lv--;
    // helping two cats they are short in only makes the sell easier when the deal does not leave their team clearly worse
    // their change is judged the way the card shows it, to one decimal, so a card never says 5 points under an easy sell chip
    const og=Math.round(10*t.oGain)/10, bonus=t.weakHelp.length>=2 && look>=1.02, was=lv+(bonus?1:0);
    if(bonus && og>-2) lv++;
    // three things hold the tag at a fair ask at best. They are caps, not steps down, so they never stack and push a decent deal to a hard sell.
    // Player for player. When the best player on each side is within 15 percent and they clearly lose the second pair, a manager feels he lost the deal whatever the totals say.
    // Damage. A deal that costs their team 5 points or more is noticed by any manager who checks his cats.
    // Bench swaps. When every player in the deal is bench level the value scale can not tell them apart well, and managers go by their own read
    const gs=t.give.slice().sort((a,b)=>b.fv-a.fv), rs=t.get.slice().sort((a,b)=>b.fv-a.fv); t.sellWhy=[];
    if(gs.length>=2 && rs.length>=2 && Math.max(gs[0].fv,rs[0].fv)<=1.15*Math.min(gs[0].fv,rs[0].fv) && rs[1].fv>=1.25*gs[1].fv) t.sellWhy.push('player for player they lose '+rs[1].name+' for '+gs[1].name);
    if(og<=-5) t.sellWhy.push('the deal costs their team 5 points or more');
    if(t.give.concat(t.get).every(p=>p.mv<=BENCHV && p.fv<(ctx.fvSolid||25))) t.sellWhy.push('every player in it is bench level, where managers trust their own read');
    if(t.sellWhy.length && lv>1) lv=1;
    // the card only gives a reason when these rules are what took the tag down from easy. A deal that was never easy for other reasons says nothing here
    if(!(was>=2 && lv<2)) t.sellWhy=[]; else if(!t.sellWhy.length) t.sellWhy.push('it leaves their team 2 points or more worse');
    // an easy sell has to be 100 to 106 their way on the room view as well, whatever else lifted it
    if(lv>=2 && !(rm.easy && look>=1.0)) lv=1;
    // over 106 their way on the box score or the room view is an overpay, its own tag. The room may veto it, so it is never fair and never easy
    t.roomOver=look>ROOM_HI || rm.over;
    t.sell=t.roomOver?'over':rm.light?'hard':lv>=2?'easy':lv>=1?'fair':'hard'; t.acc=t.sell==='easy'?0.75:t.sell==='fair'?0.5:t.sell==='over'?0.6:0.3;
    t.steal=t.oGain<=-0.5;
    // listed by your gain. A hard sell is marked down by half so it sits lower, a fair ask by 10 percent, an overpay by 60 percent. Position balance moves the score 5 to 8 percent.
    // Value you hand over beyond an even deal counts a little against a trade, and value you get back beyond it counts a little for it, so of two equal gains the cheaper one leads
    t.over=t.fair.A-t.fair.B; t.score=(t.myGain-0.03*t.over)*(t.sell==='easy'?1:t.sell==='fair'?0.9:t.sell==='over'?0.4:0.5)*t.bal.mult;
    // Vikas, Nov 6 2026, version 26.15. Buying high costs a deal 15 percent of its place in the list, a chip alone was not enough
    if(t.get.some(buyHigh)) t.score*=0.85;
    // Vikas, Nov 6 2026, version 26.16. A deal that fits his notes sits higher, up to half again at a perfect fit
    if(t.fit && t.fit.fit>0) t.score*=1+t.fit.fit/200;
    // Vikas, Nov 4 2026. Taking on two or more injury prone players is a real risk the season numbers do not fully show, so such a deal sits 30 percent lower
    t.prone=t.get.filter(p=>p.prone && p.prone.on).length; if(t.prone>=2) t.score*=0.7;
  };
  // two trades with two different teams, scored together exactly
  const both=(a,b)=>{ const give=a.give.concat(a.myCut?[a.myCut]:[]).concat(b.give).concat(b.myCut?[b.myCut]:[]), get=a.get.concat(b.get), k=(a.two?1:0)+(b.two?1:0);
    if(new Set(give.map(p=>p.id)).size!==give.length) return null;
    if(ctx.ros[ME].filter(isCA).length-give.filter(isCA).length+get.filter(isCA).length<3) return null;
    const T0=seasonTotals(ctx,ME,give,get), Tm=scaleT(T0,1/ctx.tweeks), ks=Math.min(openSpots(ctx,ME,give,get),Math.max(0,k-(T0.promoted||0))); for(let i=0;i<ks;i++) TK.forEach(q=>Tm[q]+=ctx.stream[q]);
    const over={}; over[a.o]=a.To; over[b.o]=b.To; const v=myView(ctx,Tm,over);
    if(guard.some(c=>hit(c,v.per[c],v.fav[c]))) return null;
    return {a,b,gain:100*(planWeekOf(ctx,v.prs,pl,false)-basePlan)-ks*env.spotV,per:v.per,weekN:v.weekN}; };
  const finish=()=>{
    out.sort((a,b)=>opps.indexOf(a.o)-opps.indexOf(b.o)||a.k-b.k);
    out.forEach(t=>{ exact(t); score(t); });
    // Vikas, Nov 4 and 5 2026, versions 26.12 and 26.13. The manager notes rule deals out before any list is picked, so Best trades, the pivots, the routes and
    // By manager all agree. Out are a deal a note rules out (a player he will not trade, no room for two for one, he calls out light offers, he already said no),
    // a deal that asks for a player he rates highly unless it clearly favors him on the box score (110 percent or more), and a deal that hands you two or more injury prone players
    const noteOut=t=>{ if(t.prone>=2) return true; const g=mgOf(t); if(g && g.force && !g.yes) return true; const m=MG && MG.teams[t.o]; if(m && m.deal==='win' && t.myGain<WIN_ONLY) return true; if(m && m.prize.length && t.get.some(p=>m.prize.indexOf(B.nkey(p.name))>=0) && !(t.face && t.face.look>=1.10)) return true; return false; };
    const ok=t=>t.jside!=='lose' && !noteOut(t), byScore=(a,b)=>b.score-a.score||b.myGain-a.myGain, byGain=(a,b)=>b.myGain-a.myGain;
    res.cutByNotes=out.filter(t=>t.kind==='plan' && !t.ask && t.jside!=='lose' && noteOut(t)).length;
    const planAll=out.filter(t=>t.kind==='plan' && !t.ask && ok(t)).sort(byScore), pivAll=out.filter(t=>t.kind!=='plan' && !t.ask && ok(t) && t.myGain>=0.3 && t.newRoles.join()!==pl.roles.join()).sort(byScore);
    // opening asks. Offers that look a little light to them. They are never listed. A card may name one as the place to start
    const askAll=out.filter(t=>t.ask && !t.str && t.kind==='plan' && ok(t) && t.myGain>=0.3).sort(byGain);
    // a weaker version of a deal with the same team. You give at least as much, get no more, and gain no more
    const idl=a=>a.map(p=>p.id), within=(a,b)=>a.every(x=>b.indexOf(x)>=0);
    const beaten=u=>planAll.some(v=>v!==u && v.o===u.o && v.myGain>=u.myGain-0.05 && (v.give.length<u.give.length || v.get.length>u.get.length) && within(idl(v.give),idl(u.give)) && within(idl(u.get),idl(v.get)));
    const bestPlan=planAll.reduce((m,t)=>Math.max(m,t.myGain),0);
    // perTeam caps how many deals one manager can fill. You can only make one deal with him at a time, so the main list spreads across the league
    const pick=(list,max,key,perTeam)=>{ const s2={}, shape={}, team={}, o=[]; for(const t of list){ const k=key(t); if(s2[k]) continue; const sk=t.give.length+'for'+t.get.length; if((shape[sk]||0)>=6) continue; if(perTeam && (team[t.o]||0)>=perTeam) continue; s2[k]=1; shape[sk]=(shape[sk]||0)+1; team[t.o]=(team[t.o]||0)+1; o.push(t); if(o.length>=max) break; } return o; };
    const gk=t=>t.o+'|'+t.get.map(p=>p.id).sort().join('+');
    res.list=pick(planAll.filter(t=>!beaten(t)),14,gk,3);
    // the trade behind the pivot you adopted leads the list, even when its sell is hard or it costs a build cat
    const pinT=env.pin?out.find(t=>t.kind==='plan' && !t.ask && pinKey(t.o,t.give,t.get)===env.pin):null; if(pinT){ pinT.pinned=true; res.list=[pinT].concat(res.list.filter(t=>t!==pinT)).slice(0,14); }
    // a pivot has to beat the best trade that stays on plan by 2 points or more, or it is not worth changing course for
    res.pivots=pick(pivAll.filter(t=>t.myGain>=bestPlan+2),6,t=>t.broke.join('+')+'|'+(t.target==null?'':t.target)+'|'+gk(t));
    res.bestPlan=bestPlan;
    // the routes. For each one, the best trade that stays on plan, the best two trades with two teams scored together, and failing that the best pivot that would open it.
    // A trade is picked for a route by how close it leaves that route's cats to the target, not by gains elsewhere. short is the points still missing, added over the route's cats.
    // It is compared in whole points, so trades that leave a route equally close, or both on target, are split by the bigger gain
    const short=(R,per)=>R.reduce((s,c)=>s+Math.max(0,TARGET-per[c]),0);
    res.routes=routes.map(R=>{ const pp=per=>-Math.round(100*short(R,per)), byProg=(x,y)=>pp(y.per)-pp(x.per)||y.myGain-x.myGain;
      const a=planAll.filter(t=>fitsRoute(R,t.dme)).sort(byProg), b=pivAll.filter(t=>fitsRoute(R,t.dme)).sort(byProg);
      // 26.59. A deal his own checks reject never shows here either
      const good=t=>{ if(t._ok==null){ const f=floorOf(t.o,t.give,t.get); t._ok=!edgeBad(f) && !floorGone(f); } return t._ok; };
      const best=a.slice(0,40).find(good)||null; let pair=null;
      // pairs are tried among the trades that leave this route closest to the target and the ones that gain the most, up to 28 in all
      const pickN=(list,max)=>{ const s2={}, o=[]; for(const t of list){ const k=gk(t); if(s2[k]) continue; s2[k]=1; o.push(t); if(o.length>=max) break; } return o; };
      const ag=a.slice(0,40).concat(a.slice().sort(byGain).slice(0,40)).filter((t,i,l)=>l.indexOf(t)===i).filter(good), top=pickN(ag,14); pickN(ag.slice().sort(byGain),14).forEach(t=>{ if(top.indexOf(t)<0) top.push(t); });
      for(let i=0;i<top.length;i++) for(let j=i+1;j<top.length;j++){ if(top[i].o===top[j].o) continue; const x=both(top[i],top[j]); if(x && x.gain>=0.3 && fitsRoute(R,x.per.map((p,c)=>100*(p-per0[c]))) && (!pair || pp(x.per)>pp(pair.per) || (pp(x.per)===pp(pair.per) && x.gain>pair.gain))) pair=x; }
      // two trades are shown only when they get the route further than the best single trade, or just as far for a clearly bigger gain
      if(pair && best && !(pp(pair.per)>pp(best.per) || (pp(pair.per)===pp(best.per) && pair.gain>best.myGain+0.3))) pair=null;
      const via=!best && b.length?b[0]:null, g=pair?pair.gain:best?best.myGain:null, perA=pair?pair.per:best?best.per:via?via.per:null;
      return {R,now:R.map(c=>per0[c]),sum:R.reduce((s,c)=>s+per0[c],0),best,pair,via,gain:g,reach:perA?R.map(c=>perA[c]):null,week:g!=null?basePlan+g/100:null,n:a.length,short:short(R,(best||pair)?perA:per0)}; });
    // the leading route is the one that ends closest to the target after its best fair trade or pair of trades. Routes within one point of each other count as tied, and a tie goes to the bigger gain
    let lead=null; res.routes.forEach(r=>{ if(!lead || r.short<lead.short-0.01 || (Math.abs(r.short-lead.short)<=0.01 && (r.gain||0)>(lead.gain||0))) lead=r; });
    res.routes.forEach(r=>{ r.lead=r===lead; }); res.lead=lead?lead.R:null;
    const hurt=ctx.ros[ME].filter(p=>(isOut(p)||p.ret) && p.val>0 && myProtected(ctx).has(p.id));
    // Do this now is rare. It needs an easy sell and either a very large gain or a key player of yours being out
    res.list.forEach((t,i)=>{ t.urgent=i<2 && t.sell==='easy' && (t.myGain>=6 || (hurt.length>0 && t.myGain>=3)); });
    res.list.sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0)||(b.urgent?1:0)-(a.urgent?1:0)||byScore(a,b));
    res.alt=planAll.slice(0,300).concat(pivAll.slice(0,150)); res.asks=askAll.slice(0,400);
    // a bigger ask to open with. One more low tier player from their side, with your least useful player dropped to make room. It is scored exactly like any other trade,
    // with both teams' lineups set again. They are left with an open spot, which is filled with a streamer. Only tried for the trades that are listed, and only for an even swap of players
    // the player you drop to make room follows the same drop rules as a long term pickup, so the keep list, the draft tiers and injuries all hold here too
    const ilOpenT=ctx.ros[ME].filter(isIL).length+ctx.ros[ME].filter(p=>!isIL(p) && isOut(p)).length<2;
    const canGo=p=>{ const k=B.nkey(p.name); return !!p.proj && !isIL(p) && !NEVER.has(k) && !(HOLD[k] && env.today<HOLD[k]) && dropOK(ctx,p,'long',ilOpenT).ok; };
    res.list.forEach(t=>{ t.plus=null; if(t.kind!=='plan' || t.give.length!==t.get.length) return;
      const gi=new Set(t.give.map(p=>p.id)), ge=new Set(t.get.map(p=>p.id));
      const drops=ctx.ros[ME].filter(p=>!gi.has(p.id) && canGo(p)).sort((a,b)=>(a.val+14)*(ctx.ug[a.id]||0)-(b.val+14)*(ctx.ug[b.id]||0)); if(!drops.length) return;
      const myC0=ctx.ros[ME].filter(isCA).length-t.give.filter(isCA).length+t.get.filter(isCA).length, thC=ctx.ros[t.o].filter(isCA).length-t.get.filter(isCA).length+t.give.filter(isCA).length;
      ctx.ros[t.o].filter(p=>p.proj && !ge.has(p.id) && p.mv<=20).sort((a,b)=>b.mv-a.mv).slice(0,8).forEach(x=>{
        // the player you drop is your least useful one that other managers do not value above the player you ask for, or above 10 points of value
        const d=drops.find(p=>p.mv<=Math.max(10,x.mv)); if(!d) return; const myC=myC0-(isCA(d)?1:0);
        if(myC+(isCA(x)?1:0)<3 || thC-(isCA(x)?1:0)<2) return;
        // the bigger ask may look a little light, never insulting. It is the opening, and the listed deal is where you fall back to
        const get=t.get.concat([x]), f=fairOf(t.give,get), fc=faceOf(t.give,get), rmx=roomOf(t.give,get); if(rmx.star || rmx.veto || rmx.over || rmx.look<ROOM_LIST_LO) return;
        const Tm=scaleT(seasonTotals(ctx,ME,t.give.concat([d]),get),1/ctx.tweeks), T0o=seasonTotals(ctx,t.o,get,t.give,{[ME]:Tm}), To=scaleT(T0o,1/ctx.tweeks); if(!T0o.promoted && openSpots(ctx,t.o,get,t.give)>0) TK.forEach(q=>To[q]+=ctx.stream[q]);
        const over={}; over[t.o]=To; const v=myView(ctx,Tm,over), brk=guard.filter(c=>hit(c,v.per[c],v.fav[c]));
        // a bigger ask may dip one guarded cat up to 3 points under its floor. It then has to gain a full point more, and the card says what it costs
        if(brk.length) return;
        const gain=100*(planWeekOf(ctx,v.prs,pl,false)-basePlan), soft=brk.length?brk[0]:-1, rate=gain-(soft>=0?50*Math.max(0,FLOOR-v.per[soft]):0);
        if(gain<t.myGain+(soft>=0?1:0.3)) return;
        if(!t.plus || (soft<0 && t.plus.soft>=0) || ((soft<0)===(t.plus.soft<0) && rate>t.plus.rate)) t.plus={x,d,gain,fair:f,face:fc,soft,per:soft>=0?v.per[soft]:null,fav:soft>=0?v.fav[soft]:null,rate}; }); });
    // team by team. For each manager, the fair trades that stay on plan and gain at least a point, ranked by your gain times the chance he says yes.
    // Then the stretch trades, light to him, ranked by your gain alone. Both keep your locks and your three centers
    res.byTeam={}; opps.forEach(o=>{
      // a fair deal that gives more and gets no more than another with the same team is left out. Up to 40 are kept and ranked when the panel is drawn, so loading notes reorders them at once
      const fair=pick(planAll.filter(t=>t.o===o && t.myGain>=1 && !beaten(t)),40,gk);
      const sAll=out.filter(t=>t.o===o && t.ask && t.kind==='plan' && ok(t) && t.myGain>=1).sort(byGain);
      // Vikas, Nov 6 2026, version 26.15. That manager's pivots too, deals that cost one cat but are fair to him and gain 1.5 or more, so a manager's page is never empty
      // when the only deals that help you with him are pivots, as it once was
      const pAll=out.filter(t=>t.o===o && t.kind==='pivot' && !t.ask && ok(t) && t.myGain>=1.5).sort(byGain);
      res.byTeam[o]={fair,stretch:pick(sAll,40,gk),nStr:sAll.length,pivots:pick(pAll,20,gk)}; });
    const kept=out.filter(t=>!t.ask);
    res.pass=res.list.length; res.count=seen; res.seenBy=seenBy; res.kept=kept.length; res.askN=askAll.length; res.basePlan=basePlan; res.spot=env.spotV;
    res.relist=()=>{};
    res.pool=kept.map(t=>t.kind+'|'+t.o+'|'+t.give.map(p=>p.id).join('+')+'|'+t.get.map(p=>p.id).join('+')+'|'+t.myGain.toFixed(4)+'|'+t.oGain.toFixed(4)+'|'+t.planGain.toFixed(4)+'|'+t.pivGain.toFixed(4));
    out.forEach(t=>{ t.Tm=t.To=null; });
    done(res);
  };
  // the slow path, on the page itself. It stops every 40 thousandths of a second so the page can answer a tap. live says whether this run is still the newest one
  const onPage=()=>{ res.how='page'; const it=scoreOffers(ctx,pl,env,opps); const pump=()=>{ if(live && !live()) return; const r=it.next(); if(r.done){ out=r.value.out; seen=r.value.seen; seenBy=r.value.seenBy||{}; try{ finish(); }catch(e){ failed(e); } } else setTimeout(pump,0); }; setTimeout(pump,0); };
  // the fast path, in background workers. Each one gets a copy of the league and a share of the opponents, and sends back plain numbers with player ids
  const inWorkers=()=>{
    if(typeof Worker==='undefined' || !SELF_SRC || (typeof window!=='undefined' && window.NCW_NO_WORKERS)) return false;
    // the page itself only waits while the workers run, so every core up to four gets one
    const nW=clamp((typeof navigator!=='undefined' && navigator.hardwareConcurrency)||2,1,4), parts=[]; for(let i=0;i<nW;i++) parts.push([]); opps.forEach((o,i)=>parts[i%nW].push(o));
    const nk={}; Object.values(ctx.U).forEach(p=>{ nk[p.name]=B.nkey(p.name); });
    const ws=[]; let left=0, dead=false;
    const stop=()=>{ ws.forEach(x=>{ try{ x.terminate(); }catch(e){} }); };
    const fail=()=>{ if(dead) return; dead=true; stop(); out=[]; seen=0; onPage(); };
    try{ parts.filter(a=>a.length).forEach(part=>{ const wk=new Worker(SELF_SRC); ws.push(wk); LIVEW.push(wk); left++;
        wk.onmessage=e=>{ if(dead) return; if(live && !live()){ dead=true; stop(); return; } const m=e.data; if(!m || m.err || !Array.isArray(m.out)){ fail(); return; }
          seen+=m.seen; Object.keys(m.seenBy||{}).forEach(x=>{ seenBy[x]=(seenBy[x]||0)+m.seenBy[x]; }); for(const t of m.out){ t.give=t.give.map(id=>ctx.U[id]); t.get=t.get.map(id=>ctx.U[id]); t.cut=t.cut?ctx.U[t.cut]:null; t.myCut=t.myCut?ctx.U[t.myCut]:null; if(t.give.some(x=>!x) || t.get.some(x=>!x)){ fail(); return; } out.push(t); }
          if(--left===0){ dead=true; stop(); res.how='workers '+ws.length; try{ finish(); }catch(e2){ failed(e2); } } };
        wk.onerror=()=>fail();
        wk.postMessage({prior:D.prior,games:D.games,gday:GLDAY,ctx,opps:part,roles:pl.roles,league:D.league,gset:D.gset,nk,pickOf,spotV:env.spotV,pin:env.pin,mg:slimMg(),rules:{never:[...NEVER],hold:Object.assign({},HOLD),noOffer:Object.assign({},NOOFFER),noDeal:Object.assign({},NODEAL),keep:[...KEEP],tiers:{trade:[...TTRADE],float:[...TFLOAT],drop:[...TDROP]},ask:Object.assign({},ASK)}}); });
    }catch(e){ fail(); }
    return true; };
  if(!inWorkers()) onPage();
}
/* inside a background worker. It only scores offers. It never draws, never reads saved state and never talks to the network */
function workerMain(){
  self.onmessage=e=>{ try{ const m=e.data; Object.assign(NK,m.nk); Object.keys(m.pickOf||{}).forEach(k=>{ pickOf[k]=m.pickOf[k]; }); D.league=m.league; D.gset=m.gset; D.games=m.games||null; D.prior=m.prior||null; D.plan={made:'',roles:m.roles}; GLDAY=m.gday||'';
      if(m.rules) setRules(m.rules);
      // Vikas, Nov 6 2026, version 26.16. The worker gets only what the profile fit reads from the notes. Nothing else from them, and never the file itself
      MG=(m.mg && typeof m.mg==='object')?{teams:m.mg}:null;
      const pl=mkPlan(m.roles), env=tradeEnv(m.ctx,pl); env.spotV=m.spotV; env.pin=typeof m.pin==='string'?m.pin:'';
      const it=scoreOffers(m.ctx,pl,env,m.opps); let r=it.next(); while(!r.done) r=it.next();
      self.postMessage({seen:r.value.seen,seenBy:r.value.seenBy,out:r.value.out.map(t=>Object.assign({},t,{give:t.give.map(p=>p.id),get:t.get.map(p=>p.id),cut:t.cut?t.cut.id:null,myCut:t.myCut?t.myCut.id:null}))});
    }catch(err){ self.postMessage({err:String(err&&err.message||err)}); } };
}

/* league table and the race for the top four */
function mulberry(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function race(ctx){
  const L=D.league, tids=Object.keys(ctx.ros), rnd=mulberry(82878), N=3000;
  // Vikas, Nov 5 2026, version 26.13. This league keeps a category record, nine decisions a week (12 6 0 after two weeks), and the standings sort by it.
  // The old sim added one win a week to that record, so two played weeks outweighed sixteen to come. Now each future matchup is played cat by cat
  const P={}; tids.forEach(a=>{ P[a]={}; tids.forEach(b=>{ if(a!==b) P[a][b]=catProbs(ctx.typ[a],ctx.typ[b],ctx.u,ctx.up); }); });
  // the records in the scan stop at the week the scan was taken in. A week that has ended since then is in no record yet, so it is played out here too.
  // Each team's wins, losses and ties add up to nine times the weeks already in the records, so the first week still to play is read from the records themselves
  const recs=tids.map(t=>{ const x=ctx.teams[t]||{}; return Math.round((x.w||0)+(x.l||0)+(x.t||0)); }), recW=recs.length?recs[0]:0, recOk=recs.every(n=>n===recW) && recW%9===0 && recW/9<=ctx.wk.n;
  const w0=recOk?recW/9+1:((ctx.scan.week && ctx.scan.week<ctx.wk.n)?ctx.scan.week:ctx.wk.n);
  // Vikas, Nov 11 2026, version 26.18. The week in progress is played from its live score plus the days left, for every matchup the scan has a score for.
  // Before this it was played as a typical full week, as if nothing had happened yet
  const liveP={}; let liveN=0;
  if(ctx.act && ctx.days && w0<=ctx.wk.n){ const wkNow=L.weeks.find(w=>w.n===ctx.wk.n); if(wkNow) wkNow.games.forEach(g=>{ if(!(P[g[0]]&&P[g[1]]&&ctx.act[g[0]]&&ctx.act[g[1]])) return;
    const a=weekProj(ctx,weekRos(ctx,g[0]),g[0],ctx.days,ctx.act), b=weekProj(ctx,weekRos(ctx,g[1]),g[1],ctx.days,ctx.act); liveP[g[0]+'v'+g[1]]=calP(catProbs(a,b,ctx.u,ctx.up)); liveN++; }); }
  const games=[]; L.weeks.filter(w=>w.n>=w0 && w.n<=(L.lastRegularWeek||18)).forEach(w=>w.games.forEach(g=>{ if(P[g[0]]&&P[g[1]]) games.push(w.n===ctx.wk.n && liveP[g[0]+'v'+g[1]]?[g[0],g[1],liveP[g[0]+'v'+g[1]]]:g); }));
  // Vikas, Nov 22 2026, version 26.45. The outlook blends the players with the real results. For every team and cat, the share of the other nine teams it really beat in the finished
  // weeks (data/results.json) is set against the share the player lines say it should beat. The gap moves that team's chance in that cat, in every matchup still to play.
  // Real results count weeks over weeks plus 10 (29 percent after four weeks, half at most), times how much of today's roster was on the team in those weeks (data/starts.json),
  // so a team that turned its roster over leans on its players and a settled team leans more on its results. It moves a little after every finished week
  const lg0=x=>Math.log(clamp(x,0.02,0.98)/(1-clamp(x,0.02,0.98))), F={}, BL={}; tids.forEach(t=>{ F[t]=[0,0,0,0,0,0,0,0,0]; BL[t]={w:0,cont:1,real:null,model:0,blend:0}; });
  { const RW=D.results && D.results.weeks, SW=D.starts && D.starts.weeks, wks=RW?Object.keys(RW).filter(k=>tids.every(t=>RW[k] && RW[k][t])):[], n=wks.length;
    const cv=x=>[x.fga?x.fgm/x.fga:0,x.fta?x.ftm/x.fta:0,x.tpm,x.pts,x.reb,x.ast,x.stl,x.blk,-x.to];
    tids.forEach(a=>{ const m=[], r=[]; for(let c=0;c<9;c++){ let sm=0; tids.forEach(b=>{ if(b!==a) sm+=clamp(P[a][b][c],0.02,0.98); }); m.push(sm/(tids.length-1)); }
      if(n){ for(let c=0;c<9;c++){ let wn=0, gm=0; wks.forEach(k=>{ const A=cv(RW[k][a]); tids.forEach(b=>{ if(b===a) return; const B2=cv(RW[k][b]); wn+=A[c]>B2[c]?1:A[c]===B2[c]?0.5:0; gm++; }); }); r.push((wn+1)/(gm+2)); }
        // how much of today's roster was already on this team at the start of those weeks
        let cont=1; if(SW){ const now=(ctx.ros[a]||[]).filter(p=>p.proj); let num=0, den=0; wks.forEach(k=>{ const st=SW[k] && SW[k].rosters && SW[k].rosters[a]; if(!Array.isArray(st)) return; const ids=new Set(st.map(x=>String(Array.isArray(x)?x[0]:(x&&x.id!=null?x.id:x)))); now.forEach(p=>{ const v=Math.max(5,p.rv||0); den+=v; if(ids.has(String(p.id))) num+=v; }); }); if(den>0) cont=num/den; }
        const w=Math.min(0.5,n/(n+10))*cont; for(let c=0;c<9;c++){ const t=m[c]+w*(r[c]-m[c]); F[a][c]=lg0(t)-lg0(m[c]); } BL[a].w=w; BL[a].cont=cont; BL[a].real=r.reduce((x,y)=>x+y,0); }
      BL[a].model=m.reduce((x,y)=>x+y,0); });
    tids.forEach(a=>{ let e=0; for(let c=0;c<9;c++){ let sm=0; tids.forEach(b=>{ if(b!==a) sm+=1/(1+Math.exp(-(lg0(P[a][b][c])+F[a][c]-F[b][c]))); }); e+=sm/(tids.length-1); } BL[a].blend=e; }); }
  const top4={}, wins={}; tids.forEach(t=>{ top4[t]=0; wins[t]=0; });
  // once the regular season is over the standings are final, so Yahoo's own place decides the first four
  const played=tids.some(t=>{ const x=ctx.teams[t]||{}; return (x.w||0)+(x.l||0)+(x.t||0)>0; });
  const fin=!games.length && played && tids.every(t=>ctx.teams[t] && ctx.teams[t].rank>=1) && new Set(tids.map(t=>ctx.teams[t].rank)).size===tids.length;
  // the model can be wrong about how good a team really is, most of all before games are played, so each simulated season nudges every team up or down
  const sig=0.15+0.55*(1-ctx.wbar), gauss=()=>{ let a=0; for(let k=0;k<6;k++) a+=rnd(); return (a-3)*1.4142; }, lg=x=>Math.log(clamp(x,0.02,0.98)/(1-clamp(x,0.02,0.98)));
  if(fin) tids.forEach(t=>{ const x=ctx.teams[t]; top4[t]=x.rank<=4?N:0; wins[t]=N*((x.w||0)+0.5*(x.t||0)); });
  else for(let i=0;i<N;i++){
    const w={}, e={}; tids.forEach(t=>{ const x=ctx.teams[t]||{}; w[t]=(x.w||0)+0.5*(x.t||0)+rnd()*0.01; e[t]=sig*gauss(); });
    for(const g of games){ const pr=g[2]||P[g[0]][g[1]], d=g[2]?0.35*(e[g[0]]-e[g[1]]):e[g[0]]-e[g[1]]; for(let c=0;c<9;c++){ const q=1/(1+Math.exp(-(lg(pr[c])+(g[2]?0:F[g[0]][c]-F[g[1]][c])+d))); if(rnd()<q) w[g[0]]++; else w[g[1]]++; } }
    const ord=tids.slice().sort((a,b)=>w[b]-w[a]); for(let k=0;k<4;k++) top4[ord[k]]++; tids.forEach(t=>wins[t]+=w[t]);
  }
  const rows=tids.map(t=>({tid:t,name:(ctx.teams[t]||{}).name||t,rec:ctx.teams[t]||{},week:ctx.base[t].week,per:ctx.base[t].per,top4:top4[t]/N,wins:wins[t]/N,blend:BL[t].blend,blendW:BL[t].w,cont:BL[t].cont,realAll:BL[t].real,modelAll:BL[t].model}));
  rows.slice().sort((a,b)=>b.blend-a.blend).forEach((r,i)=>r.bpos=i+1);
  rows.sort((a,b)=>b.week-a.week); rows.forEach((r,i)=>r.pos=i+1);
  return {rows,left:games.length/5,liveN};
}

/* words */
// one sentence from the box scores, for the cards
const glWords=p=>p.lim?' Back from an injury on a minutes limit, about '+r0(p.lim.now)+' a night right now. From '+nice(p.lim.until)+' he is counted at '+r0(p.lim.to)+', close to the '+r0(p.lim.pre)+' he played before he was hurt.':!p.gl||!(p.gl.n>=GL_MIN)?'':' Over his last '+p.gl.n+' games he played '+r0(p.gl.m5)+' minutes a night'+(p.gl.dir==='up'?', up from the '+r0(p.gl.from)+' he was counted at, so his line is moved up':p.gl.dir==='down'?', down from the '+r0(p.gl.from)+' he was counted at, so his line is moved down':'')+(p.gl.starts>=GL_MIN && p.gl.starts===p.gl.n?', all as a starter':'')+'.';
function basisWords(ps){
  const k=new Set(ps.map(p=>p.basis)); const gps=ps.map(p=>p.gp||0); const lo=Math.min.apply(null,gps), hi=Math.max.apply(null,gps);
  if(k.has('blend') || (k.has('now') && (k.has('last')||k.has('est')||k.has('older')))) return 'Based on a blend of last season and this season so far, with '+(lo===hi?lo:lo+' to '+hi)+' games played this season.';
  if(k.size===1 && k.has('now')) return 'Based on this season\'s numbers, '+(lo===hi?lo:lo+' to '+hi)+' games played.';
  // only say Josh shaped the numbers for players he has a rank or a category call for
  const noJ=ps.filter(p=>!(p.b&&p.b.josh) && !p.jcOn);
  // with no games played, say whether his team has played without him, so a player who sat is never described as waiting for opening night
  const tgs=ps.map(teamGames), sat=hi===0 && Math.max.apply(null,tgs)>0;
  let s='Based on last season\'s numbers'+(noJ.length<ps.length?', shaped by Josh Lloyd\'s ranks'+(hasJC()?' and his category calls':''):'')+'.'+(hi>0?' Only '+(lo===hi?lo:lo+' to '+hi)+' game'+(hi===1?'':'s')+' played this season, so last season still carries most of the weight.':sat?(ps.length===1?' He has not played yet this season, though his team has played '+tgs[0]+' game'+(tgs[0]===1?'':'s')+'.':' None of them has played yet this season, though their teams have started.'):' No games have been played this season yet.');
  if(noJ.length) s+=' Josh Lloyd has no rank and no category call for '+listWords(noJ.map(p=>p.name))+'.';
  if(k.has('est')) s+=' Rookie numbers are a preseason estimate.';
  if(k.has('older')) s+=' A player who missed last season uses his most recent full season.';
  return s;
}
// what the depth chart did to a player's numbers, in plain words. Empty when it changed nothing
const spotWord=s=>s===0?'as a starter':s===1?'first off the bench':s===2?'third in line at his spot':'deep on the bench';
function depthLine(p){ const a=[];
  if(p.fill) a.push(p.name+' is next up behind '+p.fill.who.name+', who is out'+(p.fill.who.ret?' until about '+nice(p.fill.who.ret):' with no return date, so this runs for one week and is checked each morning')+'. Until then he is counted at about '+Math.round(p.fill.line.mp)+' minutes a game instead of '+Math.round(p.fill.from)+'.');
  if(p.dep) a.push('ESPN\'s depth chart lists '+p.name+' '+spotWord(p.dep.s)+(p.dsWas!=null && p.dsWas!==p.dep.s && p.dsSince?' since '+nice(p.dsSince):'')+', so his minutes from last season move from about '+Math.round(p.dep.from)+' to '+Math.round(p.dep.to)+' until real games show his role.');
  return a.join(' '); }
const spotShort=p=>p.ds==null?'':p.ds===0?'NBA starter':p.ds<=2?'NBA bench':'NBA deep bench';
const basisChip=p=>p.basis==='now'?'<span class="chip good">This season</span>':p.basis==='blend'?'<span class="chip">Blend, '+p.gp+' games</span>':p.basis==='est'?'<span class="chip warn">Preseason estimate</span>':p.basis==='older'?'<span class="chip warn">Older season</span>':p.basis==='last'?'<span class="chip muted">Last season</span>':'<span class="chip bad">No numbers</span>';
const statusWord=s=>s==='O'||/^OUT$/i.test(s||'')?'out':/^(D|DOUBT|DOUBTFUL)$/i.test(s||'')?'doubtful':s==='IR'?'on injured reserve':s==='INJ'?'injured':s==='Q'?'questionable':s==='GTD'?'a game time call':s==='DTD'?'day to day':s==='P'?'probable':s==='NA'?'not active':s==='SUSP'?'suspended':s==='OFS'?'out for the season':s?'flagged':'';
const catMoves=(dc,min)=>{ const up=[], dn=[]; dc.map((v,c)=>[v,c]).sort((a,b)=>Math.abs(b[0])-Math.abs(a[0])).forEach(x=>{ if(x[0]>=min) up.push(CATWORD[x[1]]); else if(x[0]<=-min) dn.push(CATWORD[x[1]]); }); return {up,dn}; };
const capF=x=>x.charAt(0).toUpperCase()+x.slice(1);
const listWords=a=>a.length<=1?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];
/* the cats a trade moves for me. A cat counts when my chance to win it in an average week moves 1.5 points or more. Biggest move first */
const tradeCats=t=>{ const up=[], dn=[]; (t.dme||[]).map((v,c)=>[v,c]).sort((x,y)=>Math.abs(y[0])-Math.abs(x[0])).forEach(x=>{ if(x[0]>=1.5) up.push(x[1]); else if(x[0]<=-1.5) dn.push(x[1]); }); return {up,dn}; };
/* what Josh said about a player's cats, in plain words. The call fades as real games come in, so it is only shown while it still moves the numbers. */
const jcLive=p=>!!(p.jc && p.jcOn && (p.w||0)<0.75);
const jcCall=p=>{ if(!jcLive(p)) return ''; const j=p.jc; return (p.jcMin||j.why0==null)?j.why:j.why0; };
const jcTags=p=>{ if(!p.jc) return ''; const h=(p.jc.help||[]).map(c=>CATS[c]), u=(p.jc.hurt||[]).map(c=>CATS[c]); return h.length&&u.length?'Josh rates his '+h.join(', ')+' and sees him weakest in '+u.join(', '):h.length?'Josh rates his '+h.join(', '):u.length?'Josh sees him weakest in '+u.join(', '):''; };
const jcSay=ps=>{ const a=[]; ps.forEach(p=>{ const c=jcCall(p); if(c) a.push('For '+p.name+', '+c.replace(/^The /,'the ')+'.'); }); return a.join(' '); };
const oneDot=a=>a.map(x=>String(x).replace(/\.\.(?=\s|$)/g,'.'));
const yrank=p=>p.cur||p.pre;
const weekWord=(ctx,wk)=>(wk.n===ctx.wk.n && ctx.now.date>=wk.start)?'this week':'in week '+wk.n;
function pickupWhy(ctx,pk,r){
  const p=r.p, wkWord=weekWord(ctx,pk.week), oppName=(ctx.teams[pk.opp]||{}).name||'your opponent';
  const mv=catMoves(r.dc,1.5); const a=[];
  const wkPlain=wkWord==='this week'?'this week':wkWord, w0=pc(pk.base.winCal), w1=pc(pWin5(calP(r.pr))), backIn=!!(r.away && pk.week && p.backDay && p.backDay<=pk.week.end);
  let s1;
  if(r.away){ s1=(backIn?'He is due back '+wkPlain+(r.drop?', so his games from '+nice(p.backDay)+' count like a healthy player. ':'. He is scored as a stash, so no games are counted for him yet. '):'He does not play '+wkPlain+'. ')+(r.drop && w0!==w1?'Dropping '+r.drop.name+' for him moves your chance to beat '+oppName+' from '+w0+' to '+w1+' percent.':'Your chance to beat '+oppName+' stays at '+w0+' percent.'); }
  else { s1='Your chance to beat '+oppName+' '+wkWord+' goes from '+w0+' to '+w1+' percent on normal scoring.';
    if(mv.up.length) s1+=' He helps most in '+listWords(mv.up.slice(0,3))+'.'; if(mv.dn.length) s1+=' It costs a little in '+listWords(mv.dn.slice(0,2))+'.'; }
  s1+=' Over the rest of the season, counted the way your plan counts cats, your average week moves '+(r.gR>=0?'up ':'down ')+Math.abs(r1(r.gR))+' points'+(r.drop?' with '+r.drop.name+' dropped':'')+'.';
  if(r.built.length) s1+=' For the plan he builds '+listWords(r.built.map(c=>CATWORD[c]))+'.';
  if(r.away) s1+=' He is out '+((p.ret||p.backDay)?'until about '+niceLong(p.ret||p.backDay):'with no return date')+', so he is a keep and never a stream. He has no week of his own, so the score is the whole rest of season lift, counted from the day he is due back'+(r.drop?', less 40 percent of what the drop costs '+wkPlain:'')+'.';
  else s1+=r.kind==='stream'?' This is a one week add. The score comes from this week alone.':' This is a hold. The score is 40 percent this week and 60 percent rest of season.';
  if(r.cut0>0){ s1+=' He is tagged '+statusWord(p.status)+(p.tagBack?', and the news has him back '+nice(p.tagBack)+', so he counts as playing from that day':', so each of his games counts '+tagPct(p)+' percent'+(p.ret?' from '+nice(p.ret)+', the day the news has him back':''))+'.';
    s1+=Math.round(100*r.cut)>=1?' The score is cut a further '+Math.round(100*r.cut)+' percent for the risk that he sits'+(r.kind==='stream'?'':', half of what a stream would lose')+(r.share<1?', and less than usual because he ranks about '+Math.round(p.seenRank):'')+'.':' There is no further cut, because a player ranked about '+Math.round(p.seenRank)+' is worth the wait.'; }
  a.push(s1);
  let s2=r.away?'':'He has '+r.gl+' game'+(r.gl===1?'':'s')+(wkWord==='this week'?' left this week':' '+wkWord)+' and about '+r1(r.use)+' fit in your lineup. ';
  if(r.stash) s2+='He is out, so he belongs on IL and you have a spot open there. If Yahoo still asks for a drop, drop '+r.later.name+', add him, move him to IL and you get the spot back. Once he plays again he would take the place of '+r.later.name+'. ';
  else if(r.drop) s2+='Drop '+r.drop.name+', your least useful player for this. ';
  else if(pk.free) s2+='You have an open roster spot, so no drop is needed'+(r.away?' now. Once he plays again he would take the place of '+r.later.name:'')+'. ';
  else if(pk.ilMove) s2+='Move '+pk.ilMove.name+' to IL first, he is tagged '+statusWord(pk.ilMove.status)+', then no drop is needed'+(r.away?' now. Once he plays again he would take the place of '+r.later.name:'')+'. ';
  if(r.wd) s2+='He is on waivers until '+nice(r.wd)+'. A claim sends you to the back of the waiver line, you are number '+((ctx.teams[ME]||{}).waiver||'?')+' now.';
  else if(r.waiver) s2+='He is on waivers. A claim sends you to the back of the waiver line.';
  else s2+='He is a free agent, so he costs no waiver spot. '+(pk.adds<=0?'You have no adds left for that week, so Yahoo will not take the add.':pk.adds===1?'It would use your last add for that week.':(pk.week && pk.week.n!==ctx.wk.n && !ctx.noAdds && ctx.now.date>=ctx.wk.start)?'Added before week '+ctx.wk.n+' ends, it uses '+(ctx.addsNow===1?'your last add':'one of your '+ctx.addsNow+' adds left')+' for week '+ctx.wk.n+'. Added after that, it uses one of the '+pk.adds+' for week '+pk.week.n+'.':'It uses one of your '+pk.adds+' adds left for that week.');
  if(r.bal.mult>1) s2+=' He also helps your position balance at '+listWords(r.bal.good)+'.'; else if(r.bal.mult<1){ const w=[]; if(r.bal.crowd.length) w.push('he can only play '+listWords(r.bal.crowd)+', where you are already crowded'); if(r.bal.thin.length) w.push('the drop leaves you thin at '+listWords(r.bal.thin)); s2+=' For position balance, '+w.join(' and ')+', so his score is trimmed a little.'; }
  a.push(s2);
  let s3=basisWords([p]); { const dl=depthLine(p); if(dl) s3+=' '+dl; } if(r.josh>0 && p.b) s3+=' Josh has him at '+p.b.josh+', well above his Yahoo rank of '+(yrank(p)||'none')+'.'; if(r.josh<0 && p.b) s3+=' Josh has him at '+p.b.josh+', below his Yahoo rank of '+(yrank(p)||'none')+'.';
  a.push(s3);
  const risk=[]; if(p.status) risk.push('he is tagged '+statusWord(p.status)); if(r.why.includes('hot stretch without extra minutes')) risk.push('his last two weeks look hot but his minutes did not grow'); if(p.role==='down') risk.push('his minutes are down lately'); if(p.dep && p.dep.f<1) risk.push('the depth chart has him in a smaller role than last season'); if(p.fill && p.fill.who.ret) risk.push('part of his score comes from filling in until '+p.fill.who.name+' is back'); if(p.basis==='est') risk.push('he is a rookie with no NBA games'); if(r.sim>=4 && r.band!=='must') risk.push('several similar players are sitting there, so you can wait'); if(r.early) risk.push('his games are more than three days away, so a streaming add can wait until that week');
  a.push(risk.length?'Risk, '+listWords(risk)+'.':'Risk, nothing unusual. Check his news before you add.');
  { const js=jcSay(r.drop?[p,r.drop]:[p]), tg=jcTags(p), jm=(r.drop?[p,r.drop]:[p]).map(joshMove).filter(Boolean).join(' '); a.push(oneDot([((jm?jm+' ':'')+(js?js+' ':'')+(tg?'On '+p.name+', '+tg+'.':'')).trim()])[0]); }
  a.push(newsLine(p));
  return oneDot(a);
}
/* news from the daily scan. Facts come from ESPN's injury feed, the short note is written by hand during the scan */
// a short phrase for the reason ESPN gives, such as a knee issue, an illness or rest
const partWord=x=>{ const w=String(x||'').toLowerCase().trim(); if(!w) return ''; if(w==='rest') return ' for rest'; if(w==='undisclosed') return ' for a reason that was not given'; if(w==='personal') return ' for a personal reason'; if(w==='illness') return ' with an illness'; return ' with '+(/^[aeiou]/.test(w)?'an ':'a ')+w+' issue'; };
const niceLong=iso=>nice(iso)+(iso.slice(0,4)!==String(nowDate().getUTCFullYear())?' '+iso.slice(0,4):'');
function newsLine(p){ const n=p.news; if(!n) return ''; const a=[];
  if(n.st==='Out') a.push('ESPN lists him as out'+partWord(n.part)+(n.ret?', back around '+niceLong(n.ret):'')+'.'+(p.ret?' He is counted as out until then.':''));
  else if(n.st) a.push('ESPN lists him as day to day'+partWord(n.part)+'.');
  if(n.note) a.push((n.pre?'Preseason note. ':'')+String(n.note).replace(/\.+$/,'')+'.'+(n.tagSrc?' Source '+n.tagSrc+(n.tagAt?', '+nice(n.tagAt):'')+'.':''));
  return a.join(' '); }
// games his NBA team has played before the day of the scan, and a short warning for a player you would get who is hurt or has not played
const teamGames=p=>{ const g=D.sched && D.sched.games && D.sched.games[p.team], t=D.scan && Date.parse(D.scan.at); if(!Array.isArray(g) || !isFinite(t)) return 0; const sd=etParts(new Date(t)).date; return g.filter(d=>d<sd).length; };
const getWarn=p=>isIL(p)?p.name+' is on their IL':isOut(p)?p.name+' is out':(!(p.gp>0) && teamGames(p)>0)?p.name+' has not played yet':'';
// an injury status always wins over the tone of a note, so a hurt player is never shown with a green chip. A note from before opening night is shown as preseason news
// Vikas, Dec 15 2026, version 26.52. The trend label of a player, see trendOf
const TREND_CLS={'rising':'good','hot':'good','efficient, small role':'gem','steady':'muted','bad stretch':'warn','losing minutes':'bad','more minutes, output down':'warn'};
// on a trade card. Getting a bad stretch is buying low, giving one away is selling low, giving away a riser is a warning, getting one who is losing minutes or hot on
// the same minutes is a warning
function tradeTrendChips(t){ let h=''; t.get.forEach(p=>{ const l=trendLab(p); if(l==='bad stretch') h+='<span class="chip good">'+esc(shortName(p))+' buying low</span>'; else if(l==='losing minutes') h+='<span class="chip bad">'+esc(shortName(p))+' losing minutes</span>'; else if(l==='hot') h+='<span class="chip warn">'+esc(shortName(p))+' hot streak</span>'; else if(l==='rising') h+='<span class="chip good">'+esc(shortName(p))+' rising</span>'; });
  t.give.forEach(p=>{ const l=trendLab(p); if(l==='bad stretch') h+='<span class="chip warn">'+esc(shortName(p))+' selling low</span>'; else if(l==='rising') h+='<span class="chip warn">'+esc(shortName(p))+' selling a riser</span>'; else if(l==='losing minutes') h+='<span class="chip good">'+esc(shortName(p))+' selling before the drop</span>'; }); return h; }
const trendLab=p=>(p && p.trend && TREND_CLS[p.trend.lab])?p.trend.lab:'';
const trendChip=(p,who)=>{ const l=trendLab(p); if(!l || l==='steady') return ''; return '<span class="chip '+TREND_CLS[l]+'">'+(who?esc(shortName(p))+' ':'')+(who?l:'Trend, '+l)+'</span>'; };
const TREND_WHY={'rising':'his minutes and his output are both up, a real rise','hot':'his output is up on the same minutes, a hot streak that is counted near his longer line','efficient, small role':'he does a lot with his minutes but the role is small, watch him until his minutes climb','steady':'his minutes and output match his season','bad stretch':'his minutes are intact and his output is down, a bad stretch that usually bounces back, so it is not counted as a decline','losing minutes':'his minutes are falling, a real drop whatever his output says','more minutes, output down':'he plays more but does less with it'};
function trendText(p){ const t=p && p.trend; if(!t || !t.mp) return ''; const f=x=>x==null?'none':String(x), ts=x=>x==null?'':', true shooting '+x;
  return 'Minutes, last season '+f(t.mp.ly)+', this season '+f(t.mp.s)+', last 10 games '+f(t.mp.l10)+', last 5 '+f(t.mp.l5)+', last 3 '+f(t.mp.l3)+'. Value for 30 minutes of his play, last season '+f(t.v.ly)+', this season '+f(t.v.s)+', last 10 '+f(t.v.l10)+', last 5 '+f(t.v.l5)+', last 3 '+f(t.v.l3)+' (0 is an average rostered player).'
    +(t.ts && t.ts.s!=null?' True shooting this season '+t.ts.s+(t.ts.l3!=null?', last 3 '+t.ts.l3:'')+'.':'')+(TREND_WHY[t.lab]?' Read, '+t.lab+', '+TREND_WHY[t.lab]+'.':' Read, '+t.lab+'.'); }
const newsChip=p=>{ const n=p.news; if(!n) return ''; return n.st==='Out'?'<span class="chip bad">News, out</span>':n.st?'<span class="chip warn">News, day to day</span>':n.pre?'<span class="chip muted">Preseason news</span>':n.dir==='bad'?'<span class="chip bad">News, bad</span>':n.dir==='good'?'<span class="chip good">News, good</span>':n.note?'<span class="chip muted">News</span>':''; };
/* what a trade does for me, all in one place. A short summary, then one line for each cat it moves by 1.5 points or more. Each line holds the change, the before and after,
   and what that means under the plan. A close cat sits between 42 and 58 percent, where a few points decide the week. Swing is kept for the plan role */
function tradeForYou(ctx,t){
  const pl=TR.plan, per=ctx.view0.per, nm=a=>listWords(a.map(p=>p.name)), st=x=>x<0.42?0:x<=0.58?1:2, tc=tradeCats(t);
  const cap1=x=>x.charAt(0).toUpperCase()+x.slice(1), near=x=>Math.abs(x-FLOOR)<0.01?(100*x).toFixed(1):String(pc(x));
  let s='You give '+nm(t.give)+' and get '+nm(t.get)+'. ';
  if(t.kind==='plan'){ s+='Under your plan the gain is '+r1(t.myGain)+(r1(t.myGain)===1?' point.':' points.');
    const nr=routeSets(pl).length; if(t.routes.length && t.routes.length===nr && nr>1) s+=' It moves you along every route.'; else if(t.routes.length) s+=' It moves you along the '+listWords(t.routes.map(routeName).map(x=>x+' route'))+'.'; else if(!t.built.length) s+=' It does not build a route. It firms up the rest of the plan.'; }
  else { const b=t.broke;
    const under=c=>cap1(CATWORD[c])+' goes from '+pc(per[c])+' to '+near(t.per[c])+' percent and you would be favored against '+t.fav[c]+' of 9 teams. '+(t.per[c]<floorFor(planOf(),c)?'That is under the floor of '+pc(floorFor(planOf(),c))+' percent.':'It was already under its floor and falls further.');
    s+=b.length?'This is a pivot. You give up '+listWords(b.map(c=>CATWORD[c]))+' as a guarded cat. '+b.map(under).join(' '):'This is a pivot toward a cat your plan counts low. No lock is given up.';
    if(t.target>=0) s+=' '+cap1(CATWORD[t.target])+' would become a build cat.';
    s+=' Scored under the plan it would turn into, the gain is '+r1(t.myGain)+' points, against '+r1(TR.bestPlan||0)+' for the best trade that stays on your plan today.'; }
  const fb=per.filter(x=>x>0.5).length, fa=t.per.filter(x=>x>0.5).length;
  s+=' On the real nine cat scoreboard your average week goes from '+pc(ctx.view0.weekN)+' to '+pc(t.after)+' percent, and you are favored in '+fb+' of 9 cats now and '+fa+' after.';
  if(t.bal.mult>1) s+=' It helps your position balance at '+listWords(t.bal.good)+'.'; else if(t.bal.mult<1) s+=' It hurts your position balance at '+listWords(t.bal.bad)+'.';
  if(t.o===ctx.opp) s+=' He is also your opponent this week. Yahoo takes about two days to clear a trade, so it barely changes this week\'s matchup, and the gain here is for the rest of the season.';
  if(t.two) s+=' It also opens a roster spot. These numbers assume you fill that spot with a good streamer every week, so the gain is smaller if you leave it empty or fill it poorly.';
  let close=0;
  const row=c=>{ const b=per[c], a=t.per[c], d=t.dme[c], up=d>0, role=pl.roles[c], brk=t.broke.indexOf(c)>=0; let m;
    if(role==='punt') m=up?'Your punt, so the plan gives no credit for it':'Your punt, so the plan does not count the loss';
    else if(brk) m='This is the guarded cat the pivot gives up';
    else if(up){ m=st(b)===1?(close++?'also close':'close, so this is where the trade pays most'):st(b)===0?(a>0.5?'usually a loss, and now you are the favorite':a>=0.42?'usually a loss, and now a real fight':'you are still the underdog there'):'already a strength, so it adds less';
      m=cap1((role==='build'?'build cat, ':role==='lock'?'lock, ':'')+m); if(role==='build' && b<TARGET && a>=TARGET) m+='. It reaches the target of '+pc(TARGET); }
    else if(t.spent.indexOf(c)>=0) m=(role==='lock'?'Lock':'Guarded cat')+', and it stays above the floor of '+pc(FLOOR);
    else { m=st(a)===2?'you stay a clear favorite, so you can afford it':st(a)===1?'watch it, it '+(st(b)===2?'becomes':'stays')+' a close cat':st(b)===0?'you were already losing it, so this costs little':'the real cost, it becomes a cat you usually lose';
      m=cap1((role==='build'?'build cat, ':'')+m); }
    return CATS[c]+' '+(up?'up ':'down ')+Math.abs(r1(d))+', from '+pc(b)+' to '+(brk||t.spent.indexOf(c)>=0?near(a):pc(a))+' percent. '+m+'.'; };
  return {head:oneDot([s])[0],rows:tc.up.map(row).concat(tc.dn.map(row))};
}
/* the blend behind how a player looks, in words, at the league's average games played */
function seenWords(ctx){ const g=Math.round(ctx.avgGP||0), W0=seenNew(ctx.avgGP||0,1), W={}, n=x=>x;
  // whole percents that add to 100. Each share is rounded down and the points left over go to the shares that were closest to the next whole number
  { const ks=Object.keys(W0); let left=100; ks.forEach(k=>{ W[k]=Math.floor(100*W0[k]+1e-9); left-=W[k]; }); ks.slice().sort((a,b)=>(100*W0[b]-W[b])-(100*W0[a]-W[a])).slice(0,left).forEach(k=>{ W[k]++; }); }
  const late=' A player drafted after pick 80, or not drafted at all, moves half his draft share to Josh and Yahoo, fully so from pick 100, because a late pick is one manager\'s reach and not the league\'s view.';
  const brk=' A player 20 or more spots better than his draft spot, with 5 games and 26 minutes a night over two weeks of 3 games or more, is a breakout. His draft spot fades to nothing by 60 spots and last season by half, and that share moves to this season. A player far below his draft spot loses it the same way, but only after 15 games, since managers hold on to a name through a slow start. Players who missed a lot of games over the last two seasons are marked down up to 10 percent as injury prone.';
  if(g<1) return 'How a player looks to them is a blend of ranks. Before any games it is Josh\'s rank 47 percent, last season 21, Yahoo\'s preseason rank 17 and this league\'s draft 15.'+late+' Once games start, this season takes a share that climbs and then levels off. About 25 percent by his 7th game, 45 by his 15th and 66 by his 30th, never more than 85.'+brk;
  return 'How a player looks to them is a blend of ranks. For a player with '+g+(g===1?' game':' games')+', about the league average today, it is this season '+n(W.cur)+' percent, Josh\'s rank '+n(W.josh)+', last season '+n(W.last)+', Yahoo\'s preseason rank '+n(W.yahoo)+' and this league\'s draft '+n(W.draft)+'. This season is three quarters the site\'s own rank from his line this season and a quarter Yahoo\'s rank this season once he has 5 games.'+late+' This season climbs with each player\'s own games, about 45 percent by his 15th and 66 by his 30th, never more than 85.'+brk; }
/* how the offer looks from their side, and by Josh's ranks from mine */
function tradeFair(ctx,t){
  const f=t.fair, fc=t.face||faceOf(t.give,t.get);
  let s='Most managers judge a deal by the box score and the name, not by minutes. Going by that, a box score rating that leads with points, then rebounds and assists, they get '+r0(fc.A)+' and give '+r0(fc.B)+'. ';
  s+=fc.look>=1.10?'That looks like a clear win for them.':fc.look>=1.02?'That looks a little in their favor.':fc.look>=0.97?'That looks even.':fc.look>=0.90?'That looks a touch light for them.':'That looks light for them, so expect a no.';
  s+=fc.best===2?' They give the best player in the deal by a wide margin, so the offer has to pay for that.':fc.best===1?' They give the best player in the deal.':fc.mine>=1?' You give the best player in the deal.':' The best player on each side is about the same.';
  s+=' '+t.give.concat(t.get).map(faceWords).join(' ');
  // Vikas, Nov 5 2026, version 26.14. The room view, in the words the room uses
  const rm=t.room||roomOf(t.give,t.get); s+=' The room judges a trade on the whole box score, all nine cats, plus the name. On that they get '+r0(rm.A)+' and give '+r0(rm.B)+', so '+rm.words+'.';
  const named=t.give.concat(t.get).filter(p=>p.rvRank<=50).sort((a,b)=>a.rvRank-b.rvRank); if(named.length) s+=' '+listWords(named.map(p=>p.name+' is a top '+(p.rvRank<=10?'10':p.rvRank<=25?'25':'50')+' name'))+'.';
  const back=t.give.concat(t.get).filter(p=>p.rvBack); if(back.length) s+=' '+listWords(back.map(p=>p.name+' is marked down '+Math.round(100*Math.min(0.16,ROOM_BACK*p.rvBack))+' percent for teammates due back'))+'.';
  s+=' On the value scale, which also counts this league\'s draft and Josh\'s ranks, they get '+r0(f.A)+' and give '+r0(f.B)+'.';
  const md=t.give.concat(t.get).filter(p=>p.seenWhy&&p.seenWhy.length).map(p=>p.name+' is marked down because '+listWords(p.seenWhy)); if(md.length) s+=' '+md.join('. ')+'.';
  return s;
}
/* by Josh's ranks, for your eyes only. A rank alone does not sell a trade, so it never goes in the pitch */
function tradeJosh(t){ const jr=p=>{ const r=(p.b&&p.b.josh)||p.jr; return p.name+(r?' ('+r+')':' (no Josh rank)'); };
  return 'By Josh\'s overall ranks you give '+listWords(t.give.map(jr))+' and get '+listWords(t.get.map(jr))+'. '+(t.jside==='win'?'By his ranks you get the better side of it.':'By his ranks it is about even.'); }
/* talking points. Every number comes from real stat lines, league ranks or the draft, never from a guess. A point that is not true for this deal is simply left out */
// only a real stat line counts here. This season after 10 games, or a last season of 20 games or more. A line rebuilt from an older season or a blend is not a real line, so no stat sentence is written from it
const rline=p=>{ const r=p.rl; if(!r) return null; if(r.cur && r.gp>=10) return {l:r.cur,b:0}; if(r.prev && r.pb==='last') return {l:r.prev,b:1}; return null; };
const f1=x=>(Math.round(x*10)/10).toFixed(1);
// a deal a plain value check calls even or better for them, that still gains you 2 points or more because of how it fits your build
const fitWin=t=>!!t.room && t.room.ok && t.myGain>=2;
// the season names, from the league's first week, so they roll over by themselves next year
const seasonYear=()=>{ const s=D.league && Array.isArray(D.league.weeks) && D.league.weeks[0] && D.league.weeks[0].start; return s?+s.slice(0,4):2026; };
const seasonLabel=back=>{ const y=seasonYear()-back; return y+' to '+String(y+1).slice(2); };
// one player's face value in words, what a manager sees when he looks him up
function faceWords(p){ const l=p.fvBase, a=[];
  const box=x=>f1(x.pts)+' points, '+f1(x.reb)+' rebounds and '+f1(x.ast)+' assists';
  if(p.fvSrc==='last' && l) a.push(box(l)+' last season'+(p.fvG!=null && p.fvG<60?' in '+p.fvG+' games':''));
  else if(p.fvSrc==='two' && l) a.push(box(l)+' in '+seasonLabel(2)+', since he missed most of last season');
  else a.push('no NBA record to go by, so a projection');
  if(p.rl && p.rl.gp>=1 && p.rl.cur) a.push(box(p.rl.cur)+' a game over '+p.rl.gp+' game'+(p.rl.gp===1?'':'s')+' this season'+(p.fvTrend?', '+p.fvTrend:''));
  else if(p.rl && !(p.rl.gp>=1) && teamGames(p)>0) a.push('no games yet this season');
  if(p.age>=33) a.push('he is '+p.age);
  if(isIL(p) || isOut(p) || p.ret) a.push('he is hurt');
  return p.name+', about '+r0(p.fv)+'. '+capF(listWords(a))+'.'; }
function sellKit(ctx,t){
  const o=t.o, G0=t.give.map(rline), R0=t.get.map(rline), real=G0.every(Boolean) && R0.every(Boolean), pts=[], used=new Set();
  const sum=ls=>{ const T={}; TK.forEach(k=>T[k]=ls.reduce((a,x)=>a+x.l[k],0)); return T; };
  const G=real?sum(G0):null, R=real?sum(R0):null, bs=real?new Set(G0.concat(R0).map(x=>x.b)):null;
  const when=!real?'':bs.size===1?(bs.has(0)?'this season':'last season'):'in the most recent season for each', goBy=!real?'':bs.size===1?'Going by '+(bs.has(0)?'this':'last')+' season\'s numbers':'Going by the most recent season for each player';
  const gN=listWords(t.give.map(p=>p.name)), rN=t.get.length>1?'the '+(t.get.length===2?'two':'players')+' you send':t.get[0].name, n=t.give.length;
  const stat=c=>{ if(!real) return '';
    if(c<2){ const m=c===0?['fgm','fga']:['ftm','fta']; if(!(G[m[1]]>0 && R[m[1]]>0)) return ''; const g=100*G[m[0]]/G[m[1]], r=100*R[m[0]]/R[m[1]]; if(g<r+0.5) return ''; return gN+' shot '+f1(g)+' percent '+(c===0?'from the field ':'at the line ')+when+', against '+f1(r)+' for '+rN+'.'; }
    const k=CK[c-2], g=G[k], r=R[k];
    if(c===8){ if(!(g<r*0.95)) return ''; return gN+' turned it over '+f1(g)+' times a game '+(n>1?'between them ':'')+when+', against '+f1(r)+' for '+rN+'.'; }
    if(!(g>r*1.05)) return ''; return gN+(c===2?' made ':' put up ')+f1(g)+' '+CATWORD[c]+' a game '+(n>1?'between them ':'')+when+', against '+f1(r)+' for '+rN+'.'; };
  // the pitch is about their team. What they get, what their team is already good at, where their numbers go up and how the roster fits. No ranks of players
  // 1. the stars they get, with their real numbers. A star is a player other managers value at 60 or more, about the top 25 in the league
  // a star is a player whose face value is about top 30 in the league
  const fc=t.face||faceOf(t.give,t.get), STAR=ctx.fvStar||42, byMv=t.give.slice().sort((x,y)=>y.fv-x.fv), stars=byMv.filter(p=>p.fv>=STAR), star=byMv[0];
  const lineOf=p=>{ let sl=rline(p); if(!sl && p.fvSrc==='two' && p.fvBase) sl={l:p.fvBase,b:2}; if(!sl) return ''; const l=sl.l, bits=[f1(l.pts)+' points',f1(l.reb)+' rebounds',f1(l.ast)+' assists'], ex=[];
    if(l.tpm>=2.3) ex.push(f1(l.tpm)+' threes'); if(l.stl>=1.4) ex.push(f1(l.stl)+' steals'); if(l.blk>=1.4) ex.push(f1(l.blk)+' blocks');
    return listWords(bits.concat(ex.slice(0,1)))+' a game '+(sl.b===2?'in '+seasonLabel(2):sl.b?'last season':'this season'); };
  let starS='';
  if(stars.length>=2){ starS='You get two stars, '+listWords(stars.map(p=>p.name))+'.'; stars.forEach(p=>{ const l=lineOf(p); if(l) starS+=' '+p.name+' put up '+l+'.'; }); }
  else if(star && (fc.mine>=1 || fc.best<1)){ starS=fc.mine>=1?'You get the best player in the deal, '+star.name+'.':'You get '+star.name+'.'; const l=lineOf(star); if(l) starS+=' He put up '+l+'.'; else if(fc.mine<1) starS=''; }
  else if(star && star.fv>=STAR){ starS='You get '+star.name+' back, a star in his own right.'; const l=lineOf(star); if(l) starS+=' He put up '+l+'.'; }
  if(starS) pts.push(starS);
  // 2. what their team is already good at, and that it stays good there. A cat they send from is spare
  const strong=[]; for(let c=0;c<9;c++) if(t.orank[c]<=3 && t.orankA[c]<=3) strong.push(c); strong.sort((x,y)=>t.orank[x]-t.orank[y]);
  const spare=strong.filter(c=>t.dop[c]<=-1.5);
  const goodAt=c=>c===8?'keeping turnovers low':CATWORD[c];
  let strongS=''; if(strong.length){ const ss=strong.slice(0,3); strongS='Your team is already good at '+listWords(ss.map(goodAt))+(ss.length>1?', top 3 in each,':', top 3 in the league,')+' and stays there after this deal.'+(spare.length?' What you send in '+listWords(spare.slice(0,2).map(c=>CATWORD[c]))+' is extra you can spare.':''); pts.push(strongS); }
  // 3. where their numbers go up. Their place among the ten teams and the change in an average week
  const amt=c=>{ const v=t.owk[c], b0=v[0], a0=v[1]; if(c<2){ const d=100*(a0-b0); return Math.abs(d)<0.1?'':', from '+f1(100*b0)+' to '+f1(100*a0)+' percent'; }
    const d=a0-b0, n=Math.round(Math.abs(d)); if(n<1) return ''; return c===8?', about '+n+' fewer a week':', about '+n+' more a week'; };
  const ups=[]; for(let c=0;c<9;c++){ const d=t.orank[c]-t.orankA[c]; if(d>=1 && t.dop[c]>=1) ups.push([d,c]); }
  ups.sort((x,y)=>y[0]-x[0]||t.dop[y[1]]-t.dop[x[1]]);
  const upS=ups.slice(0,3).map(x=>{ const c=x[1]; return 'Your '+CATWORD[c]+(c===8?' go down':c<2?' goes up':' go up')+'. You move from '+ordW(t.orank[c])+' to '+ordW(t.orankA[c])+' of 10'+amt(c)+'.'; });
  upS.forEach(x=>pts.push(x));
  if(!ups.length){ const lift=[]; for(let c=0;c<9;c++) if(t.dop[c]>=1.5) lift.push(c); if(lift.length) pts.push('It adds to your '+listWords(lift.slice(0,3).map(c=>CATWORD[c]))+', even if your place among the teams stays the same.'); }
  // 4. how the roster fits. Centers first, since managers guard them, then a thin spot it fills
  const cB=t.oC[0], cA=t.oC[1]; let cenS='';
  if(t.get.some(isC)) cenS='You still have '+cA+' center'+(cA===1?'':'s')+' after this, so your big man spots stay covered.'; else if(cA>cB) cenS='You get a center back, so you go from '+cB+' to '+cA+'.';
  if(cenS) pts.push(cenS);
  const thin=[[t.oGd,'guards'],[t.oFw,'forwards']].filter(x=>x[0][0]<=4 && x[0][1]>x[0][0]);
  if(thin.length) pts.push('It fills out your '+thin[0][1]+'. You go from '+thin[0][0][0]+' to '+thin[0][0][1]+'.');
  // 5. true facts about the players they would send
  const rk=[]; t.get.forEach(p=>{ const f=[]; if(p.news && p.news.st==='Out') f.push('is listed as out by ESPN'+(p.news.ret?' until around '+niceLong(p.news.ret):'')); else if(p.status) f.push('is tagged '+statusWord(p.status)); if(p.age>=32) f.push('is '+p.age); if(p.rl && p.rl.pb==='last' && p.rl.lastG<60 && !(p.rl.gp>=10)) f.push('played '+p.rl.lastG+' games last season'); if(p.ds!=null && p.ds>=1 && !p.fill) f.push('comes off the bench on the current depth chart'); if(f.length) rk.push(p.name+' '+listWords(f)); });
  const riskS=rk.length?'I am the one taking on the risk here. '+listWords(rk.slice(0,3))+'.':'';
  if(riskS) pts.push(riskS);
  // 6. the depth chart for what they get. A starter they get, or a backup stepping in for an injured starter
  const dep=t.give.filter(p=>p.ds===0 || p.fill).slice(0,2).map(p=>p.fill?p.name+' is next up while '+p.fill.who.name+' is out':p.name+' starts for '+p.team+' on the current depth chart');
  const depS=dep.length?listWords(dep)+'.':'';
  if(depS) pts.push(depS);
  // 7. why it is fair, in a way they can check. Only said when the value scale really has it even or in their favor
  // the claim about rankings is only made when Josh's ranks agree, so the pitch never promises something a check would not back up
  const fairS=fc.look>=Math.min(0.97,fc.need)?'Going by points, rebounds, assists, steals and blocks a game, this is '+(fc.look>=1.02?'in your favor':'even')+(t.jside==='even'?', and it holds up to the rankings you check it against.':'.'):'';
  if(fairS) pts.unshift(fairS);
  // 8. the cats their team is shortest in that this deal helps
  const shown=ups.slice(0,2).map(x=>x[1]), weakN=(t.weakHelp||[]).filter(c=>shown.indexOf(c)<0), weakS=weakN.length?'It helps where your team is shortest, '+listWords(weakN.slice(0,3).map(c=>CATWORD[c]))+'.':'';
  if(weakS) pts.unshift(weakS);
  if(t.give.length>t.get.length) pts.push('You get two players for one'+(t.cut?', and would drop '+t.cut.name+' to make room':'')+'.');
  // what they will say back
  let push; const worst=t.dop.map((v,c)=>[v,c]).sort((a,b)=>a[0]-b[0])[0];
  const cenP=t.get.some(isC)?' If they balk at giving up a center, remind them they still have '+cA+' after this and point to where their numbers go up.':'';
  if(fc.best>=1){ const bp=t.get.slice().sort((a,b)=>b.fv-a.fv)[0]; push='They will say '+bp.name+' is the best player in the deal. He is, '+(stars.length>=2?'but they get two stars back for him, so sell that and the fit.':'so sell fit and depth, not star power.'); }
  else if(worst[0]<=-2) push='They will point at '+CATWORD[worst[1]]+', where this costs them about '+r0(-worst[0])+' points of win chance. '+(t.orankA[worst[1]]<=3?'They are still '+ordW(t.orankA[worst[1]])+' of 10 there after the deal.':'That cost is real, so lead with what they gain.');
  else push='Expect little pushback. The deal looks even or better from their side and costs them no cat by 2 points or more.';
  push+=cenP;
  // the next offer if they say no. Same team, shares a player you get, looks better to them, still good for you
  const ids=new Set(t.get.map(p=>p.id)); let alt=null;
  (TR.alt||[]).forEach(u=>{ if(u===t || u.o!==o || u.kind!==t.kind || !u.face || u.face.look<fc.look+0.05 || !u.get.some(p=>ids.has(p.id))) return; if(u.give.length!==t.give.length || u.get.length!==t.get.length || u.fair.B>t.fair.B*1.5+5 || u.fair.B<t.fair.B*0.6 || (t.kind!=='plan' && String(u.newRoles)!==String(t.newRoles))) return; if(u.give.map(p=>p.id).sort().join()===t.give.map(p=>p.id).sort().join()) return; if(!alt || u.myGain>alt.myGain) alt=u; });
  const nm=a=>listWords(a.map(p=>p.name));
  // the opening ask. Same team, the same main player each way, you give no more and get no less, it leans your way and gains you more. Start there and fall back to this deal
  let opn=null; if(t.kind==='plan' && !t.ask){ const by=a=>a.slice().sort((x,y)=>y.fv-x.fv)[0].id, tg=by(t.give), tr=by(t.get);
    (TR.asks||[]).forEach(u=>{ if(u.o!==o || u.myGain<t.myGain+0.3 || u.give.length>t.give.length || u.get.length<t.get.length || u.fair.B>t.fair.B*1.5+5 || !u.give.some(p=>p.id===tg) || !u.get.some(p=>p.id===tr)) return; if(!opn || u.myGain>opn.myGain) opn=u; }); }
  const lean=f=>{ const d=Math.round(100*(f.look-1)); return d<=-1?'looks about '+(-d)+' percent light to them':d>=1?'still leans '+d+' percent their way'+(f.best>=1?', less than they will want for giving the best player':''):'looks about even to them'; };
  let openS=opn?'Start higher. Offer '+nm(opn.give)+' for '+nm(opn.get)+' first. It gains you '+r1(opn.myGain)+' points and '+lean(opn.face||opn.fair)+'. If they say no, come back to this deal.':'';
  if(t.plus && (!opn || t.plus.gain>=opn.myGain)) openS='Start higher. Ask for '+t.plus.x.name+' as well, so it is '+nm(t.give)+' for '+nm(t.get.concat([t.plus.x]))+'. You would drop '+t.plus.d.name+' to make room. It gains you '+r1(t.plus.gain)+' points and '+lean(t.plus.face||t.plus.fair)+'.'+(t.plus.soft>=0?' It takes '+CATWORD[t.plus.soft]+' to '+(100*t.plus.per).toFixed(1)+' percent'+''+', a little under what your plan asks of a guarded cat. Only go this far if you accept that.':'')+' If they say no, come back to this deal.';
  const altS=alt?'If they say no, try '+nm(alt.give)+' for '+nm(alt.get)+' next. It looks better to them and still gains you '+r1(alt.myGain)+' points.':'If they say no, there is no cheap sweetener that keeps this good for you. Let it go.';
  const eyes='By my numbers their average week moves '+(Math.abs(t.oGain)<0.15?'almost nowhere':(t.oGain>0?'up ':'down ')+Math.abs(r1(t.oGain))+' points')+'. '+(t.steal?'It looks fair and makes them worse, so it is a steal if they take it.':t.oGain>=0.3?'It helps them a little too, which makes it easier to defend.':'It is close to neutral for them.')+' Nothing on this page needs their team to get better. '+tradeJosh(t)+(t.sell!=='easy' && t.sellWhy && t.sellWhy.length?' On value alone this would be an easy sell. It is held back because '+listWords(t.sellWhy)+'.':'')+(fitWin(t)?' Fit check. On the box score this is even or in their favor, so a neutral check or an AI will likely call it fair. It wins for you because it fits your build, which a box score does not show.':'');
  const parts={head:'Trade idea. I send you '+nm(t.give)+' for '+nm(t.get)+'.',weak:weakS,star:starS,ups:upS.length?'It bumps your numbers. '+upS.slice(0,2).join(' '):strongS,cen:cenS && t.get.some(isC)?cenS:'',dep:depS,fair:fairS,risk:riskS,end:'Let me know what you think.'};
  const msg=[parts.head,parts.weak,parts.star,parts.dep,parts.ups,parts.cen,parts.fair,parts.risk,parts.end].filter(Boolean).join(' ');
  return {pts:oneDot(pts),push:oneDot([push])[0],alt:oneDot([altS])[0],open:oneDot([openS])[0],eyes:oneDot([eyes])[0],msg:oneDot([msg])[0],parts};
}
function pitchText(ctx,t){ const kit=sellKit(ctx,t), g=mgOf(t); if(!g || !g.m.style) return kit.msg; const P=kit.parts; let a;
  // the same true facts, ordered and trimmed for how this manager likes to be pitched
  if(g.m.style==='simple') a=[P.head,P.weak||P.ups,P.star,P.fair,P.end];
  else if(g.m.style==='cats') a=[P.head,P.weak,P.ups,P.cen,P.star,P.dep,P.risk,P.end];
  else if(g.m.style==='numbers') a=[P.head,P.star,P.ups,P.weak,P.fair,P.risk,P.dep,'Happy to walk through any of the numbers.'];
  else if(g.m.style==='ai') a=[P.head,P.weak,P.star,P.dep,P.ups,P.fair,P.risk,P.fair?'Feel free to run it past an AI or any rankings, the numbers hold up.':'',P.end];
  else a=[P.head,P.fair,P.weak,P.star,P.ups,P.dep,P.risk,P.end];
  return oneDot([a.filter(Boolean).join(' ')])[0]; }

/* drawing */
let CTX=null, CTXW=null, TR=null, PK=null, WV=null, CH=null, WK=null, RACE=null, ERR='', TRUN=0, LITE=false;
function css(){
  if($('mvcss')) return; const s=document.createElement('style'); s.id='mvcss';
  s.textContent='@media(max-width:700px){#viewMoves .chip,#viewMgr .chip{white-space:normal}}.mvhow{margin:2px 0 8px}.mvhow summary{cursor:pointer;color:var(--muted)}.mvtier{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px;padding:5px 0;border-top:1px solid var(--line);font-size:13px}.mvtier:first-of-type{border-top:0}.mvtier .small{flex-basis:100%;margin:0}.mvh{font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:700;margin:14px 0 6px}.mvnone{opacity:.75}.mvsub{display:flex;gap:6px;margin:8px 0 10px}.mvsub .btn.on{background:var(--accent,#2b6cb0);color:#fff;border-color:transparent}.mvlist{margin:6px 0 0 18px;padding:0}.mvlist li{margin:3px 0;font-size:13.5px}.mv{display:flex;flex-direction:column;gap:16px}.mvgrid{display:grid;grid-template-columns:minmax(0,400px) minmax(0,1fr);gap:16px;align-items:start}@media (max-width:1100px){.mvgrid{grid-template-columns:minmax(0,1fr)}}.mvcol{display:flex;flex-direction:column;gap:16px;min-width:0}'
  +'.mvcells{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:8px;margin:10px 0}.mvc{border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--panel-2)}.mvc .k{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:600}.mvc .v{font-family:var(--display);font-size:26px;line-height:1.1}.mvc .s{font-size:12px;color:var(--muted)}'
  +'.mvscan{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--muted)}'
  +'.mvcard{border:1px solid var(--line);border-radius:8px;background:var(--panel-2);margin-bottom:8px}.mvcard[open]{border-color:var(--accent)}.mvcard summary{list-style:none;cursor:pointer;padding:10px 12px;display:grid;grid-template-columns:54px minmax(0,1fr);gap:4px 10px;align-items:center}.mvcard summary::-webkit-details-marker{display:none}'
  +'.mvn{font-family:var(--display);font-size:28px;line-height:1;text-align:center;border-radius:8px;padding:6px 0;background:var(--panel);border:1px solid var(--line)}.mvn small{display:block;font-family:var(--body);font-size:10px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-top:2px}.mvn.must{background:var(--good-bg);color:var(--good);border-color:var(--good)}.mvn.strong{background:var(--accent-soft);color:var(--accent);border-color:var(--accent)}.mvn.helps{background:var(--warn-bg);color:var(--warn)}.mvn.skip{color:var(--muted)}'
  +'.mvt{min-width:0}.mvt b{font-size:15.5px}.mvt .sub{color:var(--muted);font-size:12.5px}.mvt .meta{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}.mvbody{padding:0 12px 12px;font-size:14px;display:flex;flex-direction:column;gap:8px;border-top:1px dashed var(--line);margin-top:2px;padding-top:10px}.mvbody p{margin:0;max-width:72ch}.mvbody .lab{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:700;display:block}'
  +'.mvbody ul{margin:4px 0 0;padding-left:18px;max-width:72ch}.mvbody li{margin:3px 0}.mvbody ul+p{margin-top:4px}.mv .mvskip,.mv .mvmine,.mv .mvtiny,.mv .mvtrend{display:none}.mv.showskip .mvskip,.mv.showmine .mvmine,.mv.showsmall .mvtiny,.mv.showtrend .mvtrend{display:block}.mvtg svg{display:block}.mvchk{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--muted);margin-top:10px;cursor:pointer}.mvchk input{width:16px;height:16px;flex:none}.mv .panel h2+h2{margin-top:14px}'
  +'.mvact{display:flex;flex-wrap:wrap;gap:8px}.mvtbl{overflow-x:auto}.mvtbl table{font-size:12.5px}.mvtbl td.num,.mvtbl th.num{text-align:right}.mvme td{background:var(--accent-soft)}.mvjc{color:var(--muted);max-width:46ch;margin-top:2px}.mvnm{min-width:210px}'
  +'.mvrow{display:grid;grid-template-columns:44px minmax(0,1fr) 108px 44px;align-items:center;gap:8px;font-size:13px;margin-bottom:5px}.mvrow .cn{font-family:var(--mono);font-size:12px}.mvrow .tv{font-family:var(--mono);font-size:11.5px;color:var(--muted);text-align:right;white-space:nowrap}.mvrow .pv{font-family:var(--mono);font-size:12px;text-align:right;font-weight:700}'
  +'.mvbig{font-family:var(--display);font-size:44px;line-height:1}.mvbig small{font-family:var(--body);font-size:13px;color:var(--muted);font-weight:500;margin-left:6px}'
  +'.mvscan{flex-wrap:nowrap;align-items:flex-start}.mvscan .ydot{margin-top:5px}.mvteam summary{cursor:pointer;list-style:none}.mvteam summary::-webkit-details-marker{display:none}.mvteam[open] summary b{color:var(--accent)}.mvteam ul{list-style:none;margin:6px 0 2px;padding:0;display:flex;flex-direction:column;gap:2px;font-size:12px}.mvteam li{display:flex;justify-content:space-between;gap:8px}.mvteam li span:last-child{font-family:var(--mono);font-size:11px;color:var(--muted);white-space:nowrap}'
  +'body.moves #quick,body.moves .controls .field,body.moves .controls>.btn,body.moves .score .cells{display:none}';
  document.head.appendChild(s);
}
const scanWhen=iso=>{ const at=new Date(iso); if(isNaN(at)) return 'an unknown day'; const hh=at.getHours(); return at.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})+' at '+((hh%12)||12)+'.'+String(at.getMinutes()).padStart(2,'0')+(hh<12?' am':' pm'); };
let NEWSCAN=false, SCANCHK=0;
function scanLine(ctx){
  const sc=ctx.scan, at=new Date(sc.at), age=(nowDate()-at)/36e5;
  const hh=at.getHours(); const when=at.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})+' at '+((hh%12)||12)+'.'+String(at.getMinutes()).padStart(2,'0')+(hh<12?' am':' pm');
  const dot=age<=30?'ok':age<=72?'warn':'bad';
  let basis; if(ctx.wbar<0.02) basis='Numbers are based on last season, shaped by Josh Lloyd\'s ranks'+(hasJC()?' and his category calls':'')+'. No games have been played yet.'; else if(ctx.wbar<0.75) basis='Numbers blend last season with this season so far, about '+r0(ctx.avgGP)+(r0(ctx.avgGP)===1?' game':' games')+' per player.'; else basis='Numbers are based on this season, about '+r0(ctx.avgGP)+' games per player.';
  return '<div class="mvscan"><span class="ydot '+dot+'"></span><span>Yahoo was last scanned '+esc(when)+(age>30?', that is '+(age<48?r0(age)+' hours':Math.floor(age/24)+' days')+' old':'')+'. '+basis+' Every number is a model estimate.</span></div>'
    +(NEWSCAN?'<div class="switch" style="margin-top:8px">A newer Yahoo scan is on the site. Reload this page before you act on these numbers.</div>':'')+(D.games?'':'<div class="switch" style="margin-top:8px">The box scores did not load. Recent form, fill ins and pinned risers are off until you reload this page.</div>')
    +(age>48?'<div class="switch" style="margin-top:8px">The last Yahoo scan is '+Math.floor(age/24)+' days old. Rosters, injury tags, pickups and trades below may be out of date. Run a fresh scan before you act on them.</div>':'');
}
let MODE='moves';
function render(){
  css(); if(MODE==='mgr'){ const rm=$('viewMgr'); if(!rm) return; rm.innerHTML=(D.scan&&CTXW?'<div class="mv"><div class="panel">'+scanLine(CTXW)+'</div>'+mgrPage(CTXW)+notesPanel()+'</div>':'<div class="panel"><h2>Trades by manager</h2><p class="empty">'+(D.loading?'Loading the league data.':'Scoring trades.')+'</p></div>'); wire(rm); return; }
  const root=$('viewMoves'); if(!root) return;
  if(D.miss && D.miss.length && !D.loading){ root.innerHTML='<div class="panel"><h2>Pickups and trades</h2><p class="empty">'+(D.miss.length===1?'One data file did not load properly, ':'Some data files did not load properly, ')+esc(D.miss.join(', '))+'. No numbers are shown because they would be wrong without '+(D.miss.length===1?'it':'them')+'. Check your connection and try again.</p><div class="mvact"><button class="btn" id="mvretry" type="button">Try again</button></div></div>'; const b=$('mvretry'); if(b) b.onclick=()=>{ D.miss=null; load(); }; return; }
  if(!D.scan || !D.league || !D.sched){ root.innerHTML='<div class="panel"><h2>Pickups and trades</h2><p class="empty">'+(D.loading?'Loading the league data.':'No Yahoo scan is loaded yet. The daily scan puts it here.')+'</p></div>'; return; }
  const ctx=CTX, wk=WK, pk=PK, me=ctx.base[ME], rc=RACE; const mine=rc.rows.find(r=>r.tid===ME);
  const oppName=ctx.opp?((ctx.teams[ctx.opp]||{}).name||''):'';
  let h='<div class="mv'+(ST.showSkip?' showskip':'')+(ST.showMine?' showmine':'')+(ST.showTrend?' showtrend':'')+(ST.small?' showsmall':'')+'">';
  h+='<div class="panel">'+scanLine(ctx);
  h+='<div class="mvcells">';
  // Vikas, Nov 4 2026. Both numbers are a forecast for Sunday night. The Monday call stays put all week, and the cats you lead right now are shown apart
  const ln=leadNow(ctx);
  h+='<div class="mvc"><div class="k">Week '+ctx.wk.n+' win chance</div><div class="v">'+(wk?pc(wk.win)+'%':'none')+'</div><div class="s">'+(wk?'vs '+esc(oppName)+(ctx.partial?', days left only':'')+(WK0?', Monday call '+pc(WK0.win)+'%':''):'no matchup')+'</div></div>';
  h+='<div class="mvc"><div class="k">Cats on track by Sunday</div><div class="v">'+(wk?wk.fav:0)+' of 9</div><div class="s">'+(ln?'leading '+ln.lead+' of 9 right now, ':'')+'you need 5</div></div>';
  { const pt0=planTable(ctx,planOf()); h+='<div class="mvc"><div class="k">Plan cats on target</div><div class="v">'+pt0.hit+' of '+pt0.of+'</div><div class="s">at '+pc(TARGET)+' percent or better</div></div>'; }
  h+='<div class="mvc"><div class="k">Average week</div><div class="v">'+pc(me.week)+'%</div><div class="s">rest of season, ranks '+mine.pos+' of 10</div></div>';
  h+='<div class="mvc"><div class="k">Top four chance</div><div class="v">'+pc(mine.top4)+'%</div><div class="s">about '+r0(mine.wins)+' cat wins by week 18</div></div>';
  h+='<div class="mvc"><div class="k">Adds left, week '+ctx.wk.n+'</div><div class="v">'+ctx.addsNow+' of '+(D.league.adds||4)+'</div><div class="s">waiver spot '+((ctx.teams[ME]||{}).waiver||'?')+' of 10'+(pk.week && pk.week.n!==ctx.wk.n?', week '+pk.week.n+' has '+pk.adds+' left':'')+'</div></div>';
  h+='</div>';
  h+='<div class="final">'+goalLine(ctx,wk,pk)+'</div>';
  if(ST.marks.length){ const fr=ST.marks.filter(m=>m.type==='trade' && isDay(m.from) && m.from>ctx.now.date).map(m=>m.from).sort(); h+='<div class="switch" style="margin-top:10px">You marked '+ST.marks.length+' move'+(ST.marks.length===1?'':'s')+' since the last Yahoo scan, so the lists below already count '+(ST.marks.length===1?'it':'them')+'.'+(fr.length?' This week counts a marked trade from '+nice(fr[0])+', when Yahoo should process it.':'')+' The next scan replaces this with what Yahoo shows.<div><button class="btn" id="mvundo" type="button">Undo my marked moves</button></div></div>'; }
  h+='</div>';
  h+=planPanel(ctx,pk);
  h+='<div class="mvgrid"><div class="mvcol">'+weekPanel(ctx,wk)+leaguePanel(ctx,rc)+tierBox(ctx)+'</div><div class="mvcol">'+pickPanel(ctx,pk)+tradePanel(ctx)+teamPanel(ctx,wk)+notesPanel()+'</div></div>';
  h+='</div>';
  root.innerHTML=h; wire(root);
}
function goalLine(ctx,wk,pk){
  if(!wk) return 'No matchup found for this week.';
  const need=5-wk.fav; const top=pk.list[0];
  // Vikas, Nov 4 2026. wk.fav is the cats you are on track to win by Sunday, never the cats you lead now. The live lead is said apart. A swing cat is the same thing
  // everywhere on this page, a cat between 42 and 58 percent
  const ln=leadNow(ctx), on=esc((ctx.teams[ctx.opp]||{}).name||'');
  const now=ln?(ln.lead>=5?'You lead '+ln.lead+' of 9 cats right now. ':'You lead '+ln.lead+' of 9 cats right now'+(ln.lead+ln.trail<9?', with '+(9-ln.lead-ln.trail)+' tied':'')+'. '):'';
  let s=now+(wk.fav>=5?'With the games left you are on track to win '+wk.fav+' of 9 against '+on+' by Sunday. '+(ln&&ln.lead>=5?'Hold the lead':'Keep it that way')+' and protect the close ones.':'With the games left you are on track for only '+wk.fav+' of 9 against '+on+', so you need '+need+' more. Keep adding and trading until this reads 5 or more.');
  if(WK0){ const mv=wk.probs.map((p,c)=>[p-WK0.probs[c],c]).filter(x=>Math.abs(x[0])>=0.1).sort((a,b)=>Math.abs(b[0])-Math.abs(a[0])).slice(0,2);
    const d=Math.round(100*(wk.win-WK0.win)); s+=' The Monday call was '+pc(WK0.win)+' percent'+(Math.abs(d)<2?', about where it is now.':', now '+pc(wk.win)+(mv.length?', mostly from '+listWords(mv.map(x=>CATS[x[1]]+' '+(x[0]>0?'up':'down')+' from '+pc(WK0.probs[x[1]])+' to '+pc(wk.probs[x[1]])))+'.':'.')); }
  { const sw=swingWords(wk.swing); if(sw) s+=' '+esc(sw); }
  const close=wk.probs.map((p,c)=>[Math.abs(p-0.5),c,p]).filter(x=>x[0]<=0.08).sort((a,b)=>a[0]-b[0]).slice(0,3).map(x=>CATS[x[1]]);
  if(close.length) s+=close.length===1?' The close cat is '+close[0]+'.':' The close cats are '+listWords(close)+'.';
  if(top && top.band!=='skip') s+=(ctx.noAdds?' You have no adds left this week. Best pickup for week '+pk.week.n+' is ':' Best pickup now is ')+esc(top.p.name)+' at '+top.need+'.'; else if(top) s+=' No pickup scores 50 or more right now.';
  return s;
}
function weekPanel(ctx,wk){
  if(!wk) return '<div class="panel"><h2>This week</h2><p class="empty">No matchup this week.</p></div>';
  const oppName=(ctx.teams[ctx.opp]||{}).name||''; const live=!!ctx.act; const fm=(t,c)=>c===0?(t.fga>0?(100*t.fgm/t.fga).toFixed(1):'0'):c===1?(t.fta>0?(100*t.ftm/t.fta).toFixed(1):'0'):String(r0(t[CK[c-2]]));
  let h='<div class="panel"><h2>Week '+ctx.wk.n+' vs '+esc(oppName)+' <span>'+nice(ctx.wk.start)+' to '+nice(ctx.wk.end)+'</span></h2>';
  h+='<div class="mvbig">'+pc(wk.win)+'%<small>chance to win 5 or more cats'+(ctx.partial?' over the days left':'')+', about '+r1(wk.exp)+' cats expected</small></div>';
  h+='<p style="margin:4px 0 8px;color:var(--muted)">'+esc((WK0?'Monday call '+pc(WK0.win)+' percent, worked out from the first scan of the week. ':'')+calWords())+'</p>';
  { let luW=''; try{ if(ctx===CTX && wk===WK) luW=lineupWords(lineupHelp(ctx)); }catch(e){} const a=[swingWords(wk.swing),dueWords(wk.swing,oppName),legalWords(wk),parkWords(wk,oppName),luW].filter(Boolean); if(a.length) h+='<p class="small" style="margin:0 0 8px">'+esc(a.join(' '))+'</p>'; }
  if(ctx.partial) h+='<div class="switch">The last scan holds no score for this week, so the days already played are missing. These numbers cover only the games from '+nice(ctx.from)+' on and are not the real state of the week. Run a fresh scan to see it.</div>';
  h+='<p class="small">'+(live?'Live score from the scan plus the games still to come. ':ctx.partial?'Projected totals for the days left. ':'Projected totals for the week. ')+'Your lineup has '+r0(wk.me.rest.s)+(r0(wk.me.rest.s)===1?' player start ':' player starts ')+(live||ctx.partial?'left':'planned')+', theirs has '+r0(wk.op.rest.s)+'.</p>';
  wk.probs.forEach((p,c)=>{ const col=p>=0.5?'var(--good)':'var(--bad)'; const w=Math.abs(p-0.5)*100; const left=p>=0.5?50:50-w;
    h+='<div class="mvrow"><span class="cn">'+CATS[c]+'</span><span class="bar"><span class="mid"></span><span class="fill" style="left:'+left+'%;width:'+w+'%;background:'+col+'"></span></span><span class="tv">'+fm(wk.me.tot,c)+' vs '+fm(wk.op.tot,c)+'</span><span class="pv" style="color:'+col+'">'+pc(p)+'</span></div>'; });
  h+='<p class="small">The number on the right is your chance to win that cat by Sunday night. Green means you are on track to win it, which is not the same as leading it right now.</p></div>';
  return h;
}
// the long explanations sit behind a small toggle, closed, so the page shows only what changes from day to day. Vikas, Oct 24 2026
const how=t=>'<details class="mvhow"><summary class="small">How this works</summary><p class="small">'+t+'</p></details>';
/* the Long term sub tab, real waiver claims and the best long term free agents */
function wavCard(ctx,r){
  const p=r.p, pl=WV.plan, cats=r.ds.map((v,c)=>[v,c]).filter(x=>Math.abs(x[0])>=0.3 && !pl.punt.includes(x[1])).sort((a,b)=>Math.abs(b[0])-Math.abs(a[0])).slice(0,5);
  const word=r.call==='pick'?'pick up now':r.call==='watch'?'watch':'skip';
  const tr=(TR && TR.list || []).slice(0,3).find(t=>r.drop && t.give.some(x=>x.id===r.drop.id));
  const by=r.by?(ctx.teams[r.by.team]||{}).name||'a team':'';
  const day=r.by?r.by.day.replace(/^([A-Za-z]{3})(\d+)$/,'$1 $2'):'';
  let does='Your average week for the rest of the season goes '+(r.gR>=0?'up ':'down ')+r1(Math.abs(r.gR))+' points, counted the way your plan counts cats.';
  does+=cats.length?' The cats that move most over the season are '+cats.map(x=>CATS[x[1]]+' '+updn(x[0])).join(', ')+'.':' No plan cat moves by much.';
  let call;
  if(r.call==='pick') call='Pick him up now'+(r.wd?'. Put in a claim today and he joins you when he clears on '+nice(r.wd)+'.':'. He is a free agent, so he joins you right away.');
  else if(r.call==='watch' && r.watch==='mins') call='Not yet. '+(p.gp>0?'He has played only '+p.gp+' game'+(p.gp===1?'':'s')+' this season, about '+Math.round(p.m14!=null?p.m14:p.proj.mp)+' minutes a game,':'He has no real games this season')+' and is not a starter, so his minutes are still a guess. Pick him up if he plays '+r.need+' minutes or more a game over his next two or three games. Below that he is not worth the spot.'+(p.ds!=null && p.ds>=1 && r.need>(p.m14!=null?p.m14:p.proj.mp)+4?' That is well above what he is playing, so it is unlikely while the players ahead of him are healthy.':'');
  else if(r.call==='watch' && r.watch==='early') call='Not yet. It is the first two weeks of the season, so there are not enough real games to trust anyone yet. If he keeps this up through week 2 he becomes a pick up now.';
  else if(r.call==='watch' && r.watch==='proof') call='Not yet. He has not shown it in real games. Pick him up once he has two weeks of production at this level, or his role grows.';
  else if(r.call==='watch') call='Not yet. He is out'+(p.ret?' until about '+nice(p.ret):'')+'. Pick him up a few days before he is due back, so he does not take a roster spot while he sits.';
  else call=r.gR>=0.3?'Skip. He helps your season a little, but not enough to give up a roster spot for.':'Skip. He does not make your season better.';
  const costs=r.drop?'You drop '+r.drop.name+' for him, the drop that leaves your season best'+(r.dropWhy&&r.dropWhy.why?'. He can go because he is '+r.dropWhy.why:'')+'.'+(tr?' '+r.drop.name+' is also in one of your top trades, '+tr.give.map(x=>x.name).join(' and ')+' for '+tr.get.map(x=>x.name).join(' and ')+', so dropping him ends that deal.':''):WV.free?'You have an open roster spot, so no drop is needed.':'No drop is needed.';
  const claim=r.wd?'He clears waivers on '+nice(r.wd)+'. A claim puts you at the back of the waiver line, you are number '+((ctx.teams[ME]||{}).waiver||'?')+' now.':r.waiver?'He is on waivers. A claim puts you at the back of the waiver line.':'He is a free agent, so he needs no claim and can play right away.';
  const news=(p.news&&p.news.note?p.news.note:'')+(isOut(p)&&p.ret?(p.news&&p.news.note?' ':'')+'He is out now and counted from about '+nice(p.ret)+', when he is due back.':'');
  return '<details class="mvcard'+(r.call==='skip'?' mvnone':'')+'"><summary><span class="mvn '+(r.call==='pick'?'must':r.call==='watch'?'helps':'skip')+'">'+bsg(r.gR)+'<small>'+word+'</small></span><span class="mvt"><b>'+esc(p.name)+'</b> <span class="sub">'+esc(p.team)+', '+esc(p.pos.join(' '))+(r.drop?', drop '+esc(r.drop.name):'')+'</span>'
    +'<span class="meta"><span class="chip muted">Season '+updn(r.gR)+'</span>'+(r.built.length?'<span class="chip gem">Builds '+r.built.map(c=>CATS[c]).join(' ')+'</span>':'')+(r.hurt.length?'<span class="chip bad">Hurts '+r.hurt.map(c=>CATS[c]).join(' ')+'</span>':'')
    +(r.wd?'<span class="chip warn">Waiver claim, clears '+nice(r.wd)+'</span>':r.waiver?'<span class="chip warn">Waiver claim</span>':'<span class="chip good">Free agent</span>')
    +(r.call==='watch'&&r.watch==='mins'?'<span class="chip warn">Needs '+r.need+' minutes</span>':'')+(r.call==='watch'&&r.watch==='early'?'<span class="chip warn">Too early to tell</span>':'')+(r.call==='watch'&&r.watch==='proof'?'<span class="chip warn">Needs real games</span>':'')+(tr&&r.call!=='skip'?'<span class="chip bad">Ends a trade</span>':'')
    +(isOut(p)&&p.ret?'<span class="chip warn">Back about '+nice(p.ret)+'</span>':'')    +(r.by?'<span class="chip muted">Dropped by '+esc(by)+' '+esc(day)+'</span>':'')+newsChip(p)+(r.josh>0?'<span class="chip gem">Josh likes him</span>':'')+cyChip(p)+(p.status?'<span class="chip bad">'+esc(statusWord(p.status))+'</span>':'')+'</span></span></summary>'
    +'<div class="mvbody"><p><span class="lab">Why him</span>'+esc(whyHim(ctx,p,r.ds,call))+'</p><p><span class="lab">What to do</span>'+esc(call)+'</p><p><span class="lab">What it does for your season</span>'+esc(does)+'</p><p><span class="lab">What it costs</span>'+esc(costs)+'</p><p><span class="lab">How you get him</span>'+esc(claim)+'</p>'
    +(r.by?'<p><span class="lab">Who dropped him</span>'+esc(by+' dropped him on '+day+'.')+'</p>':'')+(news?'<p><span class="lab">News</span>'+esc(news)+'</p>':'')
    +(r.call==='pick'?'<div class="mvact"><button class="btn" type="button" data-add="'+esc(p.id)+'" data-drop="'+esc(r.drop?r.drop.id:'')+'" data-il="">I made this add</button></div>':'')+'</div></details>';
}
/* a trade chip card */
function chipCard(ctx,r){
  const p=r.p, n1=v=>Math.round(v), sl=(l,lab,rk)=>l?lab+' '+l[0]+' games, '+r1(l[1])+' minutes, '+r1(l[7])+' points, '+r1(l[6])+' threes, '+r1(l[8])+' rebounds, '+r1(l[9])+' assists'+(rk?', rank '+rk+' that season':'')+'.':lab+' no NBA games on file.';
  const word=r.call==='grab'?'grab tonight':r.call==='watch'?'watch':'pass';
  const g14=p.g14||0, s14=p.v14!=null?(p.v14>=p.val?'above':'below'):'';
  let now='He has '+(p.gp||0)+' game'+(p.gp===1?'':'s')+' this season'+(p.m14!=null?', playing about '+n1(p.m14)+' minutes':'')+(s14?', '+s14+' what he was expected to do':'')+'. A spike from '+(p.gp||0)+' game'+(p.gp===1?'':'s')+' counts '+Math.round(100*r.w)+' percent, so one hot night cannot carry him.';
  let trend=''; if(r.r1s && r.r2s) trend=r.r1s<r.r2s-25?' He was better last season than the year before, so the trend is up.':r.r2s<r.r1s-25?' He was better two seasons ago, so last season was a dip and he has shown more before.':' His last two seasons were about the same level.';
  const track=sl(r.l2,'2024 to 25,',r.r2s)+' '+sl(r.l1,'2025 to 26,',r.r1s)+trend;
  const role=(p.ds===0?'He starts on the depth chart.':p.ds===1?'He is first off the bench at his spot.':p.ds!=null?'He is deeper on the bench.':'He is not on the depth chart.')+(p.role==='up'?' His minutes are up.':'')+glWords(p)+(p.fill?' He is filling in for '+p.fill.who.name+', who is out.':'')+(p.news&&p.news.note?' '+p.news.note:'');
  const mkt='Yahoo has him at '+(p.cur||'no')+' in its rank for this season and '+r.pct+' percent rostered'+(r.pct>r.pct0?', up from '+r.pct0+' at the last scan, so other managers are noticing':'')+'.';
  const buy=!CH.hasMg?'Load the manager notes in this browser to see which managers would pay for him.':r.buyers.length?'Managers whose needs he fits, '+r.buyers.join(', ')+'.':'No manager in the notes needs what he does right now. A manager who counts waiver pickups as nothing is never counted.';
  const hold=(r.gR==null?'There is no drop allowed by your rules, so he cannot be added without breaking them.':'While you hold him your season goes '+(r.gR>=0?'up ':'down ')+r1(Math.abs(r.gR))+' points with '+r.drop.name+' dropped.')+(r.wd?' He is on waivers until '+nice(r.wd)+(r.tom?' and plays that day.':' and does not play that day.'):(r.tom?' He plays on '+nice(r.day)+', the first day an add can play.':' He does not play on '+nice(r.day)+'.'));
  const what=r.call==='grab'?(r.wd?'Put in a claim tonight before another manager does, he clears on '+nice(r.wd):'Pick him up tonight before another manager does')+(r.drop?', dropping '+r.drop.name:'')+'. Shop him once he keeps it up. If he plays under '+r.bail+' minutes a game over his next 3 games, drop him and move on.':r.call==='watch'?(r.costly?'Not yet, and only as a trade piece. Holding him costs your season '+r1(-r.gR)+' points, so he is worth adding only with a buyer lined up.':'Not yet. Check again after his next game. If he keeps the minutes and the production, he becomes a grab.'):'Pass.';
  const parts=[['Spike',r.spike,CHW.spike],['Track record',r.track,CHW.track],['Role',r.role,CHW.role],['Market',r.heat,CHW.heat],['Buyers',r.appeal,CHW.appeal],['Fit',r.fit,CHW.fit]].map(x=>'<span class="chip muted">'+x[0]+' '+Math.round(x[1]*x[2])+' of '+x[2]+'</span>').join('');
  return '<details class="mvcard"><summary><span class="mvn '+(r.call==='grab'?'must':r.call==='watch'?'helps':'skip')+'">'+r.score+'<small>'+word+'</small></span><span class="mvt"><b>'+esc(p.name)+'</b> <span class="sub">'+esc(p.team)+', '+esc(p.pos.join(' '))+(r.drop?', drop '+esc(r.drop.name):'')+'</span>'
    +'<span class="meta"><span class="chip gem">Trade chip</span>'+(r.wd?'<span class="chip warn">Waiver claim, clears '+nice(r.wd)+'</span>':p.fa==='W'?'<span class="chip warn">Waiver claim</span>':'<span class="chip good">Free agent</span>')+parts+'</span></span></summary>'
    +'<div class="mvbody"><p><span class="lab">What to do</span>'+esc(what)+'</p><p><span class="lab">This season</span>'+esc(now)+'</p><p><span class="lab">Track record</span>'+esc(track)+'</p><p><span class="lab">Role</span>'+esc(role)+'</p><p><span class="lab">Market</span>'+esc(mkt)+'</p><p><span class="lab">Who might buy</span>'+esc(buy)+'</p><p><span class="lab">While you hold him</span>'+esc(hold)+'</p>'
    +(r.call==='grab'&&r.drop?'<div class="mvact"><button class="btn" type="button" data-add="'+esc(p.id)+'" data-drop="'+esc(r.drop.id)+'" data-il="">I made this add</button></div>':'')+'</div></details>';
}
/* the Trade chips tab. Free agents and waiver claims whose stock is rising. Each card says plainly which one he is */
function chipPage(ctx){
  let h=how('Players you can add whose stock is rising, worth grabbing before another manager does and holding for a trade, even when they do not fit your plan. Most are free agents you can add right away. A waiver claim is marked on his card with the day he clears. The score out of 100 adds up the spike in real games 25, track record over the last two seasons 20, role 20, market heat on Yahoo 15, managers who would pay for him 10, and what he does for you while you hold him 10. Grab tonight needs 60 or more, a real spike or a hot market, and a drop your rules allow.');
  if(!CH || !CH.list.length) h+='<p class="empty">No trade chip worth chasing right now.</p>'; else CH.list.forEach(r=>{ h+=chipCard(ctx,r); });
  return h; }
function wavPage(ctx){
  if(!WV) return '<p class="empty">Waivers load with the pickups.</p>';
  let h=how('These are longer term adds. A waiver claim takes days to clear, so this week\'s games count for nothing here. Each player is scored only on the rest of the season, counted the way your plan counts cats, so your punt earns nothing. The number is how many points your average week goes up with him in place of the drop that leaves your season best. Every card ends in one call. Pick up now means do it today. Watch means he is worth it only once something happens, the card says what, either real minutes or his return from injury. Skip means he is not worth a roster spot. Pick up now needs a season lift of '+r1(WPICK)+' or more, and a player with no real games who is not a starter has to clear that bar at 18 minutes, or he is a Watch. Drops follow your rules. Your top 8 players, Kyrie, your trade only and floating lists and picks from rounds 1 to 12 are not dropped here, unless a mid round pick is slumping or out long with no IL spot, or anyone is out for the season. In the first two weeks of the season only an injury replacement can be a pick up now, since there are too few real games to trust.');
  h+='<h3 class="mvh">On waivers now</h3>';
  if(!WV.onW.length && !WV.skipped.length) h+='<p class="empty">Nobody is on waivers right now.</p>'; else WV.onW.forEach(r=>{ h+=wavCard(ctx,r); });
  WV.skipped.forEach(x=>{ h+='<p class="small">'+esc(x.p.name)+' is also on waivers'+(x.by?', dropped by '+esc((ctx.teams[x.by.team]||{}).name||'a team')+' '+esc(x.by.day.replace(/^([A-Za-z]{3})(\d+)$/,'$1 $2')):'')+', but he '+x.why+', so he is not scored.</p>'; });
  h+='<h3 class="mvh">Best long term adds from free agents</h3>';
  if(!WV.longer.length) h+='<p class="empty">No free agent lifts your season by 0.3 points or more right now.</p>'; else WV.longer.forEach(r=>{ h+=wavCard(ctx,r); });
  return h;
}

/* My tiers. Your roster in Vikas's four groups, with the review on each player. A review checks a trade only or floating player again once he reaches
   his games, and says move him down when the best long term free agent would add the pick up bar or more to your average week in his place.
   A droppable player, or one on no list, earns a move up after 10 games once his box score rating matches the lowest on the trade only list with steady minutes */
function rosterTiers(ctx){ const mine=ctx.ros[ME]||[], pl=planOf(), b0p=planWeekOf(ctx,ctx.view0.prs,pl,false);
  const lift=(inP,outP)=>{ const T=scaleT(seasonTotals(ctx,ME,[outP],[inP]),1/ctx.tweeks), v=myView(ctx,T); return 100*(planWeekOf(ctx,v.prs,pl,false)-b0p); };
  const best=((WV&&WV.longer)||[]).map(r=>r.p).find(p=>p && p.proj && !isOut(p))||null;
  const tf=mine.filter(p=>tierKey(p)==='trade' && p.fv!=null && !isOut(p)).map(p=>p.fv), bar=tf.length?Math.min.apply(null,tf):null;
  const rows=mine.map(p=>{ const tier=tierKey(p), rv=REVIEW[B.nkey(p.name)]||null, gp=p.gp||0, due=!!(rv && rv.games && gp>=rv.games), mp=p.m14!=null?p.m14:(p.proj?p.proj.mp:0); let flag='', call='', L=null;
    if(tier==='drop' || tier==='none'){
      if(gp>=10 && bar!=null && p.fv!=null && p.fv>=bar && mp>=26){ flag='up'; call='Earning a move up. His box score rating of '+r0(p.fv)+' matches your trade only list and he plays steady minutes.'; }
      else call=tier==='drop'?'Droppable, he can go for any clear upgrade.':(tierOf(p)==='pickup'||tierOf(p)==='late')?'A pickup on no list yet, so he counts as droppable until he earns a spot.':'On no list yet, so your draft round rules decide when he can go.'; }
    else { if(best && p.proj && !isIL(p)) L=lift(best,p);
      if(due && L!=null && L>=WPICK){ flag='down'; call='Review says move him down. '+best.name+' would add '+r1(L)+' points to your average week in his place.'; }
      else if(due){ flag='kept'; call='Review done, he has earned his spot so far.'; }
      else call=rv && rv.games?'Review at '+rv.games+' games, he has played '+gp+'.':(tier==='trade'?'Trade only, moved only in a trade.':'Floating, earning his spot.'); }
    return {p,tier,gp,rv,due,flag,call,L}; });
  return {rows,best,bar}; }
function tierBox(ctx){ const T=rosterTiers(ctx), word={float:'Floating',drop:'Droppable',none:'Droppable'}, cls={float:'warn',drop:'muted',none:'muted'};
  const rs=T.rows.filter(r=>r.tier!=='trade').sort((a,b)=>(a.tier==='float'?0:1)-(b.tier==='float'?0:1));
  let h='<div class="panel"><h2>My tiers <span>floating and droppable</span></h2>';
  { const st=staleTiers(ctx); if(st.length) h+='<div class="mvtier"><b>'+esc(listWords(st))+'</b><span class="chip bad">Not on your roster</span><span class="small">'+(st.length>1?'These names are':'This name is')+' still in the tiers or reviews in your plan and should come out.</span></div>'; }   if(!rs.length) h+='<p class="empty">Everyone on your roster is trade only.</p>';
  rs.forEach(r=>{ const short=r.flag==='down'?'Review says move down':r.flag==='up'?'Earning a move up':r.flag==='kept'?'Earned his spot':r.rv && r.rv.games?'Review at '+r.rv.games+' games, '+r.gp+' played':r.tier==='float'?'Earning his spot':'Can go for any clear upgrade';
    h+='<div class="mvtier"><b>'+esc(r.p.name)+'</b><span class="chip '+cls[r.tier]+'">'+word[r.tier]+'</span>'+(r.flag==='down'?'<span class="chip bad">Move down</span>':r.flag==='up'?'<span class="chip gem">Move up</span>':'')+cyChip(r.p)+(isIL(r.p)?'<span class="chip warn">IL</span>':'')+'<span class="small">'+esc(short+(r.flag==='down'?', '+r.call.replace(/^Review says move him down\. /,''):'')+(r.rv && r.rv.note?'. Watch '+r.rv.note:''))+'</span></div>'; });
  return h+'</div>'; }
/* why him. The full read on a player before you add him. Both seasons, this season so far, the trend, his minutes, his spot on the depth chart,
   what he does for your plan, and one plain verdict. Every number comes from the stat files or the scan */
function whyHim(ctx,p,ds,verdict){ const a=[], k=B.nkey(p.name), l1=priorOf(p.name), l2=seasonLine(D.prior2,k);
  const box=(x,g,mp)=>f1(x[7])+' points, '+f1(x[8])+' rebounds, '+f1(x[9])+' assists, '+f1(x[6])+' threes and '+f1(x[10])+' steals'+(mp?' in '+r0(mp)+' minutes':'')+(g?' over '+g+' games':'');
  a.push(l1?'Last season '+box(l1,l1[0],l1[1])+'.':'No NBA games last season.');
  if(l2) a.push('The season before '+box(l2,l2[0],l2[1])+'.');
  const c=p.rl && p.rl.cur;
  if(c && p.rl.gp>=1) a.push('This season '+f1(c.pts)+' points, '+f1(c.reb)+' rebounds and '+f1(c.ast)+' assists a game in '+r0(c.mp)+' minutes over '+p.rl.gp+' game'+(p.rl.gp===1?'':'s')+'.');
  else a.push(teamGames(p)>0?'No games yet this season, though his team has played '+teamGames(p)+'.':'No games yet this season.');
  if(p.fvTrend) a.push('Trend, '+p.fvTrend+(p.rl.gp<3?', from a small sample':'')+'.');
  const mpL=l1?l1[1]:null, mpN=(p.m14!=null && p.g14>=1)?p.m14:(c?c.mp:null);
  if(mpN!=null && mpL) a.push('Minutes, '+r0(mpN)+' this season against '+r0(mpL)+' last season, '+(mpN>=mpL*1.15?'up':mpN<=mpL*0.85?'down':'about the same')+'. The model counts him at '+r0(p.proj.mp)+'.');
  else if(p.proj) a.push('Minutes, the model counts him at '+r0(p.proj.mp)+'.');
  if(p.fill) a.push('Depth chart, next up behind '+p.fill.who.name+', who is out.'); else if(p.ds!=null) a.push('Depth chart, '+spotWord(p.ds)+(p.dsWas!=null && p.dsWas!==p.ds && p.dsSince?', moved there '+nice(p.dsSince):'')+'.'); else a.push('Depth chart, not listed.');
  if(ds){ const pl=planOf(), up=[], dn=[]; ds.forEach((v,ci)=>{ if(pl.roles[ci]==='punt') return; if(v>=0.7) up.push(ci); else if(v<=-0.7) dn.push(ci); });
    a.push(up.length||dn.length?'For your plan he '+(up.length?'adds '+listWords(up.map(ci=>CATS[ci])):'adds no plan cat')+(dn.length?' and costs '+listWords(dn.map(ci=>CATS[ci])):'')+' over the season.':'For your plan no cat moves much over the season.'); }
  if(verdict) a.push('Verdict, '+verdict);
  return a.join(' '); }
/* sell high. Your players whose box score is running well above a modest record while their minutes and role have not changed, so the market is paying for a hot stretch.
   And rising players, whose hot start is backed by a solid record, so their price is real and they are worth keeping */
function sellHigh(ctx){ const solid=ctx.fvSolid||25, today=ctx.now.date, sell=[], rise=[];
  ctx.ros[ME].forEach(p=>{ const k=B.nkey(p.name); if(NEVER.has(k) || (HOLD[k] && today<HOLD[k]) || !p.rl || !p.fvC || !p.fvL) return;
    if(p.rl.gp>=3 && p.fvC>=1.2*p.fvL && p.fvL<solid && p.role!=='up' && !p.fill && !isIL(p) && !isOut(p) && !outYet(p,today)) sell.push(p);
    // 26.32. Your own player who is hot while a starter at his spot is out is a sell high, his role shrinks when that starter is back
    else if(p.rl.gp>=3 && !isIL(p) && !isOut(p) && fillRole(ctx,p)) sell.push(p);
    else if(p.rl.gp>=1 && p.fvC>=1.15*p.fvL && p.fvL>=solid) rise.push(p); });
  return {sell,rise}; }
// what changed for a sell high player, Vikas Oct 28 2026. The card used to say same minutes and role for everyone. Now it reads the depth chart and his minutes
function sellWhy(p){ const base=p.mpNoDepth||(p.prior&&p.prior.mp)||null, m=p.m14, up=[], dn=[], on=p.dsSince?' on '+nice(p.dsSince):'';
  if(p.dsWas!=null && p.ds!=null && p.ds<p.dsWas) up.push(p.ds===0?'moved into the starting five'+on:'moved up the depth chart'+on);
  else if(p.dsWas!=null && p.ds!=null && p.ds>p.dsWas) dn.push('moved down the depth chart'+on);
  if(base && m!=null && p.g14>=3){ if(m>=1.15*base && m-base>=3) up.push('his minutes are up to '+r0(m)+' from about '+r0(base)+' before the season'); else if(m<=0.85*base && base-m>=3) dn.push('his minutes are down to '+r0(m)+' from about '+r0(base)+' before the season'); }
  if(up.length) return capF(listWords(up))+', so part of the hot stretch is a bigger role. Check it lasts before you sell';
  if(dn.length) return capF(listWords(dn))+', so his role is shrinking and now is a good time to sell';
  return 'Same minutes and role'; }
function sellPanel(cw){ const ctx=CTX; if(!ctx) return ''; const sh=sellHigh(ctx), tab=ST.sellTab||'sell';
  const cs=ctx.ros[ME].filter(p=>p.cy && p.cy.state!=='off' && p.rl && p.rl.gp>=3 && p.fvC && p.fvL && p.fvC>=1.1*p.fvL);
  const tb=(id,key,label,n)=>'<button type="button" role="tab" class="btn'+(tab===key?' on':'')+'" id="'+id+'" aria-selected="'+(tab===key)+'">'+label+(n?' '+n:'')+'</button>';
  let h='<h2 style="margin-top:6px">Sell high and keep</h2><div class="mvsub" role="tablist">'+tb('mvsellh','sell','Sell high',sh.sell.length)+tb('mvsellr','rise','Rising keep',sh.rise.length)+tb('mvsellc','cy','Contract year',cs.length)+'</div>';
  if(tab==='sell'){ const deals=p=>(TR.alt||[]).filter(t=>t.kind==='plan' && t.give.some(x=>x.id===p.id) && t.get.every(x=>x.fvL>=x.fv*0.9) && shapeOK(t.give,t.get) && (f=>!floorGone(f) && !edgeBad(f))(floorOf(t.o,t.give,t.get))).sort((a,b)=>b.score-a.score).slice(0,2);
    if(!sh.sell.length) h+='<p class="empty">Nobody yet. It needs 3 or more games of a hot stretch from a player with a modest record.</p>';
    sh.sell.forEach(p=>{ const d=deals(p); h+='<div class="switch">'+esc(p.name+', about '+r0(p.fvC)+' a game over '+p.rl.gp+' games against '+r0(p.fvL)+' last season. '+sellWhy(p)+'.'+(d.length?' Best fair deals, '+d.map(t=>listWords(t.give.map(x=>x.name))+' for '+listWords(t.get.map(x=>x.name))+' with '+((cw.teams[t.o]||{}).name||'')+', gain '+r1(t.myGain)).join('. ')+'.':' No fair deal with him helps your plan yet.'))+'</div>'; }); }
  else if(tab==='rise'){ if(!sh.rise.length) h+='<p class="empty">Nobody rising right now.</p>';
    sh.rise.forEach(p=>{ h+='<div class="switch">'+esc(p.name+', about '+r0(p.fvC)+' a game this season against '+r0(p.fvL)+' last season, backed by his record. Keep him, or move him only for a clear upgrade.')+'</div>'; }); }
  else { if(!cs.length) h+='<p class="empty">None of your contract year players is running hot right now.</p>';
    cs.forEach(p=>{ h+='<div class="switch">'+esc(p.name+' is playing for his next deal at about '+r0(p.fvC)+' a game against '+r0(p.fvL)+' last season. Shop him before he signs.')+'</div>'; }); }
  return h; }
// a top trade that gives away the player a card would drop
const endsTrade=d=>d?((TR && TR.list || []).slice(0,3).find(t=>t.give.some(x=>x.id===d.id))||null):null;
// the verdict on a pickup card, from its band and how it scores
const pickVerdict=r=>r.away?'a stash for when he is back, not a player for this week.':r.band==='must'?'add him now, he is a real long term upgrade.':r.band==='strong'?(r.kind==='stream'?'a strong add for this week\'s games, not a keeper.':'a strong add that also helps your season.'):r.band==='helps'?'helps a little, keep your waiver spot unless nothing better comes.':'skip him for now.';
// news and risk on a pickup card in one short line. The risk sentence, then the first part of the news note
const pickRisk=(p,risk)=>{ const n=p.news; let s=String(risk||'').replace(/^Risk, /,''); if(n){ const bits=[]; if(n.st==='Out') bits.push('ESPN has him out'+(n.ret?' until about '+nice(n.ret):'')); else if(n.st) bits.push('ESPN has him day to day'); if(n.note && !n.pre) bits.push(String(n.note).split(/[.,]/)[0].trim()); if(bits.length) s+=' '+capF(bits.join('. '))+'.'; } return capF(s.trim()); };
function pickPanel(ctx,pk){
  let h='<div class="panel"><h2>Pickups <span>updates every day after the Yahoo scan</span></h2>';
  // three tabs. This week, the long term list with real waiver claims and free agents, and trade chips, so a free agent chip never sits under a tab named for waivers
  const tb=(id,key,label)=>'<button type="button" role="tab" class="btn'+(ST.pkTab===key?' on':'')+'" id="'+id+'" aria-selected="'+(ST.pkTab===key)+'">'+label+'</button>';
  h+='<div class="mvsub" role="tablist">'+tb('mvpkweek','week','This week')+tb('mvpkwav','wav','Long term')+tb('mvpkchip','chips','Trade chips')+'</div>';
  if(ST.pkTab==='wav'){ h+=wavPage(ctx)+'</div>'; return h; }
  if(ST.pkTab==='chips'){ h+=chipPage(ctx)+'</div>'; return h; }
  const wkWord=weekWord(ctx,pk.week).replace(/^in /,'');
  if(pk.standIn) h+='<div class="switch">No matchup is set for that week yet, so these scores use '+esc((ctx.teams[pk.opp]||{}).name||'the strongest team')+' as a stand in.</div>';
  h+=how('Week is how many points the move adds to your chance to win this week. Season is the same for the rest of the season, counted the way your plan counts cats. A red tag means the drop costs you for the season, and a stream now pays that cost in full. Drops follow your rules. Your trade only and floating players are never dropped for a stream, and players on your droppable list can go for any clear upgrade. Picks from rounds 1 to 12 are never dropped for a stream, a top pick goes only when out for the season, and a mid round pick goes for a long term add only when slumping or out long with no IL spot. A stream tops out at 80. Need score, 85 and up means add him now, and it needs a season lift of 1 or more, no loss this week, and proof in real games or a new role, unless it replaces a long term injury. Nothing but an injury fill in reaches 85 in the first two weeks. 65 to 84 means add him once he is a free agent. 50 to 64 helps but keep your waiver spot. Under 50, skip. Those stay hidden until you tick the box under the list. Solid cats count in full, FT% counts 90 percent and FG% 80 percent. Scores are for '+wkWord+' against '+esc((ctx.teams[pk.opp]||{}).name||'')+' and for the rest of the season. Each score takes the better of two readings. A hold counts 40 percent of the lift for that week and 60 percent of the lift to your average week for the rest of the season. The rest of season part follows your season plan, so your punt earns nothing there. The week part uses the real scoreboard against that week\'s opponent, every cat included, because any close cat can win a week. A one week stream counts 85 percent of that week\'s lift plus 30 percent of any rest of season lift, so a stream who also lasts ranks first. Read the rest of season line on the card before you drop someone for it. A stream whose add day is more than 3 days away is capped at 60. The top score is 99. An injury tag counts twice. Each game counts 75 percent for a game time call or day to day, 60 for questionable and 25 for doubtful. Then the score itself is cut, by 10, 25 or 60 percent for a stream and half of that for a keep, because an add is wasted while he sits. The better the player the smaller that cut. It is nothing inside the top 60 of the blended rank and all of it from 140 on. A player who is out is listed only as a keep, only when the news gives a return date, and only when he scores 50 or more. He has no week of his own, so his score is the whole rest of season lift, counted from the day he is due back, less 40 percent of what a drop costs that week when one is needed. A card says Stream for games when the week alone moves 2 points or more, Keep long term when your season gets better with him, and both when both are true. The label of the reading that gave the score is always shown.');
  if(ctx.noAdds) h+='<div class="switch">You have used all '+(D.league.adds||4)+' adds for week '+ctx.wk.n+', so Yahoo will not take another add this week. These pickups are scored for week '+pk.week.n+'.</div>';
  if(pk.ilBack && pk.ilBack.length){ const nm=pk.ilBack.map(r=>esc(r.p.name)).join(' and '), one=pk.ilBack.length===1, drops=pk.ilBack.filter(r=>r.drop).map(r=>esc(r.drop.name));
    h+='<div class="switch">'+nm+(one?' is':' are')+' no longer tagged out but still on IL, so '+(one?'he counts':'they count')+' for nothing this week. Move '+(one?'him':'them')+' back to your bench'+(drops.length?' and drop '+drops.join(' and ')+', the drop'+(drops.length>1?'s':'')+' the tier rules allow that cost'+(drops.length>1?'':'s')+' the least over the season':'')+'.'+(pk.ilBackWin?' Your week chance goes from '+pc(pWin5(calP(pk.base.probs)))+' to '+pc(pWin5(calP(pk.ilBackWin.probs)))+' percent.':'')+(pk.ilBack.some(r=>r.blocked)?' No drop the tier rules allow was found for one of them, so pick that drop yourself.':'')+' While a healthy player sits on IL Yahoo may refuse your adds.</div>'; }
  if(pk.ilMove && !pk.free) h+='<div class="switch">'+esc(pk.ilMove.name)+' is tagged '+statusWord(pk.ilMove.status)+'. Move him to IL and you can add someone without dropping anyone.</div>';
  if(pk.free) h+='<div class="switch">You have '+pk.free+' open roster spot'+(pk.free===1?'':'s')+', so an add needs no drop.</div>';
  const nSkip=pk.list.filter(r=>r.band==='skip').length;
  if(pk.softDrop && pk.softDrop.length) h+='<div class="switch">Nobody on your roster is on your droppable list. These pickups are scored against '+esc(listWords(pk.softDrop))+', who adds least to your best 15 and is floating, so the drop is your call.</div>';
  if(!pk.list.length) h+='<p class="empty">'+(pk.note||'No pickup helps you right now. Hold your adds and your waiver spot.')+'</p>';
  else if(nSkip===pk.list.length) h+='<p class="empty">No pickup scores 50 or more right now. Hold your adds and your waiver spot.</p>';
  pk.list.forEach((r,i)=>{
    const p=r.p; const why=pickupWhy(ctx,pk,r);
    h+='<details class="mvcard'+(r.band==='skip'?' mvskip':'')+'"><summary><span class="mvn '+r.band+'">'+r.need+'<small>'+(r.band==='must'?'must add':r.band==='strong'?'strong':r.band==='helps'?'helps':'skip')+'</small></span><span class="mvt"><b>'+esc(p.name)+'</b> <span class="sub">'+esc(p.team)+', '+esc(p.pos.join(' '))+(r.drop?', drop '+esc(r.drop.name):'')+'</span>'
      +'<span class="meta">'+checkChip(r.drop?[r.drop]:[],[p])+'<span class="chip">'+esc(r.tag)+'</span>'+(r.dropWhy&&r.dropWhy.why&&r.drop?'<span class="chip muted">Drop is '+esc(r.dropWhy.why.replace(/^(a |an )/,''))+'</span>':'')+(r.away?'':'<span class="chip muted">Week '+updn(r.gW)+'</span>')+'<span class="chip muted">Season '+updn(r.gR)+'</span>'+(r.gR<=-0.3?'<span class="chip bad">Costs you long term, '+r1(-r.gR)+' pts</span>':'')+r.labels.map(x=>'<span class="chip '+(x==='Stream for games'?'warn':'good')+'">'+x+'</span>').join('')+(r.built.length?'<span class="chip gem">Builds '+r.built.map(c=>CATS[c]).join(' ')+'</span>':'')+newsChip(p)+riseChip(p,false)+trendChip(p)+(r.away?'':'<span class="chip muted">'+r.gl+(r.gl===1?' game':' games')+(weekWord(ctx,pk.week)==='this week'?' left':' '+weekWord(ctx,pk.week))+'</span>')+(r.wd?'<span class="chip warn">Waivers until '+nice(r.wd)+'</span>':r.waiver?'<span class="chip warn">On waivers</span>':'<span class="chip good">Free agent</span>')+(r.early?'<span class="chip muted">Wait for game week</span>':'')+(r.bal.mult>1?'<span class="chip good">Helps balance</span>':r.bal.mult<1?'<span class="chip warn">'+(r.bal.crowd.length?'Crowded spot':'Leaves '+r.bal.thin.join(' ')+' thin')+'</span>':'')+(r.josh>0?'<span class="chip gem">Josh likes him</span>':'')+(p.status?'<span class="chip bad">'+esc(statusWord(p.status))+'</span>':'')+(endsTrade(r.drop)?'<span class="chip bad">Ends a trade</span>':'')+cyChip(p)+basisChip(p)+'</span></span></summary>'
      +'<div class="mvbody"><p><span class="lab">Why him</span>'+esc(whyHim(ctx,p,r.ds,pickVerdict(r)))+'</p>'+(trendText(p)?'<p><span class="lab">Trend</span>'+esc(trendText(p))+(r.trendCap?' Capped as '+esc(r.trendCap)+'.':'')+'</p>':'')+(r.drop && trendText(r.drop)?'<p><span class="lab">Drop trend</span>'+esc(trendText(r.drop))+'</p>':'')+(endsTrade(r.drop)?'<p><span class="lab">Ends a trade</span>'+esc(r.drop.name+' is in one of your top trades, '+(t=>t.give.map(x=>x.name).join(' and ')+' for '+t.get.map(x=>x.name).join(' and '))(endsTrade(r.drop))+', so dropping him ends that deal.')+'</p>':'')+'<p><span class="lab">What it does for me</span>'+esc(why[0])+'</p><p><span class="lab">What it costs</span>'+esc(why[1])+'</p><p><span class="lab">News and risk</span>'+esc(pickRisk(p,why[3]))+'</p>'
      +'<div class="mvact"><button class="btn" type="button" data-add="'+esc(p.id)+'" data-drop="'+esc(r.drop?r.drop.id:'')+'" data-il="'+esc(r.il||'')+'">I made this add</button></div></div></details>';
  });
  if(nSkip) h+='<label class="mvchk"><input type="checkbox" id="mvshowskip"'+(ST.showSkip?' checked':'')+'> Show the '+nSkip+' pickup'+(nSkip===1?'':'s')+' scored under 50 and marked skip</label>';
  h+='</div>'; return h;
}
/* the season plan panel. The table comes from the daily scan. The routes come from the trade scoring, so they fill in a few seconds later */
// a lock a hair under its floor shows one decimal, rounded down, so 59.96 reads 59.9 and never 60, Vikas Oct 28 2026
const pcRow=r=>(r.role==='lock' && r.p<FLOOR && +pc(r.p)>=+pc(FLOOR))?(Math.floor(1000*r.p)/10).toFixed(1):pc(r.p);
function planCheck(ctx,pl,pt,pk){
  const a=[], per=ctx.view0.per;
  pt.risk.forEach(r=>{ let s=CATS[r.c]+' is a lock that has slipped under its floor. You win it '+(Math.abs(r.p-FLOOR)<0.01?(Math.floor(1000*r.p)/10).toFixed(1):pc(r.p))+' percent of the time and are favored against '+r.fav+' of 9 teams.';
    const fx=TR&&TR.list?TR.list.filter(t=>t.dme[r.c]>=2).sort((x,y)=>y.dme[r.c]-x.dme[r.c])[0]:null, fp=pk&&pk.list?pk.list.filter(x=>x.ds && x.ds[r.c]>=1).sort((x,y)=>y.ds[r.c]-x.ds[r.c])[0]:null;
    if(fx) s+=' The best trade fix below is '+fx.get.map(p=>p.name).join(' and ')+' for '+fx.give.map(p=>p.name).join(' and ')+'.'; if(fp) s+=' The best pickup fix is '+fp.p.name+'.'; if(!fx && !fp) s+=' Nothing on the lists fixes it today.'; a.push(s); });
  const fixDots=x=>oneDot([x])[0];
  ctx.ros[ME].forEach(p=>{ if(p.ret) a.push(p.name+' is listed as out until around '+niceLong(p.ret)+' by ESPN, so every number here counts him as out until then.'); else if(p.news && p.news.note && p.news.dir==='bad') a.push(p.name+'. '+String(p.news.note).replace(/\.+$/,'')+'.'); });
  if(pt.set) a.push('Enough build cats are on target, so they are now guarded like locks and the last build cat is free to swing.');
  if(pt.critical) a.push('The plan is in trouble. '+(pt.week<0.5?'Your plan week is down to '+pc(pt.week)+' percent. ':'')+(pt.risk.length>=2?pt.risk.length+' locks are at risk. ':'')+'A full rebuild may show under Pivots.');
  if(TR && TR.lead && ST.lead && ST.lead!==TR.lead.join(',')){ const old=ST.lead.split(',').map(Number).filter(c=>c>=0&&c<9); if(old.length) a.push('The leading route changed since you last looked. It was '+routeName(old)+' and is now '+routeName(TR.lead)+'.'); }
  return a.map(fixDots);
}
function planPanel(ctx,pk){
  const pl=planOf(), pt=planTable(ctx,pl), order=['lock','build','bonus','low','swing','punt'];
  let h='<div class="panel"><h2>Season plan <span>checked after every Yahoo scan</span></h2>';
  const cl=a=>listWords(a.map(c=>CATS[c])), nw=n=>['no','one','two','three','four','five'][n]||String(n);
  let ex='You win a week with 5 of 9 cats. The plan is '+nw(pl.lock.length)+' lock'+(pl.lock.length===1?'':'s')+(pl.need?' plus '+(pl.need>=pl.build.length?(pl.build.length===1?'the build cat':'all '+nw(pl.build.length)+' build cats'):'any '+nw(pl.need)+' of the '+nw(pl.build.length)+' build cats'):'')+'.';
  if(pl.shy) ex+=' That is '+(pl.lock.length+pl.need)+' plan cats, so '+nw(pl.shy)+' more has to come from a swing or bonus cat.';
  ex+=' A lock holds while you win it '+pc(FLOOR)+' percent of an average week or better, and it is solid at '+pc(SOLID)+'. Room is how many points a lock sits above that floor, which is what a trade may spend. A build cat is on target at '+pc(TARGET)+' percent.';
  if(pl.punt.length) ex+=' '+cl(pl.punt)+(pl.punt.length===1?' is the punt. It is':' are the punts. They are')+' frozen, so no move is paid for adding there or blamed for losing there.';
  if(pl.bonus.length) ex+=' '+cl(pl.bonus)+(pl.bonus.length===1?' is a bonus cat and counts':' are bonus cats and count')+' 65 percent.'; if(pl.low.length) ex+=' '+cl(pl.low)+(pl.low.length===1?' is a low cat and counts':' are low cats and count')+' half.'; if(pl.swing.length) ex+=' '+cl(pl.swing)+(pl.swing.length===1?' is a swing cat. It counts':' are swing cats. They count')+' in full but no trade is asked to protect or build '+(pl.swing.length===1?'it':'them')+'.';
  { const c=CTXW||ctx, L=(c && c.ex && c.ex[ME])||[]; if(L.length) ex+=' Every season number counts your best 15, which leaves out '+listWords(L.map(p=>p.name))+' once your IL players are back.'; }
  ex+=' Nothing here changes the plan by itself. You change it with a pivot below.';
  h+='<p class="small">'+ex+'</p>';
  h+='<div class="mvbig">'+pt.hit+' of '+pt.of+'<small>plan cats at '+pc(TARGET)+' percent or better. Plan week '+pc(pt.week)+' percent, real nine cat week '+pc(pt.weekN)+' percent</small></div>';
  h+='<div class="mvtbl"><table><thead><tr><th>Cat</th><th>Role</th><th class="num">Win chance</th><th class="num">League rank</th><th class="num">Favored vs</th><th class="num">Room</th><th>Status</th></tr></thead><tbody>';
  pt.rows.slice().sort((a,b)=>order.indexOf(a.role)-order.indexOf(b.role)||b.p-a.p).forEach(r=>{ const cls=r.role==='lock'?(r.st==='Holding'?'good':'bad'):r.role==='build'?(r.st==='On target'?'good':r.st==='Near 60'?'warn':'bad'):'muted';
    h+='<tr><td><b>'+CATS[r.c]+'</b></td><td>'+ROLEWORD[r.role]+'</td><td class="num">'+pcRow(r)+'%</td><td class="num">'+ordW(r.rank)+'</td><td class="num">'+r.fav+' of 9</td><td class="num">'+(r.room==null?'':r.room>=0?r0(r.room)+' pts':(-r.room<0.5?'just under':'under by '+r0(-r.room)))+'</td><td><span class="chip '+cls+'">'+r.st+'</span></td></tr>'; });
  h+='</tbody></table></div>';
  // routes
  h+='<h2 style="margin-top:14px">Routes to five <span>'+(pl.need && pl.build.length?(pl.need>=pl.build.length?'needs '+cl(pl.build):'any '+pl.need+' of '+cl(pl.build)):'no build cats')+'</span></h2>';
  if(!pl.need || !pl.build.length) h+='<p class="empty">This plan needs no build cats.</p>';
  else if(!TR) h+='<p class="empty">Scoring trades with all nine teams to rank the routes.</p>';
  else if(TR.note) h+='<p class="empty">'+esc(TR.note)+'</p>';
  else { h+='<div class="mvtbl"><table><thead><tr><th>Route</th><th>Now</th><th>Best fair trade</th><th>Can reach</th><th>Best pickup</th></tr></thead><tbody>';
    TR.routes.forEach(r=>{ const now=r.R.map((c,i)=>CATS[c]+' '+pc(r.now[i])).join(', '), nm=a=>a.map(p=>esc(p.name)).join(' and ');
      let bt, rc='';
      if(r.pair){ bt='Two trades together, '+nm(r.pair.a.get)+' for '+nm(r.pair.a.give)+', and '+nm(r.pair.b.get)+' for '+nm(r.pair.b.give)+', gain '+r1(r.gain)+', '+errOf(r.gain,r.pair.a.give.length+r.pair.a.get.length+r.pair.b.give.length+r.pair.b.get.length).call; }
      else if(r.best){ bt=nm(r.best.get)+' for '+nm(r.best.give)+', gain '+r1(r.gain)+', '+errOf(r.gain,r.best.give.length+r.best.get.length).call; }
      else if(r.via){ bt='Needs a pivot'+(r.via.broke.length?' that gives up '+r.via.broke.map(c=>CATS[c]).join(' and '):'')+', '+nm(r.via.get)+' for '+nm(r.via.give); }
      else bt='No fair trade that passes your checks builds this today';
      if(r.reach) rc=r.R.map((c,i)=>CATS[c]+' '+pc(r.reach[i])).join(', ')+(r.week!=null?', plan week '+pc(r.week):'');
      const bp=pk&&pk.list?pk.list.filter(x=>x.ds && x.gR>=0.3 && pickFits(r.R,x.ds)).sort((x,y)=>r.R.reduce((s,c)=>s+y.ds[c]-x.ds[c],0))[0]:null;
      h+='<tr'+(r.lead?' class="mvme"':'')+'><td style="white-space:normal"><b>'+r.R.map(c=>CATS[c]).join(' and ')+'</b>'+(r.lead?' <span class="chip gem">Leading</span>':'')+'</td><td>'+now+'</td><td style="white-space:normal">'+bt+'</td><td style="white-space:normal">'+rc+'</td><td style="white-space:normal">'+(bp?esc(bp.p.name):'None today')+'</td></tr>'; });
    h+='</tbody></table></div><p class="small">The leading route is the one that ends closest to '+pc(TARGET)+' percent in its cats after its best fair trade. Routes within a point of each other are tied and the bigger gain wins. You are not tied to it. Once '+nw(pl.need)+' build cat'+(pl.need===1?' is':'s are')+' on target, '+(pl.need===1?'it is':'they are')+' guarded like your locks.</p>'; }
  const chk=planCheck(ctx,pl,pt,pk);
  h+='<h2 style="margin-top:14px">Plan check</h2>'+(chk.length?chk.map(x=>'<div class="switch">'+esc(x)+'</div>').join(''):'<p class="small">Nothing has drifted. The plan holds.</p>');
  if(!pl.start) h+='<div class="switch">You are on a changed plan. '+(okPlan(ST.plan)?'It is saved on this device only. Tell Claude in the scan chat to save it for all devices.':'It is saved for all devices.')+(okPlan(ST.plan)?'<div><button class="btn" id="mvplanreset" type="button">Back to the saved plan</button></div>':'')+'</div>';
  h+='</div>'; return h;
}
const tinyTrade=t=>t.kind==='plan' && !t.pinned && !t.urgent && t.myGain<1;
/* the trade card, kept short. What it does for me as one table, how to sell it in the other team's own terms, and the news and risk in a few lines */
function meTable(cw,t){ const pl=TR.plan, per=cw.view0.per, rows=[];
  for(let c=0;c<9;c++){ const role=pl.roles[c], d=t.dme[c]; if(role!=='lock' && Math.abs(d)<1.5) continue;
    const b=per[c], a=t.per[c]; let note;
    if(role==='punt') note='Punt, not counted';
    else if(t.broke.indexOf(c)>=0) note='Breaks this lock';
    else if(role==='lock') note=a>=FLOOR?(d<=-1.5?'Lock, still holds':'Lock, holds'):(d>=1.5?'Lock, closer to '+pc(FLOOR):'Lock, still under '+pc(FLOOR));
    else if(role==='build') note=d>0?(b<TARGET && a>=TARGET?'Build, reaches 60':'Build, up'):'Build, down';
    else note=d>0?'Up':'Down';
    rows.push([c,role,b,a,d,note]); }
  rows.sort((x,y)=>((y[1]==='lock')-(x[1]==='lock'))||Math.abs(y[4])-Math.abs(x[4]));
  let h='<p>Plan gain '+r1(t.myGain)+'. Average week '+pc(cw.view0.weekN)+' to '+pc(t.after)+' percent. Favored in '+per.filter(x=>x>0.5).length+' of 9 cats now, '+t.per.filter(x=>x>0.5).length+' after.'+(t.two?' Opens a roster spot for a streamer.':'')+(t.o===cw.opp?' This is this week\'s opponent, but the trade barely changes this week.':'')+'</p>';
  h+='<div class="mvtbl"><table><thead><tr><th>Cat</th><th class="num">Now</th><th class="num">After</th><th class="num">Change</th><th>What it means</th></tr></thead><tbody>'+rows.map(r=>'<tr><td><b>'+CATS[r[0]]+'</b></td><td class="num">'+pc(r[2])+'%</td><td class="num">'+pc(r[3])+'%</td><td class="num">'+updn(r[4])+'</td><td>'+r[5]+'</td></tr>').join('')+'</tbody></table></div><p class="small">Chance to win each cat in an average week. Locks always show, other cats when they move 1.5 or more.</p>';
  return h; }
/* Vikas, Nov 4 2026. The trade off at a glance. What you give and what you get a game, side by side, from the same lines the trade search uses,
   with each cat marked lock, build or punt from your plan. Turnovers are better when lower */
const PGK=[['pts','PTS'],['reb','REB'],['ast','AST'],['stl','STL'],['blk','BLK'],['tpm','3PM'],['to','TO']];
// Vikas, Nov 5 2026, version 26.13. stream is the per week streamer line a two for one counts for the open spot, shown as its own column so the spot never reads as empty.
// A name is shortened to the last name, keeping Jr. or III with it
const shortName=p=>{ const w=p.name.split(' '); const sfx=/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w[w.length-1]||''); return sfx && w.length>2?w.slice(-2).join(' '):w[w.length-1]; };
function perGame(give,get,stream){ const sum=ps=>{ const T={mp:0,fgm:0,fga:0,ftm:0,fta:0}; PGK.forEach(k=>T[k[0]]=0); ps.forEach(p=>{ const l=p.proj; if(!l) return; Object.keys(T).forEach(k=>{ T[k]+=l[k]||0; }); }); return T; };
  const G=sum(give), R=sum(get), S=stream?{mp:stream.mp||0}:null; if(S){ ['fgm','fga','ftm','fta'].concat(PGK.map(k=>k[0])).forEach(k=>{ S[k]=(stream[k]||0)/(stream.g||2.9); }); Object.keys(R).forEach(k=>{ R[k]+=S[k]||0; }); }
  const pct=(m,a)=>a>0?100*m/a:null, rows=PGK.map(k=>({k:k[1],give:r1(G[k[0]]),get:r1(R[k[0]]-(S?S[k[0]]:0)),str:S?r1(S[k[0]]):null,d:r1(R[k[0]]-G[k[0]])}));
  rows.unshift({k:'FT%',give:r1(pct(G.ftm,G.fta)),get:r1(pct(R.ftm-(S?S.ftm:0),R.fta-(S?S.fta:0))),str:S?r1(pct(S.ftm,S.fta)):null,d:r1((pct(R.ftm,R.fta)||0)-(pct(G.ftm,G.fta)||0))});
  rows.unshift({k:'FG%',give:r1(pct(G.fgm,G.fga)),get:r1(pct(R.fgm-(S?S.fgm:0),R.fga-(S?S.fga:0))),str:S?r1(pct(S.fgm,S.fga)):null,d:r1((pct(R.fgm,R.fga)||0)-(pct(G.fgm,G.fga)||0))});
  rows.push({k:'MIN',give:r1(G.mp),get:r1(R.mp-(S?S.mp:0)),str:S?null:null,d:r1(R.mp-G.mp)});
  return rows; }
function pgTable(t){ const pl=TR.plan, st=t.streamed?CTXW.stream:null, rows=perGame(t.give,t.get,st), ci=k=>CATS.indexOf(k), nm=a=>a.map(p=>esc(shortName(p))).join(' and ');
  const role=k=>{ const c=ci(k); if(c<0) return ''; const r=pl.roles[c]; return r==='lock'?'Lock':r==='build'?'Build':r==='punt'?'Punt':r==='low'?'Half weight':r==='bonus'?'Bonus':r==='swing'?'Swing':''; };
  const good=(k,d)=>k==='TO'?d<0:d>0, num=x=>x==null?'none':String(x);
  let h='<div class="mvtbl"><table><thead><tr><th>Per game</th><th class="num">You give<br><span class="small">'+nm(t.give)+'</span></th><th class="num">You get<br><span class="small">'+nm(t.get)+'</span></th>'+(st?'<th class="num">Plus a streamer<br><span class="small">in the open spot</span></th>':'')+'<th class="num">Change</th><th>Plan</th></tr></thead><tbody>';
  h+=rows.map(r=>{ const d=r.d||0, big=Math.abs(d)>=(r.k==='FG%'||r.k==='FT%'?1:r.k==='PTS'||r.k==='MIN'?1.5:0.3); return '<tr><td><b>'+r.k+'</b></td><td class="num">'+num(r.give)+'</td><td class="num">'+num(r.get)+'</td>'+(st?'<td class="num">'+(r.str==null?'':num(r.str))+'</td>':'')+'<td class="num">'+(big?'<b>':'')+bsg(d)+(big?'</b>':'')+'</td><td>'+role(r.k)+(big && role(r.k) && role(r.k)!=='Punt'?(good(r.k,d)?', helps':', costs'):'')+'</td></tr>'; }).join('');
  h+='</tbody></table></div>';
  const fl=t.give.concat(t.get).map(p=>{ const a=[]; if(p.seenRank!=null) a.push('seen as about the '+ordW(Math.round(p.seenRank))+' player'); if(p.breakout) a.push(p.breakout.dir==='up'?'a breakout, '+p.breakout.by+' spots above his draft spot':p.breakout.by+' spots below his draft spot after 15 games, so his draft spot counts less'); if(p.prone && p.prone.on) a.push('injury prone, about '+Math.round(82*p.prone.share)+' of 82 games a season lately'); return a.length?p.name+', '+a.join(', ')+'.':''; }).filter(Boolean);
  return h+'<p class="small">'+esc(fl.join(' '))+' Each line is his projection for the rest of the season. Two players are added together, and FG% and FT% are worked out from the made and tried shots.'+(st?' The streamer column is a waiver level player for about 2.9 games a week in the spot the trade opens, and the change counts him.':t.two?' The spot this trade opens is filled from your own bench, so no streamer is counted.':'')+'</p>'; }
// what the other team gains, said about that team by name
function sellFor(cw,t){ const N=(cw.teams[t.o]||{}).name||'They', fc=t.face||faceOf(t.give,t.get), a=[];
  const sum=ps=>{ const T={pts:0,reb:0,ast:0}; ps.forEach(p=>{ const l=p.fvBase; if(l){ T.pts+=l.pts; T.reb+=l.reb; T.ast+=l.ast; } }); return T; }, G=sum(t.give), R=sum(t.get);
  a.push(N+' gets '+f1(G.pts)+' points, '+f1(G.reb)+' rebounds and '+f1(G.ast)+' assists a game and gives up '+f1(R.pts)+', '+f1(R.reb)+' and '+f1(R.ast)+(fc.look>=1.02?'. A win for them on the box score.':fc.look>=0.97?'. About even on the box score.':'. A little light on the box score, so lead with the fit.'));
  // the team is named once, then the lines say they and their, so a long team name does not fill the card
  // Vikas, Nov 5 2026, version 26.14. How the room sees it, points, rebounds and assists plus the name, since the room can veto a deal both managers like
  const rm=t.room||roomOf(t.give,t.get), rp=pc(rm.look)+' percent';
  a.push(rm.veto?'The room sees them getting '+rp+' and will call it unfair to you, so expect a veto.':rm.over?'The room sees them getting '+rp+', an overpay by you, so expect someone to call it unfair to you. Say what you lose and why you still want it.':rm.light?'The room sees them getting '+rp+', light for them, so lead with the fit.':rm.star?'The room sees '+rm.star.p.name+' as the only name in the deal, so expect pushback that '+(rm.star.side==='you'?'you':'they')+' should get more.':'Fair to the room at '+rp+', so it should pass the group.');
  if(fc.mine>=1){ const s=t.give.slice().sort((x,y)=>y.fv-x.fv)[0]; a.push('They get the best player in the deal, '+s.name+'.'); }
  const ups=[]; for(let c=0;c<9;c++){ const d=t.orank[c]-t.orankA[c]; if(d>=1 && t.dop[c]>=1) ups.push([d,c]); } ups.sort((x,y)=>y[0]-x[0]||t.dop[y[1]]-t.dop[x[1]]);
  ups.slice(0,2).forEach(x=>{ const c=x[1]; a.push((c===8?'They turn it over less':'Their '+CATWORD[c]+(c<2?' goes up':' go up'))+', '+ordW(t.orank[c])+' to '+ordW(t.orankA[c])+' of 10.'); });
  if(!ups.length){ const lift=[]; for(let c=0;c<9;c++) if(t.dop[c]>=1.5) lift.push(c); if(lift.length) a.push('Their '+listWords(lift.slice(0,3).map(c=>CATWORD[c]))+' go up.'); }
  const shown=ups.slice(0,2).map(x=>x[1]), weak=(t.weakHelp||[]).filter(c=>shown.indexOf(c)<0); if(weak.length) a.push('It helps where they are shortest, '+listWords(weak.slice(0,2).map(c=>CATWORD[c]))+'.');
  const cA=t.oC[1]; if(t.get.some(isC)) a.push('They still have '+cA+' center'+(cA===1?'':'s')+' after this.'); else if(cA>t.oC[0]) a.push('They get a center back.');
  const st=t.give.filter(p=>p.ds===0); if(st.length) a.push(listWords(st.map(p=>p.name+' starts for '+p.team))+'.');
  if(t.plus) a.push('Open by asking for '+t.plus.x.name+' too, dropping '+t.plus.d.name+'. Settle for this deal.');
  return a.slice(0,7); }
/* Vikas, Nov 6 2026, version 26.15. Buy low. A player you would get who is out now with a return date, whose line last season was solid, top 120 on the value scale.
   The room marks him down while he sits, so he comes cheaper than his record */
const buyLow=p=>!!(p.ret && isOut(p) && p.fvL>=(CTXW&&CTXW.fvSolid||20));
/* Vikas, Nov 5 2026, version 26.13. Buying high, the mirror of Sell high for a player you would get. His box score this season runs 20 percent or more above a
   modest record with no new role, so the market is paying for a hot stretch. And teammates due back, a starter on his NBA team who is out with a return date,
   since a role that grew while that starter sat may shrink when he returns */
const buyHigh=p=>!!(p.rl && p.rl.gp>=3 && p.fvC && p.fvL && p.fvC>=1.2*p.fvL && p.fvL<((CTXW&&CTXW.fvSolid)||25) && p.role!=='up' && !p.fill);
// Vikas, Nov 6 2026, version 26.16. same asks only for a teammate at his own spot. Guards are one group, forwards another, centers a third, and a player listed at two groups is in both
const posGroup=p=>{ const g=new Set(); (p.pos||[]).forEach(x=>{ if(x==='PG'||x==='SG'||x==='G') g.add('G'); else if(x==='SF'||x==='PF'||x==='F') g.add('F'); else if(x==='C') g.add('C'); }); return g; };
const sameSpot=(a,b)=>{ const ga=posGroup(a), gb=posGroup(b); for(const x of ga) if(gb.has(x)) return true; return false; };
function teammatesBack(ctx,p,same){ const out=[]; if(!DP || !p.team || !Array.isArray(DP.t[p.team])) return out;
  DP.t[p.team].forEach(list=>{ const id=Array.isArray(list)?list[0]:null; const sp=id&&ctx.U[id]; if(!sp || sp===p || !sp.ret || out.indexOf(sp)>=0 || (same && !sameSpot(sp,p))) return; out.push(sp); });
  return out; }
// news and risk together, short and plain
function newsRisk(t){ const a=[], cw=CTXW;
  t.get.forEach(p=>{ const f=[]; const w=getWarn(p); if(w) f.push(w.replace(p.name+' ','')); else if(p.status) f.push('tagged '+statusWord(p.status));
    if(p.age>=33) f.push('is '+p.age); if(p.fvSrc==='two') f.push('missed most of last season'); if(p.ds!=null && p.ds>=1 && !p.fill) f.push('comes off the bench');
    if(p.fill) f.push('is filling in for '+p.fill.who.name);
    if(p.prone && p.prone.on) f.push('has played about '+Math.round(82*p.prone.share)+' of 82 games a season over the last two years, so plan on missed games');
    if(buyHigh(p)) f.push('is hot at about '+r0(p.fvC)+' a game against '+r0(p.fvL)+' last season with no new role, so you would be buying high');
    const tb=cw?teammatesBack(cw,p,true):[]; if(tb.length) f.push('plays with '+listWords(tb.map(q=>q.name+', a starter at his spot due back about '+nice(q.ret)))+', which may cut his role');
    if(f.length) a.push(p.name+' '+listWords(f)+'.'); });
  if(t.overpay && t.overpay.length) a.push(capF(t.overpay.join(', and ')+'.'));
  if(t.cut) a.push('They would have to drop '+t.cut.name+'.');
  if(t.myCut) a.push('You would drop '+t.myCut.name+' to make room, the player who adds least to your best 15.'+(tierKey(t.myCut)==='float'?' He is floating, so that is your call.':''));
  t.get.concat(t.give).forEach(p=>{ const n=p.news; if(!n) return; let s=n.st==='Out'?'out'+(n.ret?' until about '+nice(n.ret):''):n.st?'day to day':''; if(n.note && !n.pre){ const one=String(n.note).split(/[.,]/)[0].trim(); s=(s?s+'. ':'')+one; } if(s) a.push(p.name+', '+s.charAt(0).toLowerCase()+s.slice(1)+'.'); });
  return a.length?a.slice(0,6):['Nothing unusual. Check the news before you send it.']; }
// Vikas, Nov 6 2026, version 26.16. The swaps in plain words, with the room number on each pair
function swapLines(t){ const sw=t.swaps||swapsOf(t.give,t.get), o=[];
  sw.forEach(x=>{ if(x.give && x.get) o.push(x.give.name+' for '+x.get.name+', room '+x.look+(x.look>=Math.round(100*ROOM_VETO)?', the room would call that one unfair to you':x.look>Math.round(100*ROOM_HI)?', you overpay on that one':x.look<Math.round(100*ROOM_LO)?', light to him on that one':', fair'));
    else if(x.give) o.push(x.give.name+' for nobody, he makes room'+(t.cut?' by dropping '+t.cut.name:''));
    else if(x.get) o.push(x.get.name+' for the spot you open'+(t.myCut?' by dropping '+t.myCut.name:'')); });
  return o; }
/* Vikas, Dec 25 2026, version 26.59. The normal error of a trade gain. 7,193 random trades on last season's numbers, each gain worked out from the stats up to a date and then scored on what the
   players really did after it. A one for one missed by 3.6 points as a rule (one SD) and a two for two by 5.0, which is 3.63 times the root of half the players in the deal. The range holds
   8 deals in 10. The call goes by the chance the deal really helps. Under about 8 in 10 it is too close to call, that is a gain of about 3 on a one for one and 4 on a two for two. Clear means 9 in 10 */
const GERR=3.63, GMIN=3;
function errOf(g,n){ const sd=GERR*Math.sqrt(Math.max(2,n)/2), q=1.2816*sd; const h=PHI(g/sd); return {lo:r1(g-q),hi:r1(g+q),helps:Math.round(100*h),call:h>=0.9?'clear gain':h>=0.79?'likely gain':h>0.21?'too close to call':h>0.1?'likely loss':'clear loss'}; }
const roleCall=(call,flo,risky)=>(risky && (flo==null || flo<GMIN) && (call==='clear gain'||call==='likely gain'))?'only if the role lasts':call;
/* 26.62. The gain drawn out. The colored bar runs from the players he gets cooled off to the site's own number, the thin line adds luck. The old chip gave only the luck range, which read as if a cooled off player cost him */
function gainBar(g,f,lo,hi){ const c=(f && f.gain!=null)?f.gain:g, a=Math.min(c,g), b=Math.max(c,g), mn=Math.min(lo,a,-1)-1, mx=Math.max(hi,b,1)+1, X=v=>(20+560*(v-mn)/(mx-mn)).toFixed(0), w=x=>Math.abs(x)<0.05?'0':r1(Math.abs(x))+(x>0?' up':' down');
  return '<svg viewBox="0 0 600 52" width="100%" style="max-width:600px;display:block;font:12px var(--body)" role="img" aria-label="'+esc('Cooled off '+w(c)+', best guess '+w(g)+', with luck '+w(lo)+' to '+w(hi))+'"><line x1="'+X(0)+'" y1="18" x2="'+X(0)+'" y2="48" stroke="currentColor"/><text x="'+X(0)+'" y="12" text-anchor="middle" fill="currentColor">0</text><line x1="'+X(lo)+'" y1="33" x2="'+X(hi)+'" y2="33" stroke="var(--muted)" stroke-width="2"/><rect x="'+X(a)+'" y="25" width="'+Math.max(5,X(b)-X(a))+'" height="16" rx="3" fill="'+(a>=-0.05?'var(--good)':'var(--bad)')+'"/></svg><p class="small" style="margin:0 0 8px">'+esc('If they cool off '+w(c)+', best guess '+w(g)+'. The thin line is luck, '+w(lo)+' to '+w(hi)+'.')+'</p>'; }
// 26.62. A deal that sends someone outside his best 15 gains nothing from him either way, so the page says so instead of leaving a zero unexplained
const outside15=(ctx,give)=>give.filter(p=>((ctx && ctx.ex && ctx.ex[ME])||[]).some(x=>x.id===p.id));
const outsideWords=(ctx,give)=>{ const L=outside15(ctx,give); return !L.length?'':listWords(L.map(p=>p.name))+(L.length===1?' sits':' sit')+' outside your best 15 once your IL players are back, so sending '+(L.length===1?'him':'them')+' neither adds nor costs anything here. The gain is all from the others.'; };
/* Vikas, Dec 28 2026, version 26.62. No file, no trade. Every deal and pickup says whether the trade check was run on it. data/checks.json holds the results by a number made from the player ids, no
   names and no managers. A check only counts for the scan it was run on */
const ckKey=(give,get)=>{ const f=a=>a.map(p=>String(p&&p.id!=null?p.id:p)).sort().join('.'), t=f(give)+'>'+f(get); let h=0; for(let i=0;i<t.length;i++) h=(h*31+t.charCodeAt(i))>>>0; return h.toString(36)+'x'+t.length; };
function checkOf(give,get){ const c=D.checks && D.checks.d && D.checks.d[ckKey(give,get)]; if(!c) return null; return {ok:c.r===1,code:String(c.c||''),why:Array.isArray(c.f)?c.f.filter(x=>typeof x==='string'):[],old:!D.scan || c.at!==D.scan.at}; }
const checkChip=(give,get)=>{ const c=checkOf(give,get); return !c?'<span class="chip warn">Not checked</span>':c.old?'<span class="chip warn">Check is from an older scan</span>':c.ok?'<span class="chip gem">Checked '+esc(c.code)+'</span>':'<span class="chip bad">Failed the check</span>'; };
const checkWords=(give,get)=>{ const c=checkOf(give,get); return !c?'Not checked. Ask Claude to run the trade check before you send this.':c.old?'The check on this deal is from an older scan, so it has to be run again.':c.ok?'Checked and verified, code '+c.code+'. The file has every number.':'Failed the trade check, code '+c.code+(c.why.length?', on '+listWords(c.why):'')+'. Do not send it.'; };
const errChip=e=>'<span class="chip '+(e.call==='clear gain'?'gem':e.call==='likely gain'?'good':/loss$/.test(e.call)?'bad':'warn')+'">'+capF(e.call)+'</span>';
function tradeCard(cw,t,i,grp){
  let h0='';
  const kit=sellKit(cw,t), tc=tradeCats(t), oName=(cw.teams[t.o]||{}).name||'', nm=a=>a.map(p=>esc(p.name)).join(' and '), pl=TR.plan;
  // Vikas, Nov 5 2026, version 26.14. Every card carries the room number, what they get on all nine cats with the name counted. An overpay says the room may veto
  // 26.43. When he takes more players than he sends, the player he would drop goes in the deal (26.24). The card now shows the checker's gain, room and nine cat for
  // that deal, so Best trades and By manager carry one set of numbers
  // 26.59. The card and the checker score the same deal, so the card shows its own numbers
  const gShow=t.myGain, er=errOf(gShow,t.give.length+t.get.length);
  const rmc=t.room||roomOf(t.give,t.get), dwn=draftWarn(t.give,t.get);
  const fl=floorOf(t.o,t.give,t.get); if(fl) er.call=roleCall(er.call,fl.gain,(fl.fill&&fl.fill.length)||(fl.built&&fl.built.length));
  const sellChip=t.sell==='over'?'':t.sell==='easy'?'<span class="chip good">Easy sell</span>':t.sell==='fair'?'':'<span class="chip warn">Hard sell</span>';
  const roomChip=(t.sell==='over'||rmc.over?'<span class="chip bad">Overpay, room may veto</span>':rmc.light?'<span class="chip warn">Light to the room</span>':'')+'<span class="chip muted">Room '+pc(rmc.look)+'</span>';
  let h='<details class="mvcard'+(grp==='p' && tinyTrade(t)?' mvtiny':'')+'"><summary><span class="mvn '+(t.urgent && gShow>=GMIN?'must':gShow>=GMIN?'strong':'helps')+'">'+bsg(gShow)+'<small>your gain</small></span><span class="mvt"><b>Get '+nm(t.get)+'</b> <span class="sub">for '+nm(t.give)+', with '+esc(oName)+'</span>'
    +'<span class="meta">'+checkChip(t.give,t.get)+errChip(er)+floorChip(fl)+edgeChip(fl)+(t.pinned?'<span class="chip gem">Your pivot trade</span>':'')+(t.urgent?'<span class="chip gem">Do this now</span>':'')
    +(t.kind!=='plan'?'<span class="chip bad">'+(t.broke.length?'Gives up '+t.broke.map(c=>CATS[c]).join(' '):'Pivot')+'</span>':'')
    +(t.built.length?'<span class="chip gem">Builds '+t.built.map(c=>CATS[c]).join(' ')+'</span>':'')
    +(t.kind==='plan'&&t.spent.length?'<span class="chip warn">Spends '+t.spent.map(c=>CATS[c]).join(' ')+'</span>':'')
    +(tc.up.filter(c=>t.built.indexOf(c)<0 && pl.roles[c]!=='punt').length?'<span class="chip good">Helps '+tc.up.filter(c=>t.built.indexOf(c)<0 && pl.roles[c]!=='punt').map(c=>CATS[c]).join(' ')+'</span>':'')
    +(tc.dn.filter(c=>t.spent.indexOf(c)<0 && t.broke.indexOf(c)<0 && pl.roles[c]!=='punt').length?'<span class="chip warn">Costs '+tc.dn.filter(c=>t.spent.indexOf(c)<0 && t.broke.indexOf(c)<0 && pl.roles[c]!=='punt').map(c=>CATS[c]).join(' ')+'</span>':'')
    +(t.acc2!=null && (grp==='t'||grp==='s'||grp==='h'||grp==='p'||grp==='w')?accTag(t.acc2)+'<span class="chip muted">about '+pc(t.acc2)+'% yes</span>'+'':'')+(grp==='s'?(sh=>'<span class="chip bad">Stretch'+(sh>=1?', '+sh+'% short':'')+'</span>')(Math.round(100*(ROOM_LO-(t.room?t.room.look:ROOM_LO))))+(t.mview&&t.mview.pair?'<span class="chip bad">He loses on the '+t.mview.pair+' player</span>':'')+(t.mview&&t.mview.late&&t.mview.late.length?'<span class="chip bad">'+(t.mview.lateCap>0.001?'Little credit for ':'No credit for ')+esc(listWords(t.mview.late))+'</span>':''):'')+((grp==='t'||grp==='s'||grp==='h'||grp==='p'||grp==='w')?'':sellChip+(mgOf(t)?(g=>'<span class="chip '+(g.lv===2?'good':g.lv===1?'muted':'warn')+'">'+esc(g.m.name)+', '+(g.lv===2?'easy':g.lv===1?'fair':'hard')+'</span>')(mgOf(t)):''))+roomChip+'<span class="chip muted">Nine cat '+updn(100*(t.after-cw.view0.weekN))+'</span>'+(t.fit&&t.fit.on?'<span class="chip good">Fits his notes</span>':'')+(t.myCut?'<span class="chip warn">Drop '+esc(shortName(t.myCut))+'</span>':'')+(t.after<cw.view0.weekN-0.005?'<span class="chip bad">Average week goes down</span>':'')+(fitWin(t)?'<span class="chip good">Wins on fit</span>':'')
    +(t.bal.mult>1?'<span class="chip good">Helps balance</span>':t.bal.mult<1?'<span class="chip warn">Hurts balance</span>':'')
    +t.get.map(p=>{ const w=getWarn(p); return w?'<span class="chip bad">'+esc(w)+'</span>':''; }).join('')+t.get.map(newsChip).join('')
    +t.get.filter(p=>p.prone&&p.prone.on).map(p=>'<span class="chip '+(t.prone>=2?'bad':'warn')+'">'+esc(shortName(p))+' injury prone</span>').join('')
    +t.get.filter(p=>p.breakout&&p.breakout.dir==='up').map(p=>'<span class="chip good">'+esc(shortName(p))+' breakout</span>').join('')
    +(dwn.length?'<span class="chip warn">Draft spot</span>':'')
    +t.get.filter(buyHigh).map(p=>'<span class="chip warn">'+esc(shortName(p))+' buying high</span>').join('')
    +t.get.map(p=>riseChip(p,false)).join('')+t.give.map(p=>riseChip(p,true)).join('')+tradeTrendChips(t)
    // Vikas, Nov 6 2026, version 26.15. What he is this season against last season, and a buy low tag for a player who is out with a date and was a solid line last season
    +t.get.filter(p=>p.rvTrend==='up' && !buyHigh(p)).map(p=>'<span class="chip good">'+esc(shortName(p))+' up on last season</span>').join('')
    +t.get.filter(p=>p.rvTrend==='down').map(p=>'<span class="chip warn">'+esc(shortName(p))+' down on last season</span>').join('')
    +t.get.filter(buyLow).map(p=>'<span class="chip gem">'+esc(shortName(p))+' buy low, back '+esc(nice(p.ret))+'</span>').join('')
    +t.give.filter(p=>p.rvTrend==='up').map(p=>'<span class="chip muted">'+esc(shortName(p))+' up on last season</span>').join('')
    +'</span></span></summary>';
  const g=mgOf(t);
  // Vikas, Nov 6 2026, version 26.16. Swap by swap, best for best and lesser for lesser by room score, with the room number on each, and who is dropped to make room
  h+='<div class="mvbody"><div><span class="lab">The check and the range</span><p>'+esc(checkWords(t.give,t.get))+'</p>'+gainBar(gShow,fl,er.lo,er.hi)+(outsideWords(cw,t.give)?'<p class="small">'+esc(outsideWords(cw,t.give))+'</p>':'')+'</div><div><span class="lab">The trade off, a game</span>'+pgTable(t)+'<p class="small">Swap by swap. '+esc(swapLines(t).join('. '))+'.</p>'+(dwn.length?'<p class="small">Draft spot. '+esc(dwn.map(capF).join('. '))+'.</p>':'')+'</div><div><span class="lab">What it does for me</span>'+meTable(cw,t)+(fl && fl.who.length?'<p class="small">'+esc(floorWords(fl))+'</p>':'')+(fl && fl.edge?'<p class="small">'+esc(edgeWords(fl))+'</p>':'')+'</div>'
    +'<div><span class="lab">How to sell it to '+esc(oName)+'</span><ul>'+sellFor(cw,t).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>'
    // what the other manager will say is only shown once there is a profile on him, since without one it is a guess
    +(g?'<div><span class="lab">What '+esc(g.m.name)+' will say</span>'+((grp==='t'||grp==='s'||grp==='h'||grp==='p'||grp==='w'||grp==='b') && t.acc2!=null?'<p>About '+pc(t.acc2)+' percent he says yes.</p>':'<p>About '+pc(g.chance)+' percent he says yes.</p>')+(g.why.length?'<ul>'+g.why.slice(0,4).map(x=>'<li>'+esc(capF(x))+'.</li>').join('')+'</ul>':'')+(t.fit?'<p class="small">Fits his notes '+t.fit.fit+' of 100'+(t.fit.why.length?', '+esc(t.fit.why.join(', '))+'.':'.')+'</p>':'')+(kit.alt?'<p class="small">'+esc(kit.alt)+'</p>':'')+'</div>':'')
    +'<div><span class="lab">News and risk</span><ul>'+newsRisk(t).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>'
    +'<div class="mvact"><button class="btn" type="button" data-trade="'+grp+i+'">I made this trade</button><button class="btn" type="button" data-pitch="'+grp+i+'">Copy a message to send</button>'+(t.kind!=='plan'?'<button class="btn" type="button" data-pivot="'+grp+i+'">Make this my plan</button>':'')+'</div></div></details>';
  return h;
}
function tradePanel(ctx){
  let h='<div class="panel"><h2>Trades <span>scored on the scan named below</span></h2>';
  const cw=CTXW; const snap=new Date(cw.scan.at).toLocaleDateString(undefined,{month:'short',day:'numeric'});
  // Vikas, Nov 11 2026, version 26.22. The day and time of the scan every trade is scored on, shown above the trades on both tabs
  h+='<p class="small" id="mvtrwhen"><b>Scored on the Yahoo scan of '+esc(scanWhen(cw.scan.at))+'.</b> Every trade, gain and room number below comes from the stats and rosters read then.</p>';
  // 26.59. Say so when the trade rosters are not the rosters at the top of the page
  { const sg=c=>c&&c.scan&&c.scan.rosters?Object.keys(c.scan.rosters).sort().map(t=>t+' '+c.scan.rosters[t].map(e=>String(e[0])).sort().join(' ')).join('|'):''; if(CTX && sg(CTX)!==sg(cw)) h+='<div class="switch">The trades below use rosters from an older scan than the top of this page, so do not act on them until the next scan.</div>'; }
  // two views of the same trades. Best trades is the list as it has always been. By manager ranks each manager's deals the way he values players
  h+='<div class="mvsub" role="tablist"><button type="button" role="tab" class="btn'+(ST.trTab==='best'||!ST.trTab?' on':'')+'" id="mvtrbest" aria-selected="'+(ST.trTab!=='mgr'&&ST.trTab!=='track')+'">Best trades</button><button type="button" role="tab" class="btn'+(ST.trTab==='mgr'?' on':'')+'" id="mvtrmgr" aria-selected="'+(ST.trTab==='mgr')+'">By manager</button>'+(TRACKTAB()?'<button type="button" role="tab" class="btn'+(ST.trTab==='track'?' on':'')+'" id="mvtrtrack" aria-selected="'+(ST.trTab==='track')+'">Tracking</button>':'')+'</div>';
  // Vikas, Nov 22 2026, version 26.37. Sell high and keep and the risers moved to a hidden Tracking tab. They still feed every trade and pickup score
  if(ST.trTab==='track'){ h+='<p class="small">Tracked in the background on every scan. These feed the trade gains, the edge check and the pickup scores. Nothing here needs a tap.</p>'+(TR?sellPanel(cw)+risersPanel(cw):'<p class="empty">Scoring trades with all nine teams.</p>')+'</div>'; return h; }
  if(ST.trTab!=='mgr') h+=how('Every trade here is good for you first. Your gain is how many points your chance to win an average week goes up, counted the way your plan counts cats. The card also shows the real nine cat number. A trade has to look fair to the other manager, and nothing asks that it helps their team. Fair is judged one way since version 26.26, by the room, the way the league judges a deal. The box score check and the value scale no longer hide a deal. The room judges a trade on the whole box score. All nine cats count, with points, rebounds, assists, threes, steals and blocks leading and turnovers and the two percentages counting a little less, this season counted more than last, plus the name and the draft. A top 10 name on that line last season or this season counts 15 percent more than his line, top 25 counts 10 more and top 50 counts 5 more, a top 10 draft pick 10 more, and each teammate due back from injury takes 8 percent off a role player. Yahoo\'s rostered percent is status too, a player rostered nearly everywhere carries 5 percent more and a waiver pickup 11 less. In a two for two the swaps are paired best for best and lesser for lesser, and they have to match. What you step up on one swap has to about equal what you step down on the other, within 3 points of room score either way, and a second swap that is an insult to him is never listed. Each card spells the swaps out. Each player with an asking price needs his own match. Every card shows that number as Room, and the real nine cat change beside the plan gain. Fair is 94 to 106 percent their way. Over 106 is an overpay and is not listed. A waiver level extra beside a real piece is a throw in, on your side or his, judged by his real place among all players on the room score. The room sees a waiver pick as a waiver pick until he proves himself, so he moves the number a point or two at most, and when you take more players than you send, the player you would drop goes in the deal. From 112 the room vetoes it, so it is never listed, and neither is a star for parts, the biggest name in the deal going for players none of whom is within 85 percent of him. Every deal listed is fair in the room, so Easy sell and Hard sell are marked to say how the pitch should go, and each card lists talking points that are true for that deal. Where a bigger ask is worth trying first, the card names it. Every deal also has to pass your checks. It must lift a weak build cat by 5 points or over the target, keep your locks at 65 or better, bring in no player with high injury risk, buy no fill in or pinned riser, and lose less than 1 point if the players you get cool off. A deal that fails is hidden until you tick Show the deals that fail your checks. Three for one and one for three deals are never listed. Listed by your gain, with a hard sell marked down by half and a fair ask by 10 percent so they sit lower. Value you give away beyond an even deal counts a little against a trade. For a two for one, what you would gain by simply dropping a player for a streamer is taken off first. A one for two drops your least useful player the drop rules allow, and the card names him. When your notes say a manager likes a player you give or would move a player you get, the deal fits his notes and sits higher, and may lose a little more by Josh. They always keep two centers and you keep three. At most 14 trades show from the main search, no more than 3 with any one manager, and one per team and set of players you get, plus up to 9 checked deals, 3 a manager. The By manager tab has the rest. The best checked deals with the managers you trade straight with, up to three for two, are searched in the background and join this list, so both tabs show the same deals with the same numbers. When you give a player drafted a full round or more ahead of the one you get back, the card carries a Draft spot warning, since you may be paying more than you need to. It never hides a deal. Trades that gain under 1 point stay hidden until you tick the box under the list. Scored on the Yahoo scan of '+esc(snap)+'. A player with an equal value price in your plan goes only when a player ranked as high as him comes back.');
  if(ST.trTab==='mgr'){ h+=mgrPage(cw,true)+'</div>'; return h; }
  if(!TR){ h+='<p class="empty" id="mvtrwait">Scoring trades with all nine teams.</p></div>'; return h; }
  if(TR.note){ h+='<p class="empty">'+esc(TR.note)+'</p></div>'; return h; }
  // Vikas, Nov 11 2026, version 26.19. In talks and Most likely to happen left this page. Deals in talks live on each manager's page under By manager
  h+='<h2 style="margin-top:6px">Stays on plan <span>builds a route, spends only room, breaks no floor</span></h2>';
  // early in the season most of any gain rests on guesses about minutes, and managers have little to go on either, so holding is a real option
  const early=(cw.avgGP||0)<5;
  if(!TR.list.length) h+='<div class="switch">Hold. No trade both helps your plan and is fair in the room right now, so there is nothing worth pitching. Check back after a few more games. The By manager tab still shows the stretch trades. Checked '+TR.count+' offers.</div>';
  else if(early) h+='<div class="switch">Early season, about '+r0(cw.avgGP||0)+' game'+(r0(cw.avgGP||0)===1?'':'s')+' a player so far. The trades below are fair in the room, but most of your gain still rests on guesses about minutes. Holding until about 5 games is a fair choice unless one of these is clearly worth it to you.</div>';
  if(TR.cutByNotes) h+='<p class="small">'+TR.cutByNotes+' deal'+(TR.cutByNotes===1?' was':'s were')+' left off because of your manager notes, a player he will not trade or rates highly, a shape he has no room for, a manager you only deal with when you clearly win, or two injury prone players.</p>';
  const nTiny=TR.list.filter(tinyTrade).length;
  if(TR.list.length && nTiny===TR.list.length) h+='<p class="empty">No fair trade gains a full point right now.</p>';
  // Vikas, Nov 16 2026, version 26.26. Both tabs show the same deals. The checked deals for every manager he trades straight with, up to three for two, are searched in the
  // background one manager at a time, and the best of them join this list, biggest gain first. A checked deal is left out when the list already has a deal for the same players
  const fairOs=MG?Object.keys(MG.teams).filter(o=>MG.teams[o].deal==='fair' && cw.ros[o]):[], IS=TR.ideaS||{}, busyO=fairOs.find(o=>IS[o] && IS[o].busy), nextO=fairOs.find(o=>!IS[o]);
  if(!busyO && nextO) setTimeout(()=>ideaSearch(cw,nextO),30);
  // when the list already has a deal for the same players from that manager, the bigger gain of the two is the one shown, so no manager page ever tops this list for the same return
  const gsk=(o,get)=>o+'|'+get.map(p=>p.id).sort().join('+'), inList={}, swapOut=new Set(); TR.list.forEach(t=>{ const k=gsk(t.o,t.get); if(!inList[k] || t.myGain>inList[k].myGain) inList[k]=t; });
  // Vikas, Nov 18 2026, version 26.30. The checklist filters what is shown, at once, without searching again. A deal is shown when at least one player you would get is ticked
  // 26.43. The passing checked deals are picked first and are the same whether the fail box is ticked or not. The failing ones are picked apart from them, so ticking the box
  // only adds cards, never takes a passing one away, and the hidden count matches what comes back
  // The same deal with one more player thrown in on each side is listed once here, the smaller deal, unless the bigger one gains half a point more. Every version stays on the manager page
  const sub=(a,b)=>a.every(p=>b.indexOf(p)>=0), near=(x,y)=>x.get.length>=3 && y.get.length===x.get.length && x.give.length===y.give.length && sub(x.give,y.give) && x.get.filter(p=>y.get.indexOf(p)<0).length<=1;
  const bigK={}, bigOf=bad=>{ const L=[]; fairOs.forEach(o=>{ const S=IS[o]; if(!S || S.busy) return; const M=[], sg={}, base=TR.list.filter(t=>t.o===o); S.keep.forEach(x=>{ const k=gsk(o,x.get), t=inList[k]; if(x.fl===undefined) x.fl=floorOf(x.o,x.give,x.get);
      if(edgeBad(x.fl)!==bad || floorGone(x.fl) || !shapeOK(x.give,x.get) || offOut(o,x.get) || x.r.planGain<1 || sg[k] || (bad?!!(t || bigK[k]):(t && (t.pinned || x.r.planGain<t.myGain+0.3)))) return;
      if(M.some(y=>near(x,y) || (sub(y.give,x.give) && sub(y.get,x.get) && x.r.planGain<y.r.planGain+0.5)) || base.some(y=>sub(y.give,x.give) && sub(y.get,x.get) && x.r.planGain<y.myGain+0.5)) return;
      const w=M.findIndex(y=>sub(x.give,y.give) && sub(x.get,y.get) && y.r.planGain<x.r.planGain+0.5); if(w>=0){ M[w]=x; sg[k]=1; return; }
      if(M.length>=BIG_TEAM) return; sg[k]=1; M.push(x); }); M.forEach(x=>L.push(x)); }); return L.sort((a,b)=>b.r.planGain-a.r.planGain).slice(0,BIG_MAX); };
  const big=bigOf(false); big.forEach(x=>{ const k=gsk(x.o,x.get); bigK[k]=1; TR.list.forEach(t=>{ if(gsk(t.o,t.get)===k) swapOut.add(t); }); }); const bigBad=bigOf(true);
  const nOffB=TR.list.filter(t=>offOut(t.o,t.get)).length; if(nOffB) h+='<p class="small">'+nOffB+' deal'+(nOffB===1?' is':'s are')+' hidden by your player checklists on the manager pages.</p>';
  // 26.31. A deal that loses if the players you get cool off goes below every deal that holds up, and the count is said above the list
  // 26.33. A deal that fails the edge check, more injury risk coming in or no weak cat lifted with the locks kept, sits there too
  const flDrop=(f,g)=>edgeBad(f)?g-1e6:g;
  let nBad=0, nGone=0; const keepFl=f=>{ if(floorGone(f)){ nGone++; return false; } return true; };
  const rowsT=TR.list.map((t,i)=>({t,f:floorOf(t.o,t.give,t.get),i})).filter(x=>!swapOut.has(x.t) && !offOut(x.t.o,x.t.get) && shapeOK(x.t.give,x.t.get) && (x.t.pinned || keepFl(x.f)));
  nBad=rowsT.filter(x=>!x.t.pinned && edgeBad(x.f)).length+bigBad.length;
  const rows=rowsT.filter(x=>x.t.pinned || !hideBad(x.f)).map(x=>({t:x.t,g:x.t.pinned?1e9:flDrop(x.f,x.t.myGain),h:tradeCard(cw,x.t,x.i,'p')})).concat(big.concat(ST.showFail?bigBad:[]).map(x=>({g:flDrop(x.fl,x.r.planGain),h:ideaCard(cw,x)}))); rows.sort((a,b)=>b.g-a.g);
  { const nb=nBad; h+='<label class="mvchk"><input type="checkbox" id="mvshowfail"'+(ST.showFail?' checked':'')+'> Show the deals that fail your checks'+(!ST.showFail && nb?', '+nb+' hidden here':'')+'</label>'; }
  if(nGone) h+='<p class="small">'+nGone+' deal'+(nGone===1?' is':'s are')+' not shown because '+(nGone===1?'it loses':'they lose')+' 1 point or more if the players you get cool off.</p>';
  const nFl=rows.filter(x=>x.g<-1e5).length; if(nFl) h+='<p class="small">'+nFl+' deal'+(nFl===1?' fails':'s fail')+' one of your checks, '+(nFl===1?'it loses':'they lose')+' if the players you get cool off, buy high on a player filling in for an injured starter, bring in a player with high injury risk, or lift no weak cat while keeping your locks. '+(nFl===1?'It sits':'They sit')+' at the bottom with a red tag.</p>';
  rows.forEach(x=>{ h+=x.h; });
  if(!rows.length && TR.list.length) h+='<p class="empty">No deal passes every check right now. Tick the box above to see the ones that fail.</p>';
  if(busyO || nextO){ const w=busyO||nextO; h+='<p class="small">Checking bigger deals, up to three for two, with '+esc(MG.teams[w].name)+', <span id="mvideapct">'+(IS[w]?IS[w].pct:0)+'</span> percent done. '+fairOs.filter(o=>IS[o] && !IS[o].busy).length+' of '+fairOs.length+' managers checked. The best ones join this list as each manager finishes.</p>'; }
  if(nTiny) h+='<label class="mvchk"><input type="checkbox" id="mvshowsmall"'+(ST.small?' checked':'')+'> Show the '+nTiny+' smaller trade'+(nTiny===1?'':'s')+' that gain under 1 point</label>';
  h+='<h2 style="margin-top:14px">Pivots <span>give up one guarded cat for a bigger gain</span></h2>';
  h+='<p class="small">A pivot shows only when it beats the best trade that stays on plan by 2 points or more. Each one gives up a single lock, or leans on a cat the plan counts low. A full rebuild shows only when the plan is in trouble. Tap Make this my plan and the trades and pickups rank again under the new plan.</p>';
  if(!TR.pivots.length) h+='<p class="empty">No pivot beats the plan today. Stay the course.</p>';
  TR.pivots.forEach((t,i)=>{ if(!shapeOK(t.give,t.get) || (()=>{ const f=floorOf(t.o,t.give,t.get); return floorGone(f) || hideBad(f); })()) return; h+=tradeCard(cw,t,i,'v'); });
  h+='</div>'; return h;
}
/* how one manager sees a deal, from your notes. A manager who values by draft judges a player mostly by where he went in this league's draft,
   60 percent draft and 40 percent his current rank, with no lift for late picks. A manager who judges player for player lines up the best player on each side,
   then the second best, at full weight, with no credit for consolidating. Without either setting the site's own fair check stands */
const draftVal=p=>{ const pk=pickOf[B.nkey(p.name)]||165, now=(p.curRank && p.rl && p.rl.gp>=5)?p.curRank:(p.seenRank||165); return 100*Math.exp(-(Math.max(1,0.6*pk+0.4*now)-1)/45)+3; };
const LATEPICK=130, isLate=p=>{ const pk=pickOf[B.nkey(p.name)]; return !pk || pk>LATEPICK; };
function mgView(t,m){ if(!m || !(m.byDraft||m.pairs||m.noLate)) return null;
  // a manager who wants no late pieces counts a player you give as nothing when he went in the last two rounds or was picked up after the draft,
  // unless he sends back one of his own late pieces in the same deal
  // a late piece is only good to him as a swap for one of his own late pieces, so your late pieces together count for no more than his late pieces in the deal
  const v0=p=>m.byDraft?draftVal(p):p.fv, myLate=m.noLate?t.give.filter(isLate):[], hisLate=m.noLate?t.get.filter(isLate):[];
  const mS=myLate.reduce((x,p)=>x+v0(p),0), hS=hisLate.reduce((x,p)=>x+v0(p),0), lk=mS>0?Math.min(1,hS/mS):1, zero=lk<0.999?myLate:[];
  const v=p=>myLate.indexOf(p)>=0?v0(p)*lk:v0(p), inn=t.give.map(v).sort((a,b)=>b-a), out=t.get.map(v).sort((a,b)=>b-a);
  const sum=a=>a.reduce((x,y)=>x+y,0), A=m.pairs?sum(inn):dw(inn), Bv=m.pairs?sum(out):dw(out), look=A/Math.max(Bv,1); let ok=look>=1.0, pair='';
  if(m.pairs) for(let i=0;i<Math.max(inn.length,out.length);i++){ const a=inn[i]||0, b=out[i]||0; if(b>0 && a<0.85*b && b-a>(m.byDraft?4:2)){ ok=false; pair=i===0?'best':'second'; break; } }
  return {look,ok,pair,A,B:Bv,late:zero.map(p=>p.name),lateCap:lk}; }
function teamRank(o){ const b=TR && TR.byTeam && TR.byTeam[o]; if(!b) return null; const m=MG && MG.teams[o], hasMg=!!m;
  const shown=t=>!offOut(o,t.get); let fair=b.fair.filter(shown), str=b.stretch.filter(shown), piv=(b.pivots||[]).filter(shown);
  fair.concat(str).concat(piv).forEach(t=>{ t.mview=mgView(t,m); });
  // 26.26. Fair is the room score for every manager, so his own view from the notes no longer moves a deal between the lists. It still feeds the yes chance
  // the insult guard. A manager who calls out lowballs never sees a deal that looks light to him, not even as a long shot
  if(m && m.callout){ str=str.filter(t=>t.room && t.room.look>=ROOM_LO-0.03); }
  fair.concat(str).concat(piv).forEach(t=>{ const a=acceptOf(t); t.acc2=a.c; t.accWhy=a.why; t.accG=a.g; t.ev=t.myGain*a.c; });
  // a deal your notes rule out, a player he said is not for trade, a shape he has no room for, or a light offer to a manager who calls those out, is left off
  const live=t=>!(t.accG && t.accG.force && !t.accG.yes) && !(t.accG && (t.accG.yes || t.accG.maybe)); fair=fair.filter(live); str=str.filter(live); piv=piv.filter(live).sort((x,y)=>y.myGain-x.myGain).slice(0,5);
  const likely=fair.slice().sort((x,y)=>y.ev-x.ev||y.myGain-x.myGain).filter(t=>t.acc2>=0.1).slice(0,5);
  const helpful=fair.filter(t=>likely.indexOf(t)<0).sort((x,y)=>y.myGain-x.myGain).slice(0,5);
  str.sort((x,y)=>y.myGain-x.myGain);
  // Vikas, Nov 6 2026, version 26.16. He would take. The deals that fit his notes at 50 or more, best fit first, then your gain. Fair deals and pivots, never a stretch
  const take=fair.concat(piv).filter(t=>t.fit && t.fit.on).sort((x,y)=>y.fit.fit-x.fit.fit||y.myGain-x.myGain).slice(0,5);
  // Vikas, Nov 11 2026, version 26.19. Good for both, for a manager your notes mark as one who trades straight. Deals that lift your plan and his average week,
  // fair to the room, smaller gains allowed since the point is that both teams get better
  let both=[]; if(m && m.deal==='fair'){ const seen={}; both=(TR.alt||[]).filter(t=>t.o===o && !t.ask && t.myGain>=BOTH_MIN && t.oGain>=BOTH_MIN && t.room && t.room.ok && t.face.look>=FACE_INSULT);
    both.forEach(t=>{ t.mview=mgView(t,m); const a=acceptOf(t); t.acc2=a.c; t.accWhy=a.why; t.accG=a.g; t.ev=t.myGain*a.c; });
    both=both.filter(t=>(!t.mview || t.mview.ok) && live(t)).sort((x,y)=>y.myGain-x.myGain).filter(t=>{ const k=t.get.map(p=>p.id).sort().join('+'); if(seen[k]) return false; seen[k]=1; return true; }).slice(0,3); }
  return {likely,helpful,pivots:piv,stretch:str.slice(0,6),take,both,hasMg,m,nFair:fair.length,nStr:str.length,view:!!(m && (m.byDraft||m.pairs||m.noLate))}; }
const accTag=c=>c>=0.5?'<span class="chip good">Likely yes</span>':c>=0.25?'<span class="chip muted">Worth a try</span>':'<span class="chip warn">Long shot</span>';
function mgrPage(cw,inner){
  const E=inner?'':'</div>'; let h=inner?'':'<div class="panel"><h2>Trades by manager <span>ranked by what each manager values</span></h2>';
  if(!TR){ return h+'<p class="empty">Scoring trades with all nine teams.</p>'+E; }
  if(TR.note || !TR.byTeam){ return h+'<p class="empty">'+esc(TR.note||'No trades right now.')+'</p>'+E; }
  const opps=Object.keys(TR.byTeam), o=opps.indexOf(ST.tteam)>=0?ST.tteam:opps[0], r=teamRank(o), tn=x=>((cw.teams[x]||{}).name||('Team '+x)), mn=x=>MG && MG.teams[x]?MG.teams[x].name:'';
  h+='<div style="display:flex;gap:6px;align-items:center;flex-wrap:nowrap"><button class="btn" type="button" id="mvtprev" aria-label="Previous manager">Prev</button><select id="mvtsel" class="btn" aria-label="Manager" style="flex:1;min-width:0">'+opps.map(x=>'<option value="'+esc(x)+'"'+(x===o?' selected':'')+'>'+(mn(x)?esc(mn(x))+', ':'')+esc(tn(x))+'</option>').join('')+'</select><button class="btn" type="button" id="mvtnext" aria-label="Next manager">Next</button></div>';
  const m=r.m;
  // Vikas, Nov 4 2026. Notes go stale. Past 14 days the page says so, since a manager's needs and his roster move every week
  if(m){ const old=m.at?Math.round((Date.parse(cw.now.date+'T12:00:00Z')-Date.parse(m.at+'T12:00:00Z'))/864e5):null;
    if(old==null || old>14) h+='<p class="small" style="margin-top:8px"><span class="chip warn">Old notes</span> '+(old==null?'Your notes on '+esc(m.name)+' have no date.':'Your newest note on '+esc(m.name)+' is from '+esc(nice(m.at))+', '+old+' days ago.')+' Ask him what he needs now before you lean on them.</p>'; }
  if(m && m.tips.length) h+='<details class="mvteam" style="margin-top:8px"><summary class="small"><b>Your notes on '+esc(m.name)+'</b>, '+m.tips.length+' tips</summary><ul class="mvlist">'+m.tips.map(x=>'<li>'+esc(x.replace(/\.+$/,''))+'.</li>').join('')+'</ul></details>';
  // Vikas, Nov 4 2026, version 26.12. In talks only shows a deal that helps you. A deal whose gain is zero or less, or whose players have moved, is not shown. The notes keep it
  // 26.26. His players, each with a box. A box he unticks is a hard no from that manager, and every deal that asks for the player goes away on both tabs
  { const hp=(cw.ros[o]||[]).filter(p=>p.proj).slice().sort((a,b)=>(b.rv||0)-(a.rv||0)), kp=m?m.keep:[], shut=p=>kp.indexOf(B.nkey(p.name))>=0 || offHas(o,p), nShut=hp.filter(shut).length, who=m?m.name:((cw.teams[o]||{}).name||'This manager');
    // Vikas, Nov 18 2026, version 26.28. The checklist starts open on every manager page, not only on a page that already has a hard no
    if(hp.length) h+='<details class="mvteam" style="margin-top:8px" open><summary class="small"><b>'+esc(who)+'\'s players</b>, '+(hp.length-nShut)+' of '+hp.length+' ticked</summary><p class="small">Tick the players you want from '+esc(who)+'. A deal shows when at least one player you would get is ticked, and whoever comes with him can be anyone, on this page and on Best trades. Tick only one player to see every deal for him. A player marked no in your notes stays out of every deal. This is kept in this browser only and your notes file is not changed. <button class="btn" type="button" data-offall="'+esc(o)+'|1" style="margin-left:6px">Tick all</button> <button class="btn" type="button" data-offall="'+esc(o)+'|0">Untick all</button></p><div style="display:flex;flex-wrap:wrap;gap:6px 16px;margin:6px 0">'
      +hp.map(p=>{ const k=B.nkey(p.name), inNotes=kp.indexOf(k)>=0; return '<label class="small" style="min-width:150px;display:inline-flex;align-items:center;gap:6px"><input type="checkbox" data-off="'+esc(o+'|'+k)+'"'+(inNotes?' disabled':offHas(o,p)?'':' checked')+'>'+esc(p.name)+(inNotes?' <span class="sub">no in your notes</span>':'')+'</label>'; }).join('')+'</div></details>'; }
  // Vikas, Dec 3 2026, version 26.50. The In talks section is gone from every manager page on his word. The notes still keep each talk, and a deal marked no stays hidden
  // Vikas, Nov 11 2026, version 26.22. Checked deals is searched by the page itself for a manager marked fair, on the scan named above the trades. The first ten show and the
  // rest fold away. Deals that let a lock slip a little get their own labeled list. A deal that breaks a lock by more is not shown at all
  if(m && (m.deal==='fair' || (m.ideas && m.ideas.length))){ const S=TR.ideaS && TR.ideaS[o], when=esc(scanWhen(cw.scan.at));
    const fold=(list,n)=>list.slice(0,n).map(x=>ideaCard(cw,x)).join('')+(list.length>n?'<details class="mvhow"><summary class="small">Show the other '+(list.length-n)+', smaller gains</summary>'+list.slice(n).map(x=>ideaCard(cw,x)).join('')+'</details>':'');
    h+='<h2 style="margin-top:10px">Checked deals <span>every shape up to three for two, on the scan of '+when+'</span></h2>';
    if(!S || S.busy){ if(!S) setTimeout(()=>ideaSearch(cw,o),30); h+='<p class="small">Searching every deal of one, two or three of your players for one or two of '+esc(m.name)+'\'s, on the scan of '+when+'. <span id="mvideapct">'+(S?S.pct:0)+'</span> percent done. It takes a few seconds the first time after a scan.</p>'; }
    else { const keepV=S.keep.filter(x=>!offOut(o,x.get) && !hideBad(x.fl)), slipV=S.slip.filter(x=>!offOut(o,x.get) && !hideBad(x.fl)), nOff=S.keep.filter(x=>offOut(o,x.get)).length, nHid=S.keep.concat(S.slip).filter(x=>!offOut(o,x.get) && hideBad(x.fl)).length; h+='<p class="small">'+keepV.length+' deals with '+esc(m.name)+' gain for you, keep every lock and are fair to the room or give more than the room asks, on the scan of '+when+'.'+(nOff?' '+nOff+' more are hidden by your checklist above.':'')+(nHid?' '+nHid+' more fail your checks (injury risk coming in, minutes falling coming in, a fill in, no weak cat lifted or a cool off loss) and are hidden, tick Show the deals that fail your checks on Best trades to see them.':'')+(slipV.length?' '+slipV.length+' more put a lock at risk by a small slip, they follow with a label.':'')+' Each one is scored by the same checker as every other trade, biggest gain first. The best of them also show on Best trades. <button class="btn" type="button" id="mvideago" style="margin-left:6px">Search again</button></p>';
      if(!keepV.length) h+='<p class="empty">No deal with '+esc(m.name)+' gains for you, keeps every lock and is fair to the room on this scan.</p>';
      h+=fold(keepV,10);
      if(slipV.length) h+='<h2 style="margin-top:10px">Checked deals with a lock at risk <span>a slip of '+SLIP_MAX+' points or less, labeled on each card</span></h2>'+fold(slipV,6); } }
  h+=how(''+(r.view?esc(m.name)+(m.byDraft?' values players mostly by draft spot':'')+(m.byDraft&&m.pairs?' and':'')+(m.pairs?' judges player for player':'')+(m.noLate?((m.byDraft||m.pairs)?', and':'')+' gives no credit for players taken after pick '+LATEPICK+' or picked up after the draft':'')+', so a deal counts as fair only if it holds up his way. ':r.hasMg?'Fair uses the site\'s usual check, and the yes chance uses your notes on '+esc(m.name)+'. ':'No notes on this manager, so fair uses the site\'s usual check and the yes chance comes from the numbers alone. ')+'Likely yes is about 50 percent or better, Worth a try 25 to 50, Long shot under 25. The chance is a rough guide, not a forecast.');
  if(m && m.deal==='fair') h+='<p class="small" style="margin-top:8px"><span class="chip good">Trades straight</span> Your notes say '+esc(m.name)+' deals fair, so the aim here is a deal both teams get something from. Good for both lists the deals that lift his average week as well as your plan.</p>';
  if(m && m.deal==='win') h+='<p class="small" style="margin-top:8px"><span class="chip warn">Win only</span> Your notes say to deal with '+esc(m.name)+' only when you clearly win, so a deal shows here only when your gain is '+WIN_ONLY+' points or more.</p>';
  if(r.both && r.both.length){ h+='<h2 style="margin-top:10px">Good for both <span>lifts your plan and '+esc(m.name)+'\'s average week</span></h2>'; r.both.forEach((t,i)=>{ if(!shapeOK(t.give,t.get) || (()=>{ const f=floorOf(t.o,t.give,t.get); return floorGone(f) || hideBad(f); })()) return; h+=tradeCard(cw,t,i,'b'); }); }
  if(r.take && r.take.length){ h+='<h2 style="margin-top:10px">He would take <span>fits what '+esc(m.name)+' told you, from your notes</span></h2>'; r.take.forEach((t,i)=>{ if(!shapeOK(t.give,t.get) || (()=>{ const f=floorOf(t.o,t.give,t.get); return floorGone(f) || hideBad(f); })()) return; h+=tradeCard(cw,t,i,'w'); }); }
  else if(m && (m.like.length || m.move.length)) h+='<p class="small" style="margin-top:8px">No fair deal fits what '+esc(m.name)+' told you right now.</p>';
  if(!r.likely.length && !r.helpful.length) h+='<p class="empty">No trade that keeps every cat at this time.'+(r.pivots.length?' Pivots below, each costs a cat.':r.stretch.length?' Stretch trades only, below.':'')+'</p>';
  else {
    h+='<h2 style="margin-top:10px">Most likely <span>your gain times the chance he says yes</span></h2>';
    if(!r.likely.length) h+='<p class="empty">None with a real chance right now.</p>';
    r.likely.forEach((t,i)=>{ if(!shapeOK(t.give,t.get) || (()=>{ const f=floorOf(t.o,t.give,t.get); return floorGone(f) || hideBad(f); })()) return; h+=tradeCard(cw,t,i,'t'); });
    if(r.helpful.length){ h+='<h2 style="margin-top:14px">Most helpful <span>biggest gain for you, fair to him</span></h2>'; r.helpful.forEach((t,i)=>{ if(!shapeOK(t.give,t.get) || (()=>{ const f=floorOf(t.o,t.give,t.get); return floorGone(f) || hideBad(f); })()) return; h+=tradeCard(cw,t,i,'h'); }); }
  }
  if(r.pivots.length){ h+='<h2 style="margin-top:14px">Pivots <span>fair to him, each costs one of your cats</span></h2>'; r.pivots.forEach((t,i)=>{ if(!shapeOK(t.give,t.get) || (()=>{ const f=floorOf(t.o,t.give,t.get); return floorGone(f) || hideBad(f); })()) return; h+=tradeCard(cw,t,i,'p'); }); }
  if(r.stretch.length){ h+='<h2 style="margin-top:14px">Stretch trades <span>short of fair to him, lean on your pitch</span></h2>'; r.stretch.forEach((t,i)=>{ if(!shapeOK(t.give,t.get) || (()=>{ const f=floorOf(t.o,t.give,t.get); return floorGone(f) || hideBad(f); })()) return; h+=tradeCard(cw,t,i,'s'); }); }
  h+=E; return h; }
/* deals in talks. Every number comes from checkOffer, so any size works, three for three included */
function talkRows(cw,only){ const out=[]; if(!MG) return out;
  Object.keys(MG.teams).forEach(o=>{ if(only && o!==only) return; const m=MG.teams[o];
    (m.talks||[]).forEach(y=>{ if(y.level==='no') return; const byKey=(list,ks)=>ks.map(k=>list.find(p=>B.nkey(p.name)===k)); const give=byKey(cw.ros[ME]||[],y.give), get=byKey(cw.ros[o]||[],y.get);
      if(give.some(p=>!p) || get.some(p=>!p)){ out.push({o,m,y,stale:true}); return; }
      const r=checkOffer(o,give.map(p=>p.id),get.map(p=>p.id)); if(r.err){ out.push({o,m,y,stale:true}); return; }
      // a deal the room would veto is unlikely to go through whatever the manager said
      out.push({o,m,y,give,get,r,c:(y.level==='yes'?0.8:0.55)*(r.roomWhy && /^the room will/.test(r.roomWhy)?0.3:1)}); }); });
  return out; }
/* Vikas, Nov 11 2026, version 26.20. Checked deals. He asked for every shape of deal with the managers he trades with, one for one up to three for two, that gains for him,
   breaks no lock and is fair to the room. The site's own search tries one or two players a side, so the wider shapes are found by running checkOffer over every combination
   and the keepers are saved in the private notes as ideas. Each idea is scored again here by checkOffer, so the numbers are always today's, and it shows only while it still
   gains 0.3 or more, keeps every lock and is fair to the room. Kept on the trade result so a page draw does not score them twice */
function ideaRows(cw,o){ const m=MG && MG.teams[o]; if(!m || !m.ideas || !m.ideas.length) return []; if(TR && TR.ideaC && TR.ideaC[o]) return TR.ideaC[o]; const out=[];
  m.ideas.forEach(y=>{ const byKey=(list,ks)=>ks.map(k=>list.find(p=>B.nkey(p.name)===k)), give=byKey(cw.ros[ME]||[],y.give), get=byKey(cw.ros[o]||[],y.get); if(give.some(p=>!p) || get.some(p=>!p)) return;
    { const tk=mgTalk(m,{give,get}); if(tk && tk.level==='no') return; }
    // version 26.47. A deal saved by hand obeys the notes like any other, a player he will not trade or a player of yours he has said he does not want
    if(get.some(p=>m.keep.indexOf(B.nkey(p.name))>=0) || give.some(p=>m.refuse.indexOf(B.nkey(p.name))>=0)) return;
    const r=checkOffer(o,give.map(p=>p.id),get.map(p=>p.id)); if(r.err) return; out.push({o,m,y,give,get,r}); });
  out.sort((a,b)=>b.r.planGain-a.r.planGain); if(TR){ TR.ideaC=TR.ideaC||{}; TR.ideaC[o]=out; } return out; }
// 26.25. A checked deal also has to clear the swap rules and the box score cap, the same stops the main lists use. Matched by their words, like IDEA_HARD below
// 26.26. The box score cap left this list with the box score check. A checked deal now shows only when nothing stops it but a lock slip, so no card carries a catch
const IDEA_FAIR=/the swaps do not match|is an insult to him/, ideaFair=x=>!(x.r.stops||[]).some(z=>IDEA_FAIR.test(z)), ideaClean=x=>!(x.r.stops||[]).some(z=>!/^plan gain under|^breaks /.test(z));
const BIG_TEAM=3, BIG_MAX=9;
const ideaOK=x=>x.r.planGain>=0.3 && !x.r.broke.length && (x.r.roomFair || (x.r.roomOver && x.r.planGain>=1)) && ideaFair(x) && ideaClean(x);
// version 26.47. A deal where he gives more than the room asks only shows when it passes every one of his checks, the locks, the floor, a weak cat lifted
// and no injury risk coming in. It is never kept as a failing deal
const overBad=x=>!!(x.r.roomOver && edgeBad(x.fl));
// a lock at risk, not gone. Every lock the deal touches slips by SLIP_MAX points of that cat's win chance or less. A bigger break is left off the page (Vikas, Nov 11 2026)
const ideaSlip=x=>x.r.planGain>=0.3 && x.r.roomFair && ideaFair(x) && ideaClean(x) && x.r.broke.length>0 && (x.r.slips||[]).every(z=>z.from-z.to<=SLIP_MAX);
/* Vikas, Nov 11 2026, version 26.22. He wants every variation with each manager he trades with, always on the stats of the last scan, without asking for a search.
   So the page runs the search itself. For a manager marked fair in the notes it tries every deal of one, two or three of your players for one or two of his,
   about 64,000 offers, drops the ones the room would not call fair with a cheap check, and scores the rest with checkOffer, the same function behind every other
   trade number. It works in short slices so the page keeps answering taps. Kept are deals that gain half a point or more, are fair to the room, have no hard stop,
   and either keep every lock or let a lock slip by SLIP_MAX points or less. The result is kept on the trade result and, as player ids only, in this browser under
   IDEAKEY with a stamp of the scan, the plan and the notes, so the next visit only scores the kept deals again. The stops below are matched by their words, so a
   reworded stop in checkOffer has to be reworded here too */
const IDEA_HARD=/is a hard no|is not yours|not on that team|is hurt|is held|never offered|drop rules|only makes room|insults them|under 3 centers|under 2 centers|asking price|injury prone|checker handles|lose by Josh|plan gain under|star for parts|the room will|no deals with|sits on your IL/;
const ideaSig=cw=>{ let mg=''; try{ mg=localStorage.getItem(MGKEY)||''; }catch(e){} const pl=planOf(); return ['rm17',cw.scan.at,(pl.roles||[]).join(','),mg.length,(MG&&MG.made)||'',[...NEVER].sort().join(','),JSON.stringify(HOLD),JSON.stringify(ASK),TIERSIG(),JSON.stringify(NOOFFER),JSON.stringify(NODEAL)].join('|'); };
const TIERSIG=()=>[...TTRADE].sort().join(',')+'/'+[...TFLOAT].sort().join(',');
function ideaSearch(cw,o,fresh){ if(!TR || !cw) return; TR.ideaS=TR.ideaS||{}; if(TR.ideaS[o]) return; if(noDealT(o,cw.now && cw.now.date)){ TR.ideaS[o]={busy:false,pct:100,keep:[],slip:[],tried:0,blocked:true}; return; } const m=MG && MG.teams[o], trRef=TR, qP=planOf(), qB=planWeekOf(cw,cw.view0.prs,qP,false), S=TR.ideaS[o]={busy:true,pct:0,keep:[],slip:[],tried:0}, seen={};
  const kOf=(give,get)=>give.map(p=>p.id).sort().join('.')+'>'+get.map(p=>p.id).sort().join('.');
  // 26.43. A deal the manager already turned down (a talk marked no in the notes) is never a checked deal, named with or without the player he would drop
  const saidNo=(g,h)=>{ const tk=m?mgTalk(m,{give:g,get:h}):null; return !!(tk && tk.level==='no'); };
  const take=(give,get)=>{ let k=kOf(give,get); if(seen[k]) return; if(saidNo(give,get)) return; if(quickGain(cw,give,get,qB,qP,o)<0.5-QMARG2) return; const gi=give.map(p=>p.id), gt=get.map(p=>p.id), r0=checkOffer(o,gi,gt,{bare:true}); if(r0.err || r0.planGain<0.5) return; const r=give.length>get.length?checkOffer(o,gi,gt):r0; if(r.err || r.planGain<0.5 || !(r.roomFair || (r.roomOver && r.planGain>=1 && !r.broke.length && !(r.risk && r.risk.more))) || r.stops.some(z=>IDEA_HARD.test(z) || IDEA_FAIR.test(z))) return;
    if(m){ if(get.some(p=>m.keep.indexOf(B.nkey(p.name))>=0)) return; if(give.some(p=>m.refuse.indexOf(B.nkey(p.name))>=0)) return; if(r.face<110 && get.some(p=>m.prize.indexOf(B.nkey(p.name))>=0)) return; }
    const x={o,m,y:{note:''},give,get,r}; if(ideaOK(x)){ seen[k]=1; x.fl=floorOf(o,give,get); if(!floorGone(x.fl) && shapeOK(x.give,x.get) && !overBad(x)) S.keep.push(x); } else if(ideaSlip(x)){ seen[k]=1; x.fl=floorOf(o,give,get); if(!floorGone(x.fl) && shapeOK(x.give,x.get)) S.slip.push(x); } };
  const sig=ideaSig(cw); let cache=null; try{ cache=JSON.parse(localStorage.getItem(IDEAKEY)||'null'); }catch(e){} if(!cache || cache.sig!==sig) cache={sig,t:{}};
  const finish=save=>{ if(TR!==trRef) return;
    // the deals kept by hand in the notes join the list, scored the same way
    ideaRows(cw,o).forEach(x=>{ const k=kOf(x.give,x.get); if(seen[k]) return; if(ideaOK(x)){ seen[k]=1; x.fl=floorOf(o,x.give,x.get); if(!floorGone(x.fl) && shapeOK(x.give,x.get) && !overBad(x)) S.keep.push(x); } else if(ideaSlip(x)){ seen[k]=1; x.fl=floorOf(o,x.give,x.get); if(!floorGone(x.fl) && shapeOK(x.give,x.get)) S.slip.push(x); } });
    // 26.31. Deals that hold up at the floor come first, biggest gain first, then the ones that lose if the players you get cool off
    const flS=(a,b)=>(edgeBad(a.fl)-edgeBad(b.fl)) || (b.r.planGain-a.r.planGain); S.keep.sort(flS); S.slip.sort(flS); S.busy=false;
    // two searches can run side by side, so the saved copy is read again right before it is written
    if(save){ let c2=null; try{ c2=JSON.parse(localStorage.getItem(IDEAKEY)||'null'); }catch(e){} if(!c2 || c2.sig!==sig || !c2.t) c2={sig,t:{}}; c2.t[o]=S.keep.concat(S.slip).map(x=>x.give.map(p=>p.id).join('.')+'>'+x.get.map(p=>p.id).join('.')); try{ localStorage.setItem(IDEAKEY,JSON.stringify(c2)); }catch(e){} }
    if(MODE==='moves' || MODE==='mgr') render(); };
  const byId=(list,id)=>(list||[]).find(p=>String(p.id)===id);
  if(!fresh && cache.t && Array.isArray(cache.t[o])){ cache.t[o].forEach(t=>{ const a=String(t).split('>'); if(a.length!==2) return; const give=a[0].split('.').map(i=>byId(cw.ros[ME],i)), get=a[1].split('.').map(i=>byId(cw.ros[o],i)); if(give.every(Boolean) && get.every(Boolean)) take(give,get); }); S.cached=true; setTimeout(()=>finish(false),0); return; }
  const th=(cw.ros[o]||[]).filter(p=>p.proj); if(!th.length){ setTimeout(()=>finish(false),0); return; }
  // your players the checker will not let go, hurt, held or never traded, are left out before the search starts
  const mine=(cw.ros[ME]||[]).filter(p=>p.proj && !isIL(p)).filter(p=>!checkOffer(o,[p.id],[th[0].id]).stops.some(z=>/is hurt|is held|never offered|is not yours/.test(z)));
  const comb=(a,n)=>{ const out=[]; const go=(s0,c)=>{ if(c.length===n){ out.push(c.slice()); return; } for(let i=s0;i<a.length;i++){ c.push(a[i]); go(i+1,c); c.pop(); } }; go(0,[]); return out; };
  const GL=comb(mine,1).concat(comb(mine,2),comb(mine,3)), RL=comb(th,1).concat(comb(th,2),comb(th,3)), total=GL.length*RL.length||1; let i=0, j=0;
  const step=()=>{ if(TR!==trRef) return; const t0=Date.now();
    while(i<GL.length){ const g=GL[i], r=RL[j]; S.tried++; if((r.length<3 || g.length>=2) && shapeOK(g,r) && (q=>q.ok || q.giveMore)(roomOf(g,r))) take(g,r); if(++j>=RL.length){ j=0; i++; } if(Date.now()-t0>24) break; }
    if(i<GL.length){ S.pct=Math.floor(100*(i*RL.length+j)/total); const el=document.getElementById('mvideapct'); if(el) el.textContent=S.pct; setTimeout(step,0); } else finish(true); };
  setTimeout(step,0); }
function ideaCard(cw,x){ const nm=a=>esc(listWords(a.map(p=>p.name))), oName=(cw.teams[x.o]||{}).name||'', r=x.r, N=esc(x.m.name), key=['PTS','REB','AST','STL','3PM','TO'];
  // the value scale stop is said in plain words here, since it is the catch on most of these
  const plain=z=>{ const v=/^fails the value scale, look (-?[\d.]+) percent their way/.exec(z); return !v?z:+v[1]<0?'it reads '+Math.abs(+v[1])+' percent light for him on the value scale, his own read of names, draft spots and ranks, so expect a no or a counter':'you give '+v[1]+' percent more than he does on the value scale'; };
  const soft=(r.stops||[]).filter(z=>!/^plan gain under|^breaks /.test(z)).map(plain);
  const fl=x.fl!==undefined?x.fl:(x.fl=floorOf(x.o,x.give,x.get));
  return '<details class="mvcard"><summary><span class="mvn '+(r.planGain>=1?'strong':'helps')+'">'+bsg(r.planGain)+'<small>your gain</small></span><span class="mvt"><b>Get '+nm(x.get)+'</b> <span class="sub">for '+nm(x.give)+', with '+esc(oName)+'</span><span class="meta">'+checkChip(x.give,x.get)+'<span class="chip muted">'+x.give.length+' for '+x.get.length+'</span>'+(r.broke.length?'<span class="chip warn">'+esc((r.slips||[]).map(z=>z.c+' slips '+z.from+' to '+z.to).join(', ')||('Breaks '+r.broke.join(' ')))+'</span>':'<span class="chip good">Keeps your locks</span>')+'<span class="chip muted">Room '+r.room+'</span>'+floorChip(fl)+edgeChip(fl)+x.get.map(p=>riseChip(p,false)).join('')+x.give.map(p=>riseChip(p,true)).join('')+''+(soft.length?'<span class="chip warn">Blocked</span>':r.roomOver?'<span class="chip warn">Room sees it as unfair to you</span>':'<span class="chip good">Fair in the room</span>')+((r.draft||[]).length?'<span class="chip warn">Draft spot</span>':'')+'</span></span></summary>'
    +(r.range?gainBar(r.planGain,fl,r.range[0],r.range[1]):'')+'<ul class="mvlist"><li>'+esc(checkWords(x.give,x.get))+'</li>'+(outsideWords(cw,x.give)?'<li>'+esc(outsideWords(cw,x.give))+'</li>':'')+(r.perGame?'<li>A game you give '+esc(r.perGame.filter(z=>key.indexOf(z.k)>=0).map(z=>z.give+' '+z.k).join(', '))+' and get '+esc(r.perGame.filter(z=>key.indexOf(z.k)>=0).map(z=>z.get+' '+z.k).join(', '))+'.</li>':'')
    +'<li>Your average week goes from '+r.nineCatBefore+' to '+r.nineCatAfter+' percent, and your plan moves up '+Math.abs(r.planGain)+' points.</li>'
    +(fl && fl.who.length?'<li>'+esc(floorWords(fl))+'</li>':'')
    +(fl && fl.edge?'<li>'+esc(edgeWords(fl))+'</li>':'')
    +'<li>The average week for '+N+' moves '+(r.theirChange>=0?'up ':'down ')+Math.abs(r.theirChange)+' points.</li>'
    +'<li>The room reads it at '+r.room+' percent their way, '+(r.roomOver?'above the fair band of '+pc(ROOM_LO)+' to '+pc(ROOM_HI)+', so the room will see it as unfair to you. You still gain, every lock holds and the floor holds, and giving more makes a yes more likely':'inside the fair band of '+pc(ROOM_LO)+' to '+pc(ROOM_HI))+'. On box scores alone '+N+' gets about '+r.face+' percent of what he gives.</li>'
    +((r.draft||[]).length?'<li>Draft spot. '+esc(r.draft.map(capF).join('. '))+'.</li>':'')
    +(r.broke.length && r.slips?'<li>Lock at risk. '+esc(r.slips.map(z=>'Your chance to win '+z.c+' in an average week slips from '+z.from+' to '+z.to+' percent').join('. '))+'. A slip of '+SLIP_MAX+' points or less shows here, a bigger break is left off.</li>':'')
    +(r.myDrop?'<li>'+esc(r.myDrop)+' has to go to make room. Drop him or throw him in, your gain is the same and it already counts that.</li>':'')
    +((r.throwIn||[]).length?'<li>'+esc(listWords(r.throwIn))+(r.throwIn.length>1?' are throw ins. They are':' is a throw in. He is')+' waiver level, so the room and the box score check count almost nothing for '+(r.throwIn.length>1?'them':'him')+', a point or two at most.</li>':'')
    +(r.throwNote?'<li>'+esc(capF(r.throwNote))+'.</li>':'')
    +(r.bareNote?'<li>'+esc(capF(r.bareNote))+'.</li>':'')
    +(r.cut?'<li>'+N+' would have to drop '+esc(r.cut)+' to make room.</li>':'')
    +(r.streamer?'<li>'+esc(capF(r.streamer))+'.</li>':'')
    +(soft.length?'<li>Blocked, '+esc(listWords(soft))+'.</li>':'')
    +(x.y.note?'<li>'+esc(x.y.note.replace(/\.+$/,''))+'.</li>':'')+'</ul></details>'; }
function talkCard(cw,x){
  if(x.stale) return '<p class="small">'+esc(x.m.name)+' talked about a deal'+(x.y.at?' on '+nice(x.y.at):'')+' whose players have moved since, so it no longer applies.</p>';
  const nm=a=>a.map(p=>esc(p.name)).join(' and '), oName=(cw.teams[x.o]||{}).name||'', r=x.r, up=r.planGain>=0, N=esc(x.m.name);
  const lv=x.y.level==='yes'?'<span class="chip good">Said yes in principle</span>':x.y.open?'<span class="chip good">His own idea</span>':'<span class="chip gem">Considering it</span>';
  const keeps=r.broke.length?'<span class="chip bad">Gives up '+esc(r.broke.join(' '))+'</span>':'<span class="chip good">Keeps your locks</span>';
  const watch=(r.stops||[]).filter(z=>!/^(the search only|plan gain under|fails |overpays |the room will|star for parts|you overpay in the room|light to the room)/.test(z));
  // Vikas, Nov 5 2026, version 26.14. A deal in talks still has to pass the room, which can veto a deal both managers like
  const roomChip=r.roomFair?'<span class="chip muted">Room '+r.room+'</span>':'<span class="chip bad">Room '+r.room+(/^the room will/.test(r.roomWhy||'')?', veto':/^star/.test(r.roomWhy||'')?', star for parts':/^you overpay/.test(r.roomWhy||'')?', may veto':', light')+'</span>';
  return '<details class="mvcard"><summary><span class="mvn '+(r.planGain>=1?'strong':'helps')+'">'+bsg(r.planGain)+'<small>your gain</small></span><span class="mvt"><b>Get '+nm(x.get)+'</b> <span class="sub">for '+nm(x.give)+', with '+esc(oName)+'</span><span class="meta">'+checkChip(x.give,x.get)+lv+keeps+roomChip+'<span class="chip muted">About '+pc(x.c)+' percent to happen</span></span></span></summary>'
    +'<ul class="mvlist"><li>'+N+(x.y.level==='yes'?' said yes in principle':x.y.open?' said he is open to this, so what he wants counts ahead of the value scale':' is considering it')+(x.y.at?' since '+nice(x.y.at):'')+'.'+(x.y.note?' '+esc(x.y.note.replace(/\.+$/,''))+'.':'')+'</li>'
    +(r.perGame?'<li>A game you give '+esc(r.perGame.filter(z=>['PTS','REB','AST','STL','3PM','TO'].indexOf(z.k)>=0).map(z=>z.give+' '+z.k).join(', '))+' and get '+esc(r.perGame.filter(z=>['PTS','REB','AST','STL','3PM','TO'].indexOf(z.k)>=0).map(z=>z.get+' '+z.k).join(', '))+'.</li>':'')
    +'<li>Your average week goes from '+r.nineCatBefore+' to '+r.nineCatAfter+' percent, and your plan moves '+(up?'up ':'down ')+Math.abs(r.planGain)+' points.</li>'
    +'<li>On box scores '+N+' gets about '+r.face+' percent of what he gives.</li>'
    +((r.draft||[]).length?'<li>Draft spot. '+esc(r.draft.map(capF).join('. '))+'.</li>':'')
    +'<li>'+(r.roomFair?'Fair to the room at '+r.room+' percent, all nine cats plus the name, so it should pass the group.':esc(r.roomWhy.charAt(0).toUpperCase()+r.roomWhy.slice(1))+'.')+'</li>'
    +(x.get.length>x.give.length?'<li>You get more players than you send, so you would have to drop someone, and that drop is not counted in the gain yet.</li>':'')
    +(watch.length?'<li>Watch out, '+esc(listWords(watch))+'.</li>':'')+'</ul></details>'; }
function notesPanel(){
  let h='<div class="panel"><h2>Your private manager notes <span>kept in this browser only</span></h2>';
  h+=MG?'<p>Notes loaded for '+esc(listWords(Object.values(MG.teams).map(m=>m.name)))+(MG.made?', made '+esc(nice(MG.made)):'')+'. Trade cards with those managers show a rating from your notes, and a pitch in their style. Deals in talks show on the page for that manager under By manager.</p>':'<p>Load your managers.json file from your notes folder to rate each trade by what that manager has told you. It stays in this browser and is never sent anywhere.</p>';
  h+='<div class="mvact"><label class="btn" style="cursor:pointer">Load notes file<input type="file" id="mvmgfile" accept=".json,application/json" style="display:none"></label>'+(MG?'<button class="btn" type="button" id="mvmgclear">Remove notes from this browser</button>':'')+'</div><p class="small" id="mvmgmsg"></p></div>';
  return h; }
function leaguePanel(ctx,rc){
  // Vikas, Nov 22 2026, version 26.45. One standard table, real results next to the model. Teams sit in the real Yahoo standings order, so who is leading is what Yahoo says.
  // Real cats a week is the cat record divided by the weeks played. This week is the live cat score from the scan. Next week and Model cats a week are the model, expected cats
  // out of nine against the next opponent and against the teams left. Model place is the place by average week. The table is the same whoever opens it
  const L=D.league, liveR=(ctx.scan.live && ctx.scan.live.rows)||null, cur=ctx.wk&&ctx.wk.n, gOf=n=>{ const w=L&&Array.isArray(L.weeks)?L.weeks.find(x=>x.n===n):null; return w?w.games:[]; }, oppIn=(n,t)=>{ const g=gOf(n).find(x=>x[0]===t||x[1]===t); return g?(g[0]===t?g[1]:g[0]):null; };
    const catsOf=(A,B2)=>{ const v=x=>[x.fga?x.fgm/x.fga:0,x.fta?x.ftm/x.fta:0,x.tpm,x.pts,x.reb,x.ast,x.stl,x.blk,-x.to], a=v(A), b=v(B2); let w=0,l=0; a.forEach((x,i)=>{ if(x>b[i]) w++; else if(x<b[i]) l++; }); return [w,l]; };
  const liveCell=t=>{ const o=oppIn(cur,t); if(!o || !liveR || !liveR[t] || !liveR[o] || (ctx.scan.live.week!==cur)) return ''; const c=catsOf(liveR[t],liveR[o]); return c[0]+' to '+c[1]; };
  const nextCell=t=>{ const o=oppIn(cur+1,t); if(!o || !ctx.typ[t] || !ctx.typ[o]) return ''; const e=calP(catProbs(ctx.typ[t],ctx.typ[o],ctx.u,ctx.up)).reduce((a,x)=>a+x,0); return String(r1(e)); };
  const ranked=rc.rows.every(r=>r.rec && r.rec.rank>=1), rowsL=rc.rows.slice().sort((a,b)=>ranked?a.rec.rank-b.rec.rank:a.pos-b.pos);
  let h='<div class="panel"><h2>The league <span>all ten teams in standings order, real results next to the model</span></h2><div class="mvtbl"><table><thead><tr><th style="padding-right:2px">#</th><th style="padding-left:4px;padding-right:2px">Team</th><th class="num" style="padding-left:3px;padding-right:3px">W L T</th><th class="num" style="padding-left:3px;padding-right:3px">Now</th><th class="num" style="padding-left:3px;padding-right:3px">Outlook</th><th class="num" style="padding-left:3px;padding-right:3px">Top 4</th></tr></thead><tbody>';
  rowsL.forEach(r=>{ const strong=r.per.map((p,c)=>p>=0.6?CATS[c]:'').filter(Boolean), weak=r.per.map((p,c)=>p<=0.4?CATS[c]:'').filter(Boolean);
    const ros=ctx.ros[r.tid].slice().sort((a,b)=>b.val-a.val).map(p=>'<li><span>'+esc(p.name)+' <span class="small">'+esc(p.team)+' '+esc(p.pos.join(' '))+(p.status?', '+esc(statusWord(p.status)):'')+'</span></span><span>'+(p.proj?r1(p.proj.pts)+' pts '+r1(p.proj.reb)+' reb '+r1(p.proj.ast)+' ast':'no numbers')+'</span></li>').join('');
    const gms=(r.rec.w||0)+(r.rec.l||0)+(r.rec.t||0), wks=gms/9, real=wks>0?r1(((r.rec.w||0)+0.5*(r.rec.t||0))/wks):null, mod=r1(r.per.reduce((a,x)=>a+x,0));
    h+='<tr class="'+(r.tid===ME?'mvme':'')+'"><td style="padding-right:2px">'+(ranked?r.rec.rank:r.pos)+'</td><td style="white-space:normal;padding-left:4px;padding-right:2px;max-width:104px"><details class="mvteam"><summary><b>'+esc(r.name)+'</b><div class="small">'+(strong.length?'Strong '+strong.join(' '):'No strong cat')+(weak.length?'. Weak '+weak.join(' '):'')+'</div></summary><p class="small" style="margin:6px 0">'+(oppIn(cur,r.tid)?'This week against '+esc((ctx.teams[oppIn(cur,r.tid)]||{}).name||'')+'. ':'')+(oppIn(cur+1,r.tid)?'Next week against '+esc((ctx.teams[oppIn(cur+1,r.tid)]||{}).name||'')+'. ':'')+'Outlook '+r1(r.blend)+' cats a week. The players alone say '+r1(r.modelAll)+(r.realAll!=null?', the real weeks say '+r1(r.realAll)+' against the whole league, and the real weeks count '+pc(r.blendW)+' percent for this team':'')+'. Average week '+pc(r.week)+' percent on the players alone, place '+r.pos+(r.wins!=null?'. Projected '+r1(r.wins)+' cat wins by the end of the regular season':'')+'.</p><ul>'+ros+'</ul></details></td><td class="num" style="padding-left:3px;padding-right:3px">'+(r.rec.w||0)+' '+(r.rec.l||0)+' '+(r.rec.t||0)+(real==null?'':'<div class="small">'+real+' a wk</div>')+'</td><td class="num" style="padding-left:3px;padding-right:3px">'+liveCell(r.tid)+(nextCell(r.tid)?'<div class="small">next '+nextCell(r.tid)+'</div>':'')+'</td><td class="num" style="padding-left:3px;padding-right:3px">'+r1(r.blend!=null?r.blend:+mod)+'<div class="small">place '+(r.bpos||r.pos)+'</div></td><td class="num" style="padding-left:3px;padding-right:3px">'+pc(r.top4)+'%</td></tr>'; });
  h+='</tbody></table></div>'+how('The teams sit in the real Yahoo standings order and the table is the same for everyone who opens it on the same scan. W L T is the real cat record, wins, losses and ties, with the real cats won a week under it, out of nine (a wk). Now is the live cat score of this week at the last scan, and next under it is the cats the model expects out of nine against next week\'s opponent. Outlook is the cats a week expected from here against the whole league, with the team\'s place by it. It blends two things. The players, every line built from this season, the last 30, 14 and 7 days, minutes and injuries. And the real weeks, the share of the league each team really beat in every cat. The real weeks count more as weeks add up, up to half, and less for a team that changed its roster, so it moves a little after every finished week. Top 4 and the projected cat wins are simulated from the same blend. W L T and Now are facts, next and Outlook are estimates, so read them side by side. Tap a team for its opponents, its projected cat wins and its roster. Top 4 is the chance to finish the regular season in the first four, from 3000 simulated seasons that play every matchup left cat by cat and add the cat wins to the record. Eight teams make the playoffs, so the first four is about seeding. Cat record is cat wins and losses, nine decisions a week. Weak cats are what that manager needs, so offer those. Tap a team to see its roster as of the last scan, with any moves you marked.')+'</div>';
  return h;
}
/* Vikas, Dec 15 2026, version 26.52. Trends. Minutes and value for 30 minutes for each of his players, last season, this season and his last 10, 5 and 3 games,
   with a small graph of every game of last season and this season from data/history.json, his last 5 games averaged so one game does not carry it.
   Below it the watch list, free agents who do a lot with small minutes or whose role is growing. The graph file is only read when the box is ticked */
function trendPanel(ctx){
  const mine=(ctx.ros[ME]||[]).slice().sort((a,b)=>(b.val||0)-(a.val||0)), av=(ctx.scan && ctx.scan.avail) || {}, f=x=>x==null?'':String(x);
  const watch=Object.values(ctx.U).filter(p=>av[p.id] && p.trend && p.trend.rec && (p.trend.lab==='efficient, small role' || p.trend.lab==='rising') && !isOut(p)).sort((a,b)=>(b.trend.rec.v||0)-(a.trend.rec.v||0)).slice(0,10);
  const row=(p,w)=>{ const t=p.trend||{mp:{},v:{}}, l=trendLab(p), climb=w && l==='efficient, small role' && (t.mp.l3||0)>=20;
    return '<tr><td class="mvnm" style="white-space:normal"><b>'+esc(p.name)+'</b> <span class="small">'+esc(p.team)+(p.status?', '+esc(statusWord(p.status)):'')+'</span><div>'+(l?'<span class="chip '+TREND_CLS[l]+'">'+esc(l)+'</span>':'<span class="chip muted">'+esc(t.lab||'no games')+'</span>')+(climb?'<span class="chip good">Minutes climbing</span>':'')+'</div></td>'
      +['ly','s','l10','l5','l3'].map(k=>'<td class="num">'+f(t.mp&&t.mp[k])+'</td>').join('')+['ly','s','l10','l5','l3'].map(k=>'<td class="num">'+f(t.v&&t.v[k])+'</td>').join('')+'<td class="mvtg" data-tg="'+esc(p.id)+'"></td></tr>'; };
  const head='<thead><tr><th></th><th colspan="5" class="num">Minutes</th><th colspan="5" class="num">Value for 30 minutes</th><th></th></tr><tr><th>Player</th>'+['Last yr','Season','L10','L5','L3','Last yr','Season','L10','L5','L3'].map(x=>'<th class="num">'+x+'</th>').join('')+'<th>Every game</th></tr></thead>';
  let h='<div class="panel"><label class="mvchk" style="margin-top:0"><input type="checkbox" id="mvshowtrend"'+(ST.showTrend?' checked':'')+'> Show trends, minutes and output for my players and the watch list</label><div class="mvtrend">';
  h+='<h2 style="margin-top:12px">Trends <span>is the role growing, and is he doing more with it</span></h2><div class="mvtbl"><table>'+head+'<tbody>'+mine.map(p=>row(p,false)).join('')+'</tbody></table></div>';
  h+='<h2 style="margin-top:14px">Watch list <span>free agents doing a lot with small minutes, or with a growing role</span></h2>'+(watch.length?'<div class="mvtbl"><table>'+head+'<tbody>'+watch.map(p=>row(p,true)).join('')+'</tbody></table></div>':'<p class="empty">Nobody on the wire fits right now.</p>');
  h+=how('Value for 30 minutes is the nine cat value of 30 minutes of his play, so a player on small minutes can be compared with a starter. 0 is an average rostered player. Recent means his last 5 and last 3 games counted half each. Rising, recent minutes 8 percent or more over his season and his output not down. Losing minutes, recent minutes 12 percent or more under his season. Bad stretch, his minutes are intact and his recent output is 1.5 or more under his season and under last season, which usually bounces back, so his projection leans on his longer line. Hot, the same the other way, counted near his longer line too. Efficient, small role, hot on under 22 minutes, a player to watch, and Minutes climbing shows once his last 3 games average 20 minutes or more. In the graph the grey line is minutes and the colored line is value for 30 minutes, each his last 5 games averaged, last season left of the divider and this season right of it. Long term adds must be rising or steady, a player losing minutes is never called a keep, and a player in a bad stretch is not dropped for a stream.')+'</div></div>';
  return h; }
let HIST=null, HISTP=null;
function loadHist(){ if(HIST) return Promise.resolve(HIST); if(HISTP) return HISTP; HISTP=fetch('data/history.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{ HIST=(j && j.p && typeof j.p==='object' && typeof j.d0==='string')?j:null; HISTP=null; return HIST; }).catch(()=>{ HISTP=null; return null; }); return HISTP; }
function trendSvg(G,d0){ if(!Array.isArray(G) || G.length<3) return '<span class="small">no games</span>'; const W=220, Hh=54, n=G.length, k=5, tys=Math.round((Date.parse(seasonYear()+'-10-01T12:00:00Z')-Date.parse(d0+'T12:00:00Z'))/864e5);
  const mp=[], vv=[]; for(let i=0;i<n;i++){ const a=G.slice(Math.max(0,i-k+1),i+1), o={mp:0}; TK.forEach(q=>{ o[q]=0; }); a.forEach(x=>{ o.mp+=x[1]; TK.forEach((q,j)=>{ o[q]+=(+x[2+j]||0); }); }); mp.push(o.mp/a.length); const l={mp:o.mp/a.length}; TK.forEach(q=>{ l[q]=o[q]/a.length; }); vv.push(clamp(v30(l)||0,-14,14)); }
  const X=i=>2+i*(W-4)/Math.max(1,n-1), Ym=m=>Hh-2-clamp(m,0,44)/44*(Hh-4), Yv=v=>Hh/2-v/14*(Hh/2-2), pl=(a,Y)=>a.map((y,i)=>X(i).toFixed(1)+','+Y(y).toFixed(1)).join(' ');
  const cut=G.findIndex(x=>x[0]>=tys);
  return '<svg width="'+W+'" height="'+Hh+'" viewBox="0 0 '+W+' '+Hh+'" role="img" aria-label="minutes and value by game"><line x1="0" x2="'+W+'" y1="'+(Hh/2)+'" y2="'+(Hh/2)+'" stroke="var(--line)" stroke-dasharray="2,3"/>'+(cut>0?'<line x1="'+X(cut-0.5).toFixed(1)+'" x2="'+X(cut-0.5).toFixed(1)+'" y1="0" y2="'+Hh+'" stroke="var(--line)"/>':'')
    +'<polyline fill="none" stroke="var(--muted)" stroke-width="1.2" points="'+pl(mp,Ym)+'"/><polyline fill="none" stroke="var(--accent)" stroke-width="1.6" points="'+pl(vv,Yv)+'"/></svg>'; }
function drawTrends(root){ loadHist().then(Hs=>{ (root||document).querySelectorAll('.mvtg[data-tg]').forEach(td=>{ if(td.dataset.done) return; td.innerHTML=Hs?trendSvg(Hs.p[td.dataset.tg],Hs.d0):'<span class="small">graph file did not load</span>'; td.dataset.done='1'; }); }); }
function teamPanel(ctx,wk){
  const mine=ctx.ros[ME].slice().sort((a,b)=>b.val-a.val);
  let h='<div class="panel"><label class="mvchk" style="margin-top:0"><input type="checkbox" id="mvshowmine"'+(ST.showMine?' checked':'')+'> Show my players, the per game numbers this page uses</label><div class="mvmine"><h2 style="margin-top:12px">My players <span>what the numbers above use, per game</span></h2><div class="mvtbl"><table><thead><tr><th>Player</th><th class="num">Wk G</th><th class="num">GP</th><th class="num">MIN</th><th class="num">FG%</th><th class="num">FT%</th><th class="num">3PM</th><th class="num">PTS</th><th class="num">REB</th><th class="num">AST</th><th class="num">STL</th><th class="num">BLK</th><th class="num">TO</th><th>Based on</th></tr></thead><tbody>';
  mine.forEach(p=>{ const l=p.proj; const g=wk?(wk.me.ug.get(p.id)||0):0; const n=ctx.days.filter(d=>playsOn(p.team,d)).length;
    h+='<tr><td class="mvnm" style="white-space:normal"><b>'+esc(p.name)+'</b> <span class="small">'+esc(p.team)+' '+esc(p.slot)+(p.status?', '+esc(statusWord(p.status)):'')+(p.role?', minutes '+p.role:'')+(spotShort(p)?', '+spotShort(p):'')+(p.fill?', filling in':'')+(trendLab(p)?', trend '+trendLab(p):'')+'</span>'+(jcCall(p)?'<div class="small mvjc">'+esc(jcCall(p))+'</div>':'')+(jcTags(p)?'<div class="small mvjc">'+esc(jcTags(p))+'</div>':'')+'</td><td class="num">'+r1(g)+' of '+n+'</td><td class="num">'+(p.gp||0)+'</td>';
    if(l) h+='<td class="num">'+r1(l.mp)+'</td><td class="num">'+(l.fga>0?(100*l.fgm/l.fga).toFixed(1):'')+'</td><td class="num">'+(l.fta>0?(100*l.ftm/l.fta).toFixed(1):'')+'</td><td class="num">'+r1(l.tpm)+'</td><td class="num">'+r1(l.pts)+'</td><td class="num">'+r1(l.reb)+'</td><td class="num">'+r1(l.ast)+'</td><td class="num">'+r1(l.stl)+'</td><td class="num">'+r1(l.blk)+'</td><td class="num">'+r1(l.to)+'</td>'; else h+='<td colspan="10" class="small">no numbers yet</td>';
    h+='<td>'+basisChip(p)+'</td></tr>'; });
  h+='</tbody></table></div><p class="small">Wk G is how many of his games this week fit in your starting lineup. The best players are seated first, so a questionable player keeps his spot. A bench player shows the share of starts he is expected to pick up when a starter sits. Each line blends last season with this season. The weight on this season is games played divided by games played plus 7, plus 6 for a season older than last and plus 4 for a rookie guess, and FG% and FT% lean on the old line one and a half times as long. Two weeks of real minutes replace the projection when they differ by 15 percent or more. While a starter on his NBA team is out with a return date, a hot start is moved a third of the way back toward the preseason line.'+(DP?' NBA starter, NBA bench or NBA deep bench is his spot on ESPN\'s depth chart from '+nice(DP.day)+'. Where that spot does not fit his minutes from last season, they move up to 15 percent toward the usual range for that spot, unless Josh gave a minutes number. Filling in means a starter ahead of him is out, so he is counted with more minutes until that starter is due back.':'')+' Players 33 and older are counted for 3 percent fewer games early in the season, rising to 8 percent by the playoff weeks, and half again as much at 36 and older. Their per game numbers are not changed.'+(hasJC()?' The line under a name is the category call Josh Lloyd made for that player. His rank sets how much the player is worth and how many games he gets. The call sets which cats that value sits in. A normal call moves a cat about 5 to 8 percent and a strong one about double. Where he gave real numbers the cat moves most of the way to them. FG% or FT% moves about a point, more where he gave numbers. A minutes call only lets the rank move the whole line as far as his minutes number.':'')+'</p></div></div>';
  h+=trendPanel(ctx);
  return h;
}
function wire(root){
  root=root||$('viewMoves');
  { const sf=$('mvshowfail'); if(sf) sf.onchange=()=>{ ST.showFail=!!sf.checked; save(); render(); }; }
  [['mvshowskip','showSkip','showskip'],['mvshowmine','showMine','showmine'],['mvshowsmall','small','showsmall'],['mvshowtrend','showTrend','showtrend']].forEach(x=>{ const b=$(x[0]); if(b) b.onchange=()=>{ ST[x[1]]=!!b.checked; save(); const m=root.querySelector('.mv'); if(m) m.classList.toggle(x[2],ST[x[1]]); if(x[1]==='showTrend' && ST.showTrend) drawTrends(root); }; });
  if(ST.showTrend) drawTrends(root);
  root.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{ ST.marks.push({type:'add',add:b.getAttribute('data-add'),drop:b.getAttribute('data-drop')||null,il:b.getAttribute('data-il')||null,day:CTX?CTX.now.date:null}); ST.at=D.scan.at; save(); compute(true); });
  // Vikas, Nov 6 2026, version 26.16. On the By manager tab p is that manager's pivots and w is He would take. Before this a tap on a manager's pivot marked the wrong trade
  const trOf=k=>{ const i=+String(k).slice(1), g=String(k).charAt(0); if(!TR) return null; if(g==='t'||g==='s'||g==='h'||g==='w'||g==='b'||(g==='p' && ST.trTab==='mgr')){ const ks=Object.keys(TR.byTeam||{}), o=ks.indexOf(ST.tteam)>=0?ST.tteam:ks[0], r=o?teamRank(o):null; return r?(g==='t'?r.likely:g==='h'?r.helpful:g==='w'?r.take:g==='b'?r.both:g==='p'?r.pivots:r.stretch)[i]:null; } return (g==='v'?TR.pivots:TR.list)[i]; };
  const goTeam=d=>{ const ks=Object.keys((TR&&TR.byTeam)||{}); if(!ks.length) return; let i=ks.indexOf(ST.tteam); if(i<0) i=0; ST.tteam=typeof d==='string'?d:ks[(i+d+ks.length)%ks.length]; save(); render();  };
  { const pw=$('mvpkweek'), pv=$('mvpkwav'), pc0=$('mvpkchip'); if(pw) pw.onclick=()=>{ ST.pkTab='week'; save(); render(); }; if(pv) pv.onclick=()=>{ ST.pkTab='wav'; save(); render(); }; if(pc0) pc0.onclick=()=>{ ST.pkTab='chips'; save(); render(); }; }
  { const sa=$('mvsellh'), sb=$('mvsellr'), sc=$('mvsellc'); if(sa) sa.onclick=()=>{ ST.sellTab='sell'; save(); render(); }; if(sb) sb.onclick=()=>{ ST.sellTab='rise'; save(); render(); }; if(sc) sc.onclick=()=>{ ST.sellTab='cy'; save(); render(); }; }
  { const tb=$('mvtrbest'), tm=$('mvtrmgr'); if(tb) tb.onclick=()=>{ ST.trTab='best'; save(); render(); }; if(tm) tm.onclick=()=>{ ST.trTab='mgr'; save(); render(); }; const tk=$('mvtrtrack'); if(tk) tk.onclick=()=>{ ST.trTab='track'; save(); render(); }; }
  { const a=$('mvtprev'), b=$('mvtnext'), sl=$('mvtsel'); if(a) a.onclick=()=>goTeam(-1); if(b) b.onclick=()=>goTeam(1); if(sl) sl.onchange=()=>goTeam(sl.value); }
  root.querySelectorAll('[data-trade]').forEach(b=>b.onclick=()=>{ const t=trOf(b.getAttribute('data-trade')); if(!t) return; ST.marks.push({type:'trade',withTeam:t.o,give:t.give.map(p=>p.id),get:t.get.map(p=>p.id),cut:t.cut?t.cut.id:null,myCut:t.myCut?t.myCut.id:null,from:CTX?addDays(CTX.now.date,TRADELAG):null}); ST.at=D.scan.at; save(); compute(true); });
  root.querySelectorAll('[data-pitch]').forEach(b=>b.onclick=()=>{ const t=trOf(b.getAttribute('data-pitch')); if(!t) return; const txt=pitchText(CTXW,t); const ok=()=>{ b.textContent='Copied'; setTimeout(()=>{ b.textContent='Copy a message to send'; },1500); }; try{ navigator.clipboard.writeText(txt).then(ok,()=>{ b.textContent=txt; }); }catch(e){ b.textContent=txt; } });
  // a pivot becomes the plan only when you tap it. The trades and pickups are then ranked again under the new plan
  root.querySelectorAll('[data-pivot]').forEach(b=>b.onclick=()=>{ const t=trOf(b.getAttribute('data-pivot')); if(!t || t.kind==='plan' || !okPlan(t.newRoles)) return; ST.plan=t.newRoles.slice(); ST.planMade=planSig(); ST.pin=pinKey(t.o,t.give,t.get); ST.lead=''; save(); compute(true); });
  const pr0=$('mvplanreset'); if(pr0) pr0.onclick=()=>{ ST.plan=null; ST.planMade=''; ST.pin=''; ST.lead=''; save(); compute(true); };
  const u=$('mvundo'); if(u) u.onclick=()=>{ ST.marks=[]; save(); compute(true); };
  const mf=$('mvmgfile'); if(mf) mf.onchange=()=>{ const f=mf.files&&mf.files[0]; if(!f) return; const rd=new FileReader(); rd.onload=()=>{ const e=setMg(String(rd.result||'')); if(e){ const m=$('mvmgmsg'); if(m) m.textContent=e; } else compute(true); }; rd.readAsText(f); };
  const mc=$('mvmgclear'); if(mc) mc.onclick=()=>{ clearMg(); render(); };
  root.querySelectorAll('[data-offall]').forEach(b=>b.onclick=()=>{ const a=String(b.getAttribute('data-offall')).split('|'), o=a[0], on=a[1]==='1'; if(!o || !CTXW) return; const m=MG && MG.teams[o], kp=m?m.keep:[];
    if(on) delete OFF[o]; else { const L=(CTXW.ros[o]||[]).filter(p=>p.proj).map(p=>B.nkey(p.name)).filter(k=>kp.indexOf(k)<0); if(L.length) OFF[o]=L.slice(0,30); } saveOff(); ST.offOpen=true; save(); offRedraw(); });
  root.querySelectorAll('[data-off]').forEach(b=>b.onchange=()=>{ const a=String(b.getAttribute('data-off')).split('|'), o=a[0], k=a.slice(1).join('|'); if(!o || !k) return; const L=(OFF[o]||[]).filter(x=>x!==k); if(!b.checked) L.push(k); if(L.length) OFF[o]=L.slice(0,30); else delete OFF[o]; saveOff(); ST.offOpen=true; save(); offRedraw(); });
  const ig=$('mvideago'); if(ig) ig.onclick=()=>{ if(!TR || !CTXW) return; const sl=$('mvtsel'), o=(sl && sl.value)||ST.tteam; if(!o) return; if(TR.ideaS) delete TR.ideaS[o]; ideaSearch(CTXW,o,true); render(); };
}
function compute(redoTrades){
  try{ ERR=''; computeInner(redoTrades); }
  catch(e){ failed(e); }
}
function failed(e){ ERR=String(e&&e.message||e); const root=$('viewMoves'); if(root) root.innerHTML='<div class="panel"><h2>Pickups and trades</h2><p class="empty">The numbers could not be built from the last scan. The next scan should fix it. Detail for the fixer, '+esc(ERR)+'</p></div>'; }
/* the trade list keeps the weekly roster snapshot so it stays steady through the week, but injury tags change daily.
   So every player in the snapshot takes his tag from the newest daily scan when the daily scan has him on the same team */
function weekTags(week,scan){ if(!week || week===scan || !scan || !scan.rosters) return week||scan;
  const now={}; Object.keys(scan.rosters).forEach(t=>(scan.rosters[t]||[]).forEach(e=>{ now[t+'|'+e[0]]=e[2]||''; }));
  const w=Object.assign({},week,{rosters:{}}); Object.keys(week.rosters||{}).forEach(t=>{ w.rosters[t]=(week.rosters[t]||[]).map(e=>{ const k=t+'|'+e[0]; return k in now?[e[0],e[1],now[k]]:e; }); });
  return w; }
function computeInner(redoTrades){
  if(!D.scan || !D.league || !D.sched){ render(); return; }
  if(ST.at!==D.scan.at && ST.marks.length){ ST.marks=[]; ST.at=D.scan.at; save(); }
  // a marked add must be a player the scan knows, so a damaged saved mark can never put a made up player on your roster or use up an add
  if(ST.marks.length){ const known=new Set(Object.keys(D.scan.avail||{})); Object.keys(D.scan.rosters||{}).forEach(t=>(D.scan.rosters[t]||[]).forEach(e=>known.add(String(e[0])))); const keep=ST.marks.filter(m=>m.type!=='add' || known.has(m.add)); if(keep.length!==ST.marks.length){ ST.marks=keep; save(); } }
  CTX=build(D.scan); try{ weekCalls(); }catch(e){ WK0=null; CAL={s:1,fit:1,n:0,weeks:[],hit:0,calls:0}; } WK=thisWeek(CTX); if(WK){ const sw=weekSwing(CTX,Object.assign({},WK,{win:WK.winPlain})), up=WK.win-WK.winPlain; if(sw){ sw.lo=Math.min(1,sw.lo+up); sw.hi=Math.min(1,sw.hi+up); } WK.swing=sw; } PK=pickups(CTX); WV=waivers(CTX); CH=chips(CTX); RACE=race(CTX);
  if(redoTrades || !TR){ TR=null; CTXW=build(weekTags(D.week,D.scan),{lag:TRADELAG}); render(); const run=++TRUN; trades(CTXW,res=>{ if(run!==TRUN) return; TR=res; try{ render(); }catch(e){ failed(e); return; } if(TR.lead){ const k=TR.lead.join(','); if(ST.lead!==k){ ST.lead=k; save(); } } },()=>run===TRUN); }
  else render();
}
async function load(){
  if(D.loaded || D.loading) return; D.loading=true; render();
  const get=async f=>{ try{ const r=await fetch('data/'+f,{cache:'no-store'}); if(!r.ok) return null; return await r.json(); }catch(e){ return null; } };
  const files=['league.json','schedule.json','prior.json','players.json','scan.json','scan_week.json','josh_cats.json'];
  // news, ages, a saved plan and Josh's newest ranks are extras. The tab works without them, so a missing one is never an error
  const extra=['news.json','ages.json','plan.json','josh_live.json','depth.json','prior2.json','scan_prev.json','contracts.json','starts.json','results.json','games.json','avail.json','checks.json'];
  const all=await Promise.all(files.concat(extra).map(get)), a=all.slice(0,files.length), ex=all.slice(files.length);
  // every file but the weekly snapshot is needed for the numbers to be right. If one did not arrive, say so and draw nothing, because numbers built without it look normal and are wrong
  // A file that arrives but holds nothing useful is treated the same way, for example a scan with no players on your team or a schedule with no games
  const obj=x=>!!x && typeof x==='object' && !Array.isArray(x), full=x=>obj(x) && Object.keys(x).length>0;
  const okShape=[x=>obj(x)&&Array.isArray(x.weeks)&&x.weeks.length>0&&x.weeks.every(w=>w&&Array.isArray(w.games))&&full(x.teams),
    x=>obj(x)&&full(x.games)&&Object.keys(x.games).some(t=>Array.isArray(x.games[t])&&x.games[t].length>0),
    x=>obj(x)&&full(x.p), x=>obj(x)&&full(x.p),
    x=>obj(x)&&typeof x.at==='string'&&isFinite(Date.parse(x.at))&&obj(x.rosters)&&Array.isArray(x.rosters[ME])&&x.rosters[ME].length>0&&Object.keys(x.rosters).every(t=>Array.isArray(x.rosters[t])),
    ()=>true, x=>obj(x)&&full(x.p)];
  D.miss=files.filter((f,i)=>!okShape[i](a[i]));
  if(D.miss.length){ D.loading=false; D.loaded=false; render(); return; }
  D.league=a[0]; D.sched=a[1]; D.prior=a[2]; D.players=a[3]; D.scan=a[4]; D.week=(a[5]&&a[5].rosters)?a[5]:a[4]; D.jc=a[6]; loadJC();
  D.news=(obj(ex[0])&&obj(ex[0].p))?ex[0]:null; D.ages=(obj(ex[1])&&obj(ex[1].p))?ex[1]:null; D.plan=(obj(ex[2])&&okPlan(ex[2].roles))?ex[2]:null; if(D.plan) setRules(D.plan); D.jl=(obj(ex[3])&&obj(ex[3].p))?ex[3]:null; D.depth=(obj(ex[4])&&obj(ex[4].p)&&obj(ex[4].t))?ex[4]:null; D.prior2=(obj(ex[5])&&obj(ex[5].p))?ex[5]:null; D.prev=(obj(ex[6])&&obj(ex[6].q))?ex[6]:null; D.cy=(obj(ex[7])&&obj(ex[7].p))?ex[7]:null; D.starts=(obj(ex[8])&&obj(ex[8].weeks))?ex[8]:null; D.results=(obj(ex[9])&&obj(ex[9].weeks))?ex[9]:null; D.games=(obj(ex[10])&&obj(ex[10].p))?ex[10]:null; D.avail=(obj(ex[11])&&obj(ex[11].p))?ex[11]:null; loadCY(); loadDepth(); loadMg();
  D.checks=(obj(ex[12])&&obj(ex[12].d))?ex[12]:null;
  D.gset={}; if(D.sched) Object.keys(D.sched.games).forEach(t=>D.gset[t]=new Set(D.sched.games[t]));
  D.loading=false; D.loaded=true;
  // Josh's newest ranks go to the board before anything is built from it. This comes after the load is marked done, because the board draws again and asks this tab for its numbers
  loadJL();
  // the draft board only needs the nine cat picture, so the heavy trade scoring waits until the tab is opened
  if(LITE && !document.body.classList.contains('moves')) return;
  compute(true);
}
/* the Teams tab reads this. Every team's place, average week, top four chance and per cat chance from the newest scan, so it follows each scan.
   It builds only the season view, never the trade search, so the Teams tab stays quick */
function teamsInfo(){ if(!D.loaded){ load(); return null; } if((D.miss && D.miss.length) || !D.scan) return null;
  if(!CTX || !RACE){ try{ CTX=build(D.scan); RACE=race(CTX); }catch(e){ return null; } }
  // Vikas, Nov 5 2026, version 26.13. Teams are also handed back by draft slot, so the Teams tab finds a team even after a manager renames it
  const out={}, bySlot={}; RACE.rows.forEach(r=>{ const x={tid:r.tid,pos:r.pos,week:r.week,top4:r.top4,wins:r.wins,rec:r.rec,per:r.per,me:r.tid===ME}; out[r.name]=x; const sl=D.league&&D.league.teams&&D.league.teams[r.tid]&&D.league.teams[r.tid].slot; if(sl) bySlot[sl]=x; });
  return {at:CTX.scan.at,n:RACE.rows.length,teams:out,bySlot,lock:planOf().lock}; }
/* Vikas, Nov 22 2026, version 26.44. The NBA depth board on the Teams tab. For all 30 teams, the starting five by position from the depth charts, the injured list with a rough
   time frame, and the newest news items. Green is the normal starter. Yellow is a backup who starts because the starter listed above him is out. It reads data/depth.json,
   data/news.json, the scan and the box scores, all of which the nightly scan already refreshes, so it follows every scan with no extra step. News notes are the hand written tags, never source text */
function depthBoard(){ if(!D.loaded || !DP || !DP.t || !CTX) return ''; const U=CTX.U, NP=(D.news&&D.news.p)||{}, GP=(D.games&&D.games.p)||{}, today=(CTX.now&&CTX.now.date)||'', POS=['PG','SG','SF','PF','C'];
  const nameOf=id=>{ const p=U[id]; return p?p.name:((NP[id]&&NP[id].n)||''); }, newsOf=id=>{ const p=U[id]; return (p&&p.news)||NP[id]||null; };
  const retOf=id=>{ const p=U[id], n=newsOf(id); return (p&&p.ret)||(n&&n.st==='Out'&&n.ret)||null; };
  const outNow=id=>{ const p=U[id], n=newsOf(id); if(p) return isOut(p) || !!(p.ret && today && p.ret>today); return !!(n && n.st==='Out' && (!n.ret || !today || n.ret>today)); };
  const dtd=id=>{ const p=U[id]; return !!(p && p.status && !isOut(p) && !outNow(id)); };
  const spanOf=id=>{ const n=newsOf(id), r=retOf(id); if(n && /out for the (season|year)/i.test(n.note||'')) return 'out for the season'; if(!r || !today) return 'no return date';
    const d=Math.round((Date.parse(r+'T12:00:00Z')-Date.parse(today+'T12:00:00Z'))/864e5); return d<=0?'due back now':d<=7?'about a week':d<=14?'1 to 2 weeks':d<=24?'about 3 weeks':d<=45?'about a month':'long term'; };
  const C={g:'background:#e6f4ea;color:#1a7f37',y:'background:#fff4d6;color:#8a5a00',r:'background:#fdecea;color:#b42318',m:'background:#eef0f3;color:#57606a'};
  const tag=(k,t)=>'<span style="'+C[k]+';border-radius:6px;padding:1px 6px;font-size:11.5px;font-weight:600;white-space:nowrap">'+esc(t)+'</span>';
  const row=(a,b,c)=>'<div style="display:flex;gap:8px;align-items:baseline;justify-content:space-between;font-size:13.5px"><span style="min-width:0"><span style="display:inline-block;width:30px;color:var(--muted);font-size:11.5px;font-weight:600">'+a+'</span>'+b+'</span>'+c+'</div>';
  let nG=0, nY=0, nR=0; const cards=Object.keys(DP.t).sort().map(T=>{ const L=DP.t[T]; if(!Array.isArray(L) || L.length<5) return '';
    const ids=[]; L.forEach(a=>(a||[]).forEach(id=>{ if(id && ids.indexOf(id)<0) ids.push(id); }));
    // the team's newest game in the box scores, to see who really started it
    let last=''; ids.forEach(id=>{ (GP[id]||[]).forEach(x=>{ if(x && x[1]>0 && x[0]>last) last=x[0]; }); }); const started=id=>(GP[id]||[]).some(x=>x && x[0]===last && x[1]>0 && x[13]===1);
    // ESPN moves an injured starter down its list, so the first name can be a stand in. A player counts as a normal starter when he started 60 percent or more of his games on file
    // (or has no games on file and real value). A first name who started under 75 percent of his own games while such a starter at his spot is out is marked as filling in for him
    const sr=id=>{ const g=(GP[id]||[]).filter(x=>x && x[1]>0); return g.length>=3?g.filter(x=>x[13]===1).length/g.length:null; }, reg=id=>{ const r=sr(id); return r!=null?r>=0.6:((U[id]&&U[id].rv)||0)>=30; };
    const lastN=id=>{ const a=nameOf(id).split(' ').filter(w=>!/^(Jr\.?|Sr\.?|II|III|IV)$/.test(w)); return a[a.length-1]||''; };
    const used=[], cov=[]; let h='';
    POS.forEach((ps,i)=>{ const list=(L[i]||[]).filter(Boolean), first=list[0]; let pick=null, forWho=null;
      if(first && used.indexOf(first)<0 && !outNow(first)) pick=first;
      else { const rest=list.filter(id=>id!==first && used.indexOf(id)<0 && !outNow(id)); pick=rest.find(started)||rest[0]||null; if(first && outNow(first) && cov.indexOf(first)<0) forWho=first; }
      if(!pick){ h+=row(ps,'<span style="color:var(--muted)">not known</span>',''); return; } used.push(pick);
      if(pick===first){ const r=sr(pick), q=(r==null || r<0.75)?list.find(id=>id!==pick && cov.indexOf(id)<0 && outNow(id) && reg(id) && ((U[id]&&U[id].rv)||0)>((U[pick]&&U[pick].rv)||0)):null; if(q) forWho=q; }
      if(forWho) cov.push(forWho);
      if(!forWho && (pick===first || reg(pick))){ nG++; h+=row(ps,esc(nameOf(pick)),dtd(pick)?tag('m','day to day'):tag('g','starter')); }
      else { nY++; h+=row(ps,esc(nameOf(pick)),tag('y',forWho?'in for '+lastN(forWho):'fill in')); } });
    const inj=ids.filter(outNow).concat(Object.values(U).filter(p=>p.team===T && ids.indexOf(String(p.id))<0 && outNow(String(p.id))).map(p=>String(p.id))).sort((a,b)=>((U[b]&&U[b].rv)||0)-((U[a]&&U[a].rv)||0)).slice(0,7);
    nR+=inj.length;
    h+='<div style="border-top:1px solid var(--line);margin-top:4px;padding-top:6px;display:flex;flex-direction:column;gap:4px">'+(inj.length?inj.map(id=>{ const n=newsOf(id), r=retOf(id); return row('OUT',esc(nameOf(id))+(n&&n.part?' <span style="color:var(--muted);font-size:12px">'+esc(String(n.part).toLowerCase())+'</span>':''),tag('r',spanOf(id)+(r && today && r>today?', '+nice(r):''))); }).join(''):'<span class="small">Nobody out</span>')+'</div>';
    return '<div class="tcard"><div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:15px">'+esc(T)+'</b>'+(last?'<span class="small">last game '+esc(nice(last))+'</span>':'')+'</div>'+h+'</div>'; }).join('');
  // the newest news tags, biggest names first inside each day, Shams ahead of the rest
  const items=Object.keys(NP).map(id=>({id,n:NP[id]})).filter(x=>x.n && x.n.note && x.n.tagAt).map(x=>{ const age=today?Math.round((Date.parse(today+'T12:00:00Z')-Date.parse(x.n.tagAt+'T12:00:00Z'))/864e5):0; return Object.assign(x,{age,sc:-12*Math.max(0,age)+((U[x.id]&&U[x.id].rv)||0)/6+(/shams/i.test(x.n.tagSrc||'')?30:0)}); }).filter(x=>x.age<=10).sort((a,b)=>b.sc-a.sc);
  const item=x=>'<div style="padding:6px 0;border-top:1px solid var(--line);font-size:13.5px"><b>'+esc(x.n.n||nameOf(x.id))+'</b>'+(U[x.id]&&U[x.id].team?' <span style="color:var(--muted);font-size:12px">'+esc(U[x.id].team)+'</span>':'')+' '+tag(x.n.dir==='good'?'g':x.n.dir==='bad'?'r':'m',x.n.dir==='good'?'good':x.n.dir==='bad'?'bad':'news')+'<div>'+esc(x.n.note)+'</div><div class="small">'+esc((x.n.tagSrc||'News')+', '+nice(x.n.tagAt))+'</div></div>';
  const soon=today?Object.values(U).filter(p=>p.ret && p.ret>today && p.ret<=addDays(today,7) && (p.rv||0)>=20).sort((a,b)=>a.ret<b.ret?-1:a.ret>b.ret?1:(b.rv||0)-(a.rv||0)).slice(0,12):[];
  const day=(D.depth&&D.depth.day)||'';
  return '<div class="panel" style="margin-top:14px"><h2>NBA depth charts <span>the starting five and the injured list for all 30 teams'+(day?', depth charts read '+esc(nice(day)):'')+'</span></h2>'
    +'<p class="small">'+tag('g','starter')+' is the normal starter and healthy. '+tag('y','in for')+' is a backup who starts because the starter above him is out, so his minutes are borrowed. '+tag('r','out')+' shows a rough time frame from the return date on file. '+nG+' normal starters, '+nY+' fill in starters and '+nR+' players out tonight. It updates with every nightly scan.</p></div>'
    +'<div class="tgrid" style="margin-top:12px">'+cards+'</div>'
    +'<div class="panel" style="margin-top:14px"><h2>Top news <span>the newest items from Shams, ESPN, RotoWire and the depth charts, in our own words</span></h2>'
    +(items.length?items.slice(0,6).map(item).join('')+(items.length>6?'<details style="margin-top:6px"><summary class="small" style="cursor:pointer">Earlier news, '+Math.min(14,items.length-6)+' more</summary>'+items.slice(6,20).map(item).join('')+'</details>':''):'<p class="small">No news tags on file from the last ten days.</p>')
    +(soon.length?'<div style="padding-top:8px;border-top:1px solid var(--line);margin-top:6px;font-size:13.5px"><b>Due back this week</b><div>'+soon.map(p=>esc(p.name+' '+nice(p.ret))).join(', ')+'</div></div>':'')+'</div>'; }
/* a short plain summary for the daily scan report */
function summary(){
  if(!CTX || !PK || !TR) return ERR?'error, '+ERR:'not ready';
  const c=CTX, me=RACE.rows.find(r=>r.tid===ME), o=[], pl=planOf(), pt=planTable(c,pl), nm=a=>a.map(p=>p.name).join(' and '), cl=a=>a.map(x=>CATS[x]).join(' ');
  o.push('scan '+c.scan.at+', week '+c.wk.n+' vs '+((c.teams[c.opp]||{}).name||'none'));
  { const td=c.now.date, bo=Object.keys(NOOFFER).filter(k=>blockOn(NOOFFER[k],td)), bd=Object.keys(NODEAL).filter(k=>blockOn(NODEAL[k],td)); if(bo.length || bd.length) o.push('blocks from the plan file'+(bo.length?', not offered '+bo.map(k=>{ const p=c.ros[ME].find(q=>B.nkey(q.name)===k); return p?p.name:k; }).join(' and '):'')+(bd.length?', no deals with '+bd.map(t=>((c.teams[t]||{}).name||('team '+t))).join(' and '):'')); }
  if(D.live) o.push('your roster was set by hand at '+D.live.at+(D.live.added.length?', added '+D.live.added.map(i=>(c.U[i]||{}).name||i).join(' and '):'')+(D.live.dropped.length?', dropped '+D.live.dropped.map(i=>(c.U[i]||{}).name||i).join(' and '):''));
  if(WK){ const ln=leadNow(c); o.push('week win chance '+pc(WK.win)+' percent'+(WK0?', Monday call '+pc(WK0.win)+' percent':'')+', on track for '+WK.fav+' of 9 cats by Sunday'+(ln?', leading '+ln.lead+' of 9 right now':'')+', cat chances '+WK.probs.map((p,i)=>CATS[i]+' '+pc(p)).join(', ')+', '+(CAL.n?'checked against '+CAL.n+' past cat results, factor '+CAL.s.toFixed(2)+((CAL.weak||[]).length?', weak cats '+CAL.weak.map(x=>x.c).join(' '):''):'no past weeks checked yet')+(WK.swing && WK.swing.who.length?', one injury call moves it between '+pc(WK.swing.lo)+' and '+pc(WK.swing.hi)+' percent, most on '+WK.swing.who.map(x=>x.name).join(' and '):'')+(WK.swing && WK.swing.due.length?', counted as back and playing from a return date '+WK.swing.due.map(x=>x.name+' '+x.day+(x.mine?' mine':' theirs')).join(' and '):'')); } else o.push('no matchup found for this week');
  try{ const lw=lineupWords(lineupHelp(c)); if(lw) o.push(lw.replace(/\.$/,'')); }catch(e){}
  if(WK && WK.park){ const k=WK.park; o.push('untagged on IL'+(k.theirs.length?', theirs '+k.theirs.join(' and ')+', week '+pc(k.winTheirs)+' percent if moved back':'')+(k.mine.length?', yours '+k.mine.join(' and ')+', week '+pc(k.winMine)+' percent if moved back with no drop':'')+(k.winBoth!=null?', '+pc(k.winBoth)+' with both':'')+', shown apart and not in the week number'); }
  o.push('average week '+pc(c.base[ME].week)+' percent, rank '+me.pos+' of 10 by strength, top four chance '+pc(me.top4)+' percent, cat record '+(me.rec.w||0)+' wins '+(me.rec.l||0)+' losses'+(me.rec.t?' '+me.rec.t+' ties':'')+', about '+r0(me.wins)+' cat wins by week 18');
  o.push('plan'+(pl.start?'':' (changed)')+', locks '+cl(pl.lock)+', build pool '+cl(pl.build)+', punt '+(cl(pl.punt)||'none')+', plan cats on target '+pt.hit+' of '+pt.of+', plan week '+pc(pt.week)+' percent'+(pt.risk.length?', locks at risk '+cl(pt.risk.map(r=>r.c)):'')+(TR.lead?', leading route '+cl(TR.lead):''));
  o.push('adds left for week '+c.wk.n+' '+c.addsNow+(PK.week && PK.week.n!==c.wk.n?', pickups below are scored for week '+PK.week.n+' which has '+PK.adds+' adds left':', pickups below are scored for week '+c.wk.n)+', waiver spot '+((c.teams[ME]||{}).waiver||'unknown')+(PK.ilMove&&!PK.free?', IL move open for '+PK.ilMove.name:'')+(PK.free?', open roster spots '+PK.free:''));
  if(PK.outNoDate && PK.outNoDate.length) o.push('available but out with no return date, not scored, '+PK.outNoDate.slice(0,8).join(' and ')+(PK.outNoDate.length>8?' and '+(PK.outNoDate.length-8)+' more':'')+', see the waiver tool for all of them');
  if(PK.ilBack && PK.ilBack.length) o.push('back from IL, '+PK.ilBack.map(r=>r.p.name+' is no longer tagged out'+(r.drop?', drop '+r.drop.name:', no drop found')).join(', ')+(PK.ilBackWin?', week chance '+pc(pWin5(calP(PK.base.probs)))+' to '+pc(pWin5(calP(PK.ilBackWin.probs)))+' percent':'')+', Yahoo may refuse adds until they are moved');
  { const U=Object.values(c.U), dm=U.filter(p=>p.dep), fl=U.filter(p=>p.fill); o.push(DP?'depth chart '+DP.day+', '+dm.length+' lines moved by it'+(fl.length?', filling in '+fl.map(p=>p.name+' for '+p.fill.who.name).join(', '):', nobody filling in'):'no depth chart in use'); }
  // 26.52. The watch list and the trend of each of his players, for the nightly report
  { const C=CTXW||CTX, av=(C && C.scan && C.scan.avail)||{}; if(C){ const wl=Object.values(C.U).filter(p=>av[p.id] && p.trend && p.trend.rec && (p.trend.lab==='efficient, small role' || p.trend.lab==='rising') && !isOut(p)).sort((a,b)=>(b.trend.rec.v||0)-(a.trend.rec.v||0)).slice(0,6);
    if(wl.length) o.push('watch list '+wl.map(p=>p.name+' '+p.trend.lab+(p.trend.lab==='efficient, small role' && (p.trend.mp.l3||0)>=20?' minutes climbing':'')).join(', '));
    const mt=(C.ros[ME]||[]).filter(p=>trendLab(p) && trendLab(p)!=='steady').map(p=>p.name+' '+trendLab(p)); if(mt.length) o.push('my trends '+mt.join(', ')); } }
  PK.list.slice(0,4).forEach((r,i)=>o.push('pickup '+(i+1)+', need '+r.need+', '+r.p.name+(r.drop?', drop '+r.drop.name:', no drop')+', '+r.tag+', '+r.labels.join(' and ').toLowerCase()+(Math.round(100*r.cut)>=1?', tag cut '+Math.round(100*r.cut)+' percent':'')+(r.built.length?', builds '+cl(r.built):'')+', '+(r.wd?'waivers until '+nice(r.wd):r.waiver?'on waivers':'free agent')));
  if(CH) o.push('trade chips, '+(CH.list.length?CH.list.map(r=>r.p.name+' '+r.score+' '+(r.call==='grab'?'grab tonight':'watch')+(r.call==='grab'&&r.drop?' drop '+r.drop.name:'')+(r.call==='grab'?' bail under '+r.bail+' minutes':'')).join(', '):'none worth chasing'));
  if(WV){ o.push('waivers, '+(WV.onW.length?WV.onW.map(r=>r.p.name+' '+(r.call==='pick'?'pick up now':r.call==='watch'?'watch'+(r.watch==='mins'?' for '+r.need+' minutes':' for his return'):'skip')+' season '+(r.gR>=0?'+':'')+r1(r.gR)+(r.wd?' clears '+nice(r.wd):'')+(r.by?' dropped by '+((c.teams[r.by.team]||{}).name||r.by.team):'')).join(', '):'nobody on waivers')+(WV.longer.length?', best long term free agent '+WV.longer[0].p.name+' '+(WV.longer[0].call==='pick'?'pick up now':WV.longer[0].call==='watch'?'watch':'skip')+' season +'+r1(WV.longer[0].gR)+(WV.longer[0].drop?' drop '+WV.longer[0].drop.name:''):', no long term free agent lifts the season')); }
  { const T=rosterTiers(c), f=T.rows.filter(r=>r.flag==='down'||r.flag==='up'); o.push('tiers, trade only '+T.rows.filter(r=>r.tier==='trade').length+', floating '+T.rows.filter(r=>r.tier==='float').length+', droppable '+T.rows.filter(r=>r.tier==='drop'||r.tier==='none').length+(f.length?', review flags '+f.map(r=>r.p.name+' '+(r.flag==='up'?'earning a move up':'move down')).join(', '):', no review flags')+(staleTiers(c).length?', stale tier names '+staleTiers(c).join(' and '):'')+(Object.keys(CY).length?', contract years on for '+Object.keys(CY).length+' players, bump lost by '+(c.ros[ME].filter(p=>p.cy && p.cy.state==='off').map(p=>p.name).join(' and ')||'none of mine'):', contract years off')); }
  if(TR.note) o.push(TR.note);
  else { if(!TR.list.length) o.push('hold, no trade both helps the plan and looks fair on the box score, '+TR.count+' offers checked');
    TR.list.slice(0,3).forEach((t,i)=>{ const wn=t.get.map(p=>getWarn(p)||(p.status?p.name+' is tagged '+statusWord(p.status):'')).filter(Boolean); o.push('on plan trade '+(i+1)+(t.urgent?' urgent':'')+', '+(t.sell==='over'?'overpay, room may veto':t.sell+' sell')+', room '+pc(t.room.look)+', with '+((CTXW.teams[t.o]||{}).name||'')+', give '+nm(t.give)+', get '+nm(t.get)+(t.myCut?', you drop '+t.myCut.name:'')+(t.fit&&t.fit.on?', fits his notes '+t.fit.fit:'')+(t.built.length?', builds '+cl(t.built):'')+(t.spent.length?', spends '+cl(t.spent):'')+', plan gain '+r1(t.myGain)+', their change '+r1(t.oGain)+', on the box score they get '+pc(t.face.look)+' percent of what they give'+(wn.length?', warning '+listWords(wn):'')); });
    if(!TR.pivots.length) o.push('no pivot beats the plan');
    TR.pivots.slice(0,2).forEach((t,i)=>o.push('pivot '+(i+1)+', '+(t.broke.length?'gives up '+cl(t.broke):'leans on a low cat')+', with '+((CTXW.teams[t.o]||{}).name||'')+', give '+nm(t.give)+', get '+nm(t.get)+', gain '+r1(t.myGain)+' against '+r1(TR.bestPlan||0)+' on plan')); }
  const out=c.ros[ME].filter(p=>p.status).map(p=>p.name+' '+statusWord(p.status)); if(out.length) o.push('my injury tags, '+out.join(', '));
  const nw=c.ros[ME].filter(p=>p.news && (p.news.st || p.news.note)).map(p=>p.name+(p.news.st==='Out'?' out'+(p.ret?' until '+p.ret:''):p.news.st?' day to day':'')+(p.news.note?' ('+(p.news.dir||'neutral')+') '+p.news.note:'')); if(nw.length) o.push('my news, '+nw.join(' ; ')); else if(D.news) o.push('no news items on my roster, news file made '+(typeof D.news.made==='string'?D.news.made:'at an unknown time')); else o.push('no news file loaded');
  { const all=Object.keys(JLI), mine=c.ros[ME].filter(p=>p.jl).map(p=>p.name+' '+(p.jl.was||p.jl.base||'none')+' to '+p.jl.rank+(p.jl.at?' on '+p.jl.at:''));
    { const G=D.games, mv=Object.values(CTX.U).filter(p=>p.gl && p.gl.dir), mine=CTX.ros[ME].filter(p=>p.gl && p.gl.dir).map(p=>p.name+' '+p.gl.dir+' '+r0(p.gl.from)+' to '+r0(p.gl.to)+' minutes'), deep=CTX.avail.filter(p=>p.glLine).length;
      o.push(G?'box scores on file through '+(Object.keys(G.p).map(k=>(G.p[k][0]||[])[0]||'').sort().pop()||'no day')+', lines moved for '+mv.length+' players'+(mine.length?', on my roster '+mine.join(' ; '):', none on my roster')+', '+deep+' free agents read from box scores only'+(RACE&&RACE.liveN?', standings count '+RACE.liveN+' live matchups':''):'no box scores file'); }
    if(all.length) o.push('josh updates on file for '+all.length+' players, newest '+(all.map(k=>JLI[k].at).filter(Boolean).sort().pop()||'undated')+(mine.length?', on my roster '+mine.join(' ; '):', none on my roster')); else o.push('no josh updates on file'); }
  return o.join(' ~ ');
}
/* the nine cat picture for the draft board panel. It loads the data if needed, builds the numbers without scoring trades, and hands back one row for each cat */
function cats(cb){
  const go=()=>{ try{ if(!CTX) CTX=build(D.scan); const pl=planOf(), pt=planTable(CTX,pl); cb({at:D.scan.at,hit:pt.hit,of:pt.of,week:pt.week,weekN:pt.weekN,rows:pt.rows.map(r=>({c:r.c,name:CATS[r.c],role:ROLEWORD[r.role],p:r.p,rank:r.rank,fav:r.fav,st:r.st}))}); }catch(e){ cb(null); } };
  if(D.loaded) go(); else if(D.miss && D.miss.length) cb(null); else { LITE=true; load().then(()=>{ if(D.loaded) go(); else cb(null); },()=>cb(null)); }
}
/* checkOffer scores any offer with every rule the trade search uses, and says which rule would stop it.
   Use it in chat before quoting any trade number. NCWMoves.checkOffer('4',[giveIds],[getIds]) */
// Vikas, Nov 10 2026, version 26.17. The team id is read as text, so 2 and '2' mean the same team (a number used to read every player as not on that team).
// An unknown team, your own team, a list that is not a list or a player named twice gets a plain answer instead of an error or a wrong number
/* Vikas, Nov 19 2026, version 26.31. The floor. A trade has to hold up if the players you get cool off. Each player coming in who was worse last season is
   scored again halfway between his line here and his line last season, and the gain is counted again. A floor of 0 or more means you at least break even
   if they go back to average. A player with no last season, a rookie, keeps his line. The players you send keep theirs too, so the floor never leans your way */
/* Vikas, Nov 21 2026, version 26.32. A fill in role. A player you would get who is hot this season while a starter at his own spot is out with a return date,
   or who is the next man up behind an injured starter, is buying high. Once that starter is due back he is counted halfway between his line here and his
   line last season, and the floor counts him at his full line last season. A player who was just as good last season is not cut. A rookie with no last
   season is cut only when he is the next man up, by 15 percent and 25 percent at the floor */
let FILL_LOW=false;
// 26.34. Also a fill in when his minutes or depth spot went up while a starter at his spot is out, even when last season was as good (the Jalen Smith case)
function fillRole(ctx,p){ const a=fillRole0(ctx,p); if(a || !p || !p.proj) return a; const r=riseOf(ctx,p); if(!r) return null;
  // 26.35. A pinned or fake riser is counted lower from today, his rise came while a teammate sat
  if((r.dir==='watch' || r.dir==='fake') && r.healthy && ctx.now && ctx.now.date){ const pr=p.prior, worse=!!(pr && valOf(pr)<valOf(p.proj)), who=r.healthy.sat.map(n=>Object.values(ctx.U).find(q=>q.name===n)).filter(Boolean);
    return {pin:true,from:ctx.now.date,who,cut:worse?mixLine(p.proj,pr,0.5):scaleLine(p.proj,0.85),low:worse?pr:scaleLine(p.proj,0.75)}; }
  if(r.dir!=='fill' || !r.from || !r.behind.length) return null;
  const pr=p.prior, worse=!!(pr && valOf(pr)<valOf(p.proj)); return {from:r.from,who:r.behind,cut:worse?mixLine(p.proj,pr,0.5):scaleLine(p.proj,0.85),low:worse?pr:scaleLine(p.proj,0.75)}; }
function fillRole0(ctx,p){ if(!p || !p.proj) return null; const today=ctx.now&&ctx.now.date; let from=null; const who=[];
  if(p.fill && p.fill.until){ from=p.fill.until; who.push(p.fill.who); }
  const hot=!!(p.fvC && p.fvL && p.fvC>=1.1*p.fvL);
  if(hot) teammatesBack(ctx,p,true).forEach(s=>{ if(!s.ret || s.retLapsed || (today && s.ret<today)) return; if(!from || s.ret<from) from=s.ret; if(who.indexOf(s)<0) who.push(s); });
  if(!from) return null;
  const pr=p.prior, worse=!!(pr && valOf(pr)<valOf(p.proj));
  if(pr && !worse) return null;
  if(!pr && !p.fill) return null;
  return {from,who,cut:worse?mixLine(p.proj,pr,0.5):scaleLine(p.proj,0.85),low:worse?pr:scaleLine(p.proj,0.75)}; }
/* Vikas, Nov 26 2026, version 26.49. A season built while a starter sat. He caught it on Isaiah Hartenstein, whose whole season came with Chet Holmgren out,
   so the fill in test (minutes up against his own season) never fired, and nothing lowered him for the day Holmgren is due back. builtRole reads every player
   against each real rotation teammate at his exact position (room value 30 or more).
   Out, the teammate is out now with a return date ahead and missed 60 percent or more of this player's games on file. He is counted lower from that date.
   Back, the teammate is healthy again, played in the last five days, missed 60 percent or more of this player's games over the last 14 days, and this player's
   minutes over those 14 days ran 10 percent or more above his season. He is counted lower from today.
   How much lower comes from evidence. First his own games this season with that teammate playing, three or more of them. Failing that his real last season.
   When that line is worth less than his line now he is counted halfway between the two, and at that line itself for the floor. When it is only lighter on
   minutes he is scaled part of the way to those minutes. When it is as good and as long he is not cut at all. A player with neither, a rookie, is counted
   10 percent lower, 20 at the floor. This is a number, not a stop. The deal is scored with the lower line and shows a chip. The players he sends keep their
   lines, so the gain never leans his way, and the card says when he would be selling ahead of a teammate's return */
const BUILT_RV=30, BUILT_SHARE=0.6, BUILT_MIN_G=5;
/* Vikas, Dec 18 2026, version 26.54. Two fixes to the built and split checks.
   One, the day a teammate is due back. The checks only fired while his return date was still ahead, so on the very day he was due, still tagged out, the cut
   switched off (Sharpe behind Moritz Wagner, Diabate for Sharpe read 0.9 on Dec 17 and 1.7 on Dec 18). A teammate still tagged out whose date is today, or passed
   in the last week, now counts as due from the day the week forecast uses.
   Two, games on the same team only. The box scores now carry the NBA team of every game. A game counts as with a teammate only when both played it for this
   player's team, so a teammate who was just traded in no longer brings his old team's game days with him (Hachimura, Jones and Dunn next to Jamal Murray) */
const dueOf=(q,today)=>(q.ret && q.ret>today && !q.retLapsed)?q.ret:((isOut(q) && q.backDay)?q.backDay:null);
/* Vikas, Dec 17 2026, version 26.53. The teammate split. He caught it on Day'Ron Sharpe, whose last month came mostly while Moritz Wagner was out.
   Wagner is a backup, not a starter, so neither the fill in check nor the built check above looked at him (they only read teammates with a room
   value of 30 or more and a 60 percent share of missed games). This second pass reads every rotation teammate at his position, 14 or more minutes a game
   over the games on file, who is out now with a return date ahead or came back in the last five days. When this player has three or more games each
   with and without that teammate, missed games make up 30 percent or more of his games, and his line with the teammate is worth at least 1 point less
   than his line without him, he is counted lower from the return date exactly like the built check, halfway back to his games with that teammate
   and at that line in the floor. Evidence only, no games together means no cut */
const SPLIT_MIN=14, SPLIT_SHARE=0.3, SPLIT_GAP=1.0, SPLIT_G=3;
let BRW=null, BRC={};
function builtRole(ctx,p){ if(!ctx || !p || !p.proj || !p.team) return null; if(BRW!==ctx){ BRW=ctx; BRC={}; } if(BRC[p.id]!==undefined) return BRC[p.id];
  const today=ctx.now && ctx.now.date, GP=D.games && D.games.p; let out=null;
  if(today && GP && GLDAY){ const rows=id=>(GP[id]||[]).filter(x=>Array.isArray(x) && typeof x[0]==='string' && x[0]<GLDAY && x[1]>0), rowsT=(id,tm)=>rows(id).filter(x=>!x[14] || x[14]===tm), mine=rowsT(p.id,p.team);
    if(mine.length>=BUILT_MIN_G){
      if(!BRC.__team){ BRC.__team={}; Object.values(ctx.U).forEach(q=>{ if(q.team && (q.rv||0)>=BUILT_RV) (BRC.__team[q.team]||(BRC.__team[q.team]=[])).push(q); }); }
      const s=ctx.scan && ctx.scan.stats && ctx.scan.stats[p.id], sea=(s && s[0]==='s' && s[2]>0)?s[2]:null, w14=winOf(p.id,14), rec=mine.filter(x=>x[0]>=addDays(GLDAY,-14));
      const avgOf=a=>{ const o={mp:a.reduce((u,x)=>u+x[1],0)/a.length}; TK.forEach((k,i)=>{ o[k]=a.reduce((u,x)=>u+(+x[2+i]||0),0)/a.length; }); return o; };
      // a teammate who came over in a trade is read only over this player's games since that teammate's first game here. Before that he was not a teammate,
      // so those games say nothing about playing with or without him. One with no game here yet gives no evidence and is left out
      const sinceQ=q=>{ const qr=rowsT(q.id,p.team), moved=rows(q.id).some(x=>x[14] && x[14]!==p.team); if(moved && !qr.length) return null; const q0=moved?qr.map(x=>x[0]).sort()[0]:null; return {qd:new Set(qr.map(x=>x[0])),mine:q0?mine.filter(x=>x[0]>=q0):mine}; };
      const hits=[]; (BRC.__team[p.team]||[]).forEach(q=>{ if(q===p || !(q.pos||[]).some(x=>(p.pos||[]).indexOf(x)>=0)) return; const sq=sinceQ(q); if(!sq) return; const mineQ=sq.mine, qd=sq.qd, withQ=mineQ.filter(x=>qd.has(x[0])), due=dueOf(q,today); if(!mineQ.length) return;
        if(due){ if(mineQ.filter(x=>!qd.has(x[0])).length/mineQ.length>=BUILT_SHARE) hits.push({q,from:due,kind:'out',withQ}); }
        else if(!q.status && !hurt(q) && rec.length>=4 && sea && w14 && w14.avg.mp>=1.10*sea){ const last=[...qd].sort().pop(); const rq=rec.filter(x=>mineQ.indexOf(x)>=0); if(last && last>=addDays(GLDAY,-5) && rq.length>=4 && rq.filter(x=>!qd.has(x[0])).length/rq.length>=BUILT_SHARE) hits.push({q,from:today,kind:'back',withQ}); } });
      if(!BRC.__mates){ BRC.__mates={}; Object.values(ctx.U).forEach(q=>{ if(!q.team) return; const r=rows(q.id); if(r.length>=SPLIT_G && r.reduce((u,x)=>u+x[1],0)/r.length>=SPLIT_MIN) (BRC.__mates[q.team]||(BRC.__mates[q.team]=[])).push(q); }); }
      (BRC.__mates[p.team]||[]).forEach(q=>{ if(q===p || hits.some(h=>h.q===q) || !(q.pos||[]).some(x=>(p.pos||[]).indexOf(x)>=0)) return; const sq=sinceQ(q); if(!sq) return; const mineQ=sq.mine, qd=sq.qd, withQ=mineQ.filter(x=>qd.has(x[0])), noQ=mineQ.filter(x=>!qd.has(x[0])), due=dueOf(q,today);
        if(withQ.length<SPLIT_G || noQ.length<SPLIT_G || noQ.length/mineQ.length<SPLIT_SHARE || valOf(avgOf(withQ))>valOf(avgOf(noQ))-SPLIT_GAP) return;
        if(due) hits.push({q,from:due,kind:'out',withQ,split:true});
        else if(!q.status && !hurt(q)){ const last=[...qd].sort().pop(); if(last && last>=addDays(GLDAY,-5)) hits.push({q,from:today,kind:'back',withQ,split:true}); } });
      if(hits.length){ hits.sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:(b.q.rv||0)-(a.q.rv||0)); const h=hits[0], pr0=priorOf(p.name), real=!!(p.prior && pr0 && pr0[0]>=20);
        const ref=h.withQ.length>=3?avgOf(h.withQ):(real?p.prior:null), src=h.withQ.length>=3?'games':(real?'last':'none'); let cut=null, low=null;
        if(!ref){ cut=scaleLine(p.proj,0.9); low=scaleLine(p.proj,0.8); }
        else if(valOf(ref)<valOf(p.proj)){ cut=mixLine(p.proj,ref,0.5); low=ref; }
        else if(ref.mp>0 && ref.mp<0.95*p.proj.mp){ const r=ref.mp/p.proj.mp; cut=scaleLine(p.proj,(1+r)/2); low=scaleLine(p.proj,r); }
        if(cut) out={built:true,split:!!h.split,kind:h.kind,from:h.from,who:hits.filter(x=>x.from===h.from).map(x=>x.q),cut,low,src,n:h.withQ.length}; } } }
  BRC[p.id]=out; return out; }
const builtRow=x=>({name:x.p.name,behind:listWords(x.r.who.map(q=>q.name)),from:x.r.from,kind:x.r.kind,src:x.r.src});
function builtWords(f){ if(!f) return ''; let s='';
  (f.built||[]).forEach(z=>{ s+=' '+z.name+' built his '+(z.kind==='back'?'last two weeks':'season')+' while '+z.behind+' sat, so '+(z.kind==='back'?'from today':'from '+nice(z.from)+', when '+z.behind+' is due back,')+' he is counted '+(z.src==='games'?'halfway back to his games with '+z.behind+' playing':z.src==='last'?'halfway back to last season':'10 percent lower, there are no games with them together to go on')+'. The gain and the floor above already include that.'; });
  (f.sold||[]).forEach(z=>{ s+=' '+z.name+' built his '+(z.kind==='back'?'last two weeks':'season')+' while '+z.behind+' sat'+(z.kind==='back'?', and '+z.behind+' is back now':', due back '+nice(z.from))+', so you would be selling before his role can shrink. That is not added to your gain.'; });
  return s; }
const fillOf=(ctx,get)=>get.map(p=>({p,r:fillRole(ctx,p)})).filter(x=>x.r);
const floorLine=p=>(p && p.proj && p.prior && valOf(p.prior)<valOf(p.proj))?mixLine(p.proj,p.prior,0.5):null;
let FLW=null, FLC={};
function floorOf(o,give,get){ if(FLW!==CTXW){ FLW=CTXW; FLC={}; } const pl=planOf(), k=String(o)+'|'+give.map(p=>p.id).sort().join('.')+'>'+get.map(p=>p.id).sort().join('.')+'|'+(pl.roles||[]).join(',');
  if(!(k in FLC)){ const r=checkOffer(o,give.map(p=>p.id),get.map(p=>p.id),{floor:true}); FLC[k]=(r.err || r.floorGain==null)?null:{gain:r.floorGain,after:r.floorAfter,who:r.floorWho||[],fill:(r.fillWho||[]).map((n,i)=>({name:n,behind:r.fillBehind[i],from:r.fillFrom[i],pin:!!(r.fillPin&&r.fillPin[i])})),edge:r.edge,risk:r.risk,mins:r.mins,built:r.builtWho||[],sold:r.soldBuilt||[],steady:r.steady,cat:r.catChange,rise:give.concat(get).map(riseWords).filter(Boolean)}; }
  return FLC[k]; }
const floorBad=f=>!!(f && (f.gain<0 || (f.fill && f.fill.length)));
// Vikas, Nov 22 2026, version 26.38. A deal that loses 1 point or more if the players he gets cool off is not shown at all, on any list
const floorGone=f=>!!(f && f.gain<=-1);
// Vikas, Nov 22 2026, version 26.39. Three for one and one for three deals rarely happen, so they are never shown. One for one, two for one, one for two,
// two for two, two for three and three for two stay. The shape is read after the player you would drop is put in the deal
const shapeOK=(give,get)=>!((give.length>=3 && get.length===1) || (give.length===1 && get.length>=3));
// Vikas, Nov 22 2026, version 26.40. A deal that fails any of his checks (more injury risk, a fill in or pinned riser, no weak cat lifted, a weak cat given up,
// a lock under 65, a floor loss) is hidden on every list unless he ticks Show the deals that fail your checks
const hideBad=f=>!ST.showFail && edgeBad(f);
let NHID=0;
const floorChip=f=>!f?'':((f.fill&&f.fill.length)?'<span class="chip bad">Buying high, fill in role</span>':'')+(!f.who.length?'<span class="chip good">Floor '+bsg(f.gain)+', nobody to cool off</span>':f.gain>=0?'<span class="chip good">Floor '+bsg(f.gain)+', holds if they cool off</span>':'<span class="chip bad">Loses '+Math.abs(f.gain)+' if they cool off</span>');
const floorWords=f=>(!f?'':(f.fill||[]).map(x=>x.pin?x.name+' rose while '+x.behind+' sat. Until his games with the team healthy hold that rise, the floor counts him at his full line last season, the gain does not, so read the floor first. ':x.name+' is hot while '+x.behind+(/ and /.test(x.behind)?' are':' is')+' out. From about '+nice(x.from)+' his role shrinks. The floor counts him at his full line last season from then, the gain does not, so read the floor first. ').join(''))+(!f||!f.who.length?'':'If '+listWords(f.who)+' play'+(f.who.length===1?'s':'')+' halfway between this season and last season, your plan moves '+(f.gain>=0?'up ':'down ')+Math.abs(f.gain)+' points and your average week ends at '+f.after+' percent. '+(f.gain>=0?'That passes your floor rule, you at least break even.':'That fails your floor rule, you lose if they cool off.'));
/* Vikas, Nov 22 2026, version 26.33. The edge check. Other managers judge a deal by stats and rarely by injury risk, so every trade now reads
   1. a steady line for each player, his season line from Yahoo at 35 percent, his last 30 days at 30, last 14 at 20 and last 7 at 15, the short windows taken from
      the box scores and pulled toward his season line when he has few games in them, so one hot week does not carry it
   2. his injury risk, the share of games he plays, this season blended with the last two seasons (proneOf), less 10 points while he is out
   3. the steady value, the steady line on his plan weights, cut for injury risk
   A deal passes the edge check when no player he gets with real value is a high risk and the players he gets play 80 percent of games or more together (26.41,
   what he sends does not matter), and the deal lifts a weak build cat (one under the plan target) by 5 points or over the target, while every lock stays at 65 or better, no build cat
   on target falls under it, and no weak cat falls 8 points or more. A deal that keeps every lock where it is reads Lifts. One that uses some lock cushion to do it reads Uses cushion. A cat that rises to 75
   or more from under 75 is a new lock. A deal that fails the check sits at the bottom of the lists with a red tag, like a floor loser */
const W_SEASON=0.35, W_WIN=[[30,0.30,4],[14,0.20,3],[7,0.15,3]], LOCK_KEEP=FLOOR, LOCK_NEW=SOLID, RISK_SLACK=0.02, RISK_HIGH=0.75, RISK_GET=0.80;
let SDW=null, SDC={};
// 26.42. The season line blended with the 30, 14 and 7 day box score windows. Null when the box scores hold no games for him in the last 30 days
function winBlend(id,sea){ const parts=[[sea,W_SEASON]], n={}; let any=false;
  W_WIN.forEach(([d,w,k])=>{ const x=winOf(id,d); n[d]=x?x.n:0; if(!x) return; any=true; const f=x.n/(x.n+k), l={}; ['mp'].concat(TK).forEach(q=>{ l[q]=(sea[q]||0)+((x.avg[q]||0)-(sea[q]||0))*f; }); parts.push([l,w]); });
  if(!any) return null; const W=parts.reduce((a,x)=>a+x[1],0), line={}; ['mp'].concat(TK).forEach(q=>{ line[q]=parts.reduce((a,x)=>a+(x[0][q]||0)*x[1],0)/W; }); return {line,n}; }
/* Vikas, Dec 15 2026, version 26.52. Minutes times output a minute. He asked that every player be read on two things apart, is his playing time going up or down,
   and is what he does with each minute going up or down, against this season and last season, so a player in a bad stretch with his minutes intact is not
   marked down as if he were fading, and a hot streak on the same minutes is not taken as a new level.
   trendLine builds the line from two parts.
   Minutes. For a player whose season line is worth 0 or more, the season at 35 percent and the last 30, 14 and 7 days at 30, 20 and 15, then pulled toward last
   season the way it was before. For a player below 0, a bench or fringe player, minutes follow his recent games far more, 10, 20, 35 and 35, with no pull to last
   season, because for those players a role change is most of the story.
   Output a minute. Each counting stat a minute, the season at 35 percent and the 30, 14 and 7 day windows at 30, 20 and 15, each window pulled toward the season
   by how few minutes it holds (300 minutes count half). When his minutes have not moved (inside 8 percent over two weeks) and his output a minute is well
   below his season, a bad stretch, the short windows count 30 percent of their weight. Well above it on the same minutes, a hot streak, they count half.
   Then last season's rate a minute is mixed in the way the old line was, his games this season against 7 games of last season, and twice that for a player
   below 0, whose short season says little.
   A replay of every day from Nov 16 to Dec 7, each player projected from only the games before that day and checked against his next 7 days, gave a smaller
   error than the old blend for every group, all players, players worth 0 or more and players worth 3 or more (16.07 against 16.47, 21.47 against 21.59 and
   30.04 against 30.38 in squared value a game) */
const TR_KM=300, TR_FLAT=0.08, TR_GAP=0.5, TR_BAD=0.3, TR_HOT=0.5, TR_KP_LOW=2;
const TR_MW_HI=[0.35,[30,0.30,4],[14,0.20,3],[7,0.15,2]], TR_MW_LO=[0.10,[30,0.20,4],[14,0.35,3],[7,0.35,2]], TR_RW=[0.35,[30,0.30],[14,0.20],[7,0.15]];
const v30=l=>(l && l.mp>3)?valOf(scaleLine(l,30/l.mp)):null;
function trendLine(id,sea,pp,gp,K,mpSoft){ if(!sea || !(sea.mp>5) || !pp || !(pp.mp>0)) return null;
  const W={30:winOf(id,30),14:winOf(id,14),7:winOf(id,7)}; if(!W[30]) return null;
  const good=valOf(sea)>=0, kp=good?1:TR_KP_LOW, MW=good?TR_MW_HI:TR_MW_LO;
  // minutes
  const mp=[[sea.mp,MW[0]]]; MW.slice(1).forEach(([d,wt,k])=>{ const x=W[d]; if(!x) return; const f=x.n/(x.n+k); mp.push([sea.mp+(x.avg.mp-sea.mp)*f,wt]); });
  let M=mp.reduce((a,x)=>a+x[0]*x[1],0)/mp.reduce((a,x)=>a+x[1],0);
  if(good && !mpSoft){ const wm=gp/(gp+3); M=pp.mp*(1-wm)+M*wm; }
  // output a minute, and the bad stretch or hot streak read
  const rS={}; TK.forEach(k=>{ rS[k]=(sea[k]||0)/sea.mp; });
  let mult=1, lab='steady'; const wr=(W[14] && W[14].n>=3)?W[14]:(W[30].n>=3?W[30]:null);
  if(wr){ const mr=wr.avg.mp/sea.mp, rr=v30(wr.avg)-v30(sea); if(Math.abs(mr-1)<TR_FLAT){ if(rr<-TR_GAP){ mult=TR_BAD; lab='bad'; } else if(rr>TR_GAP){ mult=TR_HOT; lab='hot'; } } else lab=mr>1?'more':'less'; }
  const parts=[[rS,TR_RW[0]]]; TR_RW.slice(1).forEach(([d,wt])=>{ const x=W[d]; if(!x || !(x.tot.mp>0)) return; const f=x.tot.mp/(x.tot.mp+TR_KM), l={}; TK.forEach(k=>{ l[k]=rS[k]+((x.tot[k]||0)/x.tot.mp-rS[k])*f; }); parts.push([l,wt*mult]); });
  const PW=parts.reduce((a,x)=>a+x[1],0), R={}; TK.forEach(k=>{ R[k]=parts.reduce((a,x)=>a+x[0][k]*x[1],0)/PW; });
  const w=gp/(gp+K*kp), line={mp:M}, cur={mp:M}; TK.forEach(k=>{ line[k]=((pp[k]||0)/pp.mp*(1-w)+R[k]*w)*M; cur[k]=R[k]*M; });
  // shooting percentages lean on the longer history the longest, the same rule as the old blend
  const wp=gp/(gp+1.5*K*kp); [['fgm','fga'],['ftm','fta']].forEach(([m,a])=>{ if(!(line[a]>0) || !(pp[a]>0) || !(cur[a]>0)) return; const want=line[a]*((pp[m]/pp[a])*(1-wp)+(cur[m]/cur[a])*wp), d=want-line[m]; line[m]=want; line.pts+=(m==='fgm'?2:1)*d; });
  if(line.pts<0) line.pts=0;
  return {line,w,lab}; }
/* the trend read shown to Vikas, on every card and in his players table. Minutes and output for 30 minutes (the nine cat value of 30 minutes of his play)
   for last season, this season and his last 10, 5 and 3 games from the box scores. One label.
   Recent is his last 5 games and his last 3 games counted half each.
   Losing minutes, recent minutes 12 percent or more under his season minutes and his last 3 no better than 8 percent under.
   Rising, recent minutes 8 percent or more over his season minutes, his last 3 at least 4 percent over, and his output not down. More minutes, output down, the same with output down.
   Bad stretch, minutes inside those lines and his recent output for 30 minutes 1.5 or more under his season and 0.75 or more under last season.
   Hot, the same the other way. On a role under 22 minutes that is called efficient, small role, a player to watch until his minutes climb.
   Steady, anything else. A fill in is read apart, by riseOf, and shown next to the label */
const TRD_MIN_DN=0.88, TRD_MIN_DN3=0.92, TRD_MIN_UP=1.08, TRD_MIN_UP3=1.04, TRD_GAP=1.5, TRD_SMALL=22;
function trendOf(p,sea){ if(!p) return null; const G=D.games && D.games.p && D.games.p[p.id];
  const g0=(Array.isArray(G) && GLDAY)?G.filter(x=>Array.isArray(x) && typeof x[0]==='string' && x[0]<GLDAY && x[1]>0).sort((a,b)=>a[0]<b[0]?1:-1):[];
  /* Vikas, Dec 21 2026, version 26.56. A game he left hurt is not form. Thybulle played 6 minutes on Dec 18, hurt a knee and sat the next game, and that one game turned
     26 minutes a night into losing minutes and put him on the sell high list. A game is left out of the trend when it ran under 60 percent of his usual minutes
     (his other recent games, up to 8) and he then missed his team's next game, or it is his newest game and he carries an injury tag now */
  const hurtOut=[]; const g=g0.filter((x,i)=>{ if(i>=10) return true; const oth=g0.filter((y,j)=>j!==i).slice(0,8); if(oth.length<3) return true;
    const m=oth.reduce((t,y)=>t+y[1],0)/oth.length; if(!(x[1]<0.6*m)) return true;
    const tm=x[14]||p.team, S=D.gset && D.gset[tm]; let nx=''; if(S) S.forEach(d=>{ if(d>x[0] && d<GLDAY && (!nx || d<nx)) nx=d; });
    const left=nx?!g0.some(y=>y[0]===nx):(i===0 && (isOut(p) || !!p.status || !!(p.news && p.news.st)));
    if(left){ hurtOut.push(x[0]); return false; } return true; });
  // three or more such games in his last ten is a role, a fringe player who plays a few minutes and then sits, not an injury, so nothing is left out for him
  if(hurtOut.length>2){ g.length=0; g0.forEach(x=>g.push(x)); hurtOut.length=0; }
  const lineOf=a=>{ if(!a.length) return null; const o={mp:0}; TK.forEach(k=>{ o[k]=0; }); a.forEach(x=>{ o.mp+=x[1]; TK.forEach((k,i)=>{ o[k]+=(+x[2+i]||0); }); }); const r={}; Object.keys(o).forEach(k=>{ r[k]=o[k]/a.length; }); return r; };
  const pr=priorOf(p.name), ly=(pr && pr[0]>=20)?lineOfPrior(pr):null, l10=lineOf(g.slice(0,10)), l5=lineOf(g.slice(0,5)), l3=lineOf(g.slice(0,3));
  const ts=l=>(l && (l.fga+0.44*l.fta)>0)?Math.round(100*l.pts/(2*(l.fga+0.44*l.fta))):null, r1=x=>x==null?null:Math.round(x*10)/10;
  const o={n:g.length,mp:{ly:ly&&r1(ly.mp),s:sea&&r1(sea.mp),l10:l10&&r1(l10.mp),l5:l5&&r1(l5.mp),l3:l3&&r1(l3.mp)},v:{ly:r1(v30(ly)),s:r1(v30(sea)),l10:r1(v30(l10)),l5:r1(v30(l5)),l3:r1(v30(l3))},
    ts:{ly:ts(ly),s:ts(sea),l5:ts(l5),l3:ts(l3)},lab:'few games',mpPct:null,vChg:null,hurtOut};
  if(!sea || !(sea.mp>5) || g.length<4 || !l5 || !l3){ if(!sea && ly) o.lab='no season yet'; return o; }
  // recent means his last 5 and his last 3 games counted half each, so his newest games weigh more without one game deciding it
  const rm=(l5.mp+l3.mp)/2, rv=(v30(l5)+v30(l3))/2, mr=rm/sea.mp, mr3=l3.mp/sea.mp, dv=rv-v30(sea), dl=ly?rv-v30(ly):dv;
  o.mpPct=Math.round(100*(mr-1)); o.vChg=r1(dv); o.rec={mp:r1(rm),v:r1(rv)};
  if(mr<=TRD_MIN_DN && mr3<=TRD_MIN_DN3) o.lab='losing minutes';
  else if(mr>=TRD_MIN_UP && mr3>=TRD_MIN_UP3) o.lab=dv>=-TRD_GAP/3?'rising':'more minutes, output down';
  else if(dv<=-TRD_GAP && dl<=-TRD_GAP/2) o.lab='bad stretch';
  else if(dv>=TRD_GAP && dl>=TRD_GAP/2) o.lab=sea.mp<TRD_SMALL?'efficient, small role':'hot';
  else o.lab='steady';
  return o; }
function winOf(id,days,skipD){ const G=D.games && D.games.p && D.games.p[id]; if(!Array.isArray(G) || !GLDAY) return null; const from=addDays(GLDAY,-days);
  const all=G.filter(x=>Array.isArray(x) && typeof x[0]==='string' && x[0]<GLDAY && x[1]>0).sort((a,b)=>a[0]<b[0]?1:-1);
  // 26.43. His newest game is left out when he has not played for 4 days or more since and it ran under 60 percent of his usual minutes. That is a game he left hurt, not form
  let skip=null; if(all.length>=4 && all[0][0]<addDays(GLDAY,-3)){ const o=all.slice(1,9), m=o.reduce((t,x)=>t+x[1],0)/o.length; if(all[0][1]<0.6*m) skip=all[0]; }
  const g=all.filter(x=>x[0]>=from && x!==skip && !(skipD && skipD.indexOf(x[0])>=0)); if(!g.length) return null;
  const tot={mp:0}; TK.forEach(k=>{ tot[k]=0; }); g.forEach(x=>{ tot.mp+=x[1]; TK.forEach((k,i)=>{ tot[k]+=(+x[2+i]||0); }); });
  const avg={}; Object.keys(tot).forEach(k=>{ avg[k]=tot[k]/g.length; }); return {n:g.length,tot,avg}; }
/* Vikas, Nov 22 2026, version 26.34. Rising or a fill in. For a player outside the top 100 the site reads whether his rise is real.
   Real, he is producing above his season line over the last 14 days (1 point of value or more, and his season is no worse than last season), and his minutes over
   the last 14 days are 10 percent or more above his season minutes or he moved up the depth chart in the last three weeks. A fill in, his minutes or his depth
   spot went up while a starter at his spot is out with a return date. That rise is artificial, it ends when the starter is back, so the trade gain counts him lower
   from that date (fillRole) and the card says so. Cooling, his minutes and his production over the last 14 days are both down on his season */
const RISE_TOP=100, RISE_MIN=1.10, RISE_FLOOR=18;
let RSW=null, RSC={};
function riseOf(ctx,p){ if(!ctx || !p) return null; if(RSW!==ctx){ RSW=ctx; RSC={}; } if(RSC[p.id]!==undefined) return RSC[p.id];
  const s=ctx.scan && ctx.scan.stats && ctx.scan.stats[p.id]; if(!s || s[0]!=='s' || !((s[1]||0)>=3) || !(s[2]>0)){ RSC[p.id]=null; return null; }
  const sea={mp:s[2]}; TK.forEach((k,i)=>{ sea[k]=s[3+i]||0; });
  const today=ctx.now && ctx.now.date, w14=winOf(p.id,14), w7=winOf(p.id,7), ok14=!!(w14 && w14.n>=3);
  const minUp=ok14 && w14.avg.mp>=RISE_MIN*sea.mp && (!w7 || w7.avg.mp>=1.05*sea.mp), minDn=ok14 && w14.avg.mp<=0.9*sea.mp && (!w7 || w7.avg.mp<=0.95*sea.mp);
  const depthUp=p.ds!=null && p.dsWas!=null && p.ds<p.dsWas && !!p.dsSince && !!today && p.dsSince>=addDays(today,-21);
  const vS=valOf(sea), v14=ok14?valOf(w14.avg):null, vP=p.prior?valOf(p.prior):null;
  // 26.43. He has to play 18 minutes or more over two weeks to count as a riser. A riser whose last week sits below his season line is not called real (wkOK below), a pin still holds
  const wkOK=!w7 || w7.n<2 || valOf(w7.avg)>=vS, prodUp=v14!=null && v14>=vS+1 && (vP==null || vS>=vP-0.5) && w14.avg.mp>=RISE_FLOOR, prodDn=v14!=null && v14<=vS-1;
  // every teammate at his spot who is out with a return date and is a real rotation player, not only the one the depth chart still lists first
  if(!RSC.__team){ RSC.__team={}; Object.values(ctx.U).forEach(q=>{ if(q.team && q.ret && today && q.ret>=today && !q.retLapsed && (q.rv||0)>=20) (RSC.__team[q.team]||(RSC.__team[q.team]=[])).push(q); }); }
  // same spot here means they share an exact position, a point guard is not filling in for a power forward
  const behind=(minUp||depthUp)?(RSC.__team[p.team]||[]).filter(q=>q!==p && (q.rv||0)>=25 && (q.pos||[]).some(x=>(p.pos||[]).indexOf(x)>=0)):[];
  let dir=null; const why=[];
  if(minUp) why.push('his minutes are up from '+r0(sea.mp)+' to '+r0(w14.avg.mp)+' over two weeks'); if(depthUp) why.push('he moved up the depth chart on '+nice(p.dsSince)); if(prodUp) why.push('he is producing above his season line');
  // Vikas, Nov 22 2026, version 26.35. A rise that came while a teammate at his spot sat is not proven. His games over the last three weeks are split into games
  // where every regular at his exact position played and games where one sat. He is a real riser only when the healthy games alone show the rise, 3 of them at least,
  // minutes 5 percent or more over his season and 1 point of value or more over his season line. With fewer than 3 healthy games since the last absence he is pinned
  // (watch). With 3 or more and no rise left in them he was a fake riser, it faded once the team was healthy
  let hz=null;
  if(!behind.length && !p.fill && prodUp && (minUp||depthUp)){ const GP=D.games && D.games.p, from=addDays(GLDAY,-21), played=(q,d)=>((GP&&GP[q.id])||[]).some(x=>x[0]===d && x[1]>0);
    if(!RSC.__mates){ RSC.__mates={}; Object.values(ctx.U).forEach(q=>{ const st=ctx.scan.stats&&ctx.scan.stats[q.id]; if(q.team && (q.rv||0)>=25 && st && (st[1]||0)>=5) (RSC.__mates[q.team]||(RSC.__mates[q.team]=[])).push(q); }); }
    const mates=(RSC.__mates[p.team]||[]).filter(q=>q!==p && (q.pos||[]).some(x=>(p.pos||[]).indexOf(x)>=0));
    const rows=((GP&&GP[p.id])||[]).filter(x=>Array.isArray(x) && x[0]>=from && x[0]<GLDAY && x[1]>0).sort((x,y)=>x[0]<y[0]?-1:1), H=[], I=[], sat=new Set();
    rows.forEach(x=>{ const miss=mates.filter(q=>!played(q,x[0])); if(miss.length){ I.push(x); miss.forEach(q=>sat.add(q)); } else H.push(x); });
    if(I.length>=2){ const avgOf=a=>{ const o={mp:a.reduce((t,x)=>t+x[1],0)/a.length}; TK.forEach((k,i)=>{ o[k]=a.reduce((t,x)=>t+(+x[2+i]||0),0)/a.length; }); return o; };
      // 26.36. He does not need 3 games to clear the pin. Two healthy games since the teammate came back that hold the rise clear it, and so do healthy games that
      // keep climbing (each newer game better than the first, the average at least half a point over his season line). Three or more that neither hold nor climb is a fake
      const last=I[I.length-1][0], after=H.filter(x=>x[0]>last), h=H.length>=3?avgOf(H):null, a2=after.length?avgOf(after):null, va=a2?valOf(a2):null;
      const gv=after.map(x=>valOf(avgOf([x]))), climb=after.length>=2 && gv.slice(1).every(x=>x>gv[0]) && va>=vS+0.5 && a2.mp>=sea.mp;
      const holdAll=!!(h && h.mp>=1.05*sea.mp && valOf(h)>=vS+1), holdAfter=!!(after.length>=2 && a2.mp>=1.05*sea.mp && va>=vS+1), real=holdAll||holdAfter||climb;
      hz={sat:[...sat].map(q=>q.name),healthy:H.length,after:after.length,mpH:h?r0(h.mp):null,mpAfter:a2?r0(a2.mp):null,climb};
      if(real) why.push(holdAfter||climb?'he is '+(climb?'climbing':'holding it')+' in '+after.length+' games since '+listWords(hz.sat)+' came back':'he kept it up in '+H.length+' games with '+listWords(hz.sat)+' playing');
      else if(after.length<3) why.push('most of it came while '+listWords(hz.sat)+' sat, and he has '+after.length+' game'+(after.length===1?'':'s')+' since with the team healthy');
      else why.push('it faded in '+after.length+' games since '+listWords(hz.sat)+' came back');
      hz.kind=real?'up':after.length<3?'watch':'fake'; } }
  if(p.fill || behind.length) dir=(minUp||depthUp||prodUp)?'fill':null;
  else if(prodUp && (minUp||depthUp)){ dir=hz?hz.kind:'up'; if(dir==='up' && !wkOK){ dir=null; why.push('his last week is back under his season line'); } }
  else if(minDn && prodDn) dir='down';
  const top=p.seenRank!=null && p.seenRank<=RISE_TOP;
  const o={dir:(top && dir!=='fill')?null:dir,top,why,behind,healthy:hz,from:behind.length?behind.map(q=>q.ret).sort()[0]:null};
  RSC[p.id]=o; return o; }
// version 26.48. A rising tag gives way when the minutes read says his minutes are falling now, the card carries the minutes chip in its place
const riseFalls=(p,r)=>{ if(!r || r.dir!=='up') return false; const m=minOf(CTXW||CTX,p); return !!(m && m.dir==='down'); };
const riseChip=(p,mine)=>{ const r=riseOf(CTXW||CTX,p); if(!r || !r.dir || riseFalls(p,r)) return ''; const n=esc(shortName(p));
  if(r.dir==='up') return mine?'<span class="chip warn">'+n+' rising, you may sell low</span>':'<span class="chip gem">'+n+' rising, real role</span>';
  if(r.dir==='fill') return '<span class="chip bad">'+n+' fill in'+(r.from?', starter back '+esc(nice(r.from)):'')+'</span>';
  if(r.dir==='watch') return '<span class="chip '+(mine?'muted':'warn')+'">'+n+' rose while '+esc(listWords(r.healthy.sat.map(x=>x.split(' ').slice(-1)[0])))+' sat, pin him</span>';
  if(r.dir==='fake') return '<span class="chip '+(mine?'muted':'bad')+'">'+n+' faded with the team healthy</span>';
  return mine?'<span class="chip muted">'+n+' cooling</span>':'<span class="chip warn">'+n+' cooling</span>'; };
const riseWords=p=>{ const r=riseOf(CTXW||CTX,p); if(!r || !r.dir || riseFalls(p,r)) return ''; const w=listWords(r.why);
  if(r.dir==='watch') return p.name+' is not a proven riser yet, '+w+'. Pin him and check again once he has 3 games with the team healthy.';
  if(r.dir==='fake') return p.name+' was a fake riser, '+w+'.';
  return r.dir==='up'?p.name+' is rising for real, '+w+'.':r.dir==='fill'?p.name+' is filling in'+(r.behind.length?' while '+listWords(r.behind.map(q=>q.name))+' is out':'')+(w?', '+w:'')+', so the rise is artificial.':p.name+' is cooling, his minutes and production are down on his season.'; };
/* Vikas, Nov 22 2026, version 26.36. Risers to get and risers to watch. Every player on the other nine rosters and on waivers is read with riseOf.
   A real riser on another roster gets the best fair one for one from your roster, scored by checkOffer, and one on waivers says free agent or the day he clears.
   Pinned risers stay listed with the teammate who sat and his healthy games since, so the nightly scan can record them until the pin clears or turns fake */
let RLW=null, RLC=null;
function risers(cw){ cw=cw||CTXW; if(!cw) return null; if(RLW===cw && RLC) return RLC; RLW=cw;
  const all=Object.values(cw.U).filter(p=>p.own!==ME && (p.own || cw.avail.indexOf(p)>=0)), out={real:[],watch:[],fake:[],fill:[]};
  all.forEach(p=>{ const r=riseOf(cw,p); if(!r || !r.dir || !out[r.dir==='up'?'real':r.dir]) return; out[r.dir==='up'?'real':r.dir].push({p,r}); });
  const mine=(cw.ros[ME]||[]).filter(p=>p.proj && !isIL(p));
  out.real.forEach(x=>{ const p=x.p; if(!p.own){ const wd=waiverDate(p.fa); x.how=wd?'waiver claim, clears '+nice(wd):p.fa&&/^W/.test(p.fa)?'waiver claim':'free agent'; return; }
    let best=null; mine.forEach(m=>{ const c=checkOffer(p.own,[m.id],[p.id]); if(c.err || !c.roomFair || c.planGain<0.3 || (c.edge && !c.edge.ok) || (c.stops||[]).some(z=>IDEA_HARD.test(z))) return; if(!best || c.planGain>best.c.planGain) best={m,c}; });
    x.how=(cw.teams[p.own]||{}).name||'another team'; x.best=best; });
  out.real.sort((a,b)=>(b.best?b.best.c.planGain:(!b.p.own?1:0))-(a.best?a.best.c.planGain:(!a.p.own?1:0)));
  RLC=out; return out; }
function risersPanel(cw){ const R=risers(cw); if(!R) return ''; const own=p=>p.own?((cw.teams[p.own]||{}).name||''):'waivers'; let h='<h2 style="margin-top:6px">Risers <span>real ones to get, pinned ones to watch</span></h2>';
  h+='<p class="small">A riser is a player outside the top 100 producing above his season with more minutes or a better depth spot. A rise that came while a teammate at his spot sat stays pinned until his healthy games since hold it or keep climbing. Pinned and fake risers count lower in every trade.</p>';
  if(!R.real.length) h+='<p class="empty">No proven riser right now.</p>';
  R.real.slice(0,8).forEach(x=>{ const p=x.p; h+='<div class="switch"><b>Get '+esc(p.name)+'</b> <span class="sub">'+esc(p.team)+', '+esc(x.how)+'</span><span class="meta"><span class="chip gem">Rising, real role</span>'+(x.best?'<span class="chip good">Offer '+esc(x.best.m.name)+', gain '+bsg(x.best.c.planGain)+', room '+x.best.c.room+'</span>':p.own?'<span class="chip muted">No fair one for one from your roster</span>':'<span class="chip good">Check Pickups for the drop</span>')+'</span><p class="small">'+esc(riseWords(p))+'</p></div>'; });
  if(R.watch.length) h+='<p class="small"><b>Pinned, watch them.</b> '+esc(R.watch.map(x=>x.p.name+' ('+own(x.p)+', rose while '+listWords(x.r.healthy.sat)+' sat, '+x.r.healthy.after+' healthy game'+(x.r.healthy.after===1?'':'s')+' since)').join('; '))+'.</p>';
  if(R.fake.length) h+='<p class="small"><b>Faded with the team healthy.</b> '+esc(R.fake.map(x=>x.p.name+' ('+own(x.p)+')').join('; '))+'.</p>';
  return h; }
// a plain list for the nightly scan to record the pins
const riserList=()=>{ const R=risers(CTXW); if(!R) return null; const row=x=>({name:x.p.name,team:x.p.team,owner:x.p.own||'FA',sat:x.r.healthy?x.r.healthy.sat:[],healthyAfter:x.r.healthy?x.r.healthy.after:null,how:x.how||null,offer:x.best?{give:x.best.m.name,gain:x.best.c.planGain,room:x.best.c.room}:null});
  return {real:R.real.map(row),pinned:R.watch.map(row),fake:R.fake.map(row),fill:R.fill.map(x=>({name:x.p.name,owner:x.p.own||'FA',behind:x.r.behind.map(q=>q.name),back:x.r.from}))}; };
function steadyOf(p){ const ctx=CTXW||CTX; if(!ctx || !p) return null; if(SDW!==ctx){ SDW=ctx; SDC={}; } if(SDC[p.id]!==undefined) return SDC[p.id];
  const s=ctx.scan && ctx.scan.stats && ctx.scan.stats[p.id]; let sea=null;
  if(s && s[0]==='s' && (s[1]||0)>=1){ const a={mp:s[2]||0}; TK.forEach((k,i)=>{ a[k]=s[3+i]||0; }); sea={n:s[1],avg:a}; }
  const base=sea?sea.avg:(p.proj||null), parts=[], win={}, rs=riseOf(ctx,p), rd=rs&&rs.dir;
  // 26.34. A real riser leans on his recent games, a fill in leans on his season line
  const lean=rd==='fill'||rd==='watch'||rd==='fake', wS=rd==='up'?0.20:lean?0.55:W_SEASON, kM=rd==='up'?0.5:lean?2:1;
  if(sea) parts.push([sea.avg,wS]);
  W_WIN.forEach(([d,w,k])=>{ const x=winOf(p.id,d); win[d]=x; if(!x) return; let l=x.avg; if(base){ const f=x.n/(x.n+k*kM); l={}; ['mp'].concat(TK).forEach(q=>{ l[q]=(base[q]||0)+((x.avg[q]||0)-(base[q]||0))*f; }); } parts.push([l,w]); });
  if(!parts.length){ if(!p.proj){ SDC[p.id]=null; return null; } parts.push([p.proj,1]); }
  const W=parts.reduce((a,x)=>a+x[1],0), line={}; ['mp'].concat(TK).forEach(q=>{ line[q]=parts.reduce((a,x)=>a+(x[0][q]||0)*x[1],0)/W; });
  const pr=p.prone; let avl=(pr && isFinite(pr.share))?pr.share:(isFinite(p.av)?p.av:0.85); // 26.43. The 10 points for being out now count only for a real absence, on IL, a return date a week or more away, or no game in the last 5 days. One sick night no longer counts
  if(hurt(p)){ const g=glOf(p.id), td=ctx.now&&ctx.now.date; if(isIL(p) || !g || !g.newest || (p.ret && td && p.ret>=addDays(td,7)) || (GLDAY && g.newest<addDays(GLDAY,-5))) avl-=0.10; } avl=clamp(avl,0,1);
  const pl=planOf(), z=zLine(line), v=z.reduce((a,x,c)=>a+x*((pl.w&&pl.w[c]!=null)?pl.w[c]:1),0), st=v>=0?v*avl:v*(2-avl);
  const o={rise:rd||null,line,v:r1(v),avl:Math.round(100*avl)/100,steady:r1(st),risk:avl>=0.88?'low':avl>=RISK_HIGH?'medium':'high',season:sea?sea.n:0,n30:win[30]?win[30].n:0,n14:win[14]?win[14].n:0,n7:win[7]?win[7].n:0,
    tot30:win[30]?win[30].tot:null,tot14:win[14]?win[14].tot:null,tot7:win[7]?win[7].tot:null};
  SDC[p.id]=o; return o; }
// availability of one side, each player weighted by his value so a throw in barely counts
const sideAvl=list=>{ let w=0, s=0; list.forEach(p=>{ const x=steadyOf(p); if(!x) return; const ww=Math.max(0.5,x.v); w+=ww; s+=ww*x.avl; }); return w?s/w:null; };
/* Vikas, Nov 26 2026, version 26.48. Minutes and role. He asked that every trade also be read on minutes going up or down, who is starting and the depth chart,
   next to the season, monthly and weekly stats. minOf reads one player, his season minutes a game from Yahoo, his minutes over the last 14 and 7 days from the
   box scores, his last two games, and his spot on the depth chart. Falling means two weeks 8 percent or more under his season with the last week no better, or
   the last week 12 percent or more under, or two short games in a row (the newest under 78 percent of his season and the one before under 90), or a two week
   spike of 12 percent or more that is already fading. Rising means two weeks 8 percent or more over his season with the last week holding. A player who is hurt
   or tagged is not read, his minutes say nothing about his role. A deal that brings in a player with real value whose minutes are falling fails the edge check,
   the same way more injury risk coming in does. Everything else here is a note on the card, a bench player with extra minutes, a move down the depth chart,
   rising minutes you would give away, and falling minutes you would sell */
const MIN_UP=1.08, MIN_DN=0.92, MIN_WEEK_DN=0.88, MIN_SPIKE=1.12;
let MNW=null, MNC={};
function minOf(ctx,p){ if(!ctx || !p) return null; if(MNW!==ctx){ MNW=ctx; MNC={}; } if(MNC[p.id]!==undefined) return MNC[p.id];
  const s=ctx.scan && ctx.scan.stats && ctx.scan.stats[p.id], sea=(s && s[0]==='s' && (s[1]||0)>=3 && s[2]>0)?s[2]:null;
  // 26.59. A game he left hurt is left out here too, the same as in the trend label, so a card can no longer say falling minutes while the trends table says steady
  const ho=(p.trend&&p.trend.hurtOut)||[], w14=winOf(p.id,14,ho), w7=winOf(p.id,7,ho), G=D.games && D.games.p && D.games.p[p.id];
  const last=(Array.isArray(G) && GLDAY)?G.filter(x=>Array.isArray(x) && typeof x[0]==='string' && x[0]<GLDAY && x[1]>0 && ho.indexOf(x[0])<0).sort((a,b)=>a[0]<b[0]?1:-1).slice(0,2).map(x=>x[1]):[];
  const today=ctx.now && ctx.now.date, moved=p.ds!=null && p.dsWas!=null && p.ds!==p.dsWas && !!p.dsSince && !!today && p.dsSince>=addDays(today,-21);
  const m14=(w14 && w14.n>=3)?w14.avg.mp:null, m7=(w7 && w7.n>=2)?w7.avg.mp:null, well=!hurt(p) && !p.status;
  let dir='flat', why='';
  if(sea && m14!=null && well){
    if(m14<=MIN_DN*sea && (m7==null || m7<=sea)){ dir='down'; why='down from '+r0(sea)+' a game to '+r0(m14)+' over two weeks'; }
    else if(m7!=null && m7<=MIN_WEEK_DN*sea){ dir='down'; why='down from '+r0(sea)+' a game to '+r0(m7)+' over the last week'; }
    else if(last.length===2 && last[0]<=0.78*sea && last[1]<=0.90*sea){ dir='down'; why='two short games in a row, '+r0(last[1])+' then '+r0(last[0])+' against '+r0(sea)+' a game'; }
    else if(m14>=MIN_UP*sea && (m7==null || m7>=sea)){ dir='up'; why='up from '+r0(sea)+' a game to '+r0(m14)+' over two weeks';
      if(m14>=MIN_SPIKE*sea && last.length && last[0]<=0.82*m14){ dir='down'; why='a two week spike to '+r0(m14)+' that is fading, '+r0(last[0])+' in his last game'; } } }
  const o={name:p.name,dir,why,sea:sea==null?null:r0(sea),m14:m14==null?null:r0(m14),m7:m7==null?null:r0(m7),start:p.ds===0,bench:p.ds!=null && p.ds>0,depthDn:!!(moved && p.ds>p.dsWas),depthUp:!!(moved && p.ds<p.dsWas),since:moved?p.dsSince:null};
  MNC[p.id]=o; return o; }
function minWords(mn){ if(!mn) return ''; const one=z=>z.name+' '+(z.sea==null?'no season minutes yet':z.sea+(z.m14!=null?' then '+z.m14:''))+' ('+(z.start?'starting':z.bench?'off the bench':'no depth spot')+(z.dir==='down'?', falling, '+z.why:z.dir==='up'?', rising':'')+(z.depthDn?', moved down the depth chart on '+nice(z.since):z.depthUp?', moved up the depth chart on '+nice(z.since):'')+')';
  return ' Minutes a game, season then the last two weeks. You get '+mn.get.map(one).join(', ')+'. You give '+mn.give.map(one).join(', ')+'.'; }
function edgeOf(ctx,pl,give,get,v){ const per0=ctx.view0.per, d=v.per.map((x,c)=>Math.round(100*(x-per0[c]))), locks=pl.lock||[], build=pl.build||[];
  const weak=build.filter(c=>per0[c]<TARGET), lockOK=locks.every(c=>v.per[c]>=LOCK_KEEP || (per0[c]<LOCK_KEEP && d[c]>=0)), lockUp=locks.every(c=>d[c]>=-1);
  const lost=build.filter(c=>per0[c]>=TARGET && v.per[c]<TARGET), net=weak.reduce((a,c)=>a+d[c],0), lifted=weak.filter(c=>d[c]>=5 || v.per[c]>=TARGET);
  const newLocks=CATS.map((x,c)=>c).filter(c=>pl.roles[c]!=='punt' && per0[c]<LOCK_NEW && v.per[c]>=LOCK_NEW);
  // a weak cat traded away for another is not a lift, so a weak cat that falls 8 points or more fails, and the count of build cats on target may not go down
  const gaveUp=weak.filter(c=>d[c]<=-8), onBefore=build.filter(c=>per0[c]>=TARGET).length, onAfter=build.filter(c=>v.per[c]>=TARGET).length;
  // Vikas, Nov 22 2026, version 26.41. Only what he receives counts. Shipping an injury prone player is fine, the other manager can check that himself.
  // A deal fails when a player he gets who has real value is a high risk (plays under 75 percent of games), or the players he gets together sit under 80 percent
  const aV=sideAvl(give), aG=sideAvl(get), high=get.filter(p=>{ const x=steadyOf(p); return x && x.v>0 && x.avl<RISK_HIGH; });
  const more=high.length>0 || (aG!=null && aG<RISK_GET);
  // version 26.48. Minutes falling on a player he gets who has real value fails the check
  const mG=get.map(p=>minOf(ctx,p)).filter(Boolean), mV=give.map(p=>minOf(ctx,p)).filter(Boolean);
  const fall=get.filter(p=>{ const m=minOf(ctx,p), x=steadyOf(p); return m && m.dir==='down' && x && x.v>0; }).map(p=>p.name);
  let type=null, why='';
  if(lost.length) why='drops '+lost.map(c=>CATS[c]).join(' ')+' under the plan target';
  else if(!lockOK) why='a lock falls under '+pc(LOCK_KEEP);
  else if(gaveUp.length) why='gives up '+gaveUp.map(c=>CATS[c]).join(' ');
  // Vikas, Nov 22 2026, version 26.43. The weak cats no longer have to net plus 3 together, he never set that rule. Lifting one weak cat by 5 or over the target is the test.
  // When no build cat is weak there is nothing to lift, so the deal passes this step. A lock has to end at 65 or better, or not fall at all when it is already under 65
  else if((lifted.length || !weak.length) && onAfter>=onBefore) type=lockUp?'lift':'spend';
  else why='no weak cat lifted';
  const sum=a=>a.reduce((t,p)=>{ const x=steadyOf(p); return t+(x?x.steady:0); },0);
  const cat={}; CATS.forEach((c,i)=>{ cat[c]=d[i]; });
  return {cat,mins:{get:mG,give:mV,fall},edge:{ok:!!type && !more && !fall.length,type,why:more?'injury risk coming in':(type && fall.length)?'minutes falling coming in, '+listWords(fall):why,lifted:lifted.map(c=>CATS[c]),newLocks:newLocks.map(c=>CATS[c]),locks:locks.map(c=>({c:CATS[c],from:pc(per0[c]),to:pc(v.per[c])}))},
    risk:{give:aV==null?null:Math.round(100*aV)/100,get:aG==null?null:Math.round(100*aG)/100,more,high:high.map(p=>p.name)},steady:{give:r1(sum(give)),get:r1(sum(get))}}; }
const edgeBad=f=>floorBad(f) || !!(f && f.edge && !f.edge.ok);
// 26.59. NBA games each side plays in the fantasy playoffs, weeks 19 to 21, which decide the season
function poGames(give,get){ const L=D.league, w=L&&Array.isArray(L.weeks)?L.weeks.filter(x=>x.n>(L.lastRegularWeek||18)):[]; if(!w.length || !D.gset) return null; const n=p=>w.map(x=>{ let k=0; (D.gset[p.team]||new Set()).forEach(d=>{ if(d>=x.start && d<=x.end) k++; }); return k; }); const f=a=>a.map(p=>({name:p.name,games:n(p)})); return {give:f(give),get:f(get)}; }
const sgn=x=>x==null?'?':(x<0?'\u2212'+Math.abs(x):String(x));
const riskWord=a=>a==null?'':a>=0.88?'low':a>=RISK_HIGH?'medium':'high';
const ord=c=>['FT%','PTS','REB','AST','3PM','STL'].indexOf(c);
function edgeChip(f){ if(!f || !f.edge) return ''; const e=f.edge, r=f.risk||{}; let h='';
  if(r.more) h+='<span class="chip bad">Injury risk coming in'+(r.high&&r.high.length?', '+esc(listWords(r.high))+' high':'')+'</span>';
  else if(r.get!=null && r.get>=0.88) h+='<span class="chip good">Healthy return</span>';
  else if(r.get!=null) h+='<span class="chip muted">Medium risk return</span>';
  if(e.type==='lift') h+='<span class="chip good">'+(e.lifted.length?'Lifts '+esc(e.lifted.join(' '))+', locks kept':'Locks kept')+'</span>';
  else if(e.type==='spend') h+='<span class="chip warn">'+(e.lifted.length?'Lifts '+esc(e.lifted.join(' '))+', uses ':'Uses ')+esc(e.locks.filter(x=>x.to<x.from-1).map(x=>x.c+' to '+x.to).join(' '))+'</span>';
  else if(!r.more) h+='<span class="chip bad">'+esc(capF(e.why))+'</span>';
  if(e.newLocks.length) h+='<span class="chip gem">Turns solid '+esc(e.newLocks.join(' '))+'</span>';
  // version 26.48. Minutes and role
  const mn=f.mins; if(mn){ const nm=a=>esc(listWords(a.map(z=>z.name)));
    const up=mn.get.filter(z=>z.dir==='up' && !z.bench), bu=mn.get.filter(z=>z.dir==='up' && z.bench), dd=mn.get.filter(z=>z.depthDn && z.dir!=='down'), sell=mn.give.filter(z=>z.dir==='down'), gu=mn.give.filter(z=>z.dir==='up');
    if(mn.fall.length) h+='<span class="chip bad">Minutes falling coming in, '+esc(listWords(mn.fall))+'</span>';
    if(up.length) h+='<span class="chip good">Minutes rising, '+nm(up)+'</span>';
    if(bu.length) h+='<span class="chip warn">Bench role with extra minutes, '+nm(bu)+'</span>';
    if(dd.length) h+='<span class="chip warn">Moved down the depth chart, '+nm(dd)+'</span>';
    if(sell.length) h+='<span class="chip good">You sell falling minutes, '+nm(sell)+'</span>';
    if(gu.length) h+='<span class="chip warn">You give rising minutes, '+nm(gu)+'</span>'; }
  // version 26.49. A season built while a starter sat
  (f.built||[]).forEach(z=>{ h+='<span class="chip warn">'+esc(z.name)+' role may shrink '+(z.kind==='back'?'now':'from '+esc(nice(z.from)))+', '+esc(z.behind)+' back</span>'; });
  (f.sold||[]).forEach(z=>{ h+='<span class="chip good">You sell '+esc(z.name)+' before '+esc(z.behind)+(z.kind==='back'?' takes his minutes back':' returns')+'</span>'; });
  return h; }
function edgeWords(f){ if(!f || !f.edge) return ''; const c=f.cat||{}, r=f.risk||{}, s=f.steady||{};
  const cats=Object.keys(c).filter(k=>ord(k)>=0).sort((a,b)=>ord(a)-ord(b)).map(k=>k.replace('%','')+' '+bsg(c[k])).join(', ');
  return 'Your cats change by '+cats+'. Injury risk, the players you send play about '+(r.give!=null?pc(r.give):'?')+' percent of games ('+riskWord(r.give)+' risk) and the players you get about '+(r.get!=null?pc(r.get):'?')+' percent ('+riskWord(r.get)+' risk). Steady value, '+sgn(s.give)+' out and '+sgn(s.get)+' in, from the season, last 30, 14 and 7 days, cut for injury risk. '+(f.edge.ok?(f.edge.type==='lift'?(f.edge.lifted.length?'It lifts '+listWords(f.edge.lifted)+' and keeps every lock.':'No build cat is under target, and it keeps every lock.'):(f.edge.lifted.length?'It lifts '+listWords(f.edge.lifted):'No build cat is under target')+', and it uses some lock cushion, every lock stays at '+pc(LOCK_KEEP)+' or better.'):'It fails the edge check, '+f.edge.why+'.')+(f.edge.newLocks.length?' Turns solid, '+listWords(f.edge.newLocks)+'.':'')+(f.rise&&f.rise.length?' '+f.rise.join(' '):'')+minWords(f.mins)+builtWords(f); }
/* Vikas, Dec 23 2026, version 26.57. The trade engine's own test, on tonight's rosters. Run NCWMoves.engineCheck() after every deploy and every scan. ok has to be true.
   1. Throwing one of your bench players into a deal never makes the other team read worse. Your own side is held the same in both, since your bench changes too when he leaves
   2. A player thrown in who is outside your counted 15 never changes your gain by more than their side of the deal really moves
   3. Dropping one of your players for nothing never lifts your plan week by more than 0.15
   4. Every listed card matches the checker. 5. A later return date never adds games. 6. The room score never falls when you add a player */
function engineCheck(){ const ctx=CTXW; if(!ctx || !ctx.U) return {ok:false,why:['the page is still loading']}; const why=[], notes=[], pl=planOf(), b0=planWeekOf(ctx,ctx.view0.prs,pl,false); let n=0;
  const mine=ctx.ros[ME].filter(p=>p.proj && !isIL(p)).sort((a,b)=>b.val-a.val), low=mine.slice(-6), sits=ctx.ex[ME]||[];
  Object.keys(ctx.ros).forEach(o=>{ if(o===ME) return; const th=ctx.ros[o].filter(p=>p.proj).sort((a,b)=>b.val-a.val).slice(0,6);
    mine.slice(0,4).forEach(g=>th.forEach(q=>{ const a=checkOffer(o,[g.id],[q.id],{bare:true}); if(a.err) return;
      low.forEach(x=>{ if(x===g) return; const b=checkOffer(o,[g.id,x.id],[q.id],{bare:true,raw:true}); if(b.err) return; const h=b.theirChange<a.theirChange-0.15?checkOffer(o,[g.id],[q.id],{bare:true,tm:b.tm}):null; n++; const nm=g.name+' and '+x.name+' for '+q.name;
        if(h && b.theirChange<h.theirChange-0.15) why.push(nm+' reads '+b.theirChange+' for them, '+h.theirChange+' without '+x.name);
        if(b.planGain>a.planGain+0.15 && Math.abs(b.theirChange-a.theirChange)<0.05) why.push(nm+' gains '+b.planGain+', '+a.planGain+' without '+x.name); }); })); });
  mine.forEach(p=>{ n++; const v=myView(ctx,scaleT(seasonTotals(ctx,ME,[p],[]),1/ctx.tweeks)), d=100*(planWeekOf(ctx,v.prs,pl,false)-b0); const w='dropping '+p.name+' alone reads plus '+r1(d); if(d>0.15) why.push(w); });
  // 26.59. Every listed card has to match the checker, a later return date may never add games, and the room score may not fall when he adds a player
  (TR&&TR.list||[]).forEach(t=>{ if(t.kind!=='plan') return; const z=checkOffer(t.o,t.give.map(p=>p.id),t.get.map(p=>p.id),{bare:true}); n++; if(!z.err && Math.abs(z.planGain-t.planGain)>0.15) why.push('card and checker differ on '+t.get.map(p=>p.name).join(' and ')+', '+r1(t.planGain)+' and '+z.planGain); });
  Object.values(ctx.U).filter(p=>p.proj && p.ret && p.own).slice(0,60).forEach(p=>{ const gm=r=>{ const q=Object.assign({},p,{ret:r}); return (ctx.tdays||[]).reduce((s,d)=>s+(playsOn(p.team,d)?pROS(q,d):0),0); }; n++; if(gm(addDays(p.ret,4))>gm(p.ret)+1e-9) why.push('a later return date adds games for '+p.name); });
  mine.slice(0,5).forEach(g=>low.forEach(x=>{ if(x===g) return; const q=Object.values(ctx.U).find(z=>z.own && z.own!==ME && z.proj && Math.abs(z.rv-g.rv)<3); if(!q) return; n++; const a=roomOf([g],[q]).look, b=roomOf([g,x],[q]).look; if(b<a-0.005) why.push('the room score falls when '+x.name+' is added to '+g.name+' for '+q.name); }));
  return {ok:!why.length,tested:n,failed:why.length,why:why.slice(0,10),notes}; }
function checkOffer(o,giveIds,getIds,opt){ o=String(o); const ctx=CTXW; if(!ctx || !ctx.U) return {err:'the page is still loading, try again in a moment'};
  if(o===ME || !Array.isArray(ctx.ros[o]) || !ctx.ros[o].length) return {err:'unknown team id, give the other manager\'s team id'};
  if(!Array.isArray(giveIds) || !Array.isArray(getIds)) return {err:'give two lists of player ids, yours first'};
  if(new Set(giveIds.concat(getIds).map(String)).size!==giveIds.length+getIds.length) return {err:'a player is named twice'};
  const U=ctx.U, get=getIds.map(i=>U[String(i)]); let give=giveIds.map(i=>U[String(i)]); if(give.some(p=>!p)||get.some(p=>!p)) return {err:'unknown player id'};
  if(!give.length || !get.length) return {err:'give at least one player on each side'};
  const pl=planOf(), env=tradeEnv(ctx,pl); env.spotV=TR?TR.spot:spotValue(ctx,pl,env); const stops=[];
  // Vikas, Nov 11 2026, version 26.20. Three players a side are scored too. The site's own search still tries only one or two a side
  if(give.length>3||get.length>3) stops.push('the checker handles up to three players a side');
  give.forEach(p=>{ const k=B.nkey(p.name); if(p.own!==ME) stops.push(p.name+' is not yours'); if(NEVER.has(k)) stops.push('Kyrie is never offered'); if(HOLD[k] && env.today<HOLD[k]) stops.push(p.name+' is held until '+niceLong(HOLD[k])); if(noOffer(p,env.today)) stops.push(p.name+' is held, he is on your no offer list'+(NOOFFER[k]?' until '+niceLong(NOOFFER[k]):'')); if(isIL(p) && !hurt(p)) stops.push(p.name+' sits on your IL, move him back before you offer him'); if(hurt(p)) stops.push(p.name+' is hurt, your rule keeps him until he is back'); });
  get.forEach(p=>{ if(p.own!==o) stops.push(p.name+' is not on that team'); });
  if(noDealT(o,env.today)) stops.push('no deals with '+((ctx.teams[o]||{}).name||('team '+o))+' right now, your plan file blocks this manager'+(NODEAL[o]?' until '+niceLong(NODEAL[o]):''));
  // Vikas, Nov 6 2026, version 26.16. One for two. Your least useful player the drop rules allow is dropped to make room, and the gain counts that drop.
  // myDrop in the answer names him. To try a different drop, run whatIf with that drop first and read the two answers together
  // 26.59. The deal is scored as it is sent. When he gets more players than he sends, the man who leaves is the one the best 15 leaves out, he goes to waivers, and myDrop names him.
  // Before this the app added him to what the other team gets, and could only pick a player on none of his lists, so it read Fears as part of the price
  const T0=seasonTotals(ctx,ME,give,get); let tossed=null, dropNote=null; if(get.length>give.length){ tossed=roomDrop(ctx,T0,give,get); if(get.length-give.length>1) stops.push('the search only makes room for one extra player');
    if(tossed){ const k=B.nkey(tossed.name); if(get.includes(tossed)) dropNote=tossed.name+' would not make your best 15, so the extra player adds nothing'; else if(tierKey(tossed)==='trade' || KEEP.has(k)) stops.push('you would have to drop '+tossed.name+', and your lists say he is never dropped'); else if(tierKey(tossed)==='float') dropNote=tossed.name+' is floating, so that drop is your call'; } }
  // a deal that fits his notes needs 4 points less on the value scale and may lose by Josh by half again the usual margin
  const fit=fitOf(o,give,get,null), fair=softFair(fairOf(give,get),fit), face=faceOf(give,get);
  // Vikas, Nov 16 2026, version 26.26. The room score is the one fairness test, so the box score check and the value scale no longer stop a deal. Their numbers still come back in the answer
  // Vikas, Nov 5 2026, version 26.13. A deal inside the caps can still cost him market value. He is told plainly when he overpays, on the box score or on the value scale
  const over=overpay(give,get,fair,face);
  // Vikas, Nov 5 2026, version 26.14. The room view. A veto, a star for parts, an overpay or a light deal in the room's eyes each stop the fair tag
  const room=roomOf(give,get); if(!room.ok && !room.giveMore) stops.push(room.words);
  if(ctx.ros[ME].filter(isCA).length-give.filter(isCA).length+get.filter(isCA).length-(tossed&&isCA(tossed)&&!get.includes(tossed)?1:0)<3) stops.push('leaves you under 3 centers');
  if(ctx.ros[o].filter(isCA).length-get.filter(isCA).length+give.filter(isCA).length<2) stops.push('leaves them under 2 centers');
  const js=joshSide(give,get,fit&&fit.on); if(js==='lose') stops.push('you lose by Josh ranks');
  askMiss(give,get).forEach(s=>stops.push('below your asking price, '+s));
  const thG=throwsIn(give,'rv'), thR=throwsIn(get,'rv'); { const f=fillerOf(give.filter(p=>thG.indexOf(p)<0),get.filter(p=>thR.indexOf(p)<0),o); if(f) stops.push(fillerWords(f)); }
  const prone=get.filter(p=>p.prone && p.prone.on); if(prone.length>=2) stops.push('you would take on '+prone.length+' injury prone players, '+listWords(prone.map(p=>p.name)));
  // when you send more players than you get, they drop as many of their least useful players as their roster needs, and each spot you open is filled by a streamer unless your own bench fills it
  const extra=give.length-get.length, two=extra>0; let cuts=[]; if(two){ const over=ctx.ros[o].filter(p=>!isIL(p)).length+extra-ACTIVE; if(over>0){ const worst=ctx.ros[o].filter(p=>p.proj && !isIL(p)).sort((a,b)=>(a.val+14)*(ctx.ug[a.id]||0)-(b.val+14)*(ctx.ug[b.id]||0)); cuts=worst.filter(p=>!get.includes(p)).slice(0,Math.min(extra,over)); } } const cut=cuts[0]||null;
  const Tm=scaleT(T0,1/ctx.tweeks), ks=two?Math.min(openSpots(ctx,ME,give,get),Math.max(0,extra-(T0.promoted||0))):0, streamed=ks>0; for(let i=0;i<ks;i++) TK.forEach(q=>Tm[q]+=ctx.stream[q]);
  const tmO=(opt && opt.tm)||Tm; const To=scaleT(seasonTotals(ctx,o,get,give,{[ME]:tmO}),1/ctx.tweeks); const ov={}; ov[o]=To; const v=myView(ctx,Tm,ov);
  const gain=100*(planWeekOf(ctx,v.prs,pl,false)-env.basePlan)-ks*env.spotV; const broke=env.guard.filter(c=>env.hit(c,v.per[c],v.fav[c]));
  // 26.31. The floor, only when asked for, so the searches stay as fast as before. The lines are put back before anything else runs
  let flG=null, flA=null, flWho=null; const fillG=fillOf(ctx,get), builtG=get.filter(p=>!fillG.some(x=>x.p===p)).map(p=>({p,r:builtRole(ctx,p)})).filter(x=>x.r), soldG=give.map(p=>({p,r:builtRole(ctx,p)})).filter(x=>x.r); if(opt && opt.floor){ const sw=[]; try{ FILL_LOW=fillG.length>0 || builtG.length>0; get.forEach(p=>{ const l=floorLine(p); if(l){ sw.push([p,p.proj]); p.proj=l; } }); flWho=sw.map(x=>x[0].name); fillG.concat(builtG).forEach(x=>{ if(flWho.indexOf(x.p.name)<0) flWho.push(x.p.name); });
      if(!sw.length && !fillG.length && !builtG.length){ flG=r1(gain); flA=pc(v.weekN); }
      else { const Tf=scaleT(seasonTotals(ctx,ME,give,get),1/ctx.tweeks); for(let i=0;i<ks;i++) TK.forEach(q=>Tf[q]+=ctx.stream[q]); const vf=myView(ctx,Tf,ov);
        flG=r1(100*(planWeekOf(ctx,vf.prs,pl,false)-env.basePlan)-ks*env.spotV); flA=pc(vf.weekN); } }
    finally{ FILL_LOW=false; sw.forEach(x=>{ x[0].proj=x[1]; }); } }
  const EG=edgeOf(ctx,pl,give,get,v);
  if(gain<0.3) stops.push('plan gain under 0.3'); if(broke.length) stops.push('breaks '+broke.map(c=>CATS[c]).join(' ')+', so at best a pivot');
  const typ=Object.assign({},ctx.typ); typ[ME]=tmO; typ[o]=To; const so=strength(ctx,o,typ), dop=so.per.map((x,c)=>100*(x-ctx.base[o].per[c])), fitF=fitOf(o,give,get,dop);
  const swaps=swapsOf(give,get).map(x=>({give:x.give?x.give.name:null,get:x.get?x.get.name:null,room:x.look}));
  // a throw in he has to drop a better player for does nothing for him
  const throwNote=(cut && thG.length && thG.every(p=>p.rv<cut.rv))?'he would have to drop '+cut.name+' to take '+listWords(thG.map(p=>p.name))+', and '+cut.name+' is the better player, so the extra does nothing for him':null;
  // 26.43. The floor is the careful number, so it never reads above the gain itself
  if(flG!=null && flG>r1(gain)){ flG=r1(gain); flA=pc(v.weekN); }
  // Vikas, Dec 23 2026, version 26.57. Every deal that sends an extra player is scored again without him, and the two answers have to agree. If the extra makes the other team
  // read worse the numbers are wrong and the deal is stopped. If your own gain is higher with him gone and no spot opened, that is bench order and not the trade, and the answer says so
  let bare=null, bareNote=null; if(two && !(opt && opt.bare)){ const th=100*(so.week-ctx.base[o].week); give.slice().sort((a,b)=>a.val-b.val).slice(0,extra).forEach(x=>{ if(bare) return;
      const z=checkOffer(o,give.filter(p=>p!==x).map(p=>p.id),get.map(p=>p.id),{bare:true}); if(z.err) return; bare={without:x.name,planGain:z.planGain,theirChange:z.theirChange,nineCatAfter:z.nineCatAfter};
      const zh=th<z.theirChange-0.15?checkOffer(o,give.filter(p=>p!==x).map(p=>p.id),get.map(p=>p.id),{bare:true,tm:Tm}):null;
      if(zh && !zh.err && th<zh.theirChange-0.15) stops.push('the numbers do not add up, adding '+x.name+' should never make their team worse, so do not trust this deal');
      if(!streamed && gain>z.planGain+0.15) bareNote='without '+x.name+' the deal gains '+z.planGain+', the rest is only who sits on your bench'; }); }
  const er=errOf(gain,give.length+get.length), sumP=a=>r1(a.reduce((x,y)=>x+y,0));
  return {check:checkWords(give,get),outside:outside15(ctx,give).map(p=>p.name),call:roleCall(er.call,flG,fillG.length>0||builtG.length>0),range:[er.lo,er.hi],helps:er.helps,catsBefore:Math.round(100*ctx.view0.per.reduce((x,y)=>x+y,0))/100,catsAfter:Math.round(100*v.per.reduce((x,y)=>x+y,0))/100,yardstick:(gain>=0.5&&v.weekN<ctx.view0.weekN-0.005)||(gain<=-0.5&&v.weekN>ctx.view0.weekN+0.005)?'the plan gain and the average week point opposite ways, blocks are frozen and FG and turnovers count half in the plan':null,playoffGames:poGames(give,get),dropNote,bare,bareNote,tm:(opt && opt.raw)?Tm:undefined,catChange:EG.cat,edge:EG.edge,risk:EG.risk,mins:EG.mins,steady:EG.steady,planGain:r1(gain),nineCatBefore:pc(ctx.view0.weekN),nineCatAfter:pc(v.weekN),floorGain:flG,floorAfter:flA,floorWho:flWho,floorSafe:flG==null?null:flG>=0,fillWho:fillG.map(x=>x.p.name),builtWho:builtG.map(builtRow),soldBuilt:soldG.map(builtRow),fillBehind:fillG.map(x=>x.r.who.map(q=>q.name).join(' and ')),fillFrom:fillG.map(x=>x.r.from),fillPin:fillG.map(x=>!!x.r.pin),theirChange:r1(100*(so.week-ctx.base[o].week)),look:r1(100*(fair.look-1)),face:pc(face.look),faceNeed:pc(face.need),room:pc(room.look),roomFair:room.ok,roomOver:!!room.giveMore,roomEasy:room.easy,roomWhy:room.ok?null:room.words,swaps,fit:fitF?fitF.fit:null,fitsNotes:!!(fitF&&fitF.on),fitWhy:fitF?fitF.why:[],myDrop:tossed?tossed.name:null,throwIn:thG.concat(thR).map(p=>p.name),throwNote,josh:js,broke:broke.map(c=>CATS[c]),slips:broke.map(c=>({c:CATS[c],from:r1(100*ctx.view0.per[c]),to:r1(100*v.per[c])})),cut:cut?listWords(cuts.map(p=>p.name)):null,streamer:two?(streamed?'a waiver level streamer fills the open spot':(T0.promoted?'your own bench fills the open spot, no streamer counted':'no roster spot opens, your roster is still full, so no streamer is counted')):null,overpay:over,draft:draftWarn(give,get),prone:prone.map(p=>p.name),seen:give.concat(get).map(p=>({name:p.name,rank:p.seenRank!=null?Math.round(p.seenRank):null,breakout:p.breakout?p.breakout.dir:null,prone:!!(p.prone&&p.prone.on)})),perGame:perGame(give,get,streamed?ctx.stream:null),trend:{give:give.map(p=>({name:p.name,lab:trendLab(p)||null,mp:p.trend?p.trend.mp:null,v:p.trend?p.trend.v:null})),get:get.map(p=>({name:p.name,lab:trendLab(p)||null,mp:p.trend?p.trend.mp:null,v:p.trend?p.trend.v:null}))},listed:!stops.length,stops}; }
/* Vikas, Nov 4 2026. What if, on the roster you really have now.
   setRoster takes your roster as Yahoo shows it today, a list of [player id, slot, status], and rebuilds every number on it, the trade snapshot too.
   Nothing is saved. A reload goes back to the last scan. whatIf scores adds and drops on top of the roster in use, for this week and the season, without changing anything */
function liveRows(rows){ if(!Array.isArray(rows) || !rows.length) return null; const out=[];
  for(const r of rows){ if(!Array.isArray(r) || r[0]==null) return null; out.push([String(r[0]),typeof r[1]==='string'?r[1]:'BN',typeof r[2]==='string'?r[2]:'']); }
  return new Set(out.map(r=>r[0])).size===out.length?out:null; }
function swapRoster(sc,rows){ const old=sc.rosters[ME]||[], now=new Set(rows.map(r=>r[0])), U=(CTX&&CTX.U)||{};
  old.forEach(e=>{ const id=String(e[0]); if(!now.has(id) && sc.avail && !sc.avail[id]){ const p=U[id]; sc.avail[id]=[(p&&p.pos)||'',e[2]||'']; } });
  rows.forEach(r=>{ if(sc.avail && sc.avail[r[0]]) delete sc.avail[r[0]]; Object.keys(sc.rosters).forEach(t=>{ if(t!==ME) sc.rosters[t]=sc.rosters[t].filter(e=>String(e[0])!==r[0]); }); });
  sc.rosters[ME]=rows.map(r=>r.slice()); }
function setRoster(rows){ const R=liveRows(rows); if(!R) return {err:'give a list of [player id, slot, status], one per player, no repeats'};
  const known=new Set(Object.keys(D.scan.avail||{})); Object.keys(D.scan.rosters||{}).forEach(t=>(D.scan.rosters[t]||[]).forEach(e=>known.add(String(e[0]))));
  const bad=R.filter(r=>!known.has(r[0])).map(r=>r[0]); if(bad.length) return {err:'the scan does not know player '+bad.join(', ')};
  const was=(D.scan.rosters[ME]||[]).map(e=>String(e[0])), now=R.map(r=>r[0]);
  [...new Set([D.scan,D.week])].forEach(sc=>swapRoster(sc,R));
  D.live={at:new Date().toISOString(),added:now.filter(i=>was.indexOf(i)<0),dropped:was.filter(i=>now.indexOf(i)<0)};
  compute(true); const nm=i=>{ const p=CTX&&CTX.U[i]; return p?p.name:i; };
  return {ok:true,added:D.live.added.map(nm),dropped:D.live.dropped.map(nm),week:WK?pc(WK.win):null}; }
/* Vikas, Dec 18 2026, version 26.54. whatIf follows the real roster limits, 15 active players and 2 IL spots, where it used to refuse any add without a drop.
   An add with an open active spot needs no drop. An add tagged out goes to an open IL spot when the active spots are full, or when opt.il names him.
   A player sitting on IL with no injury tag is moved back to the bench when a spot is open, best first, the move Yahoo asks for anyway, so dropping a player
   to make room for him reads the same here as on the back from IL line. Pass {activate:false} to leave him on IL, or {activate:[ids]} to name who comes back.
   The answer says who was activated, who went to IL and how many active spots are left open */
const ROSTER_MAX=15, IL_MAX=2;
function whatIf(adds,drops,opt){ adds=(adds||[]).map(String); drops=(drops||[]).map(String); opt=opt||{};
  const sc=JSON.parse(JSON.stringify(D.scan)), mine=(sc.rosters[ME]||[]).map(e=>[String(e[0]),e[1]||'BN',e[2]||'']);
  const miss=drops.filter(i=>!mine.some(r=>r[0]===i)); if(miss.length) return {err:'not on your roster '+miss.join(', ')};
  const free=adds.filter(i=>!(sc.avail&&sc.avail[i])); if(free.length) return {err:'not a free agent in the scan '+free.join(', ')};
  if(new Set(adds).size!==adds.length || new Set(drops).size!==drops.length) return {err:'a player is named twice'};
  const onIL=r=>/^IL/.test(r[1]), outTag=r=>/^(O|OUT|INJ|NA|SUSP|OFS|IR)$/i.test(r[2]||''), U0=(CTX&&CTX.U)||{}, valOfId=i=>{ const p=U0[i]; return p&&isFinite(p.val)?p.val:-99; };
  const rows=mine.filter(r=>drops.indexOf(r[0])<0), toIL=[], activated=[], wantIL=Array.isArray(opt.il)?opt.il.map(String):[];
  const nAct=()=>rows.filter(r=>!onIL(r)).length, nIL=()=>rows.filter(onIL).length;
  const named=Array.isArray(opt.activate)?opt.activate.map(String):null;
  // players named to come off IL move first, so an add can take the IL spot one of them leaves
  if(named){ for(const i of named){ const r=rows.find(x=>x[0]===i); if(!r || !onIL(r)) return {err:'the player named to come off IL is not on your IL, '+((U0[i]&&U0[i].name)||i)}; if(nAct()>=ROSTER_MAX) return {err:'no open active spot for '+((U0[i]&&U0[i].name)||i)+' to come off IL, add a drop'}; r[1]='BN'; activated.push(i); } }
  { const badIL=wantIL.filter(i=>adds.indexOf(i)<0 || !outTag([i,'',(sc.avail[i]&&sc.avail[i][1])||''])); if(badIL.length) return {err:'only an add who is tagged out can go to IL, not '+badIL.map(i=>(U0[i]&&U0[i].name)||i).join(', ')}; }
  for(const i of adds){ const st=(sc.avail[i]&&sc.avail[i][1])||'', row=[i,'BN',st];
    if(outTag(row) && (wantIL.indexOf(i)>=0 || nAct()>=ROSTER_MAX)){
      // a full IL with an untagged player on it. He moves back first when a spot is open, which frees the IL spot for this add
      if(nIL()>=IL_MAX && opt.activate!==false && !named && nAct()<ROSTER_MAX){ const b=rows.filter(r=>onIL(r) && !r[2]).sort((a,b)=>valOfId(b[0])-valOfId(a[0]))[0]; if(b){ b[1]='BN'; activated.push(b[0]); } }
      if(nIL()<IL_MAX){ row[1]='IL'; toIL.push(i); } }
    rows.push(row); }
  if(nAct()>ROSTER_MAX) return {err:'the roster would be over '+ROSTER_MAX+' active players, it has '+nAct()+' with these moves. Add '+(nAct()-ROSTER_MAX)+' more drop'+(nAct()-ROSTER_MAX===1?'':'s')+', or name an add who is tagged out for an open IL spot'};
  if(nIL()>IL_MAX) return {err:'the roster would have more than '+IL_MAX+' players on IL'};
  if(opt.activate!==false && !named){ const back=rows.filter(r=>onIL(r) && !r[2]).sort((a,b)=>valOfId(b[0])-valOfId(a[0]));
    for(const r of back){ if(nAct()>=ROSTER_MAX) break; r[1]='BN'; activated.push(r[0]); } }
  swapRoster(sc,rows); const ctx=build(sc), wk=thisWeek(ctx), pl=planOf(), a=planTable(CTX,pl), b=planTable(ctx,pl), wk0=WK||thisWeek(CTX);
  const nm=(c,i)=>{ const p=c.U[i]; return p?p.name:i; };
  return {adds:adds.map(i=>nm(ctx,i)),drops:drops.map(i=>nm(CTX,i)),activated:activated.map(i=>nm(ctx,i)),toIL:toIL.map(i=>nm(ctx,i)),openSpots:ROSTER_MAX-nAct(),
    week:{before:pc(wk0.win),after:pc(wk.win),cats:CATS.map((c,i)=>({cat:c,before:pc(wk0.probs[i]),after:pc(wk.probs[i])}))},
    season:{planWeekBefore:pc(a.week),planWeekAfter:pc(b.week),nineCatBefore:pc(a.weekN),nineCatAfter:pc(b.weekN),onTargetBefore:a.hit,onTargetAfter:b.hit,
      cats:a.rows.map((r,i)=>({cat:CATS[r.c],role:ROLEWORD[r.role],before:pc(r.p),after:pc(b.rows[i].p)}))}}; }
if(INW){ workerMain(); return; }
// 26.43. A tab left open learns of a newer scan. When the tab comes back into view the one open file is read again, and a different stamp puts a reload note on top
{ const chk=()=>{ if(!D.loaded || !D.players || !D.players.updated || NEWSCAN || window.NCW_NOW || Date.now()-SCANCHK<60000) return; SCANCHK=Date.now();
    fetch('data/players.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{ if(j && j.updated && j.updated!==D.players.updated){ NEWSCAN=true; if(MODE==='moves' || MODE==='mgr') render(); } }).catch(()=>{}); };
  try{ document.addEventListener('visibilitychange',()=>{ if(!document.hidden) chk(); }); window.addEventListener('focus',chk); }catch(e){} }
window.NCWMoves={lineup:()=>lineupHelp(CTX),setRoster,whatIf,summary,teamsInfo,depthBoard,cats,show:()=>{ MODE='moves'; document.body.classList.add('moves'); LITE=false; if(!D.loaded) load(); else if(!PK) compute(true); else render(); }, hide:()=>document.body.classList.remove('moves'), showMgr:()=>{ MODE='mgr'; document.body.classList.add('moves'); LITE=false; if(!D.loaded) load(); else if(!PK) compute(true); else render(); }, state:()=>({D,CTX,CTXW,TR,PK,WV,CH,WK,RACE,ST}), recompute:()=>compute(true), checkOffer:(o,g,r,opt)=>checkOffer(o,g,r,Object.assign({floor:true},opt||{})), engineCheck, _fn:{tracking:()=>{ const sh=CTX?sellHigh(CTX):{sell:[],rise:[]}; return {sellHigh:sh.sell.map(p=>p.name),risingKeep:sh.rise.map(p=>p.name),risers:riserList()}; },risers:riserList,riseOf,steadyOf,minOf,builtRole,edgeOf,edgeBad,winOf,floorOf,floorLine,fillRole,waivers,chips,roomOf,roomValues,faceOf,ROOM_LO,ROOM_HI,ROOM_VETO,ROOM_STAR,ROOM_BACK,FACE_CAP,seasonRanks,tierOf,dropOK,injClass,slumpOf,proofOf,pitchText,mgOf,okMgr,sellKit,fitWin,weekTags,build,thisWeek,pickups,trades,race,planOf,mkPlan,planTable,planPr,planWeekOf,myView,routeSets,fitsRoute,fairOf,seenValues,rankIn,catVal,PLAN0,FLOOR,SOLID,SEACAL,quickGain,errOf,fitScore,bestSit,roomDrop,poGames,avS,TARGET,seasonTotals,dayAdd,seat,pNow,pROS,addsLeft,tradeForYou,tradeFair,seenWords,acceptOf,teamRank,setMg,mgrPage,mgView,overpay,buyHigh,teammatesBack,capFix,tagCut,rankShare,loadJL,joshMove,catProbs,pWin5,totalsOver,lineup,elig,project,valOf,zLine,lineFromZ,wPr,flipNet,balance,strength,WT,WP,applyJC,jcOf,loadJC,jcCall,jcTags,tradeCats,rosterTiers,tierKey,loadCY,cyOf,proneOf,seenNew,askOK,askMiss,perGame,ASK,ACTIVE}};
})();

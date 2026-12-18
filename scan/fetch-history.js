#!/usr/bin/env node
/* Nine Cat War Room, every box score for last season and this season. Vikas, Dec 15 2026, version 26.52. Run on a computer with open internet access.
   Needs Node 18 or later.
   Use. node scan/fetch-history.js [--out <dir>] [--today YYYY-MM-DD] [--max N]
   It writes data/history.json from ESPN's scoreboard and box scores, the same reads fetch-games.js makes, but it keeps every regular season game
   of the 2025 26 season and of this season so far, not only the last 32 days. Vikas asked for this so a player's minutes and his output a minute can be
   read on a full graph, last season and this season side by side.
   A day already in done is never read again, so after the first run a nightly run only reads the newest few days.
   --out    the folder to write history.json to. Left off, it is the data folder of the project.
   --today  test mode clock. Left off, it is today's date in US Eastern time.
   --max    the most days to read in one run, 400 when left off. A run that stops early is picked up by the next one.
   data/history.json is published on a public site. It holds numbers only, the day and the box score line of each game. No ESPN text goes into it.
   The file holds
     cols  the order of the numbers in a game
     d0    the first day of the day count. A game's first number is days since d0, which keeps the file small
     done  the days whose games were all final when they were read
     p     for each Yahoo id, his games, oldest first. Each game is
           [day number, minutes, fgm, fga, ftm, fta, threes, points, rebounds, assists, steals, blocks, turnovers, 1 when he started, team number]
     teams the NBA team codes, the team number of a game is its place in this list. There since version 26.54 (v is 2). An old file is read again in full once
   It also writes data/avail.json, games played and missed this season for every player, which the site reads for his share of games.
     p     for each Yahoo id, [games played, team games before his first game (10 at most), games missed in a closed run of 3 or more,
           other games missed, team games missed since his last game]. A missed game is a day his team of that time played and he did not
   Every check runs first. The file is written only at the very end.
   If a check fails one line is printed, the exit code is 1 and the old file is left as it was */
const fs=require('fs'), path=require('path');
const API='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
const ROOT=path.join(__dirname,'..'), DATA=path.join(ROOT,'data');
const MAP={GS:'GSW',NO:'NOP',NY:'NYK',SA:'SAS',UTAH:'UTA',WSH:'WAS'};
const T30=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
// the two regular seasons read. Days outside them are never asked for
const SEASONS=[['2025-10-21','2026-04-12'],['2026-10-20','2027-04-11']], D0='2025-10-01', FILEV=2, TLIST=[...T30].sort(), TI={}; TLIST.forEach((t,i)=>{ TI[t]=i; });
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
class Stop extends Error{}
let NET=false;
const stop=m=>{ console.log(m); if(!NET) process.exit(1); process.exitCode=1; throw new Stop(m); };
// the same name key the site uses, copied from fetch-games.js. Keep them the same
const nkey = str => String(str||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[.'’`]/g,'').replace(/-/g,' ').replace(/\b(jr|sr|ii|iii|iv)\b/g,' ').replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();
const PAIRS=[['nic claxton','nicolas claxton'],['alex sarr','alexandre sarr'],['bub carrington','carlton carrington'],['herb jones','herbert jones'],['cam johnson','cameron johnson'],['bones hyland','nahshon hyland'],['gg jackson','gregory jackson'],['moe wagner','moritz wagner'],['gui santos','guilherme santos']];
const ALIAS={}; PAIRS.forEach(p=>{ ALIAS[p[0]]=p[1]; ALIAS[p[1]]=p[0]; });
const isDay=s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const etDay=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const addDays=(s,n)=>new Date(Date.parse(s+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const dayNo=s=>Math.round((Date.parse(s+'T12:00:00Z')-Date.parse(D0+'T12:00:00Z'))/864e5);
const readJson=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^﻿/,''));

const args=process.argv.slice(2), opt={}, KNOWN=['--out','--today','--max'];
for(let i=0;i<args.length;i++){ const a=args[i];
  if(KNOWN.indexOf(a)<0) stop('history NOT saved. The option '+a+' is not one this script knows. Use '+KNOWN.join(', ')+'. Nothing written.');
  if(i+1>=args.length || args[i+1].indexOf('--')===0) stop('history NOT saved. The option '+a+' needs a value after it. Nothing written.');
  opt[a.slice(2)]=args[++i]; }
const OUT=opt.out?path.resolve(opt.out):DATA;
const today=opt.today||etDay(new Date());
if(!isDay(today)) stop('history NOT saved. The date given with --today is not a real date in the form YYYY-MM-DD. Nothing written.');
const MAX=opt.max==null?400:+opt.max;
if(!(Number.isInteger(MAX) && MAX>=1 && MAX<=400)) stop('history NOT saved. --max must be a whole number from 1 to 400. Nothing written.');

let P=null; try{ P=readJson(path.join(DATA,'players.json')).p; }catch(e){}
if(!P || typeof P!=='object' || !Object.keys(P).length) stop('history NOT saved. The file data/players.json could not be read. Nothing written.');
const idx={}; Object.keys(P).forEach(i=>{ if(!Array.isArray(P[i])) return; const k=nkey(P[i][0]); if(k) (idx[k]||(idx[k]=[])).push(i); });
// last season a player may have been on another team, so a name that is unique is matched on the name alone
const find=(name,team)=>{ const k=nkey(name); let ids=idx[k]||(ALIAS[k]&&idx[ALIAS[k]])||[]; if(ids.length>1){ const same=ids.filter(i=>P[i][1]===team); ids=same.length===1?same:[]; } return ids.length===1?ids[0]:null; };

async function get(url){
  for(let k=0;k<4;k++){
    NET=true;
    try{ const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)}); if(r.ok) return await r.json(); }catch(e){}
    if(k<3) await sleep(800*(k+1));
  }
  return null;
}
const num=x=>{ const v=parseFloat(x); return isFinite(v)?v:0; };
const pair=x=>{ const m=String(x||'').match(/^(\d+)-(\d+)$/); return m?[+m[1],+m[2]]:[0,0]; };

(async()=>{
  const f=path.join(OUT,'history.json'); let old=null;
  if(fs.existsSync(f)){ try{ old=readJson(f); }catch(e){ old=null; } }
  if(old && (old.d0!==D0 || old.v!==FILEV)) old=null;
  const oldP=old && old.p && typeof old.p==='object'?old.p:{}, oldDone=new Set(old && Array.isArray(old.done)?old.done.filter(isDay):[]);
  // every day of both seasons up to yesterday. Today's games are not final yet
  const days=[]; SEASONS.forEach(([a,b])=>{ for(let d=a; d<=b && d<today; d=addDays(d,1)) days.push(d); });
  const todo=days.filter(d=>!oldDone.has(d)).slice(0,MAX);
  const done=new Set([...oldDone].filter(d=>days.indexOf(d)>=0)), failed=[], rows={}; let gamesRead=0, unknown=0;
  const readDay=async day=>{
    const sb=await get(API+'scoreboard?dates='+day.replace(/-/g,'')); if(!sb || !Array.isArray(sb.events)){ failed.push(day); return; }
    const out=[]; let allFinal=true, bad=false;
    for(const e of sb.events){
      if(!(e.season && e.season.type===2)) continue;
      const c0=(e.competitions&&e.competitions[0])||{}, state=c0.status&&c0.status.type&&c0.status.type.name;
      const note=[e.name,e.shortName].concat([].concat(e.notes||[],c0.notes||[]).map(x=>x&&x.headline)).join(' ');
      if(/championship/i.test(note)&&/cup/i.test(note)) continue;
      if(state==='STATUS_POSTPONED' || state==='STATUS_CANCELED') continue;
      if(state!=='STATUS_FINAL'){ allFinal=false; continue; }
      const s=await get(API+'summary?event='+encodeURIComponent(e.id)); const bp=s && s.boxscore && Array.isArray(s.boxscore.players)?s.boxscore.players:null;
      if(!bp){ bad=true; continue; }
      gamesRead++;
      for(const t of bp){ const st=t && Array.isArray(t.statistics)?t.statistics[0]:null; if(!st || !Array.isArray(st.athletes)) continue;
        const ab=String((t.team&&t.team.abbreviation)||'').toUpperCase(), team=MAP[ab]||ab; if(!T30.has(team)) continue;
        const lab=(st.names||st.labels||[]).map(x=>String(x).toUpperCase()), ix=k=>lab.indexOf(k);
        const iM=ix('MIN'), iP=ix('PTS'), iFG=ix('FG'), i3=ix('3PT'), iFT=ix('FT'), iR=ix('REB'), iA=ix('AST'), iTO=ix('TO'), iS=ix('STL'), iB=ix('BLK');
        if([iM,iP,iFG,i3,iFT,iR,iA,iTO,iS,iB].some(i=>i<0)){ bad=true; continue; }
        for(const a of st.athletes){ if(!a || a.didNotPlay || !Array.isArray(a.stats) || !a.stats.length || !a.athlete) continue;
          const mn=num(a.stats[iM]); if(!(mn>0)) continue;
          const nm=String(a.athlete.displayName||'').trim(), id=find(nm,team); if(!id){ unknown++; continue; }
          const fg=pair(a.stats[iFG]), ft=pair(a.stats[iFT]), tp=pair(a.stats[i3]);
          out.push([id,[dayNo(day),Math.round(mn),fg[0],fg[1],ft[0],ft[1],tp[0],num(a.stats[iP]),num(a.stats[iR]),num(a.stats[iA]),num(a.stats[iS]),num(a.stats[iB]),num(a.stats[iTO]),a.starter?1:0,TI[team]]]); } }
      await sleep(120);
    }
    if(bad){ failed.push(day); return; }
    rows[day]=out; if(allFinal) done.add(day);
  };
  for(let i=0;i<todo.length;i+=3){ await Promise.all(todo.slice(i,i+3).map(readDay)); await sleep(200);
    if(i && i%60===0) console.log('read '+i+' of '+todo.length+' days'); }
  if(todo.length && failed.length>Math.max(3,todo.length/3)) stop('history NOT saved. '+failed.length+' of '+todo.length+' days could not be read from ESPN, '+failed.slice(0,6).join(' ')+'. Nothing written.');

  // old games stay, a day read again replaces that day's games
  const fresh=new Set(Object.keys(rows).map(dayNo)), p={};
  Object.keys(oldP).forEach(id=>{ if(!P[id] || !Array.isArray(oldP[id])) return; const a=oldP[id].filter(g=>Array.isArray(g) && !fresh.has(g[0])); if(a.length) p[id]=a; });
  Object.keys(rows).forEach(day=>rows[day].forEach(([id,g])=>{ const a=p[id]||(p[id]=[]); if(!a.some(x=>x[0]===g[0])) a.push(g); }));
  Object.keys(p).forEach(id=>p[id].sort((x,y)=>x[0]-y[0]));
  const np=Object.keys(p).length;
  if(np<200) stop('history NOT saved. Only '+np+' known players have games, far fewer than expected. Nothing written.');
  const out={v:FILEV,made:new Date().toISOString().slice(0,19)+'Z',day:today,src:'ESPN box scores, numbers only',d0:D0,teams:TLIST,
    cols:['day','mp','fgm','fga','ftm','fta','tpm','pts','reb','ast','stl','blk','to','gs','tm'],done:[...done].sort(),p};
  // Vikas, Dec 18 2026, version 26.54. Games played and missed this season, for the share of games. A game is missed when his team of that time played and he
  // did not. The days before his first game are capped at 10, so a late signing or one long injury from before opening night is counted once, not game by game
  const S2=dayNo(SEASONS[1][0]), tdays={}, av={};
  Object.keys(p).forEach(id=>p[id].forEach(g=>{ if(g[0]>=S2 && g[14]!=null) (tdays[g[14]]||(tdays[g[14]]=new Set())).add(g[0]); }));
  const tlist={}; Object.keys(tdays).forEach(t=>{ tlist[t]=[...tdays[t]].sort((a,b)=>a-b); });
  const between=(t,a,b)=>{ const L=tlist[t]||[]; let n=0; for(const d of L){ if(d>a && d<b) n++; } return n; };
  Object.keys(p).forEach(id=>{ const gs=p[id].filter(g=>g[0]>=S2 && g[14]!=null); if(!gs.length) return;
    let lg=0, sh=0; for(let i=0;i+1<gs.length;i++){ if(gs[i][14]!==gs[i+1][14]) continue; const k=between(gs[i][14],gs[i][0],gs[i+1][0]); if(k>=3) lg+=k; else sh+=k; }
    const pre=Math.min(10,between(gs[0][14],S2-1,gs[0][0])), last=gs[gs.length-1], cur=P[id]&&TI[P[id][1]];
    const tr=(cur!=null && cur===last[14])?between(cur,last[0],1e9):0;
    av[id]=[gs.length,pre,lg,sh,tr]; });
  const avOut={v:1,made:out.made,day:today,src:'counted from data/history.json',cols:['gp','pre','long','short','trail'],p:av};
  try{ if(!fs.existsSync(OUT)) fs.mkdirSync(OUT,{recursive:true}); const tmp=f+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(out)); fs.renameSync(tmp,f);
    const fa=path.join(OUT,'avail.json'); fs.writeFileSync(fa+'.tmp',JSON.stringify(avOut)); fs.renameSync(fa+'.tmp',fa); }
  catch(e){ stop('history NOT saved. The file history.json or avail.json could not be written in the output folder.'); }
  const left=days.filter(d=>!done.has(d)).length;
  console.log('history saved, '+np+' players, '+gamesRead+' box scores read, '+todo.length+' days read, '+done.size+' days done, '+left+' days still to read'+(failed.length?', '+failed.length+' days failed and are read again next run':'')+', '+unknown+' lines from players not on the site skipped');
  console.log('avail saved, games played and missed for '+Object.keys(av).length+' players');
})().catch(e=>{ if(e instanceof Stop) return; console.log('history NOT saved. '+String(e&&e.message||e).slice(0,120)+'. Nothing written.'); process.exitCode=1; });

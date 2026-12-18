// Teammate split check. Vikas, Dec 17 2026, fixed Dec 18 2026 with version 26.54.
// For each named player, list every teammate who is out or just returning, and show the player's numbers in games that teammate played against games he missed,
// so a role that only exists because someone is hurt is caught before any trade or pickup call. Read only, numbers from the project data files.
// The fix. A game counts as with a teammate only when both played it for the player's current NBA team. data/history.json carries the team of every game since
// version 26.54. Before that a teammate who had just been traded in brought his old team's game days with him (Hachimura, Jones and Dunn next to Jamal Murray).
// Use: node teammate-split.js "Player One" "Player Two"
const fs=require('fs'),path=require('path');
const dataDir=()=>{ const c=[process.env.NCW_DATA,(process.env.HOME||'')+'/mnt/ninecat-war-room/data','C:\\Users\\vikas\\Projects\\ninecat-war-room\\data',process.cwd()].filter(Boolean); for(const d of c){ try{ if(fs.existsSync(path.join(d,'players.json')) && fs.existsSync(path.join(d,'scan.json'))) return d; }catch(e){} } console.log('The project data folder was not found. Set NCW_DATA to it or run from inside it.'); process.exit(1); };
const rd=(d,f)=>JSON.parse(fs.readFileSync(path.join(d,f),'utf8').replace(/^\uFEFF/,''));
const zv=o=>{ const pts=o.pts,fga=o.fga,fta=o.fta, fgp=fga>0?o.fgm/fga*100:48.5, ftp=fta>0?o.ftm/fta*100:80.5;
 return [0.010226*(fgp-48.5)*pts+0.008824*(fgp-48.5)-0.12296,0.0075475*(ftp-80.5)*pts-0.0061865*(ftp-80.5)+0.02054,1.004*o.tpm-1.689,0.169*pts-2.850,0.440*o.reb-2.621,0.495*o.ast-1.872,2.823*o.stl-3.004,2.065*o.blk-1.446,-1.274*o.to+2.406]; };
const C=['mp','fgm','fga','ftm','fta','tpm','pts','reb','ast','stl','blk','to'];
const addDays=(s,n)=>new Date(Date.parse(s+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const etDay=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
const D=dataDir(), P=rd(D,'players.json').p, HJ=rd(D,'history.json'), H=HJ.p, N=rd(D,'news.json').p||{}, dep=rd(D,'depth.json');
if(HJ.v!==2 || !Array.isArray(HJ.teams)){ console.log('history.json has no team for each game yet. Run node scan/fetch-history.js in the project once, then run this again. Nothing printed, the old split would count games from other teams.'); process.exit(1); }
const S2=Math.round((Date.parse('2026-10-20T12:00:00Z')-Date.parse(HJ.d0+'T12:00:00Z'))/864e5), POS=['PG','SG','SF','PF','C'];
const agg=r=>{ const t={g:r.length}; C.forEach((c,i)=>t[c]=r.reduce((s,x)=>s+x[i+1],0)); return t; };
const line=(lab,r)=>{ if(!r.length) return '  '+lab.padEnd(24)+' no games'; const t=agg(r),o={}; C.forEach(c=>o[c]=t[c]/t.g); const z=zv(o), all=z.reduce((a,b)=>a+b,0), mine=all-z[0]-z[7];
 return '  '+lab.padEnd(24)+' G'+t.g+' MIN '+o.mp.toFixed(1)+' PTS '+o.pts.toFixed(1)+' REB '+o.reb.toFixed(1)+' AST '+o.ast.toFixed(1)+' STL '+o.stl.toFixed(1)+' 3PM '+o.tpm.toFixed(1)+' FT '+(t.fta?(t.ftm/t.fta*100).toFixed(0):'none')+' | value '+all.toFixed(1)+' | his cats (no FG, no BLK) '+mine.toFixed(1); };
for(const name of process.argv.slice(2)){
 const id=Object.keys(P).find(k=>P[k][0]===name); if(!id){ console.log('not found',name); continue; }
 const team=P[id][1], ti=HJ.teams.indexOf(team), all=(H[id]||[]).filter(r=>r[0]>=S2), mine=all.filter(r=>r[14]===ti);
 const dp=dep.p[id]; console.log('=== '+name+' '+team+' depth '+(dp?POS[dp[1]]+' '+(dp[2]==null?'none':dp[2]+1):'none')+' own status '+(N[id]&&N[id].st?N[id].st+' '+(N[id].part||'')+' ret '+(N[id].ret||'none'):'healthy')+', '+mine.length+' games for '+team+(all.length>mine.length?', '+(all.length-mine.length)+' games for another team this season are left out':''));
 const rows=[], fresh=[];
 for(const m of Object.keys(P).filter(k=>k!==id && P[k][1]===team)){ const ga=(H[m]||[]).filter(r=>r[0]>=S2); if(ga.length<3) continue;
  const avgMin=ga.reduce((s,r)=>s+r[1],0)/ga.length; if(avgMin<14) continue;
  const g=ga.filter(r=>r[14]===ti), st=N[m]&&N[m].st?N[m].st+' ret '+(N[m].ret||'none'):'active';
  if(g.length<3){ fresh.push(P[m][0]+' ('+g.length+' games for '+team+', '+avgMin.toFixed(0)+' min a game this season, now '+st+')'); continue; }
  const played=new Set(g.map(r=>r[0])), w=mine.filter(r=>played.has(r[0])), wo=mine.filter(r=>!played.has(r[0]));
  if(wo.length<2 && !(N[m]&&N[m].st)) continue;
  rows.push({m,st,avgMin,w,wo}); }
 rows.sort((a,b)=>b.wo.length-a.wo.length);
 for(const r of rows.slice(0,6)){ console.log(' teammate '+P[r.m][0]+' ('+P[r.m][2]+', '+r.avgMin.toFixed(0)+' min) now '+r.st); console.log(line('with him',r.w)); console.log(line('without him',r.wo)); }
 if(fresh.length) console.log(' new teammates, too few games on this team to split, so his role next to them is not proven yet. '+fresh.join(', '));
}

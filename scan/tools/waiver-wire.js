// Whole waiver wire. Vikas asked on Dec 17 2026 that every waiver check list everyone available. Built Dec 18 2026 with version 26.54.
// Lists every free agent and every player on waivers in the last scan, injured ones included, nobody is filtered out.
// For each one. Yahoo tag, the injury news with body part and return date, our own news tag, minutes and nine cat value for the season, the last 30 days,
// the last 14 days and the last 7 days, last season as the baseline, the depth chart spot, and the teammates on his NBA team who are out or day to day.
// Windows are counted back from the day of the scan, there is no date typed into this file. Read only, numbers from the project data files.
// Use: node waiver-wire.js                 everyone, best first by the last 14 days
//      node waiver-wire.js --top 40        the best 40
//      node waiver-wire.js --hurt          only tagged or injured players
//      node waiver-wire.js --min 20        only players at 20 minutes or more over the last 14 days or the season
//      node waiver-wire.js "Jrue Holiday"  named players only
const fs=require('fs'),path=require('path');
const dataDir=()=>{ const c=[process.env.NCW_DATA,(process.env.HOME||'')+'/mnt/ninecat-war-room/data','C:\\Users\\vikas\\Projects\\ninecat-war-room\\data',process.cwd()].filter(Boolean); for(const d of c){ try{ if(fs.existsSync(path.join(d,'players.json')) && fs.existsSync(path.join(d,'scan.json'))) return d; }catch(e){} } console.log('The project data folder was not found. Set NCW_DATA to it or run from inside it.'); process.exit(1); };
const rd=(d,f)=>JSON.parse(fs.readFileSync(path.join(d,f),'utf8').replace(/^\uFEFF/,''));
const zv=o=>{ const pts=o.pts,fga=o.fga,fta=o.fta, fgp=fga>0?o.fgm/fga*100:48.5, ftp=fta>0?o.ftm/fta*100:80.5;
 return [0.010226*(fgp-48.5)*pts+0.008824*(fgp-48.5)-0.12296,0.0075475*(ftp-80.5)*pts-0.0061865*(ftp-80.5)+0.02054,1.004*o.tpm-1.689,0.169*pts-2.850,0.440*o.reb-2.621,0.495*o.ast-1.872,2.823*o.stl-3.004,2.065*o.blk-1.446,-1.274*o.to+2.406]; };
const C=['mp','fgm','fga','ftm','fta','tpm','pts','reb','ast','stl','blk','to'];
const addDays=(s,n)=>new Date(Date.parse(s+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const etDay=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
const D=dataDir(), P=rd(D,'players.json').p, SC=rd(D,'scan.json'), N=rd(D,'news.json').p||{}, dep=rd(D,'depth.json'), G=rd(D,'games.json').p;
let HJ=null; try{ HJ=rd(D,'history.json'); }catch(e){}
const args=process.argv.slice(2), opt={names:[]}; for(let i=0;i<args.length;i++){ const a=args[i]; if(a==='--top') opt.top=+args[++i]; else if(a==='--min') opt.min=+args[++i]; else if(a==='--hurt') opt.hurt=true; else opt.names.push(a); }
const day=etDay(SC.at), POS=['PG','SG','SF','PF','C'], S2=HJ?Math.round((Date.parse('2026-10-20T12:00:00Z')-Date.parse(HJ.d0+'T12:00:00Z'))/864e5):0;
const avg=rows=>{ if(!rows.length) return null; const o={g:rows.length}; C.forEach((c,i)=>o[c]=rows.reduce((s,x)=>s+(+x[i+1]||0),0)/rows.length); o.v=zv(o).reduce((a,b)=>a+b,0); return o; };
const win=(id,n)=>avg((G[id]||[]).filter(x=>x[0]>=addDays(day,-n) && x[0]<day && x[1]>0));
const seasonOf=id=>{ const s=(SC.stats||{})[id]; if(!s || !(s[1]>0)) return null; const o={g:s[1],mp:s[2]||0}; C.slice(1).forEach((c,i)=>o[c]=s[3+i]||0); o.v=zv(o).reduce((a,b)=>a+b,0); return o; };
const lastOf=id=>HJ&&HJ.p[id]?avg(HJ.p[id].filter(r=>r[0]<S2)):null;
const f=o=>o?(o.g+'g '+o.mp.toFixed(1)+'min val '+o.v.toFixed(1)):'none';
const out=t=>Object.keys(P).filter(k=>P[k][1]===t && N[k] && N[k].st).map(k=>P[k][0]+' ('+N[k].st+(N[k].ret?' back '+N[k].ret.slice(5):' no date')+')');
const rows=Object.keys(SC.avail||{}).map(id=>{ const a=SC.avail[id], p=P[id]||['Player '+id,'','']; const sea=seasonOf(id), w30=win(id,30), w14=win(id,14), w7=win(id,7), n=N[id]||null;
  return {id,name:p[0],team:p[1],pos:p[2],fa:a[0]||'F',tag:a[1]||'',n,sea,w30,w14,w7,last:lastOf(id),key:(w14&&w14.g>=2?w14.v:(sea?sea.v:-99)),mp:Math.max(w14?w14.mp:0,sea?sea.mp:0)}; });
let list=rows.filter(r=>!opt.names.length || opt.names.indexOf(r.name)>=0).filter(r=>!opt.hurt || r.tag || (r.n && r.n.st)).filter(r=>opt.min==null || r.mp>=opt.min).sort((a,b)=>b.key-a.key);
const total=list.length; if(opt.top>0) list=list.slice(0,opt.top);
console.log('waiver wire from the scan of '+SC.at+', '+rows.length+' available ('+rows.filter(r=>/^W/.test(r.fa)).length+' on waivers, '+rows.filter(r=>r.tag).length+' with a Yahoo tag, '+rows.filter(r=>r.n&&r.n.st).length+' on the injury report), showing '+list.length+' of '+total+', windows end the day before '+day);
for(const r of list){ const dp=dep.p[r.id], spot=dp&&Number.isInteger(dp[1])?(dp[1]===0?'starter':dp[1]===1?'first off the bench':'bench spot '+(dp[1]+1)):'not on the chart';
  const inj=r.n&&r.n.st?(r.n.st+(r.n.part?' '+r.n.part:'')+(r.n.ret?', back about '+r.n.ret:', no return date')+(r.n.at?', news of '+r.n.at:'')):'not on the injury report';
  const pct=(SC.q&&SC.q[r.id]&&SC.q[r.id][1]!=null)?SC.q[r.id][1]+' pct rostered':'';
  console.log('\n'+r.name+' | '+r.team+' '+r.pos+' | '+(/^W/.test(r.fa)?'on waivers until '+r.fa.slice(1,4)+' '+r.fa.slice(4):'free agent')+(r.tag?' | Yahoo tag '+r.tag:'')+(pct?' | '+pct:''));
  console.log('  injury. '+inj+(r.n&&r.n.note?' | note. '+r.n.note:''));
  console.log('  season '+f(r.sea)+' | 30 days '+f(r.w30)+' | 14 days '+f(r.w14)+' | 7 days '+f(r.w7)+' | last season '+f(r.last));
  const o=out(r.team).filter(x=>x.indexOf(r.name+' (')!==0); console.log('  depth. '+spot+' | teammates out or day to day. '+(o.length?o.join(', '):'none')); }

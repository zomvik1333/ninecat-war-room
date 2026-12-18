// Player dossier. Vikas, Dec 2 2026, fixed Dec 18 2026 with version 26.54.
// Season line, last 30, 14 and 7 days from the box scores, game log, depth and news for each named player. Read only.
// The fix. The three windows were typed in as fixed dates (Nov 2, Nov 19 and Nov 26), so by Dec 18 the line called last 14 days covered 29 days.
// They are now counted back from the day of the box score file, so they are always the last 30, 14 and 7 days.
// Use: node player-dossier.js "Player One" "Player Two"   (set TEAM and DAY to also print one team's box score for a day)
const fs=require('fs'),path=require('path');
const dataDir=()=>{ const c=[process.env.NCW_DATA,(process.env.HOME||'')+'/mnt/ninecat-war-room/data','C:\\Users\\vikas\\Projects\\ninecat-war-room\\data',process.cwd()].filter(Boolean); for(const d of c){ try{ if(fs.existsSync(path.join(d,'players.json')) && fs.existsSync(path.join(d,'scan.json'))) return d; }catch(e){} } console.log('The project data folder was not found. Set NCW_DATA to it or run from inside it.'); process.exit(1); };
const rd=(d,f)=>JSON.parse(fs.readFileSync(path.join(d,f),'utf8').replace(/^\uFEFF/,''));
const zv=o=>{ const pts=o.pts,fga=o.fga,fta=o.fta, fgp=fga>0?o.fgm/fga*100:48.5, ftp=fta>0?o.ftm/fta*100:80.5;
 return [0.010226*(fgp-48.5)*pts+0.008824*(fgp-48.5)-0.12296,0.0075475*(ftp-80.5)*pts-0.0061865*(ftp-80.5)+0.02054,1.004*o.tpm-1.689,0.169*pts-2.850,0.440*o.reb-2.621,0.495*o.ast-1.872,2.823*o.stl-3.004,2.065*o.blk-1.446,-1.274*o.to+2.406]; };
const C=['mp','fgm','fga','ftm','fta','tpm','pts','reb','ast','stl','blk','to'];
const addDays=(s,n)=>new Date(Date.parse(s+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const etDay=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
const DD=dataDir(), GJ=rd(DD,'games.json'), G=GJ.p, P=rd(DD,'players.json').p, D=rd(DD,'depth.json'), N=rd(DD,'news.json').p||{}, SC=rd(DD,'scan.json');
const POS=['PG','SG','SF','PF','C'], today=(typeof GJ.day==='string'&&GJ.day)||etDay(SC.at), r1=x=>Math.round(x*10)/10;
const agg=a=>{ if(!a.length) return null; const T={g:a.length,min:0,fgm:0,fga:0,ftm:0,fta:0,tpm:0,pts:0,reb:0,ast:0,stl:0,blk:0,to:0}; for(const x of a){ T.min+=x[1];T.fgm+=x[2];T.fga+=x[3];T.ftm+=x[4];T.fta+=x[5];T.tpm+=x[6];T.pts+=x[7];T.reb+=x[8];T.ast+=x[9];T.stl+=x[10];T.blk+=x[11];T.to+=x[12]; } return T; };
const fmt=T=>T?`${T.g}g | avg ${r1(T.min/T.g)}min ${r1(T.pts/T.g)}pts ${r1(T.tpm/T.g)} threes ${r1(T.reb/T.g)}reb ${r1(T.ast/T.g)}ast ${r1(T.stl/T.g)}stl ${r1(T.blk/T.g)}blk ${r1(T.to/T.g)}to ${T.fga?Math.round(T.fgm/T.fga*100):0}fg ${T.fta?Math.round(T.ftm/T.fta*100):0}ft | tot ${T.pts}pts ${T.tpm} threes ${T.reb}reb ${T.ast}ast ${T.stl}stl ${T.blk}blk ${T.to}to ${T.fgm}/${T.fga}fg ${T.ftm}/${T.fta}ft`:'none';
const since=(a,n)=>{ const d=addDays(today,-n); return a.filter(x=>x[0]>=d && x[0]<today); };
console.log('box scores through '+addDays(today,-1)+', windows counted back from '+today);
for(const n of process.argv.slice(2)){ const f=Object.entries(P).find(([i,v])=>v[0]===n); if(!f){ console.log(n,'NOT FOUND'); continue; } const [id,v]=f; const a=(G[id]||[]).slice().sort((x,y)=>y[0].localeCompare(x[0]));
 const dep=(D.t[v[1]]||[]).map((arr,i)=>{ const k=arr.indexOf(id); return k>=0?POS[i]+(k+1):null; }).filter(Boolean).join(' ');
 const sl=(SC.stats||{})[id];
 console.log('\n== '+n+' | '+v[1]+' '+v[2]+' | depth '+dep+' | news '+JSON.stringify(N[id]?{st:N[id].st,part:N[id].part,ret:N[id].ret,note:N[id].note}:null));
 console.log(' season: '+(sl?`${sl[1]}g | avg ${sl[2]}min ${sl[8]}pts ${sl[7]} threes ${sl[9]}reb ${sl[10]}ast ${sl[11]}stl ${sl[12]}blk ${sl[13]}to ${sl[4]?Math.round(sl[3]/sl[4]*100):0}fg ${sl[6]?Math.round(sl[5]/sl[6]*100):0}ft | tot about ${Math.round(sl[8]*sl[1])}pts ${Math.round(sl[7]*sl[1])} threes ${Math.round(sl[9]*sl[1])}reb ${Math.round(sl[10]*sl[1])}ast ${Math.round(sl[11]*sl[1])}stl ${Math.round(sl[12]*sl[1])}blk ${Math.round(sl[13]*sl[1])}to`:'none'));
 console.log(' last 30d (box): '+fmt(agg(since(a,30))));
 console.log(' last 14d: '+fmt(agg(since(a,14))));
 console.log(' last 7d : '+fmt(agg(since(a,7))));
 console.log(' log: '+a.slice(0,8).map(x=>x[0].slice(5)+' '+x[1]+'m '+x[7]+'p '+x[6]+'th '+x[8]+'r '+x[9]+'a '+x[10]+'s '+x[11]+'b '+x[12]+'to'+(x[13]?' S':'')+(x[14]&&x[14]!==v[1]?' ('+x[14]+')':'')).join(' | '));
}
if(process.env.TEAM){ const t=process.env.TEAM, day=process.env.DAY; console.log('\n'+t+' box '+day+': '+Object.entries(P).filter(([i,v])=>(G[i]||[]).some(x=>x[0]===day && (x[14]?x[14]===t:v[1]===t))).map(([i,v])=>{ const x=G[i].find(x=>x[0]===day); return v[0]+' '+x[1]+'m'+(x[13]?'S':''); }).join(', ')); }

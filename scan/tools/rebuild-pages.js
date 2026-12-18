// Rebuild scan pages from last night's pages plus only the lines that changed. Built Dec 18 2026 with version 26.54.
// Why. Copying every line of the Yahoo scan out of the tab by hand is slow, so the nightly scan types only the changed lines and copies the rest from the
// night before. That was done with a throwaway script each night, matched on the four character line checksum, and twice a new line shared a checksum with
// an old line that said something else (Dec 6, a new S line and an old P line. Dec 17, a new S line and an old X line, both v4iv).
// This tool matches a line on three things together, its type, its checksum and a second five character hash of the whole line, so an old line is only
// reused when it is the very same line. Every rebuilt line is checked against its own checksum, and the E line count and total are checked at the end.
// Nothing is written unless every check passes. It never changes the scanner or the ingest.
// Steps
//   1. node rebuild-pages.js keys <folder with last night's page files>
//        prints one line of javascript. Run it in the Yahoo tab after NCWSCAN.run has finished. It loads the old line keys into the tab
//   2. node rebuild-pages.js tab
//        prints the javascript that builds the changed line list in the tab. Run it. It answers with how many lines are new and how many pages there are
//   3. For each page k from 0, run  NCWMAN.show(k)  in the tab and read the page text. Save every line after the heading, exactly as shown,
//        into man1.txt, man2.txt and so on. A line is either a full scan line or a token like K12 or K12x40 (40 old lines starting at old line 12)
//   4. node rebuild-pages.js build <folder with last night's page files> <man files in order> --out <tonight's folder>
//        writes page1.txt and so on there, then prints rebuild ok. Run ingest on those files as usual
const fs=require('fs'), path=require('path');
const ck=s=>{ let h=2166136261; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619); } return ('000'+((h>>>0)%1679616).toString(36)).slice(-4); };
const h2=s=>{ let h=5381; for(let i=0;i<s.length;i++){ h=(((h<<5)+h)^s.charCodeAt(i))|0; } return ('0000'+((h>>>0)%60466176).toString(36)).slice(-5); };
const keyOf=l=>l.slice(0,l.indexOf('|'))+l.slice(l.lastIndexOf('|')+1)+h2(l);
const split=t=>t.split('~').map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
const readOld=dir=>{ const fl=fs.readdirSync(dir).filter(f=>/^page\d+\.txt$/.test(f)).sort((a,b)=>parseInt(a.slice(4))-parseInt(b.slice(4))); if(!fl.length){ console.log('no page files in '+dir); process.exit(1); }
  return fl.map(f=>split(fs.readFileSync(path.join(dir,f),'utf8'))).reduce((a,b)=>a.concat(b),[]).filter(s=>/^[A-Z]\d?\|/.test(s)); };
const TAB="window.NCWMAN=(()=>{const L=window.__ncw.lines,O=window.__ncwOld||[],ix=new Map();O.forEach((k,i)=>{if(!ix.has(k))ix.set(k,i)});const h2=s=>{let h=5381;for(let i=0;i<s.length;i++){h=(((h<<5)+h)^s.charCodeAt(i))|0}return ('0000'+((h>>>0)%60466176).toString(36)).slice(-5)};const keyOf=l=>l.slice(0,l.indexOf('|'))+l.slice(l.lastIndexOf('|')+1)+h2(l);const M=[];let run=null;L.forEach(l=>{const i=ix.get(keyOf(l));if(i!=null&&l[0]!=='E'){if(run&&run[0]+run[1]===i)run[1]++;else{run=[i,1];M.push(run)}}else{run=null;M.push(l)}});const items=M.map(m=>Array.isArray(m)?('K'+m[0]+(m[1]>1?'x'+m[1]:'')):m);const pages=[];let cur=[],size=0;items.forEach(t=>{if(size+t.length>11000&&cur.length){pages.push(cur);cur=[];size=0}cur.push(t);size+=t.length+3});if(cur.length)pages.push(cur);return {items,pages,show:k=>{const pg=pages[k];if(!pg)return 'no page '+k;document.title='NCW changed lines page '+(k+1)+' of '+pages.length;document.body.innerHTML='<article><h1>NCW changed lines page '+(k+1)+' of '+pages.length+'</h1><pre id=\"ncwout\" style=\"white-space:pre-wrap;font:12px monospace\"></pre></article>';document.getElementById('ncwout').textContent=pg.join(' ~\\n')+' ~';return 'page '+(k+1)+' of '+pages.length+', '+pg.length+' items'}}})(); JSON.stringify({lines:window.__ncw.lines.length,items:NCWMAN.items.length,typed:NCWMAN.items.filter(t=>!/^K\\d/.test(t)).length,pages:NCWMAN.pages.length})";
const a=process.argv.slice(2), mode=a[0];
if(mode==='keys'){ const old=readOld(a[1]); console.log("window.__ncwOld="+JSON.stringify(old.filter(l=>l[0]!=='E').map(keyOf))+"; 'old keys '+window.__ncwOld.length"); }
else if(mode==='tab'){ console.log(TAB); }
else if(mode==='build'){ const oi=a.indexOf('--out'); if(oi<0 || !a[oi+1]){ console.log('give --out and the folder for tonight'); process.exit(1); }
  const outDir=a[oi+1], files=a.slice(2,oi); if(!files.length){ console.log('give the man files in order'); process.exit(1); }
  const old=readOld(a[1]).filter(l=>l[0]!=='E'), items=files.map(f=>split(fs.readFileSync(f,'utf8'))).reduce((x,y)=>x.concat(y),[]), lines=[], bad=[]; let copied=0;
  items.forEach((t,n)=>{ const m=t.match(/^K(\d+)(?:x(\d+))?$/);
    if(m){ const s=+m[1], c=m[2]?+m[2]:1; for(let i=s;i<s+c;i++){ if(!old[i]){ bad.push('item '+(n+1)+' names old line '+i+' and last night has only '+old.length); break; } lines.push(old[i]); copied++; } }
    else if(/^[A-Z]\d?\|/.test(t)) lines.push(t); else bad.push('item '+(n+1)+' is neither a scan line nor a token, '+t.slice(0,40)); });
  const body=lines.filter(l=>!(l[0]==='E' && l[1]==='|')), end=lines.find(l=>l[0]==='E' && l[1]==='|');
  body.forEach((l,i)=>{ const k=l.lastIndexOf('|'); if(ck(l.slice(0,k))!==l.slice(k+1)) bad.push('line '+(i+1)+' fails its checksum, read it again, '+l.slice(0,60)); });
  if(!end) bad.push('the E line is missing');
  else { const e=end.split('|'); if(+e[1]!==body.length) bad.push('the scan has '+e[1]+' lines and the rebuild has '+body.length); else if(ck(body.join(''))!==e[2]) bad.push('the lines are out of order, doubled or one is wrong, the E total does not match'); }
  if(bad.length){ console.log('REBUILD FAILED, nothing written.'); bad.slice(0,12).forEach(b=>console.log('  '+b)); process.exit(1); }
  if(!fs.existsSync(outDir)) fs.mkdirSync(outDir,{recursive:true});
  const all=body.concat([end]), pages=[]; let cur=[], size=0; all.forEach(l=>{ if(size+l.length>11000 && cur.length){ pages.push(cur); cur=[]; size=0; } cur.push(l); size+=l.length+3; }); if(cur.length) pages.push(cur);
  pages.forEach((pg,i)=>fs.writeFileSync(path.join(outDir,'page'+(i+1)+'.txt'),pg.join(' ~\n')+' ~\n'));
  console.log('rebuild ok, '+body.length+' lines plus E, '+copied+' copied from last night, '+(body.length-copied)+' new, every line checksum and the E total match, '+pages.length+' page files written to '+outDir); }
else console.log('use keys, tab or build, see the top of this file');

import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:800,height:500,deviceScaleFactor:1,mobile:false});
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
await c.eval('document.getElementById("modeSeg").querySelector(\'[data-m="0"]\').click();document.getElementById("wSeed").value="1234";document.getElementById("btnPlay").click();');
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(2500);
console.log(await c.eval(`(()=>{
  const g=SC.G, w=g.world, B=SC.B, p=g.player;
  const bx=Math.round(p.x), bz=Math.round(p.z);
  const gy=w.topSolidY(bx,bz)+1;
  // 清出一块空地
  for(let x=-4;x<=4;x++) for(let z=-4;z<=4;z++) for(let y=0;y<8;y++) w.setBlock(bx+x,gy+y,bz+z,0);
  const cx=Math.floor(bx/16), cz=Math.floor(bz/16);
  const sy=gy>>5;
  const measure=()=>{ let n=0; const m=w.buildMesh(cx,cz,sy); if(m&&!m.empty){ for(const part of [m.opaque,m.water]) if(part) n+=part.len; } return n; };
  const base=measure();
  const rows=[];
  for(const d of B.defs){
    if(!d || d.en==='air' || d.model==='liquid') continue;
    const X=bx, Z=bz, Y=gy;
    w.setBlock(X,Y,Z,d.id);
    const withBlk=measure();
    w.setBlock(X,Y,Z,0);
    const diff=withBlk-base;
    rows.push({en:d.en, model:d.model||'cube', bytes:diff});
  }
  measure();
  const bad=rows.filter(r=>r.bytes<=0);
  return '总方块(非空气/非流体):'+rows.length+'\\n零几何(放置后完全看不见): '+(bad.length?bad.map(r=>r.en+'('+r.model+')').join(', '):'无')+
    '\\n几何偏少(<200B)的: '+rows.filter(r=>r.bytes>0&&r.bytes<200).map(r=>r.en+'('+r.model+','+r.bytes+'B)').join(', ');
})()`));
c.close();

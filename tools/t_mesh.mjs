import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
c.on(m=>{ if(m.method==='Runtime.exceptionThrown') console.log('EXC',m.params.exceptionDetails.exception?.description); });
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:960,height:600,deviceScaleFactor:1,mobile:false});
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
// 固定种子，保证两次运行生成完全相同的地形
await c.eval(`document.getElementById("wSeed").value="12345";document.getElementById("wName").value="meshref";
  document.getElementById("typeSeg").querySelector('[data-t="0"]').click();document.getElementById("btnPlay").click();`);
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(1500);
const out=await c.eval(`(()=>{
  const w=SC.G.world, p=SC.G.player;
  const cx0=Math.floor(p.x/16), cz0=Math.floor(p.z/16);
  // 让光照先结算，网格才有确定的顶点数据
  let guard=0; while(w.lightQueue && w.lightQueue.length && guard++<4000) w.drainLights(400);
  w.flushLightDirty();
  guard=0; while(w.lightQueue && w.lightQueue.length && guard++<4000) w.drainLights(400);
  const t0=performance.now();
  let h=2166136261, bytes=0, secs=0;
  for(let dz=-4;dz<=4;dz++) for(let dx=-4;dx<=4;dx++){
    const cx=cx0+dx, cz=cz0+dz;
    const ch=w.getChunk(cx,cz,false); if(!ch) continue;
    if(!ch.generated) w.generateChunk(ch);
    for(let s=0;s<4;s++){
      const m=w.buildMesh(cx,cz,s);
      if(!m || m.empty) continue;
      secs++;
      for(const part of [m.opaque,m.water]){
        if(!part) continue;
        const d=part.data;
        bytes+=part.len;
        for(let i=0;i<part.len;i++){ h^=d[i]; h=Math.imul(h,16777619); }
      }
    }
  }
  return JSON.stringify({hash:(h>>>0).toString(16), bytes, secs, ms:Math.round(performance.now()-t0)});
})()`);
console.log(process.argv[2]||'', out);
c.close();

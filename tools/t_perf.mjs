import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
c.on(m=>{ if(m.method==='Runtime.exceptionThrown') console.log('EXC',(m.params.exceptionDetails.exception?.description||'').split('\n')[0]); });
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:2,mobile:false});
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
await c.eval(`document.getElementById("modeSeg").querySelector('[data-m="0"]').click();
  document.getElementById("wSeed").value="4242";
  document.getElementById("qSeg").querySelector('[data-q="2"]').click();
  document.getElementById("btnPlay").click();`);
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(6000);   // 让地形/光照/网格都稳定下来
console.log(process.argv[2]||'', await c.eval(`(()=>{
  const R=SC.R,g=SC.G;
  R.scaleMul=1; R.applySettings(); R.resize();
  for(let i=0;i<5;i++) R.render(g);              // 预热
  const t0=performance.now();
  for(let i=0;i<24;i++) R.render(g);
  const ms=(performance.now()-t0)/24;
  return JSON.stringify({msPerFrame:+ms.toFixed(2), canvas:R.canvas.width+'x'+R.canvas.height,
    scene:R.w+'x'+R.h, mpix:+((R.w*R.h)/1e6).toFixed(2), dpr:+((R.canvas.width/R.canvas.clientWidth)).toFixed(2)});
})()`));
c.close();

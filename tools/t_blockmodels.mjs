import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
const errs=[];
c.on(m=>{ if(m.method==='Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description||'').split('\n')[0]); });
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
await c.eval('document.getElementById("modeSeg").querySelector(\'[data-m="0"]\').click();document.getElementById("wSeed").value="909";document.getElementById("btnPlay").click();');
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(2500);
const list=process.env.MODELS?process.env.MODELS.split(','):['torch','campfire','chest','furnace','workbench','cobblestone_stairs','marble_slab','snow','flower_red','water','glass'];
console.log(await c.eval(`(()=>{const g=SC.G,w=g.world,p=g.player,B=SC.B;
 const bx=Math.round(p.x), bz=Math.round(p.z), gy=w.topSolidY(bx,bz)+1;
 // 清空一块场地，免得被树挡住
 for(let x=-14;x<=14;x++) for(let z=-10;z<=10;z++){
   for(let y=0;y<12;y++) w.setBlock(bx+x,gy+y,bz+z,0);
   w.setBlock(bx+x,gy-1,bz+z,B.byEn.granite.id);
 }
 const names=${JSON.stringify(list)};
 const report=[];
 names.forEach((n,i)=>{
   const def=B.byEn[n];
   if(!def){ report.push(n+'=NO_DEF'); return; }
   const x=bx-((names.length-1)/2|0)+i*2, z=bz-4;
   const okW=w.setBlock(x,gy,z,def.id);
   report.push(n+'@'+(typeof okW==='number'?'id'+okW:'?')+' model='+(def.model||'cube')+' tile='+B.faceTile(def,4));
 });
 p.x=bx+0.5; p.z=bz+7.5; p.y=gy+3.2; p.yaw=0; p.pitch=-0.30; g.camMode=0;
 return report.join('\\n');})()`));
await sleep(3500);
await c.eval('SC.R.scaleMul=1;SC.R.applySettings();SC.R.resize();');
await sleep(1500);
await c.shot(process.argv[2]||'tools/out/models.png');
console.log('shot');
console.log('errs', errs.length?errs:'none');
c.close();

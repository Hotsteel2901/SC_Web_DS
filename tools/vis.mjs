// Visual diagnostic harness: fixed seed, scripted poses, PNG output.
import { connect, sleep } from './cdp.mjs';
import path from 'node:path';
const BASE='http://127.0.0.1:8099/index.html';
const OUT='out/';
const c=await connect(9222);
const errs=[];
c.on(m=>{
  if(m.method==='Runtime.exceptionThrown') errs.push('EXC '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text));
  if(m.method==='Runtime.consoleAPICalled' && m.params.type==='error') errs.push('ERR '+m.params.args.map(a=>a.value||a.description).join(' '));
  if(m.method==='Log.entryAdded' && m.params.entry.level==='error') errs.push('LOG '+m.params.entry.text);
});
await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
export async function crisp(){
  await c.eval('(()=>{const R=SC.R,G=SC.G; SC.settings.quality=3; SC.settings.scale=100; SC.applySettings&&SC.applySettings(); R.applySettings(); R.scaleMul=1; R.resize(); G.lastAdapt=1e15; window.__crisp=setInterval(()=>{ if(R.scaleMul!==1){R.scaleMul=1;R.resize();} G.lastAdapt=1e15; },800); })()');
  await sleep(300);
}
export async function boot(seed='grassland'){
  await c.go(BASE);
  await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
  await c.eval('(()=>{const s=document.getElementById("wSeed"); if(s) s.value='+JSON.stringify(String(seed))+'; const n=document.getElementById("wName"); if(n) n.value="视觉测试"; })()');
  await c.eval('document.getElementById("btnPlay").click()');
  const ok=await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
  if(!ok) throw new Error('world did not start');
  await sleep(1500);
  await crisp();
}
export async function pose(o={}){
  const js='(()=>{const G=SC.G,p=G.player,w=G.world;'+
    (o.x!==undefined?'p.x='+o.x+';':'')+
    (o.z!==undefined?'p.z='+o.z+';':'')+
    (o.y!==undefined?'p.y='+o.y+';':'')+
    (o.yaw!==undefined?'p.yaw='+o.yaw+';':'')+
    (o.pitch!==undefined?'p.pitch='+o.pitch+';':'')+
    (o.time!==undefined?'w.timeOfDay='+o.time+';':'')+
    (o.fov?'G.camera.fov='+o.fov+';':'')+
    'p.vx=p.vy=p.vz=0;'+
    'document.querySelectorAll("#hud,#crosshair,#statusbar,.toast").forEach(e=>e.style.display="'+(o.hud?'block':'none')+'");'+
    'const __hb=document.getElementById("hotbar"); if(__hb) __hb.style.display="'+(o.hud?'flex':'none')+'";'+
    'return true;})()';
  await c.eval(js);
  await sleep(700);
  /* gravity moves the player during the settle wait; re-apply the pose so the
     screenshot is framed exactly where asked */
  if(o.x!==undefined||o.y!==undefined||o.z!==undefined||o.pitch!==undefined||o.yaw!==undefined){
    const js2='(()=>{const G=SC.G,p=G.player;'+ 
      (o.x!==undefined?'p.x='+o.x+';':'')+
      (o.y!==undefined?'p.y='+o.y+';':'')+
      (o.z!==undefined?'p.z='+o.z+';':'')+
      (o.yaw!==undefined?'p.yaw='+o.yaw+';':'')+
      (o.pitch!==undefined?'p.pitch='+o.pitch+';':'')+
      'p.vx=p.vy=p.vz=0; return true;})()';
    await c.eval(js2);
    await sleep(80);
  }
}
export async function shot(name,clip){
  const p=path.join(OUT,name+'.png');
  const fs=await import('node:fs'); fs.mkdirSync(path.dirname(p),{recursive:true});
  const args=clip?{format:'png',clip:{...clip,scale:clip.scale||1}}:{format:'png'};
  const r=await c.send('Page.captureScreenshot',args);
  fs.writeFileSync(p,Buffer.from(r.data,'base64'));
  return p;
}
export async function ev(expr){ return c.eval(expr); }
export { c, errs };

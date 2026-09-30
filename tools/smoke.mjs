import { connect, sleep } from './cdp.mjs';
const URL='http://127.0.0.1:8099/index.html';
const c=await connect(9222);
const errs=[];
c.on(m=>{
  if(m.method==='Runtime.exceptionThrown') errs.push('EXC '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text));
  if(m.method==='Runtime.consoleAPICalled' && m.params.type==='error') errs.push('ERR '+m.params.args.map(a=>a.value||a.description).join(' '));
  if(m.method==='Log.entryAdded' && m.params.entry.level==='error') errs.push('LOG '+m.params.entry.text);
});
await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
const t0=Date.now();
await c.go(URL);
const ok=await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
console.log('menu ready after', Date.now()-t0,'ms ->',ok);
console.log('webgl2:', await c.eval('(()=>{const g=document.createElement("canvas").getContext("webgl2");return !!g && g.getParameter(g.VERSION);})()'));
console.log('errs so far:', errs);
// start a world: click 开始
await c.eval('document.getElementById("btnPlay").click()');
const started=await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
console.log('world started ->', started, 'in', Date.now()-t0,'ms');
await sleep(2500);
await c.shot('tools/out/smoke.png');
console.log('fps:', await c.eval('SC.G.fps'), 'draws:', await c.eval('SC.R.stats.draws'));
console.log('ALL ERRS:', errs);
c.close();

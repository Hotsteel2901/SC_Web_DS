/* 线上发布版本冒烟：自动发现 release 目录 -> 建世界 -> 捕获指针拖动 -> 断言
   用法: node tools/t_live.mjs [play页URL] */
import { connect, sleep } from './cdp.mjs';
const PLAY = process.argv[2] || 'https://gamesvibe.app/play/NwKUBhhow0LiYfhXMnqCw';
const html = await (await fetch(PLAY)).text();
const m = html.match(/src="(https:\/\/apps\.gamesvibe\.app\/[^"]+\/_releases\/[^"]+\/)"/);
if(!m) throw new Error('未在播放页找到 release 目录');
const BASE = m[1];
console.log('release:', BASE);

const c = await connect(9222);
const errs = [];
c.on(e=>{
  if(e.method==='Runtime.exceptionThrown') errs.push('EXC '+(e.params.exceptionDetails.exception?.description||'').split('\n')[0]);
  if(e.method==='Network.responseReceived' && e.params.response.status>=400 && !/favicon/.test(e.params.response.url))
    errs.push('HTTP '+e.params.response.status+' '+e.params.response.url.slice(0,110));
});
await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
await c.send('Page.navigate',{url:BASE+'index.html'});
let pass=0, fail=0;
const chk=(n,g,w)=>{const ok=JSON.stringify(g)===JSON.stringify(w);console.log((ok?'  PASS ':'  FAIL ')+n+' = '+JSON.stringify(g)+(ok?'':' want '+JSON.stringify(w)));ok?pass++:fail++;};
chk('菜单就绪', await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000), true);
chk('WebGL2', await c.eval('!!document.createElement("canvas").getContext("webgl2")'), true);
await c.eval('document.getElementById("modeSeg").querySelector(\'[data-m="0"]\').click();document.getElementById("wSeed").value="2024";document.getElementById("btnPlay").click();');
chk('建世界', await c.waitFor('window.SC&&SC.G&&SC.G.started',180000), true);
await sleep(3000);
chk('材质 LUT 已启用', await c.eval('!!SC.R.texRough && SC.R.tileCount>100'), true);
chk('SSAO u_active = 半分辨率', await c.eval(`(()=>{const R=SC.R,g=R.gl;R.render(SC.G);
  const u=g.getUniform(R.prog.ssao.p,g.getUniformLocation(R.prog.ssao.p,'u_active'));
  return u[0]===(R.w>>1) && u[1]===(R.h>>1);})()`), true);
await c.key('KeyE','e',69); await sleep(900);
chk('物品栏打开', await c.eval('SC.UI.open'), 'screen-inv');
chk('指针已捕获', await c.eval('!!document.pointerLockElement'), true);
chk('虚拟光标可见', await c.eval('document.getElementById("vcursor").classList.contains("on")'), true);
const r=(s,i)=>c.eval(`(()=>{const e=document.querySelectorAll('${s}')[${i}];const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2};})()`);
const inv=i=>c.eval(`(s=>s?s.id+':'+s.count:null)(SC.G.player.inv[${i}])`);
await c.eval('SC.UI.LONG_PRESS=100000');
const a=await r('#invHot .slot',0), b=await r('#invMain .slot',20);
await c.eval(`SC.UI.vmouse.x=${a.x};SC.UI.vmouse.y=${a.y};SC.UI.vmouseMove(0,0);"ok"`); await sleep(120);
await c.mouse('mousePressed',700,400,{button:'left',clickCount:1,buttons:1}); await sleep(150);
await c.eval(`SC.UI.vmouse.x=${b.x};SC.UI.vmouse.y=${b.y};SC.UI.vmouseMove(0,0);"ok"`); await sleep(150);
await c.mouse('mouseReleased',700,400,{button:'left',clickCount:1,buttons:0}); await sleep(400);
chk('捕获指针下拖动: 源格空', await inv(0), null);
chk('捕获指针下拖动: 目标格收到', await inv(30), 'grass:64');
// 十字模型（火把）真的会被画出来 —— 同帧逐像素 A/B
chk('火把等 cross 模型可渲染', await c.eval(`(()=>{
  const g=SC.G,w=g.world,B=SC.B,p=g.player,R=SC.R,gl=R.gl;
  const bx=Math.round(p.x), bz=Math.round(p.z), gy=w.topSolidY(bx,bz)+1;
  for(let x=-4;x<=4;x++) for(let z=-4;z<=4;z++){ for(let y=0;y<6;y++) w.setBlock(bx+x,gy+y,bz+z,0); w.setBlock(bx+x,gy-1,bz+z,B.byEn.granite.id); }
  p.x=bx+0.5; p.z=bz+2.5; p.y=gy+1; p.yaw=0; p.pitch=0; g.camMode=0;
  const cx=Math.floor(bx/16), cz=Math.floor(bz/16), sy=gy>>5;
  const rebuild=()=>{const m=w.buildMesh(cx,cz,sy); if(m&&!m.empty) R.uploadSection(cx,cz,sy,m);};
  const cw=R.canvas.width, ch=R.canvas.height;
  const grab=()=>{const b=new Uint8Array(cw*ch*4); gl.readPixels(0,0,cw,ch,gl.RGBA,gl.UNSIGNED_BYTE,b); return b;};
  w.setBlock(bx,gy,bz-2,0); rebuild(); R.render(g); const A=grab();
  w.setBlock(bx,gy,bz-2,B.byEn.torch.id); rebuild(); R.render(g); const Bd=grab();
  let n=0; for(let i=0;i<cw*ch;i++){const j=i*4;
    const d=(Math.abs(A[j]-Bd[j])+Math.abs(A[j+1]-Bd[j+1])+Math.abs(A[j+2]-Bd[j+2]))/3; if(d>6) n++;}
  return n;})()`) > 100, true);
chk('风力 u_sway 是有限值', await c.eval('isFinite(SC.G.sway) && SC.G.sway>0'), true);
// 长按分组
await c.eval('SC.UI.setScreen(null)'); await sleep(200);
await c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',code:'KeyE',key:'e',windowsVirtualKeyCode:69,nativeVirtualKeyCode:69});
await c.send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyE',key:'e',windowsVirtualKeyCode:69,nativeVirtualKeyCode:69});
await sleep(700);
chk('物品栏打开(分组测试)', await c.eval('SC.UI.open'), 'screen-inv');
await c.eval('SC.UI.LONG_PRESS=200');
const sa=await c.eval(`(()=>{const e=document.querySelectorAll('#invHot .slot')[2];const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2};})()`);
await c.eval(`SC.UI.vmouse.x=${sa.x};SC.UI.vmouse.y=${sa.y};SC.UI.vmouseMove(0,0);"ok"`); await sleep(120);
await c.mouse('mousePressed',700,400,{button:'left',clickCount:1,buttons:1}); await sleep(420);
await c.mouse('mouseReleased',700,400,{button:'left',clickCount:1,buttons:0}); await sleep(300);
chk('长按进入分组且物品留在原格', await c.eval(`!!SC.UI.split && !!SC.G.player.inv[2]`), true);
chk('分组红框已亮', await c.eval(`document.querySelectorAll('#invHot .slot')[2].classList.contains('red')`), true);
await c.eval('SC.UI.splitCancel()'); await sleep(200);
chk('取消分组', await c.eval('!!SC.UI.split'), false);
chk('创造物品面板可用', await c.eval(`document.querySelectorAll('#creativeGrid .cslot').length>100`), true);
await c.eval('SC.UI.setScreen(null)'); await sleep(300);
// 按住 Alt 释放鼠标
await c.click(640,300); await sleep(500);
chk('回到游戏锁定', await c.eval('document.pointerLockElement?1:0'), 1);
await c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',code:'AltLeft',key:'Alt',windowsVirtualKeyCode:18,nativeVirtualKeyCode:18}); await sleep(400);
chk('按住 Alt 释放鼠标', await c.eval('SC.UI.holdFree && !document.pointerLockElement'), true);
await c.send('Input.dispatchKeyEvent',{type:'keyUp',code:'AltLeft',key:'Alt',windowsVirtualKeyCode:18,nativeVirtualKeyCode:18}); await sleep(500);
chk('松开 Alt 重新锁定', await c.eval('!!document.pointerLockElement && !SC.UI.holdFree'), true);
// 音频基础设施
chk('音频引擎就绪', await c.eval('(()=>{SC.AU.init();return !!(SC.AU.comp&&SC.AU.revIn&&SC.AU.delayIn&&SC.AU.music);})()'), true);
chk('无异常', errs.length, 0);
if(errs.length) console.log(errs.slice(0,5));
console.log('\n'+pass+' 通过 / '+fail+' 失败');
c.close();
process.exit(fail?1:0);

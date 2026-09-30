import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
const errs=[];
c.on(m=>{ if(m.method==='Runtime.exceptionThrown') errs.push('EXC '+(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)); });
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
let pass=0, fail=0;
function chk(name, got, want){
  const ok=JSON.stringify(got)===JSON.stringify(want);
  console.log((ok?'  PASS ':'  FAIL ')+name+'  got='+JSON.stringify(got)+(ok?'':'  want='+JSON.stringify(want)));
  ok?pass++:fail++;
}
async function boot(vmouse, creative=0){
  await c.go("http://127.0.0.1:8099/index.html");
  await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
  await c.eval(`SC.settings.vmouse=${vmouse};SC.settings.vmouseSens=100;
    document.getElementById("modeSeg").querySelector('[data-m="${creative}"]').click();
    document.getElementById("btnPlay").click();`);
  await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
  await sleep(1200);
  await c.key('KeyE','e',69); await sleep(400);
}
const r=(sel,i)=>c.eval(`(()=>{const e=document.querySelectorAll('${sel}')[${i}];if(!e)return null;const b=e.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})()`);
const inv=i=>c.eval(`(s=>s?s.id+':'+s.count:null)(SC.G.player.inv[${i}])`);
const hand=()=>c.eval(`SC.UI.hand?SC.UI.hand.item.id+':'+SC.UI.hand.item.count:null`);
const slow=()=>c.eval('SC.UI.LONG_PRESS=100000;"ok"');   // CDP+SwiftShader makes every gesture slow; disable long-press for the quick tests
const split=()=>c.eval('SC.UI.LONG_PRESS=200;"ok"');

console.log('=== A. 真实光标：按住拖到目标格释放 ===');
await boot(0); await slow();
chk('打开物品栏', await c.eval('SC.UI.open'), 'screen-inv');
chk('未捕获鼠标', await c.eval('document.pointerLockElement?1:0'), 0);
let a=await r('#invHot .slot',0), b=await r('#invMain .slot',20);
await c.drag(a.x,a.y,b.x,b.y,4); await sleep(200);
chk('源格已空', await inv(0), null);
chk('目标格收到', await inv(30), 'grass:64');
chk('手已清空', await hand(), null);

console.log('=== B. 轻点拿起 → 再点放下（粘手模式仍然可用） ===');
a=await r('#invMain .slot',20); b=await r('#invMain .slot',21);
await c.click(a.x,a.y); await sleep(180);
chk('轻点后在手', await hand(), 'grass:64');
chk('源格空', await inv(30), null);
await c.click(b.x,b.y); await sleep(180);
chk('再点放下', await inv(31), 'grass:64');
chk('手清空', await hand(), null);

console.log('=== C. 拖到别的物品上 = 交换 ===');
a=await r('#invMain .slot',0);      // inv10 chest:64
b=await r('#invMain .slot',21);     // inv31 grass:64
await c.drag(a.x,a.y,b.x,b.y,4); await sleep(200);
chk('目标变成箱子', await inv(31), 'chest:64');
chk('草方块回到源格', await inv(10), 'grass:64');

console.log('=== D. 拖到面板空白 → 回原位；原地轻点 → 粘手 ===');
a=await r('#invMain .slot',2);      // inv12 snow_block:64
await c.drag(a.x,a.y,a.x,a.y,3); await sleep(200);
chk('原地轻点=粘手', await hand(), 'snow_block:64');
await c.drag(a.x,a.y,700,175,4); await sleep(220);   // 面板顶部空白
chk('拖到空白回原位', await inv(12), 'snow_block:64');
chk('手清空', await hand(), null);

console.log('=== E. 长按 = 原版分组模式（细节见 t_split） ===');
await split();
a=await r('#invHot .slot',2);       // inv2 granite:64
await c.move(a.x,a.y); await c.down(a.x,a.y); await sleep(420);
chk('长按后物品留在原格', await inv(2), 'granite:64');
chk('进入分组模式', await c.eval('!!SC.UI.split'), true);
chk('手上没有物品', await hand(), null);
await c.up(a.x,a.y); await sleep(200);
await c.eval('SC.UI.splitCancel()'); await sleep(150);
chk('取消后仍在原格', await inv(2), 'granite:64');

console.log('=== F. 右键抓取 = 拿一半 ===');
a=await r('#invMain .slot',3);      // inv13 brick:64
await c.move(a.x,a.y); await c.down(a.x,a.y,'right'); await sleep(180);
chk('右键拿一半', await hand(), 'brick:32');
chk('源格留一半', await inv(13), 'brick:32');
await c.up(a.x,a.y,'right'); await sleep(220);
chk('原地右键释放=仍在手（半叠）', await hand(), 'brick:32');
chk('源格留一半', await inv(13), 'brick:32');
await c.click(a.x,a.y); await sleep(200);
chk('点回原格合并满叠', await inv(13), 'brick:64');
chk('手清空', await hand(), null);

console.log('=== G. 内置鼠标：捕获 + 虚拟光标拖动 ===');
await c.eval('SC.UI.setScreen(null)'); await sleep(200);
await boot(1); await slow();
chk('已捕获指针', await c.eval('document.pointerLockElement?document.pointerLockElement.tagName:null'), 'CANVAS');
chk('vmouse.locked', await c.eval('SC.UI.vmouse.locked'), true);
chk('虚拟光标可见', await c.eval('document.getElementById("vcursor").classList.contains("on")'), true);
const p0=await c.eval('[SC.UI.vmouse.x,SC.UI.vmouse.y]');
for(let i=0;i<4;i++){ await c.mouse('mouseMoved',600+i*50,380+i*25,{button:'none',buttons:0}); await sleep(40); }
const p1=await c.eval('[SC.UI.vmouse.x,SC.UI.vmouse.y]');
chk('虚拟光标跟随移动', p1[0]!==p0[0] && p1[1]!==p0[1], true);
const va=await r('#invHot .slot',0), vb=await r('#invMain .slot',12);
await c.eval(`SC.UI.vmouse.x=${va.x};SC.UI.vmouse.y=${va.y};SC.UI.vmouseMove(0,0);"ok"`); await sleep(80);
await c.mouse('mousePressed',700,400,{button:'left',clickCount:1,buttons:1}); await sleep(120);
chk('虚拟光标抓起', await hand(), 'grass:64');
await c.eval(`SC.UI.vmouse.x=${vb.x};SC.UI.vmouse.y=${vb.y};SC.UI.vmouseMove(0,0);"ok"`); await sleep(120);
await c.mouse('mouseReleased',700,400,{button:'left',clickCount:1,buttons:0}); await sleep(220);
chk('虚拟光标放下', await inv(22), 'grass:64');
chk('手清空', await hand(), null);

console.log('=== H. `` 释放 / 重新捕获 / 脱离后仍可用真实光标 ===');
await c.key('Backquote','`',192); await sleep(320);
chk('已脱离捕获', await c.eval('document.pointerLockElement?1:0'), 0);
chk('标记 detached', await c.eval('SC.UI.vmouse.detached'), true);
chk('虚拟光标隐藏', await c.eval('document.getElementById("vcursor").classList.contains("on")'), false);
await c.key('Backquote','`',192); await sleep(420);
chk('重新捕获', await c.eval('document.pointerLockElement?document.pointerLockElement.tagName:null'), 'CANVAS');
await c.key('Backquote','`',192); await sleep(320);
const ra=await r('#invMain .slot',3), rb=await r('#invMain .slot',4);
await c.drag(ra.x,ra.y,rb.x,rb.y,4); await sleep(220);
chk('脱离后真实拖动仍可用', await inv(14), 'brick:64');
chk('钻石镐换到源格', await inv(13), 'diamond_pickaxe:1');

console.log('\n结果: '+pass+' 通过 / '+fail+' 失败');
console.log('EXCEPTIONS:', errs.length?errs:'none');
c.close();
process.exit(fail?1:0);

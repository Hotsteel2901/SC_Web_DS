import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
const errs=[];
c.on(m=>{ if(m.method==='Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description||'').split('\n')[0]); });
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
let pass=0,fail=0;
const chk=(n,g,w)=>{const ok=JSON.stringify(g)===JSON.stringify(w);console.log((ok?'  PASS ':'  FAIL ')+n+' = '+JSON.stringify(g)+(ok?'':' want '+JSON.stringify(w)));ok?pass++:fail++;};
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
await c.eval('SC.settings.vmouse=0;document.getElementById("modeSeg").querySelector(\'[data-m="0"]\').click();document.getElementById("wSeed").value="321";document.getElementById("btnPlay").click();');
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(1500);
const r=(s,i)=>c.eval(`(()=>{const e=document.querySelectorAll('${s}')[${i}];const b=e.getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2};})()`);
const inv=i=>c.eval(`(s=>s?s.id+':'+s.count:null)(SC.G.player.inv[${i}])`);
const keyDown=async(code,key,vk)=>c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',code,key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});
const keyUp=async(code,key,vk)=>c.send('Input.dispatchKeyEvent',{type:'keyUp',code,key,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});

console.log('=== 长按分组（原版行为） ===');
await c.key('KeyE','e',69); await sleep(400);
await c.eval('SC.UI.LONG_PRESS=220');
const a=await r('#invHot .slot',2);          // inv2 granite:64
await c.move(a.x,a.y); await c.down(a.x,a.y,'left'); await sleep(420);
chk('长按后物品仍在原格', await inv(2), 'granite:64');
chk('手上没有物品', await c.eval('SC.UI.hand?1:0'), 0);
chk('进入分组模式', await c.eval('!!SC.UI.split'), true);
chk('原格显示红框', await c.eval(`document.querySelectorAll('#invHot .slot')[2].classList.contains('red')`), true);
chk('出现分组提示', await c.eval(`document.getElementById('splitHint').classList.contains('on')`), true);
await c.up(a.x,a.y,'left'); await sleep(200);
chk('松手后仍在分组模式', await c.eval('!!SC.UI.split'), true);
// 点两个格子各放一个
const t1=await r('#invMain .slot',25), t2=await r('#invMain .slot',26);
await c.click(t1.x,t1.y); await sleep(200);
chk('第1格 +1', await inv(35), 'granite:1');
chk('源格 -1', await inv(2), 'granite:63');
await c.click(t2.x,t2.y); await sleep(200);
chk('第2格 +1', await inv(36), 'granite:1');
chk('源格再 -1', await inv(2), 'granite:62');
chk('仍在分组模式', await c.eval('!!SC.UI.split'), true);
// 再点红框那一格 = 取消分组
await c.click(a.x,a.y); await sleep(200);
chk('点红框取消分组', await c.eval('!!SC.UI.split'), false);
chk('取消后红框消失', await c.eval(`document.querySelectorAll('#invHot .slot')[2].classList.contains('red')`), false);
chk('源格数量不变(没有丢东西)', await inv(2), 'granite:62');
chk('手上也没有东西', await c.eval('SC.UI.hand?1:0'), 0);
// 单物品长按不进入分组
const s1=await r('#invMain .slot',0);        // inv10 chest:64 -> 换成单件
await c.eval('SC.G.player.inv[10]={id:"diamond",count:1}');
await c.move(s1.x,s1.y); await c.down(s1.x,s1.y,'left'); await sleep(420);
chk('单件长按不分组', await c.eval('!!SC.UI.split'), false);
await c.up(s1.x,s1.y,'left'); await sleep(200);
await c.eval('SC.UI.returnHand()'); await sleep(150);
await c.eval('SC.UI.setScreen(null)'); await sleep(300);

console.log('=== 按住 Alt 释放鼠标 ===');
await c.click(640,300); await sleep(500);        // 点画面重新锁定
chk('回到游戏且已锁定', await c.eval('document.pointerLockElement?document.pointerLockElement.tagName:null'), 'CANVAS');
await keyDown('AltLeft','Alt',18); await sleep(400);
chk('按住 Alt 后解除锁定', await c.eval('!!document.pointerLockElement'), false);
chk('holdFree 标记', await c.eval('SC.UI.holdFree'), true);
chk('显示提示', await c.eval(`document.getElementById('freeHint').classList.contains('on')`), true);
chk('游戏没有被暂停', await c.eval('SC.G.started && SC.UI.open===null'), true);
// 点击 HUD 快捷栏选择物品（真实点击，未锁定状态）
const hs=await r('#hotbar .slot',4);
await c.click(hs.x,hs.y); await sleep(250);
chk('点快捷栏可切换选中格', await c.eval('SC.G.player.hotbar'), 4);
await keyUp('AltLeft','Alt',18); await sleep(500);
chk('松开 Alt 重新锁定', await c.eval('document.pointerLockElement?document.pointerLockElement.tagName:null'), 'CANVAS');
chk('holdFree 清除', await c.eval('SC.UI.holdFree'), false);
chk('提示隐藏', await c.eval(`document.getElementById('freeHint').classList.contains('on')`), false);
chk('仍然在游戏中', await c.eval('SC.G.started && SC.UI.open===null'), true);
chk('无 JS 异常', errs.length, 0);
if(errs.length) console.log(errs.slice(0,4));
console.log('\n'+pass+' 通过 / '+fail+' 失败');
c.close();
process.exit(fail?1:0);

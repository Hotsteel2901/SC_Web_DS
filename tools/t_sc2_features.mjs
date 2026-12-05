import { connect, sleep } from './cdp.mjs';
const c = await connect(9222);
const errs = [];
c.on(m => {
  if (m.method === 'Runtime.exceptionThrown') errs.push('EXC ' + (m.params.exceptionDetails.exception?.description || '').split('\n')[0]);
});
await c.send('Page.enable');
await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await c.go('http://127.0.0.1:8099/index.html');
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))', 120000);

let pass = 0, fail = 0;
function chk(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log((ok ? '  PASS ' : '  FAIL ') + name + ' = ' + JSON.stringify(got) + (ok ? '' : ' want ' + JSON.stringify(want)));
  ok ? pass++ : fail++;
}

console.log('=== 1. 主菜单按钮对比度与本地化 ===');
chk('次级按钮文字为高亮色（非深黑）', await c.eval(`(()=>{
  const col = getComputedStyle(document.getElementById('btnNewWorld')).color;
  const m = col.match(/\\d+/g).map(Number);
  return (m[0]+m[1]+m[2])/3 > 200;
})()`), true);
chk('统计返回按钮已中文化', await c.eval(`document.getElementById('btnStatsClose').textContent.trim()`), '返回');

console.log('=== 2. 配方修复与原版新配方 ===');
await c.eval(`document.getElementById("modeSeg").querySelector('[data-m="2"]').click();document.getElementById("wSeed").value="sc2-test";document.getElementById("btnPlay").click();`);
await c.waitFor('window.SC&&SC.G&&SC.G.started', 180000);
await sleep(1500);
errs.length = 0;

chk('单根木棍不再误合成营火', await c.eval(`SC.B.findRecipe(['stick',null,null,null,null,null,null,null,null],3,3)`), null);
chk('3木棍+1煤炭 合成营火', await c.eval(`SC.B.findRecipe(['stick','stick','stick','coal',null,null,null,null,null],3,3)?.out`), 'campfire');
chk('3黑麦 合成面包', await c.eval(`SC.B.findRecipe(['rye','rye','rye',null,null,null,null,null,null],3,3)?.out`), 'bread');
chk('硫+硝石+煤 合成火药', await c.eval(`SC.B.findRecipe(['sulfur','saltpeter','coal',null,null,null,null,null,null],3,3)?.out`), 'gunpowder');
chk('弓配方生效', await c.eval(`SC.B.findRecipe([null,'stick','string','stick',null,'string',null,'stick','string'],3,3)?.out`), 'bow');
chk('箭配方生效', await c.eval(`SC.B.findRecipe(['cobblestone',null,null,'stick',null,null,'feather',null,null],3,3)?.out`), 'arrow');
chk('木门配方生效', await c.eval(`SC.B.findRecipe(['planks','planks',null,'planks','planks',null,'planks','planks',null],3,3)?.out`), 'wood_door');
chk('火药桶配方生效', await c.eval(`SC.B.findRecipe(['planks','iron_ingot','planks','planks','gunpowder','planks','planks','planks','planks'],3,3)?.out`), 'keg');
chk('铁胸甲配方生效', await c.eval(`SC.B.findRecipe(['iron_ingot',null,'iron_ingot','iron_ingot','iron_ingot','iron_ingot','iron_ingot','iron_ingot','iron_ingot'],3,3)?.out`), 'iron_chestplate');
chk('指南针配方生效', await c.eval(`SC.B.findRecipe([null,'iron_ingot',null,'iron_ingot','copper_ingot','iron_ingot',null,'iron_ingot',null],3,3)?.out`), 'compass');

console.log('=== 3. BFS 光照拆除与遮顶天空暗化 ===');
chk('火把放置提亮与拆除归零', await c.eval(`(()=>{
  const w=SC.G.world, B=SC.B, p=SC.G.player;
  const x=Math.floor(p.x)+4, z=Math.floor(p.z)+4, y=w.topSolidY(x,z)+2;
  w.setBlock(x,y,z,B.byEn.torch.id); w.drainLights(2000);
  const lit=w.getBlk(x+1,y,z);
  w.setBlock(x,y,z,0); w.drainLights(2000);
  const dark=w.getBlk(x+1,y,z);
  return lit>=10 && dark===0;
})()`), true);
chk('加顶棚压暗天空光、拆棚恢复', await c.eval(`(()=>{
  const w=SC.G.world, B=SC.B, p=SC.G.player;
  const x=Math.floor(p.x)-5, z=Math.floor(p.z)-5, y=w.topSolidY(x,z)+2;
  for(let dx=-2;dx<=2;dx++) for(let dz=-2;dz<=2;dz++) w.setBlock(x+dx,y+3,z+dz,B.byEn.granite.id);
  w.drainLights(4000);
  const under=w.getSky(x,y,z);
  for(let dx=-2;dx<=2;dx++) for(let dz=-2;dz<=2;dz++) w.setBlock(x+dx,y+3,z+dz,0);
  w.drainLights(4000);
  const open=w.getSky(x,y,z);
  return under<15 && open===15;
})()`), true);

console.log('=== 4. 门/重力沙/岩浆遇水/开垦/水桶/投掷/弓箭/火药桶/床/指南针 ===');
chk('门开关改变碰撞箱', await c.eval(`(()=>{
  const id=SC.B.byEn.wood_door.id;
  const bClosed=JSON.stringify(SC.B.getBoxes(id, 0));
  const bOpen=JSON.stringify(SC.B.getBoxes(id, 4));
  return bClosed!==bOpen;
})()`), true);
chk('悬空沙子受重力下落', await c.eval(`(()=>{
  const w=SC.G.world, B=SC.B, p=SC.G.player;
  const x=Math.floor(p.x)+6, z=Math.floor(p.z), gy=w.topSolidY(x,z);
  w.setBlock(x,gy+1,z,0); w.setBlock(x,gy+2,z,0); w.setBlock(x,gy+3,z,B.byEn.sand.id);
  for(let i=0;i<10;i++) w.updateFalling(0.1);
  return w.getBlock(x,gy+3,z)===0 && w.getBlock(x,gy+1,z)===B.byEn.sand.id;
})()`), true);
chk('岩浆接触水源生成圆石', await c.eval(`(()=>{
  const w=SC.G.world, B=SC.B, p=SC.G.player;
  const x=Math.floor(p.x)-6, z=Math.floor(p.z), gy=w.topSolidY(x,z)+2;
  for(let dx=-1;dx<=2;dx++) for(let dz=-1;dz<=1;dz++) w.setBlock(x+dx,gy-1,z+dz,B.byEn.granite.id);
  w.setBlock(x,gy,z,B.byEn.magma.id);
  w.setBlock(x+1,gy,z,B.byEn.water.id);
  for(let i=0;i<8;i++) w.updateLiquids(0.3);
  return w.getBlock(x,gy,z)===B.byEn.cobblestone.id || w.getBlock(x+1,gy,z)===B.byEn.cobblestone.id;
})()`), true);
chk('铁铲开垦草方块为耕地', await c.eval(`(()=>{
  const g=SC.G, w=g.world, p=g.player, B=SC.B;
  const x=Math.floor(p.x)+2, z=Math.floor(p.z)+2, gy=w.topSolidY(x,z);
  w.setBlock(x,gy,z,B.byEn.grass.id);
  w.setBlock(x,gy+1,z,0);
  p.inv[0]={id:'iron_shovel',count:1,dur:320}; p.hotbar=0; p.useCd=0;
  g.target={x,y:gy,z,px:x,py:gy+1,pz:z,id:B.byEn.grass.id};
  p.useItem(g);
  const res=B.defs[w.getBlock(x,gy,z)].en;
  return res==='soil' || res==='moist_soil';
})()`), true);
chk('空桶舀水与倒水', await c.eval(`(()=>{
  const g=SC.G, w=g.world, p=g.player, B=SC.B;
  const x=Math.floor(p.x), z=Math.floor(p.z)-2, gy=Math.floor(p.y);
  w.setBlock(x,gy-1,z,B.byEn.granite.id);
  w.setBlock(x,gy,z,B.byEn.water.id);
  w.setBlock(x,gy+1,z,0);
  const eye=p.eyePos();
  const dx=(x+0.5)-eye[0], dy=(gy+0.5)-eye[1], dz=(z+0.5)-eye[2];
  p.yaw=Math.atan2(-dx,-dz); p.pitch=Math.atan2(dy,Math.hypot(dx,dz));
  p.inv[0]={id:'bucket',count:1}; p.hotbar=0; p.useCd=0;
  p.useItem(g);
  const scooped=p.inv[0]?.id==='water_bucket' && w.getBlock(x,gy,z)===0;
  p.useCd=0;
  g.target={x,y:gy-1,z,px:x,py:gy,pz:z,id:B.byEn.granite.id};
  p.useItem(g);
  const poured=p.inv[0]?.id==='bucket' && w.getBlock(x,gy,z)===B.byEn.water.id;
  return scooped && poured;
})()`), true);
chk('长矛投掷与弓箭射击生成弹射物', await c.eval(`(()=>{
  const g=SC.G, p=g.player;
  g.target=null;
  p.inv[0]={id:'iron_spear',count:1,dur:320}; p.hotbar=0; p.useCd=0;
  p.useItem(g);
  const n1=g.entities.filter(e=>e.isProj && e.kind==='spear').length;
  p.inv[0]={id:'bow',count:1,dur:180}; p.inv[1]={id:'arrow',count:8}; p.hotbar=0; p.useCd=0;
  p.useItem(g);
  const n2=g.entities.filter(e=>e.isProj && e.kind==='arrow').length;
  return n1>=1 && n2>=1 && p.inv[1].count===7;
})()`), true);
chk('棉被床铺绑定重生点', await c.eval(`(()=>{
  const g=SC.G, w=g.world, p=g.player, B=SC.B;
  const x=Math.floor(p.x)-3, z=Math.floor(p.z)+3, gy=w.topSolidY(x,z)+1;
  w.setBlock(x,gy,z,B.byEn.bed.id);
  g.target={x,y:gy,z,px:x,py:gy+1,pz:z,id:B.byEn.bed.id};
  g.tapAction(true);
  return Math.abs(g.spawn.x-(x+0.5))<0.1 && Math.abs(g.spawn.z-(z+0.5))<0.1;
})()`), true);
chk('Shift 快捷合成直接入包', await c.eval(`(()=>{
  const g=SC.G, p=g.player;
  SC.UI.openInventory(false);
  SC.UI.craftSlots[0]={id:'oak_log',count:3};
  SC.UI.recomputeCraft();
  const before=p.countItem('planks');
  SC.UI.pressSlot(SC.UI.craftOutEl, {shiftKey:true, button:0, clientX:0, clientY:0});
  const after=p.countItem('planks');
  SC.UI.setScreen(null);
  return after-before===12 && SC.UI.craftSlots[0]===null;
})()`), true);
chk('火药桶爆炸炸出弹坑', await c.eval(`(()=>{
  const g=SC.G, w=g.world, p=g.player, B=SC.B;
  const x=Math.floor(p.x)+9, z=Math.floor(p.z)+9, gy=w.topSolidY(x,z);
  w.setBlock(x,gy+1,z,B.byEn.keg.id);
  g.explode(x+0.5, gy+1.5, z+0.5, 3.2, 24);
  return w.getBlock(x,gy+1,z)===0 && w.getBlock(x,gy,z)===0;
})()`), true);
chk('指南针显示方位 HUD', await c.eval(`(()=>{
  const p=SC.G.player;
  p.inv[2]={id:'compass',count:1};
  SC.UI.update(1.0);
  const el=document.getElementById('compassHud');
  return !el.classList.contains('hidden') && el.textContent.includes('出生点');
})()`), true);
chk('三段视角循环 0->1->2->0', await c.eval(`(()=>{
  SC.G.camMode=0;
  const seq=[];
  for(let i=0;i<3;i++){ SC.UI.cycleCamera(); seq.push(SC.G.camMode); }
  return seq.join(',');
})()`), '1,2,0');

console.log('=== 5. 渲染器修复与动态手持光照 ===');
chk('u_shadowBias 已正确设置非零值', await c.eval(`(()=>{
  const R=SC.R, gl=R.gl;
  R.render(SC.G);
  const v=gl.getUniform(R.prog.terrain.p, gl.getUniformLocation(R.prog.terrain.p,'u_shadowBias'));
  return v > 0.0005 && v < 0.02;
})()`), true);
chk('Godray u_active 匹配活动四分之一视口', await c.eval(`(()=>{
  const R=SC.R, gl=R.gl;
  R.godOn=true; R.render(SC.G);
  const u=gl.getUniform(R.prog.god.p, gl.getUniformLocation(R.prog.god.p,'u_active'));
  return u[0]===Math.max(2,R.w>>2) && u[1]===Math.max(2,R.h>>2);
})()`), true);
chk('实体阴影着色器已编译', await c.eval(`!!(SC.R.prog.entityShadow && SC.R.drawEntityShadows)`), true);
chk('手持火把激活实时动态点光源', await c.eval(`(()=>{
  const p=SC.G.player, R=SC.R, gl=R.gl;
  p.inv[0]={id:'torch',count:4}; p.hotbar=0;
  R.render(SC.G);
  const lit=gl.getUniform(R.prog.terrain.p, gl.getUniformLocation(R.prog.terrain.p,'u_handLightCol'));
  p.inv[0]={id:'granite',count:4};
  R.render(SC.G);
  const off=gl.getUniform(R.prog.terrain.p, gl.getUniformLocation(R.prog.terrain.p,'u_handLightCol'));
  return lit[0]>0.5 && off[0]===0 && off[1]===0 && off[2]===0;
})()`), true);

console.log('=== 6. 界面修复与音频零泄漏 ===');
chk('HUD 体征已全部中文化', await c.eval(`[...document.querySelectorAll('#vitals .vname')].map(e=>e.textContent).join(',')`), '生命,体力,饥饿,睡眠,潮湿,体温,氧气');
chk('人物面板未填满的潮湿条不再误显示整条实色', await c.eval(`(()=>{
  SC.G.player.wetness=0;
  SC.UI.openBody();
  const cell=document.querySelector('#barWet i');
  const bg=getComputedStyle(cell).backgroundImage;
  const isNone = bg==='none';
  const hpFilled=getComputedStyle(document.querySelector('#barHp i.f')).backgroundImage.includes('gradient');
  SC.UI.setScreen(null);
  return isNone && hpFilled;
})()`), true);
chk('所有新音效无 buffer 泄漏', await c.eval(`(()=>{
  const A=SC.AU; A.init(); A.resume();
  const ctx=A.ctx, orig=ctx.createBuffer;
  let n=0; ctx.createBuffer=function(){ n++; return orig.apply(ctx,arguments); };
  A.bow(); A.spearThrow(); A.arrowHit(); A.door(false); A.door(true);
  A.explode(); A.till(); A.bucket(); A.sizzle();
  ctx.createBuffer=orig;
  return n;
})()`), 0);
chk('全程零 JS 异常', errs.length, 0);
if (errs.length) console.log(errs.slice(0, 5));

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
c.close();
process.exit(fail ? 1 : 0);

(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B, W = SC.WORLD, TJ = SC.TJ, R = SC.R, ENT = SC.ENT;
const D = id=>document.getElementById(id);

const G = SC.G = {
  started:false, time:0, frame:0, fps:60, seed:0, worldId:null, worldName:'新世界',
  input:{mx:0,mz:0,jump:false,sneak:false,sprint:false,attack:false},
  lookDX:0, lookDY:0,
  entities:[], particles:[],
  target:null, breaking:null, swing:0, bob:0, exposure:1.0,
  camMode:0, camDist:3.6,
  sunDir:[0,1,0], sunColor:[1,1,1], skyAmbient:[0.4,0.5,0.62], fogColor:[0.56,0.70,0.87],
  fogStart:60, fogRange:60, day:1, timeOfDay:0.35, cloudCover:0.2,
  grassTint:[0.78,0.86,0.64],
  sleeping:false, sleepT:0, deathShown:false, hostileActive:false,
  dayLength:900, thunderT:0
};

const camera = G.camera = {
  pos:[0,0,0], dir:[0,0,-1], right:[1,0,0], up:[0,1,0],
  proj:U.m4.create(), view:U.m4.create(), vp:U.m4.create(), invVP:U.m4.create(), invProj:U.m4.create(),
  frustum:new U.Frustum(), near:0.05, far:400, fov:75
};

function smoothstep(a,b,x){ const t=U.clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); }

async function boot(){
  const tip=D('loadtip'), bar=D('loadbar').children[0];
  const steps=[
    ['正在雕刻方块纹理…', ()=>{ TJ.init(); }],
    ['正在编译光栅化着色器…', ()=>{ if(!R.init(D('gl'))) throw new Error('你的浏览器不支持 WebGL2'); }],
    ['正在准备用户界面…', ()=>{ UIInit(); }],
    ['就绪', ()=>{}]
  ];
  for(let i=0;i<steps.length;i++){
    tip.textContent=steps[i][0];
    bar.style.width=(i/steps.length*100)+'%';
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    try{ steps[i][1](); }catch(e){
      tip.textContent='启动失败: '+e.message;
      SC.log(e.stack||e.message);
      return;
    }
  }
  bar.style.width='100%';
  const saved=localStorage.getItem('sc_settings');
  if(!saved && (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))){
    SC.settings.quality=1; SC.settings.render=5; SC.settings.scale=85;
  }
  R.applySettings();
  R.resize();
  refreshWorldList();
  D('modeDesc').textContent=modeDesc(2);
  D('screen-loading').classList.add('hidden');
  D('screen-menu').classList.remove('hidden');
  bindMenu();
  let rsT=null;
  window.addEventListener('resize',()=>{ clearTimeout(rsT); rsT=setTimeout(()=>{ try{ R.resize(); }catch(e){} },250); });
  if(window.ResizeObserver){
    try{ new ResizeObserver(()=>{ try{ R.syncSize(); }catch(e){} }).observe(D('gl')); }catch(e){}
  }
  window.addEventListener('orientationchange',()=>{ setTimeout(()=>{ try{ R.resize(); }catch(e){} },400); });
  requestAnimationFrame(loop);
}

function modeDesc(m){
  return ['创造模式：无限方块、自由飞行、不会受伤，适合建筑与探索。',
    '无害模式：动物不会主动攻击，受到的伤害更少，适合新手。',
    '生存模式：默认难度，夜晚与洞穴中的野兽会主动猎杀你。',
    '挑战模式：野兽攻击更凶猛且永不放弃追击，死亡随时可能发生。',
    '残酷模式：与挑战相同，但死亡会让世界存档永久删除。'][m];
}
function UIInit(){
  SC.UI.init(G);
  const hb=D('hotbar');
  hb.addEventListener('wheel',e=>e.stopPropagation());
}

function bindMenu(){
  const modeSeg=D('modeSeg'), typeSeg=D('typeSeg'), wxSeg=D('wxSeg'), timeSeg=D('timeSeg'), qSeg=D('qSeg');
  let mode=2, type=0, weather=1, timeH=1, quality=SC.settings.quality;
  G.menu={get mode(){return mode;},get type(){return type;},get weather(){return weather;},get timeH(){return timeH;},get quality(){return quality;}};
  modeSeg.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    mode=+b.dataset.m;
    modeSeg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
    D('modeDesc').textContent=modeDesc(mode);
  });
  typeSeg.querySelectorAll('button').forEach(b=>b.onclick=()=>{ type=+b.dataset.t; typeSeg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); });
  wxSeg.querySelectorAll('button').forEach(b=>b.onclick=()=>{ weather=+b.dataset.w; wxSeg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); });
  timeSeg.querySelectorAll('button').forEach(b=>b.onclick=()=>{ timeH=+b.dataset.h; timeSeg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); });
  qSeg.querySelectorAll('button').forEach(b=>b.onclick=()=>{ quality=+b.dataset.q; qSeg.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); });
  D('btnPlay').onclick=()=>createNewWorld();
  D('btnNewWorld').onclick=()=>{ D('newWorld').classList.toggle('hidden'); };
  if(localStorage.length===0) D('newWorld').classList.remove('hidden');
}

function refreshWorldList(){
  const box=D('worldList');
  box.innerHTML='';
  const worlds=[];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k && k.indexOf('sc_save_')===0){
      try{ const d=JSON.parse(localStorage.getItem(k)); worlds.push(d); }catch(e){}
    }
  }
  worlds.sort((a,b)=>(b.saved||0)-(a.saved||0));
  if(!worlds.length){ box.innerHTML='<div style="color:#9aa6b2;font-size:13px;text-align:center;padding:10px">还没有世界，创建一个吧</div>'; return; }
  const modes=['创造','无害','生存','挑战','残酷'];
  for(const w of worlds){
    const e=document.createElement('div');
    e.className='world';
    const days=(w.timeOfDay!==undefined)?((w.timeOfDay*24)|0)+'时':'';
    e.innerHTML='<div style="flex:1"><div class="wn"></div><div class="wd"></div></div><button class="btn sm" style="width:auto;padding:6px 12px">进入</button><div class="wdel">✕</div>';
    e.querySelector('.wn').textContent=w.name||'未命名世界';
    e.querySelector('.wd').textContent='模式 '+(modes[w.mode]||'生存')+' · 种子 '+w.seed+' · '+days;
    e.querySelector('.btn').onclick=(ev)=>{ ev.stopPropagation(); loadWorld(w); };
    e.querySelector('.wdel').onclick=(ev)=>{ ev.stopPropagation(); localStorage.removeItem('sc_save_'+w.id); refreshWorldList(); };
    e.onclick=()=>loadWorld(w);
    box.appendChild(e);
  }
}

function seedFrom(str){
  if(!str) return (Math.random()*2147483647)|0;
  if(/^-?\d+$/.test(str)) return Math.abs(+str)|0;
  let h=2166136261;
  for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); }
  return h>>>0;
}
function newId(){ return 'w'+Date.now().toString(36)+((Math.random()*1e6)|0).toString(36); }

async function createNewWorld(){
  const name=(D('wName').value||'新世界').slice(0,16);
  const seed=seedFrom(D('wSeed').value);
  const m=G.menu;
  const world={id:newId(), name, seed, type:m.type, mode:m.mode, weather:m.weather, timeOfDay:[0.28,0.5,0.745,0.95][m.timeH], saved:Date.now()};
  SC.settings.quality=m.quality; SC.saveSettings();
  startWorld(world);
}
async function loadWorld(w){ startWorld(w); }

async function startWorld(data){
  D('screen-menu').classList.add('hidden');
  D('screen-loading').classList.remove('hidden');
  const tip=D('loadtip'), bar=D('loadbar').children[0];
  const wait=(txt,p)=>new Promise(r=>{ tip.textContent=txt; bar.style.width=(p*100)+'%'; requestAnimationFrame(()=>requestAnimationFrame(r)); });
  G.worldId=data.id; G.worldName=data.name; G.seed=data.seed;
  G.time = data.elapsed || 0;
  G.season = undefined;
  R.applySettings(); R.resize();
  const gen=new W.WorldGen(data.seed, data.type||0);
  const world=new W.World(gen, data.seed);
  G.world=world;
  world.timeOfDay=data.timeOfDay!==undefined?data.timeOfDay:0.35;
  world.weather.type=(data.weather!==undefined?data.weather:1);
  world.weather.raining=(world.weather.type===2);
  world.weather.snowing=(world.weather.type===3);
  if(data.edits) for(const e of data.edits){
    world.edits.set(e[0],e[1]);
    const p2=e[0].split(',');
    const ex=(+p2[0]), ey=(+p2[1]), ez=(+p2[2]);
    const cx2=Math.floor(ex/16), cz2=Math.floor(ez/16);
    const ck=cx2+','+cz2;
    let em=world.editsByChunk.get(ck);
    if(!em){ em=new Map(); world.editsByChunk.set(ck,em); }
    em.set((ey<<8)|((ez-cz2*16)<<4)|(ex-cx2*16), e[1]);
  }
  if(data.chests) for(const c of data.chests){ const ch=c[1]; if(!ch.slots) ch.slots=[]; while(ch.slots.length<30) ch.slots.push(null); world.chests.set(c[0],ch); }
  if(data.furnaces) for(const f of data.furnaces) world.furnaces.set(f[0],{input:f[1].input,fuel:f[1].fuel,output:f[1].output,burn:f[1].burn,burnMax:f[1].burnMax,cook:f[1].cook,cookMax:f[1].cookMax});
  if(data.crops) for(const c of data.crops) world.crops.set(c[0], c[1]);
  if(data.saplings) for(const s of data.saplings) world.saplings.set(s[0], s[1]);

  G.player=new SC.Player();
  G.manager=new ENT.Manager();
  if(data.player) G.player.load(data.player);
  const spawnData=data.spawn?{x:data.spawn[0],y:data.spawn[1],z:data.spawn[2]}:(()=>{ const s=gen.findSpawn(); return {x:Math.floor(s.x),y:0,z:Math.floor(s.z)}; })();
  G.spawnData=spawnData;
  const cx0=Math.floor(spawnData.x/16), cz0=Math.floor(spawnData.z/16);
  await wait('正在生成地形…', 0.05);
  const preR=Math.max(3, Math.min(5, Math.ceil((SC.settings.render||8)/2)));
  const order=[];
  for(let dz=-preR;dz<=preR;dz++) for(let dx=-preR;dx<=preR;dx++) order.push([dx,dz,Math.hypot(dx,dz)]);
  order.sort((a,b)=>a[2]-b[2]);
  for(let i=0;i<order.length;i++){
    const c=world.getChunk(cx0+order[i][0], cz0+order[i][1], true);
    world.generateChunk(c);
    if(i%6===0) await wait('正在生成地形…', 0.05+i/order.length*0.45);
  }
  if(!data.player){
    let sx=Math.round(spawnData.x), sz=Math.round(spawnData.z), sy=0, found=false;
    for(let r=0;r<=4 && !found;r++){
      for(let a=0;a<12 && !found;a++){
        const x=sx+Math.round(Math.cos(a/12*6.283)*r), z=sz+Math.round(Math.sin(a/12*6.283)*r);
        const y=world.topSolidY(x,z)+1;
        if(world.getBlock(x,y,z)!==0 || world.getBlock(x,y+1,z)!==0) continue;
        if(!B.isSolid(world.getBlock(x,y-1,z))) continue;
        sx=x; sz=z; sy=y; found=true;
      }
    }
    if(!found) sy=world.topSolidY(sx,sz)+1;
    G.player.x=sx+0.5; G.player.y=sy+0.05; G.player.z=sz+0.5;
    let bestA=0, bestH=1e9;
    for(let a=0;a<8;a++){
      const ang=a/8*6.283;
      const h=world.topSolidY(sx+Math.round(Math.cos(ang)*7), sz+Math.round(Math.sin(ang)*7));
      if(h<bestH){ bestH=h; bestA=ang; }
    }
    G.player.yaw=Math.atan2(-Math.cos(bestA), -Math.sin(bestA));
    G.player.pitch=-0.1;
    if((data.mode|0)===0){ G.player.creative=true; G.player.mode=0; giveCreativeKit(); giveStartingClothes(); }
    else { G.player.mode=(data.mode!==undefined?data.mode:2); G.player.addItem('cooked_fish',1); giveStartingClothes(); }
    G.spawn={x:G.player.x,y:G.player.y,z:G.player.z};
  } else {
    G.spawn={x:spawnData.x, y:spawnData.y>2?spawnData.y:world.topSolidY(spawnData.x,spawnData.z)+1, z:spawnData.z};
    G.player.creative=(data.mode|0)===0;
  }
  G.spawnItem=(id,n,x,y,z,vx,vy,vz)=> G.manager.spawnItem(id,n,x,y,z,vx,vy,vz);
  await wait('正在构建区块网格…', 0.55);
  const __ldT0=performance.now();
  while(world.lightQueue.length && performance.now()-__ldT0 < 60000) world.drainLights(200);
  world.flushLightDirty();
  const __ldT2=performance.now();
  while(world.lightQueue.length && performance.now()-__ldT2 < 20000) world.drainLights(200);
  world.flushLightDirty();
  let meshCount=0;
  while(world.meshQueue.length && meshCount<8000){
    const [cx,cz,s]=world.meshQueue.shift();
    const cc0=world.chunkAt(cx,cz);
    if(cc0) cc0.queued[s]=false;
    const mesh=world.buildMesh(cx,cz,s);
    if(mesh){ R.uploadSection(cx,cz,s,mesh); if(cc0) cc0.meshes[s]=true; }
    meshCount++;
    if(meshCount%40===0) await wait('正在构建区块网格…', 0.55+Math.min(0.4, meshCount/2200));
  }
  const __ldT1=performance.now();
  while(world.lightQueue.length && performance.now()-__ldT1 < 30000) world.drainLights(200);
  world.flushLightDirty();
  let extra=0;
  while(world.meshQueue.length && extra<2000){
    const [cx,cz,s]=world.meshQueue.shift();
    const cc0=world.chunkAt(cx,cz);
    if(cc0) cc0.queued[s]=false;
    const mesh=world.buildMesh(cx,cz,s);
    if(mesh){ R.uploadSection(cx,cz,s,mesh); if(cc0) cc0.meshes[s]=true; }
    extra++;
  }
  world.meshQueue.length=0;
  R.maxDist=(SC.settings.render||8)*16;
  G.manager.initialSpawn(G);
  G.entities=G.manager.entities;
  G.started=true;
  G.deathShown=false;
  G.timeOfDay=world.timeOfDay;
  updateEnv(0.016);
  await wait('正在预热渲染管线…', 0.95);
  try{ updateCamera(0.016); for(let i=0;i<2;i++) R.render(G); }catch(e){ SC.log('warmup: '+e.message); }
  if(!data.player) SC.UI.toast('欢迎来到生存战争！点击屏幕锁定视角');
  else SC.UI.toast('世界已载入');
  SC.UI.setScreen(null);
  D('screen-loading').classList.add('hidden');
  D('flybtns').classList.toggle('hidden', !G.player.creative);
  G.lastSave=performance.now();
}

/* Keep inv[0..16] layout intact for automated inventory & creative regression suites */
function giveCreativeKit(){
  const ids=['grass','dirt','granite','cobblestone','planks','oak_log','glass','torch','workbench','furnace'];
  for(let i=0;i<ids.length;i++) G.player.inv[i]={id:ids[i],count:64};
  G.player.inv[10]={id:'chest',count:64};
  G.player.inv[11]={id:'marble',count:64};
  G.player.inv[12]={id:'snow_block',count:64};
  G.player.inv[13]={id:'brick',count:64};
  G.player.inv[14]={id:'diamond_pickaxe',count:1,dur:1250};
  G.player.inv[15]={id:'diamond_machete',count:1,dur:1250};
  G.player.inv[16]={id:'cooked_meat',count:64};
}
function giveStartingClothes(){
  const p=G.player;
  p.armor[0]={id:'old_hat'};
  p.armor[1]={id:'old_tank_top'};
  p.armor[2]={id:'old_shirt'};
  p.armor[3]={id:'old_pants'};
  p.armor[4]={id:'socks'};
  p.armor[5]={id:'leather_sandals'};
}

function placePlayerSafely(){
  const p=G.player, world=G.world;
  const y=world.topSolidY(p.x,p.z)+1;
  if(Math.abs(p.y-y)>40) p.y=y+0.2;
  if(p.y<0) p.y=y+0.2;
}

function saveGame(){
  if(!G.started || !G.world) return;
  const world=G.world, p=G.player;
  const data={
    id:G.worldId, name:G.worldName, seed:G.seed, type:world.gen.type, mode:p.mode,
    weather:world.weather.type, timeOfDay:world.timeOfDay, elapsed:G.time, saved:Date.now(),
    spawn:[G.spawn?G.spawn.x:0, G.spawn?G.spawn.y:0, G.spawn?G.spawn.z:0],
    player:p.serialize(),
    edits:[...world.edits.entries()],
    chests:[...world.chests.entries()].map(([k,v])=>[k,v]),
    furnaces:[...world.furnaces.entries()].map(([k,v])=>[k,v]),
    crops:[...world.crops.entries()],
    saplings:[...world.saplings.entries()]
  };
  try{
    localStorage.setItem('sc_save_'+G.worldId, JSON.stringify(data));
  }catch(e){ SC.UI.toast('存档失败：空间不足'); }
}

G.saveGame=function(){ try{ saveGame(); }catch(e){} };
G.quit=function(){
  saveGame();
  G.started=false;
  G.world=null;
  D('screen-pause').classList.add('hidden');
  D('screen-death').classList.add('hidden');
  D('hud').classList.add('hidden');
  D('touch').classList.add('hidden');
  for(const k of [...R.sections.keys()]) R.freeSectionKey(k);
  refreshWorldList();
  D('screen-menu').classList.remove('hidden');
  if(document.pointerLockElement) document.exitPointerLock();
};
G.onDeath=function(){
  if(G.deathShown) return;
  G.deathShown=true;
  SC.UI.showDeath('你在 '+((G.timeOfDay*24)|0)+' 时倒下了。');
  if(G.player.mode===4){
    try{ localStorage.removeItem('sc_save_'+G.worldId); }catch(e){}
    SC.UI.toast('残酷模式：世界已删除');
  } else saveGame();
};
G.respawn=function(){
  G.player.respawn(G);
  if(G.status){ G.status.shown=''; G.status.trans=''; G.status.transT=0; }
  SC.UI.setStatus('');
  G.deathShown=false;
  placePlayerSafely();
};

G.spawnItem=function(id,count,x,y,z,vx,vy,vz){
  if(!G.manager) return null;
  return G.manager.spawnItem(id,count,x,y,z,vx,vy,vz);
};
G.blockParticles=function(x,y,z,count,id){
  const world=G.world;
  const bid=id!==undefined?id:world.getBlock(x,y,z);
  if(bid<=0) return;
  const def=B.defs[bid];
  const tile=B.faceTile(def, (Math.random()*6)|0);
  for(let i=0;i<count;i++){
    G.particles.push({
      x:x+0.2+Math.random()*0.6, y:y+0.2+Math.random()*0.6, z:z+0.2+Math.random()*0.6,
      vx:(Math.random()-0.5)*3, vy:1+Math.random()*3, vz:(Math.random()-0.5)*3,
      life:0.6+Math.random()*0.5, max:1.1, size:0.055+Math.random()*0.035,
      tile, stretch:1, cr:1,cg:1,cb:1,a:0.85, grav:16, rx:Math.random()*6.283
    });
  }
};
G.isNearWater=function(x,y,z){
  const world=G.world;
  if(!world) return false;
  if(world.weather && world.weather.raining) return true;
  const WATER=B.byEn.water.id;
  for(let dy=-1;dy<=1;dy++) for(let dz=-4;dz<=4;dz++) for(let dx=-4;dx<=4;dx++){
    if(world.getBlock(x+dx,y+dy,z+dz)===WATER) return true;
  }
  return false;
};

/* Gunpowder Keg Voxel Explosion */
G.explode=function(x,y,z,radius){
  const world=G.world, r=Math.ceil(radius||4);
  const bx=Math.floor(x), by=Math.floor(y), bz=Math.floor(z);
  G.flash=0.85;
  if(SC.AU && SC.AU.explode) SC.AU.explode(); else SC.AU.thunder();
  for(let dy=-r;dy<=r;dy++) for(let dz=-r;dz<=r;dz++) for(let dx=-r;dx<=r;dx++){
    const d=Math.hypot(dx,dy,dz);
    if(d > radius - (Math.random()*0.65)) continue;
    const wx=bx+dx, wy=by+dy, wz=bz+dz;
    if(wy<=2 || wy>=W.HEIGHT-1) continue;
    const id=world.getBlock(wx,wy,wz);
    if(id<=0) continue;
    const def=B.defs[id];
    if(def.hard>=1e8 || def.liquid) continue;
    if(def.en==='keg'){
      world.setBlock(wx,wy,wz,0,false,0);
      G.manager.spawnKeg(wx+0.5,wy,wz+0.5);
      continue;
    }
    world.setBlock(wx,wy,wz,0,false,0);
    if(Math.random()<0.28){
      const drop=def.drop===null?def.en:def.drop;
      if(drop && drop!=='none') G.spawnItem(drop,1,wx+0.5,wy+0.5,wz+0.5,(Math.random()-0.5)*3,2.5+Math.random()*2,(Math.random()-0.5)*3);
    }
  }
  /* Explosion debris + fiery smoke burst */
  const emb=TJ.layer['ember'], wh=TJ.layer['white'];
  for(let i=0;i<36;i++){
    const a=Math.random()*6.283, b=(Math.random()-0.2)*3.14, sp=3+Math.random()*7;
    G.particles.push({
      x:x+(Math.random()-0.5)*0.6, y:y+(Math.random()-0.5)*0.6, z:z+(Math.random()-0.5)*0.6,
      vx:Math.cos(a)*Math.cos(b)*sp, vy:Math.abs(Math.sin(b))*sp+2, vz:Math.sin(a)*Math.cos(b)*sp,
      life:0.7+Math.random()*0.7, max:1.4, size:0.14+Math.random()*0.16,
      tile:i<18?emb:wh, stretch:1, cr:i<18?1:0.35, cg:i<18?0.6:0.34, cb:i<18?0.18:0.32, a:0.88, grav:i<18?10:2, rx:Math.random()*6
    });
  }
  const blastR = radius*2.1;
  const p=G.player;
  const pd=U.dist(p.x,p.y+0.9,p.z,x,y,z);
  if(pd<blastR && !p.creative){
    const f=1-pd/blastR;
    const dl=Math.hypot(p.x-x,p.z-z)||1;
    p.hurt(Math.round(16*f), (p.x-x)/dl*f*2.2, (p.z-z)/dl*f*2.2, G);
  }
  for(const e of G.entities){
    if(!e.def || e.dead) continue;
    const ed=U.dist(e.x,e.y+0.5,e.z,x,y,z);
    if(ed<blastR){
      const f=1-ed/blastR;
      const dl=Math.hypot(e.x-x,e.z-z)||1;
      e.hurt(24*f, (e.x-x)/dl*f*2.2, (e.z-z)/dl*f*2.2, G);
    }
  }
};

G.breakBlock=function(x,y,z,canHarvest){
  const world=G.world;
  const id=world.getBlock(x,y,z);
  if(id<=0) return;
  const def=B.defs[id];
  if(def.hard>=1e8) return;
  world.setBlock(x,y,z,0,false,0);
  if(G.player && !G.player.creative) G.player.addExp(def.en.indexOf('ore')>=0?3:(def.tool==='pickaxe'?1:0.5));
  SC.AU.breakBlock(def);
  G.blockParticles(x,y,z,10,id);
  if(canHarvest===false) return;
  let dropId=def.drop===null?def.en:def.drop;
  let n=1;
  if(def.en==='oak_leaves'||def.en==='birch_leaves'||def.en==='spruce_leaves'||def.en==='poplar_leaves'){
    dropId=null;
    const r=Math.random();
    if(r<0.28) dropId='stick';
    else if(r<0.48) dropId='sapling';
    else if(r<0.58) dropId=def.en;
  } else if(def.en==='tall_grass'){
    dropId=null;
    const r=Math.random();
    if(r<0.26) dropId='rye';
    else if(r<0.38) dropId='cotton';
  }
  if(dropId && dropId!=='none') G.spawnItem(dropId,n,x+0.5,y+0.5,z+0.5, (Math.random()-0.5)*1.5, 1.5, (Math.random()-0.5)*1.5);
};

G.setBlockFromPlayer=function(x,y,z,id,meta){
  const world=G.world, p=G.player;
  if(typeof id==='string') id=B.placeOf(id);
  if(id===undefined) return false;
  const existing=world.getBlock(x,y,z);
  if(existing<0) return false;
  if(existing>0){
    const ed=B.defs[existing];
    if(ed.solid || ed.liquid) return false;
  }
  const def=B.defs[id];
  if(def.plant && !(def.model==='torch' && meta>0)){
    const below=world.getBlock(x,y-1,z);
    if(below<=0 || !B.defs[below].solid) return false;
  }
  if(def.solid){
    const boxes=B.getBoxes(id, meta||0);
    for(const b of boxes){
      if(p.x-WIDTHH < x+b[3] && p.x+WIDTHH > x+b[0] && p.y < y+b[4] && p.y+1.8 > y+b[1] && p.z-WIDTHH < z+b[5] && p.z+WIDTHH > z+b[2]) return false;
    }
  }
  world.setBlock(x,y,z,id,false,meta||0);
  if(def.en==='rye0'){ world.crops.set(x+','+y+','+z, {t:G.time, acc:0}); }
  if(def.en==='sapling'){ world.saplings.set(x+','+y+','+z, {t:G.time, acc:0}); }
  if(!p.creative) p.consumeSelected(1);
  SC.AU.place(def);
  if(def.en==='wicker_lamp'||def.en==='torch'||def.en==='campfire') G.blockParticles(x,y,z,3,id);
  return true;
};
const WIDTHH=0.3;

G.tapAction=function(){
  const p=G.player;
  if(p.dead) return;
  const mob=G.mobInFront||findMobInFront(3.4);
  if(mob){
    if(mob.def && mob.def.rideable && !mob.dead){
      if(p.riding===mob) return;
      if(p.riding){ SC.UI.toast('已经骑着一只了'); return; }
      if(p.countItem('saddle')<1){ SC.UI.toast('需要马鞍才能骑乘'); return; }
      if(p.mount(mob)){ SC.AU.click(); SC.UI.toast('骑上了'+mob.def.cn+'（潜行键或 R 下马）'); }
      return;
    }
    doAttack(mob);
    return;
  }
  const t=G.target;
  if(t){
    const def=B.defs[t.id];
    if(def.en==='workbench'){ SC.UI.openInventory(true); SC.AU.chest(); return; }
    if(def.en==='furnace'){ SC.UI.openFurnace(G.world.getFurnace(t.x,t.y,t.z),'熔炉'); SC.AU.furnace(); return; }
    if(def.en==='campfire'){ SC.UI.openFurnace(G.world.getFurnace(t.x,t.y,t.z),'营火'); SC.AU.furnace(); return; }
    if(def.en==='chest'){ SC.UI.openChest(G.world.getChest(t.x,t.y,t.z)); SC.AU.chest(); return; }
    if(def.model==='door'||def.model==='trapdoor'){
      const m=G.world.getMeta(t.x,t.y,t.z);
      G.world.setMeta(t.x,t.y,t.z, m^4);
      if(SC.AU && SC.AU.door) SC.AU.door(def.en==='iron_door'); else SC.AU.chest();
      p.swing=1;
      return;
    }
    if(def.en==='keg'){
      G.world.setBlock(t.x,t.y,t.z,0,false,0);
      G.manager.spawnKeg(t.x+0.5,t.y,t.z+0.5);
      if(SC.AU && SC.AU.sizzle) SC.AU.sizzle();
      SC.UI.toast('火药桶已点燃，快远离！');
      p.swing=1;
      return;
    }
    if(def.en==='bed'){
      G.spawn={x:t.x+0.5, y:t.y+0.5, z:t.z+0.5};
      SC.UI.toast('已将此处设为重生点');
      if(G.day<0.45 || p.rest<14){
        const rsn=p.sleepReason(G);
        if(!rsn) p.sleep(G); else SC.UI.toast(rsn);
      }
      return;
    }
  }
  p.useItem(G);
};

function findMobInFront(reach){
  const p=G.player;
  const eye=p.eyePos();
  const d=p.dirVec();
  let best=null, bestScore=0;
  for(const e of G.entities){
    if(!e.def || e.dead || e.remove) continue;
    const dx=e.x-eye[0], dy=(e.y+e.def.size[1]*0.5)-eye[1], dz=e.z-eye[2];
    const dist=Math.hypot(dx,dy,dz);
    if(dist>reach+e.def.size[0]) continue;
    const dot=(dx*d[0]+dy*d[1]+dz*d[2])/Math.max(0.001,dist);
    if(dot<0.72) continue;
    const bx=G.rayBlockDist;
    if(bx!==null && bx<dist-0.4) continue;
    const score=dot - dist*0.05;
    if(score>bestScore){ bestScore=score; best=e; }
  }
  return best;
}
function doAttack(mob){
  const p=G.player;
  if(p.attackCd>0) return;
  p.attackCd=0.52;
  p.swing=1;
  const tool=p.heldTool();
  const dmg=(tool&&tool.dmg?tool.dmg:1.2) * p.strengthMult();
  const d=p.dirVec();
  mob.hurt(dmg, d[0], d[2], G);
  p.stamina=Math.max(0,p.stamina-0.5);
  if(mob.dead) p.addExp(5);
  SC.AU.swing && SC.AU.swing();
  const s=SC.TJ.layer['ember'];
  for(let i=0;i<6;i++) G.particles.push({x:mob.x,y:mob.y+0.8,z:mob.z,vx:(Math.random()-0.5)*2,vy:1+Math.random()*2,vz:(Math.random()-0.5)*2,life:0.4,max:0.4,size:0.06,tile:s,stretch:1,cr:0.85,cg:0.15,cb:0.12,a:0.9,grav:10,rx:0});
}

function updateTarget(){
  const p=G.player, world=G.world;
  const eye=p.eyePos(), dir=p.dirVec();
  const tool=p.heldTool();
  const reach=p.creative?6.5:((tool&&tool.reach)?tool.reach:4.6);
  let hit=world.raycast(eye[0],eye[1],eye[2],dir[0],dir[1],dir[2],reach,false,true);
  if(!hit) hit=world.raycast(eye[0],eye[1],eye[2],dir[0],dir[1],dir[2],reach,false,false);
  if(hit && !SC.R.sections.has((hit.x>>4)+','+(hit.y>>5)+','+(hit.z>>4))) hit=null;
  G.target=hit;
  G.rayBlockDist=hit?hit.dist:null;
  G.breaking=null;
  if(hit && p.breakTarget && p.breakTarget.x===hit.x && p.breakTarget.y===hit.y && p.breakTarget.z===hit.z && p.breakProgress>0.01){
    G.breaking={x:hit.x,y:hit.y,z:hit.z,id:hit.id,progress:p.breakProgress};
  }
  SC.UI.setDigProgress(p.breakProgress>0.02?p.breakProgress:0);
}

function updateEnv(dt){
  const world=G.world;
  G.timeOfDay=world.timeOfDay;
  const ang=(world.timeOfDay-0.25)*Math.PI*2;
  const sd=G.sunDir;
  sd[0]=Math.cos(ang); sd[1]=Math.sin(ang); sd[2]=0.32;
  const l=Math.hypot(sd[0],sd[1],sd[2]); sd[0]/=l; sd[1]/=l; sd[2]/=l;
  const day=G.day=smoothstep(-0.05,0.22,sd[1]);
  const wx=world.weather;
  const dayCount=G.time/G.dayLength;
  const season=Math.floor(dayCount/3)%4;
  if(season!==G.season){
    G.season=season;
    if(G.started) SC.UI.toast(['春天来了','夏天来了','秋天来了','冬天来了'][season]);
  }
  G.dayCount=dayCount;
  G.fullMoon=(Math.floor(dayCount)%8)===0;
  const SEASON_TEMP=[1.5,4,-1.5,-6];
  G.seasonTemp=SEASON_TEMP[season]||0;
  const dim=(wx.raining?0.55:wx.snowing?0.75:1);
  const warm=smoothstep(0.35,0.0,Math.abs(sd[1]));

  G.sunColor[0]=(0.06+day*0.98)*dim + warm*0.38*day;
  G.sunColor[1]=(0.07+day*0.95)*dim + warm*0.15*day;
  G.sunColor[2]=(0.12+day*0.86)*dim;
  G.skyAmbient[0]=(0.12+day*0.28)*dim;
  G.skyAmbient[1]=(0.14+day*0.32)*dim;
  G.skyAmbient[2]=(0.19+day*0.40)*dim;
  G.skyAmbient[0]+=warm*0.20;
  G.skyAmbient[1]+=warm*0.085;
  G.skyAmbient[2]+=warm*0.025;
  const nightF=Math.max(0,1-day*2.2);
  G.skyAmbient[0]+=nightF*0.050;
  G.skyAmbient[1]+=nightF*0.062;
  G.skyAmbient[2]+=nightF*0.105;

  G.cloudCover=0.30 + (wx.raining?0.50:0) + (wx.snowing?0.36:0);
  /* Match fog color seamlessly to SKY_FN's exact horizon color + overcast mix! */
  const overcast = smoothstep(0.28, 0.85, G.cloudCover) * 0.68;
  const horR = U.lerp(0.052, 0.560, day), horG = U.lerp(0.064, 0.700, day), horB = U.lerp(0.115, 0.870, day);
  const flatR = U.lerp(0.075, 0.580, day), flatG = U.lerp(0.085, 0.630, day), flatB = U.lerp(0.105, 0.700, day);
  G.fogColor[0] = U.lerp(horR, flatR, overcast) + warm*0.18*day*(1-overcast);
  G.fogColor[1] = U.lerp(horG, flatG, overcast) + warm*0.05*day*(1-overcast);
  G.fogColor[2] = U.lerp(horB, flatB, overcast);

  const wind=0.85 + (wx.raining?0.85:0) + (wx.snowing?0.3:0) + (season===3?0.25:0) + Math.sin(G.time*0.07)*0.12;
  G.sway = (G.sway===undefined) ? wind : G.sway + (wind-G.sway)*Math.min(1,dt*0.8);
  const dist=Math.max(48,R.maxDist);
  G.fogStart=dist*0.58;
  G.fogRange=dist*0.44*(wx.raining?0.72:1)*(wx.snowing?0.8:1);
  G.exposure=0.98 - (wx.raining?0.20:0) + (G.flash||0)*0.55;
  const biome=world.biomeAt(Math.floor(G.player.x),Math.floor(G.player.z));
  const tints={0:[0.74,0.84,0.66],1:[0.82,0.88,0.68],2:[0.80,0.88,0.66],3:[0.74,0.84,0.62],4:[0.88,0.85,0.64],5:[0.78,0.86,0.74],6:[0.76,0.84,0.68],7:[0.78,0.86,0.68],8:[0.72,0.82,0.64]};
  const tb=tints[biome]||tints[2];
  const sTint=[[1.05,1.0,0.95],[1.0,1.02,0.92],[1.06,0.84,0.58],[0.86,0.90,0.96]][season]||[1,1,1];
  const t=[tb[0]*sTint[0], tb[1]*sTint[1], tb[2]*sTint[2]];
  G.grassTint[0]=U.lerp(G.grassTint[0],t[0],Math.min(1,dt*2));
  G.grassTint[1]=U.lerp(G.grassTint[1],t[1],Math.min(1,dt*2));
  G.grassTint[2]=U.lerp(G.grassTint[2],t[2],Math.min(1,dt*2));
  G.foliageTint=[[0.88,0.98,0.78],[0.84,0.96,0.72],[0.98,0.74,0.44],[0.78,0.84,0.82]][season]||[0.88,0.98,0.78];
  G.spruceTint=[[0.80,0.94,0.82],[0.76,0.92,0.78],[0.84,0.82,0.58],[0.70,0.80,0.76]][season]||[0.80,0.94,0.82];
  G.hostileActive=day<0.35;
}

function updateWeather(dt){
  const w=G.world.weather;
  w.timer-=dt;
  if(w.timer<=0){
    if(w.type===0){ w.raining=false; w.snowing=false; w.timer=600; }
    else if(w.type===2){ w.raining=true; w.snowing=false; w.timer=180+Math.random()*240; }
    else if(w.type===3){ w.snowing=true; w.raining=false; w.timer=180+Math.random()*240; }
    else {
      const r=Math.random();
      if(w.raining||w.snowing){ w.raining=w.snowing=false; w.timer=180+Math.random()*300; }
      else if(r<0.42){ const cold=G.world.biomeAt(Math.floor(G.player.x),Math.floor(G.player.z))===5 || G.player.temp<7 || G.season===3; if(cold) w.snowing=true; else w.raining=true; w.timer=120+Math.random()*180; }
      else { w.timer=120+Math.random()*300; }
    }
  }
  if(w.raining && Math.random()<dt*0.02){ G.thunderT=Math.random()*0.4; G.flash=1; SC.AU.thunder(); }
  if(G.flash>0) G.flash=Math.max(0,G.flash-dt*2.2);
}

function updateParticles(dt){
  const p=G.player, world=G.world, arr=G.particles;
  const wx=world.weather;
  const budget=R.particles;
  if(wx.raining||wx.snowing){
    const n=Math.min(budget, (wx.snowing?0.6:1)*budget);
    let have=0;
    for(const q of arr) if(q.weather) have++;
    for(let i=have;i<n;i++){
      const a=Math.random()*6.283, r=Math.random()*22;
      const x=p.x+Math.cos(a)*r, z=p.z+Math.sin(a)*r;
      const gy=world.topSolidY(x,z)+1;
      if(wx.snowing) arr.push({weather:1,x,y:p.y+9+Math.random()*7,z,gy,vx:(Math.random()-0.5)*0.4,vy:-2.2-Math.random(),vz:(Math.random()-0.5)*0.4,life:9,max:9,size:0.072,tile:SC.TJ.layer['white'],stretch:1,cr:1,cg:1,cb:1,a:0.92,grav:0,rx:Math.random()*6});
      else arr.push({weather:1,x,y:p.y+10+Math.random()*6,z,gy,vx:-1.2,vy:-24-Math.random()*6,vz:0,life:1.4,max:1.4,size:0.024,tile:SC.TJ.layer['white'],stretch:7,cr:0.65,cg:0.75,cb:0.95,a:0.46,grav:0,rx:0});
    }
  }
  /* Ambient campfire / lit furnace smoke & embers near player */
  if((G.frame&7)===0 && arr.length<budget){
    const px=Math.floor(p.x), py=Math.floor(p.y), pz=Math.floor(p.z);
    for(let dz=-8;dz<=8;dz+=2) for(let dy=-2;dy<=3;dy+=2) for(let dx=-8;dx<=8;dx+=2){
      const id=world.getBlock(px+dx,py+dy,pz+dz);
      if(id<=0) continue;
      const en=B.defs[id].en;
      const lit = en==='campfire' || (en==='furnace' && (world.getMeta(px+dx,py+dy,pz+dz)&4));
      if(lit && Math.random()<0.35){
        const isSpark=Math.random()<0.45;
        arr.push({
          x:px+dx+0.35+Math.random()*0.3, y:py+dy+(en==='campfire'?0.55:1.05), z:pz+dz+0.35+Math.random()*0.3,
          vx:(Math.random()-0.5)*0.35, vy:0.9+Math.random()*0.9, vz:(Math.random()-0.5)*0.35,
          life:0.9+Math.random()*0.7, max:1.6, size:isSpark?0.032:0.085,
          tile:isSpark?TJ.layer['ember']:TJ.layer['white'], stretch:1,
          cr:isSpark?1:0.38, cg:isSpark?0.72:0.38, cb:isSpark?0.22:0.40, a:isSpark?0.95:0.32, grav:isSpark?-0.3:-0.4, rx:Math.random()*6
        });
      }
    }
  }
  for(let i=arr.length-1;i>=0;i--){
    const q=arr[i];
    if(q.weather && !(wx.raining||wx.snowing)){ arr.splice(i,1); continue; }
    q.life-=dt;
    if(q.life<=0){ arr.splice(i,1); continue; }
    q.vy-=q.grav*dt;
    q.x+=q.vx*dt; q.y+=q.vy*dt; q.z+=q.vz*dt;
    if(q.weather && q.y<=q.gy){ arr.splice(i,1); continue; }
    if(!q.weather && q.vy<0){
      const gy=q.gy!==undefined?q.gy:world.topSolidY(q.x,q.z)+1;
      q.gy=gy;
      if(q.y<gy-0.2){ q.y=gy+0.02; q.vy=0; q.vx*=0.6; q.vz*=0.6; q.life=Math.min(q.life,0.4); }
    }
  }
}

/* Farming: rye growth + soil irrigation hydration + winter slow-down */
function updateCrops(dt){
  const world=G.world, p=G.player;
  if(!world.crops || !world.crops.size) return;
  const now=G.time;
  const winterFactor = (G.season===3) ? 1.8 : 1.0;
  for(const [k,c] of world.crops){
    if(now-(c.t||0) < 0.9) continue;
    const s=k.split(',');
    const x=+s[0], y=+s[1], z=+s[2];
    if(Math.abs(x-p.x)>48 || Math.abs(z-p.z)>48) continue;
    const id=world.getBlock(x,y,z);
    const en=B.defs[id]&&B.defs[id].en;
    if(en!=='rye0' && en!=='rye1'){ world.crops.delete(k); continue; }
    const below=world.getBlock(x,y-1,z);
    const belowEn=B.defs[below]&&B.defs[below].en;
    if(belowEn==='soil' && G.isNearWater(x,y-1,z)) world.setBlock(x,y-1,z, B.byEn.moist_soil.id);
    if(belowEn!=='soil' && belowEn!=='moist_soil' && belowEn!=='dirt' && belowEn!=='grass'){ continue; }
    const grow=((belowEn==='moist_soil')?20:36) * winterFactor;
    c.acc=(c.acc||0)+dt;
    if(c.acc<grow) continue;
    c.acc=0; c.t=now;
    if(en==='rye0') world.setBlock(x,y,z,B.byEn.rye1.id);
    else { world.setBlock(x,y,z,B.byEn.rye.id); world.crops.delete(k); }
  }
}

/* Sapling growth into real full trees */
function updateSaplings(dt){
  const world=G.world, p=G.player;
  if(!world.saplings || !world.saplings.size) return;
  for(const [k,sp] of world.saplings){
    const s=k.split(',');
    const x=+s[0], y=+s[1], z=+s[2];
    if(Math.abs(x-p.x)>64 || Math.abs(z-p.z)>64) continue;
    if(world.getBlock(x,y,z)!==B.byEn.sapling.id){ world.saplings.delete(k); continue; }
    sp.acc=(sp.acc||0)+dt;
    if(sp.acc < (G.season===3 ? 75 : 42)) continue;
    /* Verify 6 blocks of clear headroom */
    let clear=true;
    for(let dy=1;dy<=6;dy++) if(world.getBlock(x,y+dy,z)!==0){ clear=false; break; }
    if(!clear){ sp.acc=20; continue; }
    world.saplings.delete(k);
    const logId=B.byEn.oak_log.id, leafId=B.byEn.oak_leaves.id;
    const h=5;
    for(let dy=0;dy<h;dy++) world.setBlock(x,y+dy,z,logId);
    for(let dy=-2;dy<=1;dy++){
      const rr=(dy===-1||dy===0)?2:1;
      for(let dz=-rr;dz<=rr;dz++) for(let dx=-rr;dx<=rr;dx++){
        if(dx===0&&dz===0&&dy<0) continue;
        if(rr>1 && Math.abs(dx)===rr && Math.abs(dz)===rr && Math.random()<0.6) continue;
        if(world.getBlock(x+dx,y+h+dy,z+dz)===0) world.setBlock(x+dx,y+h+dy,z+dz,leafId);
      }
    }
  }
}

/* Furnaces: smelt items + toggle real glowing lit-furnace block meta & light! */
function updateFurnaces(dt){
  const world=G.world;
  const FURN_ID=B.byEn.furnace.id;
  for(const [k,f] of world.furnaces){
    const wasLit = f.burn > 0;
    if(f.burn>0) f.burn=Math.max(0,f.burn-dt);
    const inS=f.input[0];
    const rec=inS?B.smeltFor(inS.id):null;
    const outS=f.output[0];
    const canOut=!outS || (rec && outS.id===rec.out && outS.count<64);
    if(rec && canOut){
      if(f.burn<=0 && f.fuel[0]){
        const fid=f.fuel[0].id;
        const b=B.fuelOf(fid);
        if(b>0){
          f.burn=b; f.burnMax=b;
          if(fid==='magma_bucket'){ f.fuel[0]={id:'bucket',count:1}; }
          else { f.fuel[0].count--; if(f.fuel[0].count<=0) f.fuel[0]=null; }
        }
      }
      if(f.burn>0){
        f.cookMax=rec.time;
        f.cook+=dt;
        if(f.cook>=rec.time){
          f.cook=0;
          f.input[0].count--; if(f.input[0].count<=0) f.input[0]=null;
          if(f.output[0]) f.output[0].count+=rec.n; else f.output[0]={id:rec.out,count:rec.n};
        }
      }
    } else f.cook=0;
    const isLit = f.burn > 0;
    if(isLit !== wasLit){
      const p=k.split(',');
      const fx=+p[0], fy=+p[1], fz=+p[2];
      if(world.getBlock(fx,fy,fz)===FURN_ID){
        const m=world.getMeta(fx,fy,fz);
        world.setMeta(fx,fy,fz, isLit ? (m|4) : (m&~4));
      }
    }
  }
}

function updateStatus(dt){
  const p=G.player;
  if(!p){ return; }
  if(!G.status) G.status={shown:'', condText:'', condKind:'warn', trans:'', transKind:'good', transT:0, prevWet:p.wetness, prevTemp:p.temp, prevFrost:p.frost||0, lastLevel:p.level||1};
  const st=G.status;
  if(p.dead){ if(st.shown){ st.shown=''; SC.UI.setStatus(''); } return; }
  let text=null, kind='warn';
  if(p.frost>=1 && !p.creative){ text='你被冻僵了！'; kind='bad'; }
  else if(p.frost>0.05 && p.temp<4){ text='你开始冻僵了'; kind='warn'; }
  else if(p.headInWater && p.breath<=0){ text='你正在溺水！'; kind='bad'; }
  else if(p.headInWater && p.breath<4){ text='你快憋不住气了'; kind='warn'; }
  else if(p.sickT>0){ text='食物中毒，浑身发虚'; kind='bad'; }
  else if(p.health<=4){ text='你伤势严重'; kind='bad'; }
  else if(p.temp<2){ text='你快要冻僵了'; kind='bad'; }
  else if(p.temp<5){ text='你感觉很冷'; kind='warn'; }
  else if(p.temp>19){ text='你中暑了'; kind='bad'; }
  else if(p.temp>16){ text='你感觉很热'; kind='warn'; }
  else if(p.wetness>16){ text='你湿透了'; kind='warn'; }
  else if(p.wetness>9){ text='你身上湿了'; kind='warn'; }
  else if(p.food<=0.5){ text='你饿得不行了'; kind='bad'; }
  else if(p.food<5){ text='你饿了'; kind='warn'; }
  else if(p.stamina<2){ text='你精疲力尽'; kind='warn'; }
  else if(p.stamina<6){ text='你累了'; kind='warn'; }
  else if(p.rest<4){ text='你很困'; kind='warn'; }
  st.condText=text||''; st.condKind=kind;
  if(st.transT<=0){
    if(p.level>(st.lastLevel||1)){ st.trans='你升到了 Lv.'+p.level; st.transKind='good'; st.transT=3.5; st.lastLevel=p.level; }
    else if(st.prevWet>12 && p.wetness<5){ st.trans='你身上干了'; st.transKind='good'; st.transT=3.5; }
    else if(st.prevTemp<5 && p.temp>9){ st.trans='你暖和起来了'; st.transKind='good'; st.transT=3.5; }
    else if((st.prevFrost||0)>0.4 && p.frost<0.05){ st.trans='你缓过来了'; st.transKind='good'; st.transT=3.5; }
    else if(st.prevTemp>16 && p.temp<13){ st.trans='你凉快下来了'; st.transKind='good'; st.transT=3.5; }
  } else if(p.level>(st.lastLevel||1)) st.lastLevel=p.level;
  st.prevWet=p.wetness; st.prevTemp=p.temp; st.prevFrost=p.frost;
  if(st.transT>0) st.transT-=dt;
  const show=st.transT>0?st.trans:st.condText;
  if(show!==st.shown){
    st.shown=show;
    SC.UI.setStatus(show, st.transT>0?st.transKind:st.condKind);
    try{ if(show && SC.AU) SC.AU.notify(st.transT>0?st.transKind:st.condKind); }catch(e){}
  }
}

let streamT=0;
const streamState={ftAvg:16, lastGen:0, slow:0};
function meshOne(world, m){
  const cc=world.chunkAt(m[0],m[1]);
  if(cc) cc.queued[m[2]]=false;
  if(!cc || !cc.generated) return false;
  if(!cc.dirty[m[2]] && cc.meshes[m[2]]) return false;
  if(world.canMesh(cc)){
    cc.dirty[m[2]]=false;
    const mesh=world.buildMesh(m[0],m[1],m[2]);
    if(mesh){ R.uploadSection(m[0],m[1],m[2],mesh); cc.meshes[m[2]]=true; return true; }
  } else {
    cc.dirty[m[2]]=true;
  }
  return false;
}
function streamUpdate(dt){
  const world=G.world, p=G.player;
  const rd=Math.max(3,Math.ceil(R.maxDist/16));
  const cx0=Math.floor(p.x/16), cz0=Math.floor(p.z/16);
  const mobile=R.mobile;
  const target=streamState.ftAvg>26 ? 0.35 : streamState.ftAvg>19 ? 0.6 : 1.0;
  const genMs=(mobile?3.0:4.5)*target, meshMs=(mobile?2.6:4.0)*target;
  const genCap = streamState.ftAvg>26 ? 1 : 2;
  const meshCap = streamState.ftAvg>26 ? 1 : (mobile?2:3);
  if(world.lightQueue.length){
    const backlog=world.lightQueue.length;
    const base=streamState.ftAvg>26 ? 1.6 : 2.6;
    const budget=Math.min(6.0, base * (1 + Math.log2(1 + backlog/256)));
    world.drainLights(budget);
    if(!world.lightQueue.length) world.flushLightDirty();
  }
  if(target<=0.4 && world.meshQueue.length>6){
    streamT-=dt;
    return;
  }
  const t0=performance.now();
  if(!G.streamList || (G.streamFrame||0)+30<G.frame){
    G.streamFrame=G.frame;
    const list=[];
    for(let dz=-rd;dz<=rd;dz++) for(let dx=-rd;dx<=rd;dx++){
      const d=Math.hypot(dx,dz);
      if(d>rd+0.5) continue;
      list.push([cx0+dx,cz0+dz,d]);
    }
    list.sort((a,b)=>a[2]-b[2]);
    G.streamList=list;
  }
  let gen=0;
  for(const c of G.streamList){
    if(gen>=genCap || performance.now()-t0 > genMs) break;
    const ch=world.getChunk(c[0],c[1],false);
    if(!ch){ world.getChunk(c[0],c[1],true); continue; }
    if(!ch.generated){ world.generateChunk(ch); gen++; continue; }
  }
  let meshed=0;
  while(world.meshQueue.length && meshed<meshCap && performance.now()-t0 < genMs+meshMs){
    meshOne(world, world.meshQueue.shift());
    meshed++;
  }
  streamT-=dt;
  if(streamT<=0){
    streamT=2.0;
    const maxD=rd+2;
    let freed=0;
    for(const [k,c] of world.chunks){
      const d=Math.hypot(c.cx-cx0, c.cz-cz0);
      if(d>maxD){
        world.unloadChunk(c.cx,c.cz);
        if(++freed>=4) break;
      }
    }
  }
}

function applyLook(){
  const p=G.player;
  if(p.riding){
    p.riding.targetYaw=p.riding.yaw-G.lookDX;
    p.pitch=U.clamp(p.pitch-G.lookDY, -1.55, 1.55);
  } else {
    p.yaw-=G.lookDX;
    p.pitch=U.clamp(p.pitch-G.lookDY, -1.55, 1.55);
  }
  G.lookDX=0; G.lookDY=0;
}
function updateCamera(dt){
  const p=G.player;
  const targetFov=SC.settings.fov + (G.input.sprint && Math.hypot(p.vx,p.vz)>3?4:0);
  camera.fov+=(targetFov-camera.fov)*Math.min(1,dt*8);
  const eye=p.eyePos();
  const shake=p.hurtT>0?p.hurtT*0.06:0;
  const dir=p.dirVec();
  let lookDir=dir;
  if(G.camMode===1 || G.camMode===2){
    const sign = G.camMode===2 ? 1 : -1;
    const want=G.camDist;
    let d=want;
    for(let s=0.35;s<=want;s+=0.35){
      const tx=eye[0]+sign*dir[0]*s, ty=eye[1]+sign*dir[1]*s, tz=eye[2]+sign*dir[2]*s;
      const bid=G.world.getBlock(Math.floor(tx),Math.floor(ty),Math.floor(tz));
      if(bid>0 && B.defs[bid] && B.defs[bid].solid){ d=Math.max(0.6,s-0.4); break; }
    }
    G.camSmooth = G.camSmooth===undefined ? d : G.camSmooth + (d-G.camSmooth)*Math.min(1,dt*10);
    camera.pos[0]=eye[0]+sign*dir[0]*G.camSmooth;
    camera.pos[1]=eye[1]+sign*dir[1]*G.camSmooth+0.24;
    camera.pos[2]=eye[2]+sign*dir[2]*G.camSmooth;
    if(G.camMode===2) lookDir=[-dir[0], -dir[1], -dir[2]];
  } else {
    camera.pos[0]=eye[0];
    camera.pos[1]=eye[1];
    camera.pos[2]=eye[2];
  }
  camera.pos[0]+=(Math.random()-0.5)*shake;
  camera.pos[1]+=(Math.random()-0.5)*shake;
  camera.pos[2]+=(Math.random()-0.5)*shake;
  camera.dir[0]=lookDir[0]; camera.dir[1]=lookDir[1]; camera.dir[2]=lookDir[2];
  const rl=Math.hypot(lookDir[2],lookDir[0])||1;
  camera.right[0]=-lookDir[2]/rl; camera.right[1]=0; camera.right[2]=lookDir[0]/rl;
  const rx=camera.right;
  camera.up[0]=rx[1]*lookDir[2]-rx[2]*lookDir[1];
  camera.up[1]=rx[2]*lookDir[0]-rx[0]*lookDir[2];
  camera.up[2]=rx[0]*lookDir[1]-rx[1]*lookDir[0];
  const u2=Math.hypot(camera.up[0],camera.up[1],camera.up[2])||1;
  camera.up[0]/=u2; camera.up[1]/=u2; camera.up[2]/=u2;
  const far=Math.max(300, R.maxDist*3);
  camera.far=far;
  U.m4.perspective(camera.proj, camera.fov*Math.PI/180, R.aspect||1, camera.near, far);
  U.m4.lookAt(camera.view, camera.pos, [camera.pos[0]+lookDir[0],camera.pos[1]+lookDir[1],camera.pos[2]+lookDir[2]], [0,1,0]);
  U.m4.mul(camera.vp, camera.proj, camera.view);
  U.m4.invert(camera.invVP, camera.vp);
  U.m4.invert(camera.invProj, camera.proj);
  camera.frustum.fromMatrix(camera.vp);
  const sp=[camera.pos[0]+G.sunDir[0]*100, camera.pos[1]+G.sunDir[1]*100, camera.pos[2]+G.sunDir[2]*100];
  const clip=[camera.vp[0]*sp[0]+camera.vp[4]*sp[1]+camera.vp[8]*sp[2]+camera.vp[12],
              camera.vp[1]*sp[0]+camera.vp[5]*sp[1]+camera.vp[9]*sp[2]+camera.vp[13],
              camera.vp[2]*sp[0]+camera.vp[6]*sp[1]+camera.vp[10]*sp[2]+camera.vp[14],
              camera.vp[3]*sp[0]+camera.vp[7]*sp[1]+camera.vp[11]*sp[2]+camera.vp[15]];
  if(clip[3]>0.01){
    R.sunScreenUV=[(clip[0]/clip[3])*0.5+0.5,(clip[1]/clip[3])*0.5+0.5];
  } else R.sunScreenUV=[-2,-2];
}

let last=0, fpsAcc=0, fpsN=0;
function loop(now){
  requestAnimationFrame(loop);
  if(!last) last=now;
  const rawMs=now-last;
  let dt=rawMs/1000; last=now;
  if(rawMs>0 && rawMs<400) streamState.ftAvg=streamState.ftAvg*0.9+rawMs*0.1;
  if(dt>0.1) dt=0.1;
  fpsAcc+=dt; fpsN++;
  if(fpsAcc>0.5){ G.fps=fpsN/fpsAcc; fpsAcc=0; fpsN=0; }
  if(!G.started || !R.ready) return;
  G.frame++;
  const modal=SC.UI.isModal();
  const paused=modal && SC.UI.open!=='screen-inv' && SC.UI.open!=='screen-body' && SC.UI.open!=='screen-furnace' && SC.UI.open!=='screen-chest';
  const p=G.player;
  if(paused || p.dead){
    updateCamera(dt);
    updateEnv(dt);
    R.render(G);
    SC.UI.update(dt);
    return;
  }
  G.time+=dt;
  G.world.timeOfDay=(G.world.timeOfDay + dt/G.dayLength);
  if(G.world.timeOfDay>1) G.world.timeOfDay-=1;
  updateWeather(dt);
  if(G.sleeping){
    G.world.timeOfDay=(G.world.timeOfDay + dt*0.06);
    if(G.world.timeOfDay>1) G.world.timeOfDay-=1;
    p.health=Math.min(p.maxHealth, p.health+dt*1.2);
    const day=G.day;
    if(day>0.35){
      G.sleeping=false;
      p.sleeping=false;
      p.rest=p.maxRest;
      SC.UI.toast('天亮了，你睡得很香');
      if(G.status){ G.status.trans='你睡了一觉，精神多了'; G.status.transKind='good'; G.status.transT=4; }
      D('sleepfade').style.opacity=0;
    } else D('sleepfade').style.opacity=0.85;
  }
  updateEnv(dt);
  updateStatus(dt);
  applyLook();
  if(G.player.riding && G.input.sneak){
    if(G.player.dismount(G)){ SC.UI.toast('下马'); G.input.sneak=false; D('btnSneak').classList.remove('active'); }
  }
  p.update(dt, G);
  G.manager.update(dt, G);
  G.entities=G.manager.entities;
  G.world.updateFalling(dt);
  G.world.updateLiquids(dt);
  updateFurnaces(dt);
  updateCrops(dt);
  updateSaplings(dt);
  updateParticles(dt);
  streamUpdate(dt);
  G.swing=p.swing;
  G.bob=p.bob;
  G.heldItem=p.selected();
  p.heldLight=Math.max(p.headInWater?0.4:1, G.world.getBlk(Math.floor(p.x),Math.floor(p.y+1),Math.floor(p.z))/15);
  updateCamera(dt);
  updateTarget();
  G.mobInFront=findMobInFront((p.heldTool()&&p.heldTool().reach)||3.4);
  if(G.input.attack && G.mobInFront) doAttack(G.mobInFront);
  else p.mineTick(dt, G);
  R.render(G);
  SC.UI.update(dt);
  if(SC.UI.open==='screen-furnace') SC.UI.refreshFurnace();
  const wind=0.35+(G.day<0.4?0.2:0)+(G.world.weather.raining?0.8:0);
  SC.AU.updateAmbient(wind, G.world.weather.raining?1:0);
  if(now-G.lastSave>45000){ G.lastSave=now; saveGame(); }
  if(R.mobile && G.frame%600===0) saveGame();
  if((G.frame&15)===0) R.syncSize();
  if(now-(G.lastAdapt||0)>4000){
    G.lastAdapt=now;
    const wantScale=(SC.settings.scale||100)/100;
    const base=SC.R.QUAL[SC.R.quality].scale;
    const maxMul=Math.min(1.0, 1.0/base);
    if(G.fps<24 && R.scaleMul>0.62){ R.scaleMul=Math.max(0.6,R.scaleMul-0.1); R.resize(); }
    else if(G.fps>52 && R.scaleMul<Math.min(wantScale,maxMul)){ R.scaleMul=Math.min(Math.min(wantScale,maxMul),R.scaleMul+0.06); R.resize(); }
  }
  if(SC.UI.syncActionBar && (G.frame&31)===0) SC.UI.syncActionBar();
}
window.addEventListener('beforeunload',()=>{ try{ saveGame(); }catch(e){} });

if(document.readyState==='complete'||document.readyState==='interactive') boot();
else window.addEventListener('DOMContentLoaded',boot);
})();

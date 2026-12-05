(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B, W = SC.WORLD;

const UI = SC.UI = {open:null, hand:null, craft:null, furnace:null, chest:null, game:null, touch:false, invCols:10};
/* --- virtual mouse ("内置鼠标") -----------------------------------------
   While an item screen is open on desktop we keep the pointer captured and
   drive our own cursor with raw mouse deltas.  The drag engine below is shared
   by the real cursor, the virtual cursor and touch, so losing the lock (Esc,
   alt-tab, denied request, `` pressed by the user) silently falls back to the
   real cursor instead of breaking the screen. */
const VM_SCREENS={'screen-inv':1,'screen-body':1,'screen-furnace':1,'screen-chest':1};
UI.vmouse={ready:false, locked:false, detached:false, x:0, y:0, down:false, button:0, el:null};
UI.LONG_PRESS=450;   /* hold this long on a slot to switch to split mode */
/* Hold Alt to temporarily let go of the pointer lock so the on-screen HUD
   buttons can be clicked; releasing it captures the mouse again. */
UI.holdFree=false;
UI.freeHint=function(on){
  const e=D('freeHint');
  if(e) e.classList.toggle('on', !!on);
};
const D = id=>document.getElementById(id);
const SCREENS=['screen-menu','screen-loading','screen-pause','screen-death','screen-inv','screen-body','screen-furnace','screen-chest','screen-recip','screen-settings','screen-help','screen-stats'];

function el(tag, cls, parent){
  const e=document.createElement(tag);
  if(cls) e.className=cls;
  if(parent) parent.appendChild(e);
  return e;
}
function applyIcon(e, name){
  if(name){
    e.style.backgroundImage='url('+SC.TJ.iconURL(name)+')';
    e.style.backgroundSize='100% 100%';
    e.style.backgroundRepeat='no-repeat';
    e.style.backgroundPosition='center';
    e.style.imageRendering='pixelated';
  } else {
    e.style.backgroundImage='';
  }
}
function svgHeart(on){
  return '<svg viewBox="0 0 20 20"><path d="M10 17 C4 12 1 9 1 6 C1 3 3 1 6 1 C8 1 9.5 2 10 4 C10.5 2 12 1 14 1 C17 1 19 3 19 6 C19 9 16 12 10 17Z" fill="'+(on?'#e34747':'rgba(255,255,255,.14)')+'"/></svg>';
}
function svgFood(on){ return '<svg viewBox="0 0 20 20"><path d="M10 2 C15 2 18 5 18 9 C18 14 14 18 10 18 C6 18 2 14 2 9 C2 5 5 2 10 2Z" fill="'+(on?'#d9a441':'rgba(255,255,255,.14)')+'"/><circle cx="8" cy="8" r="2" fill="rgba(0,0,0,.25)"/><circle cx="12" cy="11" r="2" fill="rgba(0,0,0,.25)"/></svg>'; }
function slotMax(id){ const it=B.items[id]; return it?it.stack:64; }
/* SC2 style segmented bar helpers */
function segBar(parent, n, cls, id){
  const d=document.createElement('div');
  d.className='sbar'+(cls?' '+cls:'');
  if(id) d.id=id;
  for(let i=0;i<n;i++) d.appendChild(document.createElement('i'));
  if(parent) parent.appendChild(d);
  return d;
}
function fillSeg(el, frac){
  if(!el) return;
  const kids=el.children, n=kids.length;
  if(!n) return;
  const f=Math.floor(Math.max(0,Math.min(1,frac||0))*n+1e-6);
  for(let i=0;i<n;i++){
    const on=i<f;
    const k=kids[i];
    if(on!==k._on){ k._on=on; k.className=on?'f':''; }
  }
}
function fmtMult(v){ return '× '+v.toFixed(2); }
function statRow(lbl, val, box){
  return '<div class="statrow"><span class="lbl">'+lbl+'</span><span class="'+(box?'valbox':'val')+'">'+val+'</span></div>';
}

UI.init = function(game){
  UI.game=game;
  UI.touch = ('ontouchstart' in window) || navigator.maxTouchPoints>0;
  if(UI.touch) D('touch').classList.remove('hidden');
  UI.buildFrost();
  UI.buildHotbar();
  UI.buildVitals();
  UI.bindButtons();
  UI.bindKeyboard();
  UI.bindPointer();
  UI.bindDragGlobal();
  UI.buildRecipTabs();
  UI.renderSettings();
  UI.setScreen(null);
  UI.update(0);
};

UI.setScreen = function(name){
  if(UI.split) UI.split=null;              /* leaving a screen always ends split mode */
  UI.open=name;
  for(const s of SCREENS){
    const e=D(s); if(e) e.classList.toggle('hidden', s!==name);
  }
  if(name!=='screen-pause'){ const pm=D('pauseMore'); if(pm) pm.classList.add('hidden'); }
  if(name!==null) UI.returnHand();
  if(name===null){
    D('hud').classList.toggle('hidden', !UI.game.started);
    D('touch').classList.toggle('hidden', !(UI.touch && UI.game.started && !UI.game.player.dead));
  }
  if(name) D('hud').classList.toggle('hidden', name==='screen-menu'||name==='screen-loading');
  if(name && document.pointerLockElement && !VM_SCREENS[name]) document.exitPointerLock();
  if(name && VM_SCREENS[name]) UI.vmouseBegin(); else UI.vmouseEnd();
};
UI.isModal = function(){ return UI.open!==null; };

UI.setStatus = function(text, kind){
  const e=D('statusMsg');
  if(!e) return;
  if(!text){ e.classList.remove('on'); e.textContent=''; return; }
  e.textContent=text;
  e.className='on'+(kind?' '+kind:'');
};
UI.toast = function(msg){
  const t=el('div','toast',D('toasts'));
  t.textContent=msg;
  setTimeout(()=>t.remove(),2600);
};

UI.buildFrost = function(){
  try{
    const cv=document.createElement('canvas'); cv.width=512; cv.height=512;
    const ctx=cv.getContext('2d');
    ctx.clearRect(0,0,512,512);
    function branch(x,y,ang,len,w,depth){
      if(depth<=0||len<3) return;
      const nx=x+Math.cos(ang)*len, ny=y+Math.sin(ang)*len;
      ctx.strokeStyle='rgba(222,240,255,'+(0.10+0.14*Math.random()).toFixed(3)+')';
      ctx.lineWidth=w; ctx.lineCap='round';
      ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(nx,ny); ctx.stroke();
      if(Math.random()<0.72) branch(nx,ny,ang+(Math.random()-0.5)*0.8,len*0.72,w*0.75,depth-1);
      if(Math.random()<0.55) branch(nx,ny,ang+(Math.random()-0.5)*1.7,len*0.5,w*0.6,depth-1);
      if(Math.random()<0.3) branch(nx,ny,ang+(Math.random()-0.5)*2.6,len*0.42,w*0.5,depth-1);
    }
    for(let i=0;i<110;i++){
      const side=(Math.random()*4)|0;
      let x,y,ang;
      if(side===0){ x=Math.random()*512; y=-4; ang=Math.PI/2; }
      else if(side===1){ x=Math.random()*512; y=516; ang=-Math.PI/2; }
      else if(side===2){ x=-4; y=Math.random()*512; ang=0; }
      else { x=516; y=Math.random()*512; ang=Math.PI; }
      branch(x,y,ang+(Math.random()-0.5)*0.6, 26+Math.random()*42, 2.2, 6);
    }
    for(let i=0;i<60;i++){
      const x=Math.random()*512, y=Math.random()*512;
      ctx.fillStyle='rgba(235,246,255,'+(0.04+Math.random()*0.10).toFixed(3)+')';
      ctx.beginPath(); ctx.arc(x,y,4+Math.random()*14,0,6.283); ctx.fill();
    }
    const g=ctx.createRadialGradient(256,256,80,256,256,360);
    g.addColorStop(0,'rgba(210,230,255,0)');
    g.addColorStop(0.55,'rgba(215,235,255,0.12)');
    g.addColorStop(1,'rgba(228,244,255,0.62)');
    ctx.fillStyle=g; ctx.fillRect(0,0,512,512);
    UI.frostURL=cv.toDataURL();
    const a=D('frostA'), b=D('frostB');
    if(a) a.style.backgroundImage='url('+UI.frostURL+')';
    if(b) b.style.backgroundImage='url('+UI.frostURL+')';
  }catch(e){}
};
UI.refreshFrost = function(){
  const p=UI.game && UI.game.player;
  if(!p) return;
  const f=p.frost||0;
  const a=D('frostA'), b=D('frostB');
  if(a){ a.style.opacity=(f*0.95).toFixed(3); }
  if(b){ b.style.opacity=(f*0.7).toFixed(3); }
  const cf=D('coldflash');
  if(cf) cf.style.opacity=Math.max((p.temp<4 && !p.creative)?0.35:0, f*0.55).toFixed(3);
};
UI.buildVitals = function(){
  const box=D('vitals');
  if(!box) return;
  box.innerHTML='';
  UI.hudBars={};
  const rows=[['hp','生命'],['st','体力'],['fd','饥饿'],['rs','睡眠'],['wt','潮湿'],['tp','体温']];
  for(const [k,label] of rows){
    const r=el('div','vrow',box);
    const n=el('span','vname',r); n.textContent=label;
    UI.hudBars[k]=segBar(r,10,k);
  }
  const ox=el('div','vrow',box);
  ox.id='oxRow'; ox.classList.add('hidden');
  const on=el('span','vname',ox); on.textContent='氧气';
  UI.hudBars.ox=segBar(ox,10,'wt');
};

UI.buildHotbar = function(){
  const hb=D('hotbar'); hb.innerHTML='';
  for(let i=0;i<10;i++){
    const s=el('div','slot',hb);
    s.innerHTML='<div class="ic"></div><span class="cnt"></span><div class="dur"><i></i></div>';
    s.onclick=()=>{ UI.game.player.hotbar=i; UI.refreshHotbar(true); UI.refreshBars(); };
  }
};

UI.refreshHotbar = function(showName){
  const p=UI.game.player; if(!p) return;
  const hb=D('hotbar').children;
  for(let i=0;i<10;i++){
    const s=p.inv[i];
    const e=hb[i];
    if(!e) continue;
    const ic=e.children[0], cnt=e.children[1], dur=e.children[2];
    e.classList.toggle('sel', p.hotbar===i);
    if(s){
      applyIcon(ic, B.items[s.id]?B.items[s.id].icon:s.id);
      ic.style.opacity='1';
      cnt.textContent=s.count>1?s.count:'';
      const md=B.maxDur(s.id);
      if(md && s.dur!==undefined){ dur.style.display='block'; const f=s.dur/md; dur.children[0].style.width=(f*100)+'%'; dur.children[0].style.background=f>0.5?'#5ad45a':f>0.2?'#e0a83c':'#d9534f'; }
      else dur.style.display='none';
    } else {
      ic.style.backgroundImage=''; cnt.textContent=''; dur.style.display='none';
    }
  }
  if(showName){
    const s=p.selected();
    const nm=D('itemname');
    nm.textContent=s?B.itemName(s.id):'';
    nm.classList.toggle('on',!!s);
    clearTimeout(UI.nameT);
    UI.nameT=setTimeout(()=>nm.classList.remove('on'),1400);
  }
};

UI.refreshBars = function(){
  const g=UI.game, p=g.player;
  if(!p) return;
  const hb=UI.hudBars;
  if(hb){
    fillSeg(hb.hp, p.health/p.maxHealth);
    fillSeg(hb.st, p.stamina/p.maxStamina);
    fillSeg(hb.fd, p.food/p.maxFood);
    fillSeg(hb.rs, p.rest/p.maxRest);
    fillSeg(hb.wt, p.wetness/p.maxWetness);
    fillSeg(hb.tp, p.temp/p.maxTemp);
    if(hb.tp) hb.tp.classList.toggle('cold', p.temp<6);
    const lowAir=(p.breath<p.maxBreath-0.05)||p.headInWater;
    const oy=D('oxRow');
    if(oy) oy.classList.toggle('hidden', !lowAir);
    if(lowAir) fillSeg(hb.ox, p.breath/p.maxBreath);
    const full = p.health>=p.maxHealth-0.01 && p.food>=p.maxFood-0.01 && p.stamina>=p.maxStamina-0.01 &&
                 p.rest>=p.maxRest-0.01 && p.wetness<1 && p.frost<0.01;
    D('vitals').style.opacity = full?0.42:0.96;
  }
  UI.refreshFrost();
  if(UI.open==='screen-body') UI.refreshBody();
};

let hudT=0;
UI.update = function(dt){
  const g=UI.game;
  if(!g || !g.player || !g.world) return;
  hudT-=dt||0;
  if(hudT>0){ UI.updateGhost(); return; }
  hudT=0.1;
  const p=g.player;
  UI.refreshBars();
  D('dmgflash').style.opacity=p.hurtT>0?Math.min(1,p.hurtT*3):0;
  D('coldflash').style.opacity=(p.temp<4 && !p.creative)?0.5:0;
  const hint=D('reticleHint');
  const s=p.selected();
  const it=s?B.items[s.id]:null;
  if(!UI.isModal()){
    let txt='';
    if(g.target){
      const def=B.defs[g.target.id];
      if(def.en==='workbench') txt='轻点/右键：打开工作台';
      else if(def.en==='furnace') txt='轻点/右键：打开熔炉';
      else if(def.en==='chest') txt='轻点/右键：打开箱子';
      else if(def.en==='campfire') txt='轻点/右键：打开营火';
      else if(def.en==='wood_door'||def.en==='iron_door'||def.en==='trapdoor') txt='轻点/右键：开关'+def.cn;
      else if(def.en==='keg') txt='轻点/右键：点燃火药桶';
      else if(def.en==='bed') txt='轻点/右键：设重生点并入睡';
      else if(it && it.tool==='shovel' && (def.en==='grass'||def.en==='dirt')) txt='轻点/右键：开垦耕地';
      else if(it && it.id==='bucket' && (def.en==='water'||def.en==='magma')) txt='轻点/右键：装满'+def.cn;
      else if(it && (it.id==='water_bucket'||it.id==='magma_bucket')) txt='轻点/右键：倒出'+(it.id==='water_bucket'?'水':'岩浆');
      else if(it && it.id==='bow') txt='右键：拉弓射箭';
      else if(it && it.throwDmg) txt='右键：投掷 '+it.cn;
      else if(it && it.food) txt='轻点/右键：食用 '+it.cn;
      else if(it && it.place!==undefined) txt='轻点/右键：放置 '+it.cn;
    } else if(it){
      if(it.id==='bow') txt='右键：拉弓射箭';
      else if(it.throwDmg) txt='右键：投掷 '+it.cn;
      else if(it.food && p.food<p.maxFood-0.5 && it.place===undefined) txt='右键：食用 '+it.cn;
    }
    if(txt){ hint.textContent=txt; hint.style.opacity=0.88; } else hint.style.opacity=0;
  } else hint.style.opacity=0;
  const cmp=D('compassHud');
  if(cmp){
    const hasCmp = !UI.isModal() && p.countItem && p.countItem('compass')>0;
    cmp.classList.toggle('hidden', !hasCmp);
    if(hasCmp){
      const fx=-Math.sin(p.yaw), fz=-Math.cos(p.yaw);
      const heading=Math.atan2(fx, -fz);
      const dirs=['北','东北','东','东南','南','西南','西','西北'];
      const di=((Math.round(heading/(Math.PI/4))%8)+8)%8;
      cmp.children[0].textContent=dirs[di]+' '+(((heading*180/Math.PI)%360+360)%360|0)+'°';
      if(g.spawn){
        const tx=g.spawn.x-p.x, tz=g.spawn.z-p.z;
        const dist=Math.hypot(tx,tz);
        const rel=Math.atan2(tx,-tz)-heading;
        const arrows=['↑','↗','→','↘','↓','↙','←','↖'];
        const ai=((Math.round(rel/(Math.PI/4))%8)+8)%8;
        cmp.children[2].textContent='出生点 '+arrows[ai]+' '+Math.round(dist)+'m';
      }
    }
  }
  if(SC.settings.debug){
    const d=D('debug'); d.classList.remove('hidden');
    const w=g.world;
    const seasons=['春','夏','秋','冬'];
    const sname=seasons[(g.season|0)&3]||'春';
    d.textContent='FPS '+g.fps.toFixed(0)+'  位置 '+p.x.toFixed(1)+' '+p.y.toFixed(1)+' '+p.z.toFixed(1)+
      '\n区块 '+w.chunks.size+'  网格 '+SC.R.sections.size+'  绘制 '+SC.R.stats.draws+
      '\n第'+((g.time/900|0)+1)+'天·'+sname+' '+((w.timeOfDay*24)|0)+'时  天气 '+(w.weather.snowing?'雪':w.weather.raining?'雨':'晴')+
      '\n等级 Lv.'+p.level+'  生物 '+g.entities.filter(e=>e.def).length+'  掉落 '+g.entities.filter(e=>!e.def).length;
  } else D('debug').classList.add('hidden');
  UI.refreshHotbar(false);
  UI.updateGhost();
};

UI.applyRedFrames = function(){
  const h=UI.hand;
  const slots=document.querySelectorAll('.slot');
  let origin=null;
  const sp=UI.split;
  for(const e of slots){
    const isOrigin = !!(sp && e._arr===sp.arr && e._i===sp.idx);
    if(e._red!==isOrigin){ e._red=isOrigin; e.classList.toggle('red', isOrigin); }
    if(isOrigin) origin=e;
  }
  if(h) h.pinnedEl=origin;
  const hint=D('splitHint');
  if(hint) hint.classList.toggle('on', !!sp);
};
UI.updateGhost = function(){
  const ghost=D('dragGhost');
  const h=UI.hand;
  if(!h){ if(ghost._on){ ghost._on=false; ghost.classList.remove('on','split'); } return; }
  if(!ghost._on){ ghost._on=true; ghost.classList.add('on'); }
  if(ghost._id!==h.item.id){
    ghost._id=h.item.id;
    const item=B.items[h.item.id];
    applyIcon(ghost, item?item.icon:h.item.id);
  }
  const cnt=ghost.children[0];
  const t=h.item.count>1?String(h.item.count):'';
  if(cnt.textContent!==t) cnt.textContent=t;
  ghost.style.transform='translate('+Math.round(h.x-22)+'px,'+Math.round(h.y-22)+'px)';
};

/* ---------------- split mode ("分组") ------------------------------------
   Modelled on the original: long-press a stack and it *stays where it is*
   with a red frame around it; every slot you click afterwards receives one
   item.  Clicking the framed stack again cancels the mode.  Nothing is ever
   held in the cursor while splitting, and running the source empty ends it.
--------------------------------------------------------------------------*/
UI.split=null;
UI.splitStart = function(arr, idx, el){
  const s=arr[idx];
  if(!s || s.count<2) return false;
  UI.split={arr, idx, el};
  UI.applyRedFrames();
  UI.updateGhost();
  return true;
};
UI.splitCancel = function(){
  if(!UI.split) return;
  UI.split=null;
  UI.applyRedFrames();
  UI.afterChange();
};
UI.splitPlace = function(arr, idx){
  const sp=UI.split;
  if(!sp) return false;
  const src=sp.arr[sp.idx];
  if(!src || src.count<=0){ UI.splitCancel(); return false; }
  const t=arr[idx];
  if(t){
    if(t.id!==src.id || t.count>=slotMax(t.id)) return false;
    t.count++;
  } else {
    arr[idx]={id:src.id,count:1,dur:src.dur};
  }
  src.count--;
  if(src.count<=0) sp.arr[sp.idx]=null;
  SC.AU.click();
  if(src.count<=0){ UI.split=null; }
  UI.afterChange();
  return true;
};

/* ---------------- drag & drop engine -------------------------------------
   Vanilla SurvivalCraft feel: press a slot and the stack sticks to the
   pointer; drag it and release over the destination.  A press + release on the
   same slot without moving keeps the stack *in hand* (sticky), so the classic
   click-then-click flow keeps working for players who prefer it.
--------------------------------------------------------------------------*/
UI.slotUnder = function(x,y){
  let el=null;
  try{ el=document.elementFromPoint(x,y); }catch(e){ return null; }
  if(!el || !el.closest) return null;
  const s=el.closest('.slot, #bodyFigure');
  if(!s) return null;
  return (s._arr || s._isBody) ? s : null;
};
UI.pressSlot = function(el, ev){
  const h=UI.hand, opts=el._opts||{};
  const sp=UI.split;
  if(sp){
    /* while splitting, a click either cancels (on the framed stack) or drops
       exactly one item into the clicked slot */
    if(el._arr===sp.arr && el._i===sp.idx){ UI.splitCancel(); return; }
    if(el._isBody || opts.output || opts.equip){ UI.splitCancel(); return; }
    UI.splitPlace(el._arr, el._i);
    return;
  }
  const x=ev?(ev.clientX||0):0, y=ev?(ev.clientY||0):0;
  if(h){
    if(el._isBody){ UI.dropOnBody(h); return; }
    if(opts.output){ UI.takeOutput(el._arr, el._i, el); return; }
    if(opts.equip){ UI.tryEquipInto(el, h); return; }
    UI.dropStack(h, el._arr, el._i);
    return;
  }
  if(el._isBody) return;
  if(ev && ev.shiftKey && !h && UI.shiftClickSlot(el)) return;
  if(opts.output){ UI.takeOutput(el._arr, el._i, el); return; }
  if(opts.equip){ UI.takeEquip(el._arr, el._i, el); return; }
  const arr=el._arr, i=el._i, s=arr[i];
  if(!s) return;
  let item=s;
  if(ev && ev.button===2 && s.count>1){          /* right grab = half the stack */
    const take=Math.ceil(s.count/2);
    item={id:s.id,count:take,dur:s.dur};
    s.count-=take;
  } else {
    arr[i]=null;
  }
  UI.hand=UI.newHand(item, arr, i, el, ev);
  UI.hand.held=true;
  const myHand=UI.hand;
  UI.afterChange();
  /* long press => put the stack back and switch to split mode */
  myHand.longT=setTimeout(()=>{
    if(UI.hand!==myHand || !myHand.held || myHand.moved) return;
    const restore=myHand.item;
    if(restore.count<2 || myHand.from.arr[myHand.from.idx]){
      /* nothing to split (or the origin is occupied) - keep it in hand */
      return;
    }
    myHand.from.arr[myHand.from.idx]=restore;
    UI.hand=null;
    UI.splitStart(myHand.from.arr, myHand.from.idx, myHand.src);
    UI.updateGhost();
    UI.afterChange();
  },UI.LONG_PRESS);
};
/* move every item of the hand into arr[idx]; what does not fit goes home */
UI.dropStack = function(h, arr, idx){
  const s=arr[idx];
  let rest=null;
  if(s && s.id===h.item.id){
    const room=slotMax(s.id)-s.count;
    const add=Math.min(room,h.item.count);
    s.count+=add; h.item.count-=add;
    if(h.item.count>0) rest=UI.placeStackInto(h.from.arr, h.from.idx, h.item);
  } else if(!s){
    arr[idx]=h.item; h.item=null;                 /* the stack now lives in the slot */
  } else {
    /* different item: swap, the displaced stack goes back where we picked up */
    arr[idx]=h.item; h.item=null;
    rest=UI.placeStackInto(h.from.arr, h.from.idx, s);
  }
  h.split=false;
  if(h.item && h.item.count>0){                   /* merge leftover did not fit home */
    if(rest && rest.count>0) h.item=rest;
    UI.toast('装不下了');
  } else if(rest && rest.count>0){
    h.item=rest; h.from={arr, idx};
    UI.toast('装不下了');
  } else {
    UI.hand=null;
  }
  if(UI.hand && (!UI.hand.item || UI.hand.item.count<=0)) UI.hand=null;
  UI.afterChange();
};
UI.moveHand = function(x,y){
  const h=UI.hand; if(!h) return;
  h.x=x; h.y=y;
  if(!h.moved && Math.abs(x-h.downX)+Math.abs(y-h.downY)>6){
    h.moved=true;
    if(h.longT){ clearTimeout(h.longT); h.longT=null; }
  }
  UI.updateGhost();
};
UI.releaseHand = function(x,y){
  const h=UI.hand; if(!h) return;
  if(h.longT){ clearTimeout(h.longT); h.longT=null; }
  h.held=false;
  const el=UI.slotUnder(x,y);
  if(!el){ UI.returnHand(); return; }
  if(el===h.src && !h.moved){
    /* quick press on the same slot: keep it in hand (classic pick-up) */
    UI.updateGhost();
    return;
  }
  if(el._isBody){ UI.dropOnBody(h); return; }
  const opts=el._opts||{};
  if(opts.output){ UI.takeOutput(el._arr, el._i, el); return; }
  if(opts.equip){ UI.tryEquipInto(el, h); return; }
  UI.dropStack(h, el._arr, el._i);
};

UI.afterChange = function(){
  UI.refreshHotbar(false);
  UI.recomputeCraft();
  UI.refreshSlotContents();
  UI.applyRedFrames();
  if(UI.open==='screen-body') UI.refreshBody();
  if(UI.open==='screen-furnace') UI.refreshFurnaceBars();
  UI.refreshBars();
  UI.updateGhost();
};
UI.refreshSlotContents = function(){
  const slots=document.querySelectorAll('.slot');
  for(const e of slots){
    if(e._arr) UI.renderSlotContent(e, e._arr[e._i]);
  }
  UI.applyRedFrames();
};
UI.returnHand = function(){
  const h=UI.hand;
  if(!h){ UI.updateGhost(); return; }
  if(h.item && h.item.count>0 && h.from.arr===UI.craftOutArr && UI.game && UI.game.player){
    UI.game.player.addItem(h.item.id, h.item.count);
  } else if(h.item && h.item.count>0){
    const left=UI.placeStackInto(h.from.arr, h.from.idx, h.item);
    if(left && left.count>0 && UI.game && UI.game.player){
      const p=UI.game.player, d=p.dirVec();
      UI.game.spawnItem(left.id,left.count,p.x,p.y+1,p.z,d[0]*2,2,d[2]*2);
    }
  }
  UI.hand=null;
  UI.afterChange();
};
UI.placeStackInto = function(arr, idx, stack){
  const s=arr[idx];
  if(s && s.id===stack.id){
    const room=slotMax(s.id)-s.count;
    const add=Math.min(room,stack.count);
    s.count+=add; stack.count-=add;
    return stack.count>0?stack:null;
  }
  arr[idx]=stack;
  return s||null;
};
UI.placeOneInto = function(arr, idx){
  const h=UI.hand; if(!h) return false;
  const s=arr[idx];
  if(!s){ arr[idx]={id:h.item.id,count:1,dur:h.item.dur}; h.item.count--; }
  else if(s.id===h.item.id){
    const max=slotMax(s.id);
    if(s.count>=max) return false;
    s.count++; h.item.count--;
  } else return false;
  if(h.item.count<=0) UI.hand=null;
  UI.afterChange();
  return true;
};

UI.bindDragGlobal = function(){
  window.addEventListener('pointermove',(e)=>{
    if(UI.vmouse.locked) return;                 /* virtual cursor drives this */
    if(!UI.hand) return;
    UI.moveHand(e.clientX,e.clientY);
  },true);
  window.addEventListener('pointerup',(e)=>{
    if(UI.vmouse.locked) return;
    const h=UI.hand;
    if(!h || !h.held) return;
    UI.releaseHand(e.clientX,e.clientY);
  },true);
  window.addEventListener('pointercancel',(e)=>{
    if(UI.vmouse.locked) return;
    if(UI.hand && UI.hand.held) UI.returnHand();
  },true);
  /* single entry point for every press on a slot (mouse / touch / pen) */
  document.addEventListener('pointerdown',(e)=>{
    if(UI.vmouse.locked) return;
    const el=e.target.closest && e.target.closest('.slot, #bodyFigure');
    if(el && (el._arr || el._isBody)){
      e.preventDefault(); e.stopPropagation();
      try{ el.setPointerCapture(e.pointerId); }catch(err){}
      UI.pressSlot(el, e);
    } else if(UI.hand){
      UI.returnHand();
    }
  },true);
};

/* ---------------- virtual mouse ------------------------------------------
   The pointer stays captured while an item screen is open, so the cursor can
   never leave the window mid-drag.  `` toggles the capture; losing the lock by
   any means (Esc, alt-tab, a denied request) drops back to the real cursor
   without disturbing a drag in progress.
--------------------------------------------------------------------------*/
/* Pointer lock can throw (iframes / headless) or reject asynchronously; both
   used to surface as noisy uncaught errors when a world was started. */
function tryLock(cv){
  if(!cv || !cv.requestPointerLock) return;
  try{ const r=cv.requestPointerLock(); if(r && r.catch) r.catch(()=>{}); }catch(e){}
}
UI._tryLock=tryLock;

UI.vmouseWant = function(){
  return !UI.touch && !!(SC.settings && SC.settings.vmouse) && !!VM_SCREENS[UI.open||''];
};
UI.vmouseActive = function(){ return UI.vmouseWant() && !UI.vmouse.detached; };
UI.vmouseBegin = function(){
  if(!UI.vmouseWant()) return;
  if(!UI.vcursor){
    const v=document.createElement('div');
    v.id='vcursor';
    v.innerHTML='<svg viewBox="0 0 24 24"><path d="M5 2 L5 19 L9.5 15 L12.3 21 L15 19.6 L12.2 13.9 L18.5 13.6 Z"/></svg>';
    document.body.appendChild(v);
    UI.vcursor=v;
  }
  const cv=SC.R && SC.R.canvas;
  if(!cv || !cv.requestPointerLock) return;
  UI.vmouse.x=window.innerWidth*0.5;
  UI.vmouse.y=window.innerHeight*0.5;
  UI.vcursor.style.transform='translate('+(UI.vmouse.x-12)+'px,'+(UI.vmouse.y-12)+'px)';
  UI.vcursor.classList.add('on');
  UI.vmouse.detached=false;
  tryLock(cv);
  clearTimeout(UI.vmouse.tryT);
  UI.vmouse.tryT=setTimeout(()=>{
    if(UI.vmouseWant() && document.pointerLockElement!==cv) UI.vmouseDetach(true);
  },700);
};
UI.vmouseEnd = function(){
  clearTimeout(UI.vmouse.tryT);
  UI.vmouse.locked=false;
  UI.vmouse.detached=false;
  if(UI.vcursor) UI.vcursor.classList.remove('on');
  const h=D('vmouseHint'); if(h) h.classList.remove('on');
  if(document.pointerLockElement && VM_SCREENS[UI.open||'']) document.exitPointerLock();
};
UI.vmouseDetach = function(quiet){
  UI.vmouse.locked=false;
  UI.vmouse.detached=true;
  if(UI.vcursor) UI.vcursor.classList.remove('on');
  const h=D('vmouseHint'); if(h) h.classList.remove('on');
  const cv=SC.R && SC.R.canvas;
  if(document.pointerLockElement===cv) document.exitPointerLock();
  if(!quiet) UI.toast('已释放鼠标，可以正常点击（按 ` 重新捕获）');
};
UI.vmouseToggle = function(){
  if(UI.vmouse.detached){
    UI.vmouse.detached=false;
    UI.vmouseBegin();
    UI.toast('鼠标已捕获（按 ` 释放）');
  } else UI.vmouseDetach(false);
};
UI.vmouseHit = function(x,y){
  let el=null;
  try{ el=document.elementFromPoint(x,y); }catch(e){}
  return el;
};
function synthEv(el, type, x, y, button){
  const Ctor=(type==='click'||type==='mousedown'||type==='mouseup')?MouseEvent:PointerEvent;
  const opt={bubbles:true,cancelable:true,composed:true,clientX:x,clientY:y,screenX:x,screenY:y,button,buttons:0,view:window};
  if(Ctor===PointerEvent){ opt.pointerId=-2; opt.pointerType='mouse'; opt.isPrimary=true; }
  UI.vmouse.synth=true;                       /* keep our own window listener from re-entering */
  try{ el.dispatchEvent(new Ctor(type,opt)); }
  finally{ UI.vmouse.synth=false; }
}
UI.vmouseMove = function(dx,dy){
  const v=UI.vmouse;
  const s=U.clamp((SC.settings.vmouseSens||100)/100,0.3,3);
  v.x=U.clamp(v.x+dx*s, 2, window.innerWidth-3);
  v.y=U.clamp(v.y+dy*s, 2, window.innerHeight-3);
  UI.vcursor.style.transform='translate('+(v.x-12)+'px,'+(v.y-12)+'px)';
  const el=UI.vmouseHit(v.x,v.y);
  if(el!==v.el){
    v.el=el;
    if(UI.hand) UI.hideTip();
    const slot=el&&el.closest?el.closest('.slot'):null;
    if(slot&&slot._arr) UI.showTip(slot, slot._arr[slot._i]); else UI.hideTip();
  }
  if(UI.hand) UI.moveHand(v.x,v.y);
};
UI.vmouseDown = function(button){
  const v=UI.vmouse;
  if(v.synth) return;
  v.down=true; v.button=button;
  const el=UI.vmouseHit(v.x,v.y);
  if(!el) return;
  const slot=el.closest && el.closest('.slot, #bodyFigure');
  if(slot && (slot._arr || slot._isBody)){
    UI.pressSlot(slot, {clientX:v.x, clientY:v.y, button, pointerId:-2, preventDefault(){}, stopPropagation(){}});
    return;
  }
  synthEv(el,'pointerdown',v.x,v.y,button);
  synthEv(el,'mousedown',v.x,v.y,button);
};
UI.vmouseUp = function(button){
  const v=UI.vmouse;
  if(v.synth || !v.down) return;
  v.down=false;
  if(UI.hand && UI.hand.held && UI.hand.pid===-2){ UI.releaseHand(v.x,v.y); return; }
  const el=UI.vmouseHit(v.x,v.y);
  if(!el) return;
  synthEv(el,'pointerup',v.x,v.y,button);
  synthEv(el,'mouseup',v.x,v.y,button);
  if(button===0) synthEv(el,'click',v.x,v.y,button);
};

UI.dropOnBody = function(h){
  const p=UI.game.player;
  const it=B.items[h.item.id];
  if(!it) return;
  if(it.food){
    if(p.eat(h.item.id, UI.game)){
      h.item.count--;
      if(h.item.count>0) p.addItem(h.item.id, h.item.count);
      UI.hand=null;
      UI.afterChange();
    } else UI.toast('现在不饿');
    return;
  }
  if(it.slot){
    const si=p.slotIndexOf(h.item.id);
    if(si<0){ UI.toast('这个不知道怎么穿'); return; }
    const cur=p.armor[si]||null;
    p.armor[si]={id:h.item.id,count:1,dur:h.item.dur};
    if(h.item.count>1){
      h.item.count--;
      if(cur && !p.addItem(cur.id,1)){ const d=p.dirVec(); UI.game.spawnItem(cur.id,1,p.x,p.y+1,p.z,d[0]*2,2,d[2]*2); }
    } else {
      UI.hand = cur ? UI.newHand(cur, h.from.arr, h.from.idx) : null;
    }
    SC.AU.click();
    UI.afterChange();
    return;
  }
  UI.toast('这个不能用在人物身上');
};

UI.bindSlot = function(e, arr, i, opts){
  e._arr=arr; e._i=i;
  e._opts=opts||{};
  const render=()=>UI.renderSlotContent(e, arr[i]);
  e._render=render;
  render();
  /* presses are routed by UI.bindDragGlobal's document listener, which also
     covers #bodyFigure and the virtual mouse; here we only need tooltips */
  e.addEventListener('contextmenu',(ev)=>ev.preventDefault());
  e.addEventListener('pointerenter',()=>{ UI.showTip(e, arr[i]); });
  e.addEventListener('pointerleave',()=>UI.hideTip());
};
UI.newHand = function(item, arr, idx, el, ev){
  const x=(ev&&ev.clientX!==undefined)?ev.clientX:(UI.vmouse.x||window.innerWidth*0.5);
  const y=(ev&&ev.clientY!==undefined)?ev.clientY:(UI.vmouse.y||window.innerHeight*0.5);
  return {item, from:{arr,idx}, src:el||null, split:false, held:false, moved:false,
          x, y, downX:x, downY:y, downT:performance.now(),
          pid:(ev&&ev.pointerId!==undefined)?ev.pointerId:-1, swept:null, longT:null};
};
UI.shiftClickSlot = function(el){
  const g=UI.game, p=g && g.player;
  if(!p) return false;
  const arr=el._arr, i=el._i, opts=el._opts||{};
  if(!arr) return false;
  const moveRange=(stack, dstArr, from, to)=>{
    const max=slotMax(stack.id);
    for(let k=from;k<to && stack.count>0;k++){
      const d=dstArr[k];
      if(d && d.id===stack.id && d.count<max){
        const add=Math.min(max-d.count, stack.count);
        d.count+=add; stack.count-=add;
      }
    }
    for(let k=from;k<to && stack.count>0;k++){
      if(!dstArr[k]){
        const add=Math.min(max, stack.count);
        dstArr[k]={id:stack.id, count:add, dur:stack.dur};
        stack.count-=add;
      }
    }
    return stack.count<=0;
  };
  if(opts.output && arr===UI.craftOutArr){
    let crafted=0;
    for(let k=0;k<16;k++){
      const out=arr[0]; if(!out) break;
      const copy={id:out.id, count:out.count, dur:B.maxDur(out.id)||undefined};
      if(!moveRange(copy, p.inv, 0, 40)) break;
      UI.consumeCraftIngredients();
      p.addExp(2);
      UI.recomputeCraft();
      crafted++;
    }
    if(crafted>0){ SC.AU.craft(); UI.afterChange(); }
    return true;
  }
  const s=arr[i];
  if(!s) return false;
  if(opts.output || opts.equip || (UI.chest && arr===UI.chest.slots) || (UI.furnace && (arr===UI.furnace.input||arr===UI.furnace.fuel||arr===UI.furnace.output))){
    const copy={id:s.id, count:s.count, dur:s.dur};
    moveRange(copy, p.inv, 0, 40);
    arr[i]=copy.count>0?copy:null;
    SC.AU.click(); UI.afterChange();
    return true;
  }
  if(arr===p.inv){
    if(UI.open==='screen-body'){
      const it=B.items[s.id];
      if(it && it.slot){
        const si=p.slotIndexOf(s.id);
        if(si>=0){
          const cur=p.armor[si]||null;
          p.armor[si]={id:s.id, count:1, dur:s.dur};
          if(s.count>1){ s.count--; if(cur) p.addItem(cur.id,1); }
          else arr[i]=cur;
          SC.AU.click(); UI.afterChange();
          return true;
        }
      }
    }
    if(UI.open==='screen-chest' && UI.chest){
      const copy={id:s.id, count:s.count, dur:s.dur};
      moveRange(copy, UI.chest.slots, 0, data30(UI.chest.slots));
      arr[i]=copy.count>0?copy:null;
      SC.AU.click(); UI.afterChange();
      return true;
    }
    const copy={id:s.id, count:s.count, dur:s.dur};
    if(i<10) moveRange(copy, p.inv, 10, 40);
    else moveRange(copy, p.inv, 0, 10);
    arr[i]=copy.count>0?copy:null;
    SC.AU.click(); UI.afterChange();
    return true;
  }
  return false;
};

UI.takeOutput = function(arr, i, e){
  const out=arr[i];
  if(!out) return;
  const h=UI.hand;
  if(h){
    if(h.item.id!==out.id) { UI.toast('先放下手里的东西'); return; }
    if(h.item.count+out.count>slotMax(out.id)) return;
    h.item.count+=out.count;
    arr[i]=null;
  } else {
    UI.hand=UI.newHand({id:out.id,count:out.count,dur:B.maxDur(out.id)||undefined}, arr, i, e);
    arr[i]=null;
  }
  if(UI.craftSlots && arr===UI.craftOutArr){ UI.consumeCraftIngredients(); UI.game.player.addExp(2); }
  SC.AU.craft();
  UI.afterChange();
};
UI.tryEquipInto = function(slot, h){
  const p=UI.game.player;
  const it=B.items[h.item.id];
  const slotName=['head','chest','coat','legs','socks','feet'][slot._i];
  if(it && it.slot===slotName){
    const cur=slot._arr[slot._i]||null;
    slot._arr[slot._i]={id:h.item.id,count:1,dur:h.item.dur};
    if(h.item.count>1){ h.item.count--; if(cur && !p.addItem(cur.id,1)){ const d=p.dirVec(); UI.game.spawnItem(cur.id,1,p.x,p.y+1,p.z,d[0]*2,2,d[2]*2); } }
    else UI.hand = cur ? UI.newHand(cur, h.from.arr, h.from.idx) : null;
    SC.AU.click();
  } else UI.toast('这个部位不能装备它');
  UI.afterChange();
};
UI.takeEquip = function(arr, i, e){
  const s=arr[i];
  if(!s) return;
  const h=UI.hand;
  if(h){
    if(h.item.id!==s.id) { UI.toast('先放下手里的东西'); return; }
    if(h.item.count+1>slotMax(s.id)) return;
    h.item.count++; arr[i]=null; UI.afterChange(); return;
  }
  arr[i]=null;
  UI.hand=UI.newHand(s, arr, i, e);
  UI.afterChange();
};

UI.renderSlotContent = function(e, s){
  let ic=e.firstChild;
  if(!ic || !ic.classList.contains('ic')){
    e.innerHTML='<div class="ic"></div><span class="cnt"></span><div class="dur"><i></i></div>';
    ic=e.firstChild;
  }
  const cnt=e.children[1], dur=e.children[2];
  e.classList.toggle('empty', !s);
  if(s){
    const item=B.items[s.id];
    applyIcon(ic, item?item.icon:s.id);
    cnt.textContent=s.count>1?s.count:'';
    const md=B.maxDur(s.id);
    if(md && s.dur!==undefined){ dur.style.display='block'; const f=s.dur/md; dur.children[0].style.width=(f*100)+'%'; dur.children[0].style.background=f>0.5?'#5ad45a':f>0.2?'#e0a83c':'#d9534f'; }
    else dur.style.display='none';
  } else {
    ic.style.backgroundImage=''; cnt.textContent=''; dur.style.display='none';
  }
};
UI.showTip = function(e, s){
  if(!s){ UI.hideTip(); return; }
  const t=D('tip');
  const item=B.items[s.id];
  let html='<b>'+B.itemName(s.id)+'</b>';
  if(item && item.desc) html+='<div class="d">'+item.desc+'</div>';
  if(item && item.tool) html+='<div class="d">速度 '+(item.speed).toFixed(1)+' · 伤害 '+(item.dmg).toFixed(1)+(item.throwDmg?' · 投掷 '+item.throwDmg:'')+'</div>';
  else if(item && item.rangedDmg) html+='<div class="d">远程伤害 '+item.rangedDmg+'</div>';
  if(item && item.food) html+='<div class="d">饱食 +'+item.food+(item.warmFood?' · 暖身':'')+'</div>';
  if(item && item.armor!==undefined) html+='<div class="d">护甲 +'+item.armor+' · 保暖 +'+item.warm+'</div>';
  const md=B.maxDur(s.id);
  if(md && s.dur!==undefined) html+='<div class="d">耐久 '+Math.max(0,Math.round(s.dur))+' / '+md+'</div>';
  t.innerHTML=html;
  t.classList.add('on');
  const r=e.getBoundingClientRect();
  t.style.left=Math.min(window.innerWidth-260, r.right+8)+'px';
  t.style.top=Math.max(6,Math.min(window.innerHeight-100, r.top-10))+'px';
};
UI.hideTip = ()=> D('tip').classList.remove('on');

UI.makeGrid = function(container, arr, indices){
  container.innerHTML='';
  container._arr=arr;
  for(const i of indices){
    const e=el('div','slot',container);
    UI.bindSlot(e, arr, i, container._opts||{});
  }
};
UI.slotAt = function(container, i){
  const idx=(container._indices||[]).indexOf(i);
  return idx>=0?container.children[idx]:null;
};

/* ---------------- creative "all items" palette -------------------------
   The creative hotbar only carried a handful of starter blocks; this lists
   every obtainable block and item so a builder can reach anything.  Clicking
   an entry drops a full stack into the first free hotbar slot (or replaces
   the selected one when the bar is full).
--------------------------------------------------------------------------*/
UI.CREATIVE_TABS=[['all','全部'],['building','方块'],['tool','工具'],['material','材料'],['food','食物'],['armor','装备']];
UI.buildCreative = function(){
  const tabs=D('creativeTabs');
  if(!UI.creativeTab) UI.creativeTab='all';
  tabs.innerHTML='';
  for(const [k,label] of UI.CREATIVE_TABS){
    const t=el('div','tab'+(k===UI.creativeTab?' on':''),tabs);
    t.textContent=label;
    t.onclick=()=>{ UI.creativeTab=k; UI.renderCreative(); [...tabs.children].forEach(x=>x.classList.toggle('on',x===t)); };
  }
  D('creativeSearch').oninput=()=>UI.renderCreative();
  if(!UI.creativeBound){
    UI.creativeBound=true;
    /* the virtual mouse dispatches a synthetic click, so a plain onclick is enough */
  }
  UI.renderCreative();
};
UI.renderCreative = function(){
  const box=D('creativeGrid');
  if(!box) return;
  const q=(D('creativeSearch').value||'').trim().toLowerCase();
  const cat=UI.creativeTab||'all';
  box.innerHTML='';
  let n=0;
  const add=(item)=>{
    if(cat!=='all' && (item.cat||'material')!==cat) return;
    if(q && item.cn.toLowerCase().indexOf(q)<0 && String(item.id).toLowerCase().indexOf(q)<0) return;
    const e=el('div','cslot',box);
    const ic=el('div','ic',e);
    applyIcon(ic,item.icon);
    const cn=el('div','cn',e);
    cn.textContent=item.cn;
    e.title=item.cn+' · '+item.id;
    e.onclick=()=>UI.creativeGive(item.id);
    n++;
  };
  for(const key in B.items) add(B.items[key]);
  D('creativeCount').textContent='共 '+n+' 项';
};
UI.creativeGive = function(id){
  const p=UI.game.player, it=B.items[id];
  if(!it) return;
  const count=it.stack===1?1:(it.tool?1:64);
  let slot=-1;
  for(let i=0;i<10;i++){ if(!p.inv[i]){ slot=i; break; } }
  if(slot<0) slot=p.hotbar|0;
  p.inv[slot]={id, count, dur:B.maxDur(id)||undefined};
  SC.AU.click();
  UI.afterChange();
  UI.toast('已放入 '+it.cn+' ×'+count);
};
UI.openInventory = function(table){
  const g=UI.game;
  if(!g || !g.player) return;
  UI.tableOpen=!!table;
  UI.craftSize=table?3:2;
  UI.craftSlots=new Array(9).fill(null);
  UI.craftOut=null;
  D('invTitle').textContent=table?'工作台 · 3×3 合成':'手上合成 · 2×2 合成';
  D('craftLabel').textContent=table?'合成 3×3':'合成 2×2';
  const grid=D('invGrid');
  UI.craftCells = table?[0,1,2,3,4,5,6,7,8]:[0,1,3,4];
  UI.craftGridCols = table?3:2;
  grid.style.gridTemplateColumns='repeat('+UI.craftGridCols+',54px)';
  grid.innerHTML='';
  UI.craftCellEls={};
  for(const ci of UI.craftCells){
    const e=el('div','slot',grid);
    UI.bindSlot(e, UI.craftSlots, ci, {});
    UI.craftCellEls[ci]=e;
  }
  const outWrap=D('craftOutWrap');
  outWrap.innerHTML='';
  const outArr=[null];
  UI.craftOutArr=outArr;
  UI.craftOutEl=el('div','slot',outWrap);
  UI.craftOutEl.style.width='54px'; UI.craftOutEl.style.height='54px';
  UI.bindSlot(UI.craftOutEl, outArr, 0, {output:true});
  UI.renderCraftPanel();
  const creative=!!(g.player && g.player.creative);
  D('creativeBox').classList.toggle('hidden', !creative);
  if(creative) UI.buildCreative();
  UI.setScreen('screen-inv');
};
UI.renderCraftPanel = function(){
  if(!UI.craftSlots) return;
  UI.recomputeCraft();
  UI.renderInvGrids(D('invMain'), D('invHot'), 10, 46);
};
UI.recomputeCraft = function(){
  if(!UI.craftSlots || !UI.craftOutArr) return;
  const grid=new Array(9).fill(null);
  for(const ci of UI.craftCells){
    const s=UI.craftSlots[ci];
    grid[ci]=s?s.id:null;
  }
  const r=B.findRecipe(grid, 3, 3);
  UI.craftOut=r?{id:r.out,count:r.n,recipe:r}:null;
  UI.craftOutArr[0]=UI.craftOut?{id:r.out,count:r.n,dur:B.maxDur(r.out)||undefined}:null;
  if(UI.craftOutEl) UI.renderSlotContent(UI.craftOutEl, UI.craftOutArr[0]);
  for(const ci of UI.craftCells){
    const e=UI.craftCellEls && UI.craftCellEls[ci];
    if(e) UI.renderSlotContent(e, UI.craftSlots[ci]);
  }
};
UI.consumeCraftIngredients = function(){
  for(const ci of UI.craftCells){
    const s=UI.craftSlots[ci];
    if(s){ s.count--; if(s.count<=0) UI.craftSlots[ci]=null; }
  }
};
UI.renderInvGrids = function(main, hot, cols, size){
  if(!main) return;
  const g=UI.game;
  const avail=Math.max(260, Math.min(window.innerWidth*0.94, 1000)-64);
  let sz=size||46;
  sz=Math.max(26, Math.min(sz, Math.floor((avail-(cols-1)*4)/cols)));
  main.innerHTML='';
  if(hot) hot.innerHTML='';
  main.style.gridTemplateColumns='repeat('+cols+','+sz+'px)';
  if(hot) hot.style.gridTemplateColumns='repeat('+cols+','+sz+'px)';
  main.style.gap='4px';
  const sizeSlot=(e)=>{
    e.style.width=sz+'px'; e.style.height=sz+'px';
    const ic=e.querySelector('.ic');
    if(ic){ ic.style.width=Math.round(sz*0.72)+'px'; ic.style.height=Math.round(sz*0.72)+'px'; }
  };
  for(let i=cols;i<40;i++){
    const e=el('div','slot',main);
    UI.bindSlot(e, g.player.inv, i, {});
    sizeSlot(e);
  }
  if(hot) for(let i=0;i<cols;i++){
    const e=el('div','slot',hot);
    UI.bindSlot(e, g.player.inv, i, {});
    sizeSlot(e);
  }
};

UI.buildBodySlots = function(){
  const bars=[['barHp','hp'],['barSta','st'],['barRest','rs'],['barFood','fd'],['barWet','wt'],['barHeat','tp'],['barXp','xp']];
  for(const [id,cls] of bars){
    const b=D(id);
    if(b && !b._built){
      b.innerHTML='';
      if(cls) b.classList.add(cls);
      for(let i=0;i<12;i++) b.appendChild(document.createElement('i'));
      b._built=true;
    }
  }
  for(let i=0;i<6;i++){
    const e=D('eq'+i);
    if(e) UI.bindSlot(e, UI.game.player.armor, i, {equip:true});
  }
  const fig=D('bodyFigure');
  fig._isBody=true;
  fig.addEventListener('pointerenter',()=>fig.classList.add('hover'));
  fig.addEventListener('pointerleave',()=>fig.classList.remove('hover'));
};
UI.openBody = function(){
  if(!UI.game || !UI.game.player) return;
  if(!UI.bodyBound){ UI.buildBodySlots(); UI.bodyBound=true; }
  UI.renderBodyInv();
  UI.refreshBody();
  UI.setScreen('screen-body');
};
UI.renderBodyInv = function(){
  UI.renderInvGrids(D('bodyInvMain'), D('bodyInvHot'), 10, 40);
  for(let i=0;i<6;i++){
    const e=D('eq'+i);
    if(e) UI.renderSlotContent(e, UI.game.player.armor[i]);
  }
};
UI.refreshBody = function(){
  const p=UI.game.player;
  const set=(id,txt,v,max)=>{
    const bar=D(id); if(bar) fillSeg(bar, Math.max(0,Math.min(1,v/max)));
    const sp=D(txt); if(sp) sp.textContent=Math.round(v)+' / '+Math.round(max);
  };
  set('barHp','txtHp',p.health,p.maxHealth);
  set('barSta','txtSta',p.stamina,p.maxStamina);
  set('barRest','txtRest',p.rest,p.maxRest);
  set('barFood','txtFood',p.food,p.maxFood);
  set('barWet','txtWet',p.wetness,p.maxWetness);
  set('barHeat','txtHeat',p.temp,p.maxTemp);
  const bh=D('barHeat'); if(bh) bh.classList.toggle('cold', p.temp<6);
  set('barXp','txtXp',p.exp,p.expNext);
  const {a,warm}=p.armorPoints();
  const strM=p.strengthMult?p.strengthMult():(1+a*0.02);
  const resM=p.resilienceMult?p.resilienceMult():(1+a*0.08);
  const m=D('multipliers');
  if(m){
    m.innerHTML=
      '<div class="slrow"><span class="k">Strength 力量</span><span class="v">'+fmtMult(strM)+'</span></div>'+
      '<div class="slrow"><span class="k">Resilience 韧性</span><span class="v">'+fmtMult(resM)+'</span></div>'+
      '<div class="slrow"><span class="k">Speed 速度</span><span class="v">'+fmtMult(SC.UI.speedMult(p))+'</span></div>'+
      '<div class="slrow"><span class="k">Insulation 保暖</span><span class="v">'+(warm*0.9).toFixed(2)+' CLO</span></div>';
  }
  const fig=D('bodyFigure');
  if(fig){
    const wear=['head','chest','coat','legs','socks','feet'];
    for(let i=0;i<6;i++) fig.classList.toggle('worn-'+wear[i], !!p.armor[i]);
  }
  UI.renderPortrait();
};

UI.speedMult = function(p){
  let s=1.0;
  if(p.stamina<=0.4) s*=0.74;
  if(p.frost>0.5) s*=(1-(p.frost-0.5)*0.9);
  if(p.rest<4) s*=0.72;
  if(p.food<=0) s*=0.8;
  return s;
};

UI.renderPortrait = function(){
  const cv=D('bodyPortrait');
  if(!cv || !SC.R || !SC.R.renderPortrait) return;
  const p=UI.game && UI.game.player;
  if(!p) return;
  const key=(p.armor.map(s=>s?s.id:'-').join(','));
  if(cv._key===key) return;
  cv._key=key;
  try{ SC.R.renderPortrait(cv, p); }catch(e){}
};

UI.openStats = function(){
  if(!UI.game || !UI.game.player) return;
  UI.refreshStats();
  UI.setScreen('screen-stats');
};
UI.refreshStats = function(){
  const p=UI.game.player;
  const modes=['创造','无害','生存','挑战','残酷'];
  const t=D('statTitle');
  if(t) t.textContent='冒险者 · '+p.level+' 级 · '+(modes[p.mode]||'生存');
  const g=D('statGrid');
  if(!g) return;
  const {a,warm}=p.armorPoints();
  const strM=p.strengthMult?p.strengthMult():(1+a*0.02);
  const resM=p.resilienceMult?p.resilienceMult():(1+a*0.08);
  const segs='<i></i>'.repeat(12);
  const bar=(id,label,v,max,cls)=>'<div class="statrow"><span class="lbl">'+label+'</span><div class="sbar '+cls+'" id="'+id+'">'+segs+'</div>'+
    '<span class="val">'+Math.round(v)+' / '+Math.round(max)+'</span></div>';
  g.innerHTML=
    '<div>'+
      bar('stHp','Health 生命',p.health,p.maxHealth,'hp')+
      bar('stSta','Stamina 体力',p.stamina,p.maxStamina,'st')+
      bar('stRest','Sleep 睡眠',p.rest,p.maxRest,'rs')+
      bar('stFood','Food 食物',p.food,p.maxFood,'fd')+
      bar('stWet','Wetness 潮湿',p.wetness,p.maxWetness,'wt')+
      bar('stHeat','Body Heat 体温',p.temp,p.maxTemp,'tp'+(p.temp<6?' cold':''))+
    '</div>'+
    '<div>'+
      bar('stXp','Experience 经验',p.exp,p.expNext,'xp')+
      statRow('Strength 力量', fmtMult(strM), true)+
      statRow('Resilience 韧性', fmtMult(resM), true)+
      statRow('Speed 速度', fmtMult(UI.speedMult(p)), true)+
      statRow('Insulation 保暖', (warm*0.9).toFixed(2)+' CLO', true)+
      statRow('Armor 护甲', a.toFixed(1), true)+
    '</div>';
  const bars=[['stHp',p.health/p.maxHealth],['stSta',p.stamina/p.maxStamina],['stRest',p.rest/p.maxRest],
    ['stFood',p.food/p.maxFood],['stWet',p.wetness/p.maxWetness],['stHeat',p.temp/p.maxTemp],['stXp',p.exp/p.expNext]];
  for(const [id,f] of bars) fillSeg(D(id), f);
};

UI.openFurnace = function(data, title){
  if(!UI.game || !UI.game.player) return;
  UI.furnace=data;
  D('furnaceTitle').textContent=title||'熔炉';
  UI.renderFurnaceGrids();
  UI.renderInvGrids(D('fInv'), D('fHot'), 10, 42);
  UI.setScreen('screen-furnace');
};
UI.renderFurnaceGrids = function(){
  if(!UI.furnace) return;
  const make=(parent, arr, opts)=>{
    parent.innerHTML='';
    const e=el('div','slot',parent);
    e.style.width='54px'; e.style.height='54px';
    UI.bindSlot(e, arr, 0, opts||{});
  };
  make(D('fIn'), UI.furnace.input);
  make(D('fFuel'), UI.furnace.fuel);
  make(D('fOut'), UI.furnace.output, {output:true});
  UI.refreshFurnaceBars();
};
UI.refreshFurnaceBars = function(){
  const d=UI.furnace; if(!d) return;
  const fb=D('fuelBar'), cb=D('cookBar'), ff=D('fFire');
  if(fb&&fb.children[0]) fb.children[0].style.height=(d.burnMax>0?(d.burn/d.burnMax*100):0)+'%';
  if(cb&&cb.children[0]) cb.children[0].style.width=(d.cookMax>0?(d.cook/d.cookMax*100):0)+'%';
  if(ff) ff.style.opacity=(d.burn>0)?1:0.25;
};
UI.refreshFurnace = function(){
  if(UI.open!=='screen-furnace' || !UI.furnace) return;
  const els=D('fIn').children[0], fl=D('fFuel').children[0], ou=D('fOut').children[0];
  if(els) UI.renderSlotContent(els, UI.furnace.input[0]);
  if(fl) UI.renderSlotContent(fl, UI.furnace.fuel[0]);
  if(ou) UI.renderSlotContent(ou, UI.furnace.output[0]);
  UI.refreshFurnaceBars();
};

UI.openChest = function(data){
  if(!UI.game || !UI.game.player) return;
  UI.chest=data;
  if(data.slots.length<30){ while(data.slots.length<30) data.slots.push(null); }
  UI.renderChestGrids();
  UI.setScreen('screen-chest');
};
UI.renderChestGrids = function(){
  const grid=D('chestGrid');
  grid.innerHTML='';
  grid.style.gridTemplateColumns='repeat(10,46px)';
  for(let i=0;i<data30(UI.chest.slots);i++){
    const e=el('div','slot',grid);
    UI.bindSlot(e, UI.chest.slots, i, {});
  }
  UI.renderInvGrids(D('chestInv'), D('chestHot'), 10, 42);
};
function data30(a){ return Math.min(30,a.length); }

UI.buildRecipTabs = function(){
  const tabs=D('recipTabs');
  const cats=[['all','全部'],['building','方块'],['tool','工具'],['material','材料'],['food','食物'],['armor','装备']];
  tabs.innerHTML='';
  UI.recipCat='all';
  for(const c of cats){
    const t=el('div','tab'+(c[0]==='all'?' on':''),tabs);
    t.textContent=c[1];
    t.onclick=()=>{ UI.recipCat=c[0]; [...tabs.children].forEach(x=>x.classList.remove('on')); t.classList.add('on'); UI.renderRecip(); };
  }
  D('recipSearch').oninput=()=>UI.renderRecip();
};
UI.renderRecip = function(){
  const box=D('recipes');
  const q=(D('recipSearch').value||'').trim().toLowerCase();
  box.innerHTML='';
  for(const r of B.recipes){
    const out=r.out;
    const item=B.items[out];
    if(!item) continue;
    if(UI.recipCat!=='all' && item.cat!==UI.recipCat) continue;
    if(q && item.cn.toLowerCase().indexOf(q)<0 && out.toLowerCase().indexOf(q)<0) continue;
    const div=el('div','recipe',box);
    const ic=el('div','ic',div);
    applyIcon(ic, item.icon);
    const info=el('div',null,div);
    el('div','rn',info).textContent=item.cn;
    el('div','rc',info).textContent=UI.recipeText(r);
    div.onmouseenter=()=>UI.showRecipeTip(div,r);
    div.onmouseleave=UI.hideTip;
  }
  for(const key in B.smelt){
    const s=B.smelt[key];
    const item=B.items[s.out];
    if(!item) continue;
    if(UI.recipCat!=='all' && item.cat!==UI.recipCat) continue;
    if(q && item.cn.toLowerCase().indexOf(q)<0) continue;
    const div=el('div','recipe',box);
    const ic=el('div','ic',div);
    applyIcon(ic, item.icon);
    const info=el('div',null,div);
    el('div','rn',info).textContent=item.cn;
    el('div','rc',info).textContent='熔炼 · '+B.itemName(key)+' → '+item.cn;
  }
};
UI.recipeText = function(r){
  if(r.type==='shapeless'){
    const names=r.ings.map(i=>{ const a=Array.isArray(i)?i[0]:i; return B.itemName(a)+(Array.isArray(i)&&i.length>1?' 等':''); });
    const cnt={};
    for(const n of names) cnt[n]=(cnt[n]||0)+1;
    return Object.keys(cnt).map(k=>k+(cnt[k]>1?'×'+cnt[k]:'')).join(' + ')+' → '+r.n+'×'+B.itemName(r.out);
  }
  return r.shape.join('/').replace(/ /g,'·')+' → '+r.n+'×'+B.itemName(r.out);
};
UI.showRecipeTip = function(e, r){
  const t=D('tip');
  let grid='';
  if(r.type==='shaped'){
    const key=r.key;
    for(let y=0;y<3;y++){
      for(let x=0;x<3;x++){
        const c=(r.shape[y]&&r.shape[y][x])||' ';
        const ids=c===' '?null:key[c];
        const id=ids?ids[0]:null;
        grid+='<span style="display:inline-block;width:22px;height:22px;margin:1px;background:'+(id?'url('+SC.TJ.iconURL(B.items[id]?B.items[id].icon:id)+') center/80% no-repeat':'rgba(255,255,255,.06)')+';border-radius:4px"></span>';
      }
      grid+='<br>';
    }
  }
  const item=B.items[r.out];
  t.innerHTML='<b>'+item.cn+'</b>'+(grid?'<div style="margin:4px 0">'+grid+'</div>':'')+'<div class="d">'+(item.desc||'')+'</div>';
  t.classList.add('on');
  const rc=e.getBoundingClientRect();
  t.style.left=Math.min(window.innerWidth-260, rc.right+8)+'px';
  t.style.top=Math.max(6, Math.min(window.innerHeight-140, rc.top-20))+'px';
};

UI.renderSettings = function(){
  const s=SC.settings;
  const bindRange=(id,vId,key,after)=>{
    const r=D(id); if(!r) return;
    r.value=s[key];
    D(vId).textContent=s[key];
    r.oninput=()=>{ s[key]=+r.value; D(vId).textContent=r.value; SC.saveSettings(); if(after)after(); };
  };
  bindRange('sRender','vRender','render');
  bindRange('sFov','vFov','fov');
  bindRange('sScale','vScale','scale');
  bindRange('sSens','vSens','sens');
  bindRange('sVmouseSens','vVmouseSens','vmouseSens');
  bindRange('sVol','vVol','vol',()=>SC.AU.setVol(s.vol));
  const seg=(id,key,after)=>{
    const wrap=D(id); if(!wrap) return;
    [...wrap.children].forEach(b=>{
      const v=+b.dataset.v;
      b.classList.toggle('on', v===s[key]);
      b.onclick=()=>{ s[key]=v; SC.saveSettings(); [...wrap.children].forEach(x=>x.classList.toggle('on', +x.dataset.v===v)); if(after)after(v); };
    });
  };
  seg('segShadow','shadow',()=>SC.R.applySettings());
  seg('segPost','post',()=>{ SC.R.applySettings(); SC.R.resize(); });
  seg('segRay','godray',()=>{ SC.R.applySettings(); SC.R.resize(); });
  seg('segPom','pom',()=>SC.R.applySettings());
  seg('segSmooth','smooth');
  seg('segDebug','debug');
  seg('segHand','hand');
  seg('segVmouse','vmouse',()=>{
    if(VM_SCREENS[UI.open||'']){ if(SC.settings.vmouse) UI.vmouseBegin(); else UI.vmouseEnd(); }
  });
  seg('segMusic','music',(v)=>{ SC.AU.init(); SC.AU.resume(); SC.AU.setMusic(v); });
  seg('segMsgSound','msgSound');
};

UI.bindButtons = function(){
  const kick=()=>{ SC.AU.init(); SC.AU.resume(); if(SC.settings.music===undefined||SC.settings.music) SC.AU.startMusic(); };
  window.addEventListener('pointerdown',kick,{once:true});
  window.addEventListener('touchstart',kick,{once:true});
  D('btnResume').onclick=()=>{ kick(); UI.setScreen(null); if(!UI.touch) tryLock(SC.R.canvas); };
  D('btnInvPause').onclick=()=>UI.openInventory(false);
  D('btnRecipPause').onclick=()=>UI.openRecip();
  D('btnSettingsPause').onclick=()=>{ UI.returnTo='screen-pause'; UI.setScreen('screen-settings'); };
  D('btnQuit').onclick=()=>UI.game.quit();
  D('btnSettingsClose').onclick=()=>UI.setScreen(UI.returnTo||null);
  D('btnInvClose').onclick=()=>{ UI.returnHand(); UI.setScreen(null); };
  D('btnBodyClose').onclick=()=>{ UI.returnHand(); UI.setScreen(null); };
  D('btnFurnaceClose').onclick=()=>{ UI.returnHand(); UI.furnace=null; UI.setScreen(null); };
  D('btnChestClose').onclick=()=>{ UI.returnHand(); UI.chest=null; UI.setScreen(null); };
  D('btnRecipClose').onclick=()=>UI.setScreen(null);
  D('btnHelpClose').onclick=()=>UI.setScreen(UI.returnTo||'screen-menu');
  D('btnSettingsMenu').onclick=()=>{ UI.returnTo='screen-menu'; UI.setScreen('screen-settings'); };
  D('btnHelp').onclick=()=>{ UI.returnTo='screen-menu'; UI.setScreen('screen-help'); };
  D('btnRespawn').onclick=()=>{ UI.game.respawn(); UI.setScreen(null); };
  D('btnDeathQuit').onclick=()=>UI.game.quit();
  D('btnSleep').onclick=()=>{
    const g=UI.game;
    if(g.sleeping) return;
    if(g.player.rest>13 && g.player.health>0) UI.toast('现在还不困，晚点再睡吧');
    else if(!g.player.sleep(g)){
      const r=g.player.sleepReason?g.player.sleepReason(g):null;
      UI.toast(r||'这里无法入睡：需要床铺或柔软方块与头顶 9 格遮蔽');
    }
  };
  D('btnStats').onclick=()=>UI.openStats();
  D('btnStatsClose').onclick=()=>UI.setScreen('screen-body');
  D('btnGiveUp').onclick=()=>{ const g=UI.game; UI.setScreen(null); g.player.die(g); };
  D('btnPauseMore').onclick=()=>D('pauseMore').classList.toggle('hidden');
  D('btnHelpPause').onclick=()=>{ UI.returnTo='screen-pause'; UI.setScreen('screen-help'); };
  const more=D('btnMore'), row=D('rowAction');
  if(more&&row) more.onpointerdown=(e)=>{ e.preventDefault(); row.classList.toggle('hidden'); };
  const cam=D('btnCam');
  if(cam) cam.onpointerdown=(e)=>{ e.preventDefault(); SC.UI.cycleCamera(); };
  const shot=D('btnShot');
  if(shot) shot.onpointerdown=(e)=>{ e.preventDefault(); SC.UI.screenshot(); };
  const day=D('btnDay');
  if(day) day.onpointerdown=(e)=>{ e.preventDefault(); SC.UI.cycleTime(); };
  const fly=D('btnFly');
  if(fly) fly.onpointerdown=(e)=>{ e.preventDefault(); SC.UI.toggleFly(); };
  const bolt=D('btnBolt');
  if(bolt) bolt.onpointerdown=(e)=>{ e.preventDefault(); SC.UI.strikeLightning(); };
  const spawn=D('btnSpawn');
  if(spawn) spawn.onpointerdown=(e)=>{ e.preventDefault(); SC.UI.spawnAnimal(); };
  const sync=()=>{
    const p=UI.game.player;
    const creative=!!(p&&p.creative);
    if(fly) fly.classList.toggle('hidden', !creative);
    if(day) day.classList.toggle('hidden', !creative);
    if(bolt) bolt.classList.toggle('hidden', !creative);
    if(spawn) spawn.classList.toggle('hidden', !creative);
  };
  UI.syncActionBar=sync;
  sync();
  D('btnJump').onpointerdown=(e)=>{ e.preventDefault(); UI.game.input.jump=true; };
  D('btnJump').onpointerup=(e)=>{ e.preventDefault(); UI.game.input.jump=false; };
  D('btnJump').onpointercancel=()=>{ UI.game.input.jump=false; };
  D('btnSneak').onpointerdown=(e)=>{ e.preventDefault(); UI.game.input.sneak=!UI.game.input.sneak; D('btnSneak').classList.toggle('active',UI.game.input.sneak); };
  D('btnInventory').onpointerdown=(e)=>{ e.preventDefault(); UI.openInventory(false); };
  D('btnBody').onpointerdown=(e)=>{ e.preventDefault(); UI.openBody(); };
  D('btnRecipaedia').onpointerdown=(e)=>{ e.preventDefault(); UI.openRecip(); };
  D('btnBack').onpointerdown=(e)=>{ e.preventDefault(); UI.updatePauseInfo(); UI.setScreen('screen-pause'); };
  D('btnUse').onpointerdown=(e)=>{ e.preventDefault(); UI.game.tapAction(true); };
  D('btnUp').onpointerdown=(e)=>{ e.preventDefault(); UI.game.input.jump=true; };
  D('btnUp').onpointerup=()=>{ UI.game.input.jump=false; };
  D('btnDown').onpointerdown=(e)=>{ e.preventDefault(); UI.game.input.down=true; };
  D('btnDown').onpointerup=()=>{ UI.game.input.down=false; };
};

UI.openRecip = function(){ UI.renderRecip(); UI.setScreen('screen-recip'); };

/* ---- SC2 "..." action bar commands ---- */
UI.cycleCamera = function(){
  const g=UI.game;
  g.camMode=((g.camMode|0)+1)%3;
  const names=['第一人称视角','第三人称视角（后）','第三人称视角（前）'];
  UI.toast(names[g.camMode]||'第一人称视角');
};
UI.screenshot = function(){
  try{
    const src=SC.R.canvas;
    const o=document.createElement('canvas');
    o.width=src.width; o.height=src.height;
    const c=o.getContext('2d');
    c.drawImage(src,0,0);
    const a=document.createElement('a');
    a.href=o.toDataURL('image/png');
    a.download='survivalcraft-'+Date.now()+'.png';
    a.click();
    UI.toast('已保存截图');
  }catch(e){ UI.toast('截图失败'); }
};
UI.cycleTime = function(){
  const g=UI.game;
  if(!g.player.creative){ UI.toast('只有创造模式可以调整时间'); return; }
  const t=g.world.timeOfDay;
  let next, name;
  if(t<0.20){ next=0.26; name='日出'; }
  else if(t<0.45){ next=0.55; name='正午'; }
  else if(t<0.70){ next=0.80; name='日落'; }
  else { next=0.06; name='午夜'; }
  g.world.timeOfDay=next;
  UI.toast(name);
};
UI.toggleFly = function(){
  const g=UI.game;
  if(!g.player.creative){ UI.toast('只有创造模式可以飞行'); return; }
  g.player.fly = (g.player.fly===false);
  UI.toast(g.player.fly===false?'关闭飞行（正常行走）':'飞行开启');
};
UI.strikeLightning = function(){
  const g=UI.game, p=g.player;
  if(!p.creative){ UI.toast('只有创造模式可以召唤闪电'); return; }
  const d=p.dirVec();
  const x=p.x+d[0]*22, y=p.y, z=p.z+d[2]*22;
  const world=g.world;
  const gy=Math.min(W.HEIGHT-2, world.topSolidY(x,z)+1);
  g.flash=1;
  try{ SC.AU.thunder(); }catch(e){}
  g.blockParticles(x, gy, z, 26, B.byEn.gravel.id);
  for(const e of g.entities){
    if(!e.def) continue;
    if(Math.hypot(e.x-x, e.z-z)<6 && Math.abs(e.y-gy)<16) e.hurt(40,0,0,g);
  }
  UI.toast('闪电击中了前方');
};
UI.spawnAnimal = function(){
  const g=UI.game, p=g.player;
  if(!p.creative){ UI.toast('只有创造模式可以生成动物'); return; }
  const list=SC.ENT.MOB_TYPES;
  const keys=Object.keys(list).filter(k=>!list[k].water);
  const k=keys[(Math.random()*keys.length)|0];
  const d=p.dirVec();
  const x=p.x+d[0]*3.5, z=p.z+d[2]*3.5;
  const y=g.world.topSolidY(x,z)+1;
  g.manager.spawnMob(k, x, y+0.2, z, g);
  UI.toast('生成了 '+list[k].cn);
};
UI.updatePauseInfo = function(){
  const g=UI.game;
  const modes=['创造','无害','生存','挑战','残酷'];
  const seasons=['春 Spring','夏 Summer','秋 Autumn','冬 Winter'];
  const p=g.player, w=g.world;
  const day=(g.world.timeOfDay*24)|0;
  const sp=g.spawn?Math.round(g.spawn.x)+', '+Math.round(g.spawn.y)+', '+Math.round(g.spawn.z):'-';
  const rows=[
    ['Game Mode 模式', modes[p.mode]||'生存'],
    ['World Seed 种子', String(g.seed)],
    ['Level 等级', 'Level '+p.level],
    ['Position 位置', p.x.toFixed(0)+', '+p.y.toFixed(0)+', '+p.z.toFixed(0)],
    ['Respawn 重生点', sp],
    ['Season 季节', seasons[(g.season|0)&3]||'春 Spring'],
    ['In World 时间', (day<10?'0':'')+day+':00 · 第 '+((g.time/900|0)+1)+' 天'],
    ['Weather 天气', w.weather.snowing?'Snow 雪':w.weather.raining?'Rain 雨':'Clear 晴'],
    ['Creatures 生物', g.entities.filter(e=>e.def).length+' 只 / '+g.entities.filter(e=>!e.def).length+' 个掉落物'],
    ['FPS', g.fps.toFixed(0)+' · '+SC.R.stats.draws+' draws']
  ];
  D('pauseInfo').innerHTML=rows.map(r=>'<div class="slrow"><span class="k">'+r[0]+'</span><span class="v">'+r[1]+'</span></div>').join('');
};
UI.showDeath = function(msg){
  D('deathMsg').textContent=msg||'';
  const box=D('deathHearts'); box.innerHTML='';
  for(let i=0;i<10;i++){ const d=el('div','ic',box); d.innerHTML=svgHeart(false); }
  UI.setScreen('screen-death');
};

UI.bindKeyboard = function(){
  const g=UI.game;
  window.addEventListener('keydown',(e)=>{
    if(e.target && (e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA')) return;
    const input=g.input;
    switch(e.code){
      case 'KeyW': input.mz=-1; break;
      case 'KeyS': input.mz=1; break;
      case 'KeyA': input.mx=-1; break;
      case 'KeyD': input.mx=1; break;
      case 'Space': input.jump=true; e.preventDefault(); break;
      case 'ShiftLeft': case 'ShiftRight': input.sneak=true; break;
      case 'ControlLeft': case 'ControlRight': input.sprint=true; break;
      case 'KeyQ': g.player.dropSelected(g); break;
      case 'KeyB': if(UI.open) UI.setScreen(null); else UI.openBody(); break;
      case 'KeyE': if(UI.open) UI.setScreen(null); else UI.openInventory(false); break;
      case 'KeyF': if(g.player.creative){ g.player.creative=false; g.player.mode=2; UI.toast('已切换到生存模式'); } else { g.player.creative=true; g.player.mode=0; UI.toast('已切换到创造模式（空格上升 / Shift 下降）'); } D('flybtns').classList.toggle('hidden',!g.player.creative); break;
      case 'KeyC': UI.cycleCamera(); break;
      case 'KeyV': UI.toggleFly(); break;
      case 'KeyR': if(g.player.riding){ g.player.dismount(g); UI.toast('下马'); } break;
      case 'Escape': if(UI.open) UI.setScreen(null); else { UI.updatePauseInfo(); UI.setScreen('screen-pause'); } break;
      case 'Backquote': if(VM_SCREENS[UI.open||'']){ UI.vmouseToggle(); e.preventDefault(); } break;
      case 'AltLeft': case 'AltRight':
        if(g.started && !UI.open && !UI.touch && document.pointerLockElement===SC.R.canvas && !UI.holdFree){
          UI.holdFree=true;
          UI.freeHint(true);
          e.preventDefault();
          document.exitPointerLock();
        }
        break;
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6': case 'Digit7': case 'Digit8': case 'Digit9':
        g.player.hotbar=+e.code.slice(5)-1; UI.refreshHotbar(true); break;
      case 'Digit0': g.player.hotbar=9; UI.refreshHotbar(true); break;
      default: break;
    }
  });
  window.addEventListener('keyup',(e)=>{
    const input=g.input;
    switch(e.code){
      case 'KeyW': case 'KeyS': input.mz=0; break;
      case 'KeyA': case 'KeyD': input.mx=0; break;
      case 'Space': input.jump=false; break;
      case 'ShiftLeft': case 'ShiftRight': input.sneak=false; break;
      case 'ControlLeft': case 'ControlRight': input.sprint=false; break;
      case 'AltLeft': case 'AltRight':
        if(UI.holdFree){
          UI.holdFree=false;
          UI.freeHint(false);
          if(g.started && !UI.open && !UI.touch) tryLock(SC.R.canvas);
        }
        break;
    }
  });
  window.addEventListener('wheel',(e)=>{
    if(UI.open) return;
    const p=g.player;
    p.hotbar=(p.hotbar + (e.deltaY>0?1:-1)+10)%10;
    UI.refreshHotbar(true);
  },{passive:true});
  window.addEventListener('mousedown',(e)=>{
    if(UI.vmouse.locked){ if(!UI.vmouse.synth) UI.vmouseDown(e.button); return; }
    if(UI.open || !g.started || UI.holdFree) return;
    if(e.target!==SC.R.canvas) return;
    if(e.button===0){ g.input.attack=true; }
    else if(e.button===2){ g.tapAction(true); }
  });
  window.addEventListener('mouseup',(e)=>{
    if(UI.vmouse.locked){ if(!UI.vmouse.synth) UI.vmouseUp(e.button); return; }
    if(e.button===0) g.input.attack=false;
  });
  window.addEventListener('contextmenu',(e)=>e.preventDefault());
  document.addEventListener('pointerlockchange',()=>{
    const cv=SC.R.canvas;
    const locked=(document.pointerLockElement===cv);
    UI.vmouse.locked = locked && UI.vmouseWant();
    if(locked){
      UI.hadLock=true;
      if(UI.vmouseWant()){
        if(UI.vcursor) UI.vcursor.classList.add('on');
        const hh=D('vmouseHint'); if(hh) hh.classList.add('on');
        clearTimeout(UI.vmouse.tryT);
        return;
      }
      return;
    }
    if(UI.vmouseWant()){                       /* user pressed Esc / lost the lock */
      UI.vmouse.detached=true;
      if(UI.vcursor) UI.vcursor.classList.remove('on');
      const hh=D('vmouseHint'); if(hh) hh.classList.remove('on');
      UI.toast('已释放鼠标（按 ` 重新捕获）');
      return;
    }
    UI.vmouse.locked=false;
    if(UI.holdFree) return;                 /* held Alt: the player is clicking HUD buttons */
    if(UI.hadLock && !UI.touch && g.started && !UI.open){ UI.updatePauseInfo(); UI.setScreen('screen-pause'); }
  });
  window.addEventListener('mousemove',(e)=>{
    if(UI.vmouse.locked){
      if(e.movementX!==undefined) UI.vmouseMove(e.movementX,e.movementY);
      return;
    }
    if(document.pointerLockElement===SC.R.canvas){
      const s=SC.settings.sens/100;
      g.lookDX += e.movementX*0.0022*s;
      g.lookDY += e.movementY*0.0022*s;
    }
  });
};

UI.bindPointer = function(){
  const g=UI.game;
  const canvas=SC.R.canvas;
  const pointers=new Map();
  let stickBase=null, lookLast=null, lookStartT=0, lookMoved=0, holdT=null;
  const rect=()=>canvas.getBoundingClientRect();
  canvas.addEventListener('pointerdown',(e)=>{
    if(UI.open || !g.started) return;
    SC.AU.init(); SC.AU.resume();
    if(e.pointerType==='mouse'){
      if(UI.holdFree) return;                 /* held Alt: let HUD buttons have the click */
      if(document.pointerLockElement!==canvas) tryLock(canvas);
      return;
    }
    e.preventDefault();
    const r=rect();
    const x=e.clientX-r.left, y=e.clientY-r.top;
    if(x < r.width*0.42 && y > r.height*0.35){
      stickBase={x,y};
      pointers.set(e.pointerId,{kind:'stick'});
      const st=D('stick');
      st.classList.add('on');
      st.style.left=(x-66)+'px'; st.style.top=(y-66)+'px'; st.style.bottom='auto';
      D('knob').style.transform='translate(0,0)';
      g.input.mx=0; g.input.mz=0;
    } else {
      lookLast={x:e.clientX,y:e.clientY};
      lookStartT=performance.now();
      lookMoved=0;
      pointers.set(e.pointerId,{kind:'look'});
      holdT=setTimeout(()=>{
        if(lookMoved<12 && performance.now()-lookStartT>=300){ g.input.attack=true; D('digring').classList.add('on'); }
      },300);
    }
  });
  canvas.addEventListener('pointermove',(e)=>{
    if(e.pointerType==='mouse') return;
    const p=pointers.get(e.pointerId);
    if(!p) return;
    e.preventDefault();
    if(p.kind==='stick'){
      const r=rect();
      const x=e.clientX-r.left, y=e.clientY-r.top;
      let dx=x-stickBase.x, dy=y-stickBase.y;
      const len=Math.hypot(dx,dy), max=62;
      if(len>max){ dx=dx/len*max; dy=dy/len*max; }
      D('knob').style.transform='translate('+dx+'px,'+dy+'px)';
      g.input.mx=dx/max; g.input.mz=dy/max;
      g.input.sprint=len>max*0.92;
    } else {
      const dx=e.clientX-lookLast.x, dy=e.clientY-lookLast.y;
      lookLast={x:e.clientX,y:e.clientY};
      lookMoved+=Math.abs(dx)+Math.abs(dy);
      const s=SC.settings.sens/100*1.6;
      g.lookDX+=dx*0.0035*s;
      g.lookDY+=dy*0.0035*s;
      if(lookMoved>14 && holdT){ clearTimeout(holdT); holdT=null; }
    }
  });
  const up=(e)=>{
    const p=pointers.get(e.pointerId);
    if(!p) return;
    pointers.delete(e.pointerId);
    if(p.kind==='stick'){
      D('stick').classList.remove('on');
      D('stick').style.left=''; D('stick').style.top=''; D('stick').style.bottom='';
      g.input.mx=0; g.input.mz=0; g.input.sprint=false;
    } else {
      if(holdT){ clearTimeout(holdT); holdT=null; }
      g.input.attack=false;
      D('digring').classList.remove('on');
      const dt=performance.now()-lookStartT;
      if(lookMoved<12 && dt<300) g.tapAction(true);
    }
  };
  canvas.addEventListener('pointerup',up);
  canvas.addEventListener('pointercancel',up);
  canvas.addEventListener('pointerleave',up);
};

UI.setDigProgress = function(v){
  const ring=D('digring');
  if(v>0){ ring.classList.add('on'); ring.children[0].style.background='conic-gradient(rgba(255,220,120,.85) '+Math.round(v*360)+'deg, transparent '+Math.round(v*360)+'deg)'; }
  else ring.classList.remove('on');
};
UI.closeCraft = function(){ UI.returnHand(); UI.setScreen(null); };
})();

(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B, W = SC.WORLD;

const EYE=1.62, WIDTH=0.6, HEIGHT=1.8;

function blockCollides(world, x,y,z, w,h,l){
  const x0=Math.floor(x-w/2), x1=Math.floor(x+w/2-1e-6);
  const y0=Math.floor(y), y1=Math.floor(y+h-1e-6);
  const z0=Math.floor(z-l/2), z1=Math.floor(z+l/2-1e-6);
  for(let yy=y0;yy<=y1;yy++) for(let zz=z0;zz<=z1;zz++) for(let xx=x0;xx<=x1;xx++){
    const id=world.getBlock(xx,yy,zz);
    if(id<=0) continue;
    const boxes=B.getBoxes(id, world.getMeta(xx,yy,zz));
    if(!boxes.length) continue;
    for(const b of boxes){
      if(x-w/2 < xx+b[3] && x+w/2 > xx+b[0] && y < yy+b[4] && y+h > yy+b[1] && z-l/2 < zz+b[5] && z+l/2 > zz+b[2]) return {x:xx,y:yy,z:zz,id};
    }
  }
  return null;
}

function yawToDir(yaw){
  /* Player looks toward (-sin(yaw), -cos(yaw)); return block facing toward player */
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  if(Math.abs(fx) > Math.abs(fz)) return fx > 0 ? 3 : 2; /* player looks +X -> block faces -X(3) */
  return fz > 0 ? 1 : 0;                                 /* player looks +Z -> block faces -Z(1) */
}

class Player {
  constructor(){
    this.x=0; this.y=70; this.z=0;
    this.vx=0; this.vy=0; this.vz=0;
    this.yaw=0; this.pitch=0;
    this.width=WIDTH; this.height=HEIGHT;
    this.onGround=false;
    this.health=20; this.maxHealth=20;
    this.food=20; this.maxFood=20;
    this.rest=20; this.maxRest=20;
    this.temp=11; this.maxTemp=20;
    this.breath=10; this.maxBreath=10;
    this.stamina=20; this.maxStamina=20;
    this.frost=0;
    this.wetness=0; this.maxWetness=20;
    this.exp=0; this.expNext=60; this.level=1;
    this.inv=new Array(40).fill(null);
    this.armor=[null,null,null,null,null,null];
    this.hotbar=0;
    this.creative=false;
    this.fly=true;
    this.mode=2;
    this.dead=false;
    this.fallStart=null;
    this.riding=null;
    this.underwater=false;
    this.inWater=false;
    this.inMagma=false;
    this.onLadder=false;
    this.onIce=false;
    this.headInWater=false;
    this.hurtT=0;
    this.bob=0;
    this.swing=0;
    this.attackCd=0;
    this.useCd=0;
    this.eatT=0;
    this.sickT=0;
    this.regenT=0;
    this.starveT=0;
    this.damageTrickle=0;
    this.cactusT=0;
    this.magmaT=0;
    this.breakProgress=0;
    this.breakTarget=null;
    this.passOut=0;
    this.breakCd=0;
    this.heldLight=1;
    this.sleepQ=0;
    this.frame=-1;
  }
  eyePos(){
    if(this.riding && !this.riding.dead && !this.riding.remove){
      const m=this.riding;
      return [m.x, m.y+m.def.size[1]+EYE*0.72, m.z];
    }
    const sneak=(this.sneakAmount||0);
    return [this.x, this.y+EYE-sneak*0.28, this.z];
  }
  dirVec(){
    const cp=Math.cos(this.pitch), sp=Math.sin(this.pitch);
    const cy=Math.cos(this.yaw), sy=Math.sin(this.yaw);
    return [-sy*cp, sp, -cy*cp];
  }
  addItem(id, count){
    if(!B.items[id]) return false;
    count=count||1;
    for(let i=0;i<40 && count>0;i++){
      const s=this.inv[i];
      if(s && s.id===id){
        const max=B.items[id].stack||64;
        const room=max-s.count;
        if(room>0){ const add=Math.min(room,count); s.count+=add; count-=add; }
      }
    }
    for(let i=0;i<40 && count>0;i++){
      if(!this.inv[i]){
        const max=B.items[id].stack||64;
        const add=Math.min(max,count);
        const slot={id,count:add};
        const md=B.maxDur(id);
        if(md) slot.dur=md;
        this.inv[i]=slot; count-=add;
      }
    }
    return count<=0;
  }
  countItem(id){
    let n=0;
    for(const s of this.inv) if(s && s.id===id) n+=s.count;
    return n;
  }
  removeItem(id, count){
    count=count||1;
    for(let i=0;i<40 && count>0;i++){
      const s=this.inv[i];
      if(s && s.id===id){
        const take=Math.min(s.count,count);
        s.count-=take; count-=take;
        if(s.count<=0) this.inv[i]=null;
      }
    }
    return count<=0;
  }
  selected(){ return this.inv[this.hotbar]; }
  consumeSelected(n){
    const s=this.selected();
    if(!s) return;
    s.count-=(n||1);
    if(s.count<=0) this.inv[this.hotbar]=null;
  }
  armorPoints(){
    let a=0, warm=0;
    for(const s of this.armor){
      if(s){ const it=B.items[s.id]; if(it){ a+=it.armor||0; warm+=it.warm||0; } }
    }
    return {a,warm};
  }
  strengthMult(){
    const {a}=this.armorPoints();
    return 1 + Math.min(0.6, (this.level-1)*0.04) + a*0.015;
  }
  resilienceMult(){
    const {a}=this.armorPoints();
    return 1 + Math.min(0.6, (this.level-1)*0.04) + a*0.075;
  }
  slotIndexOf(itemId){
    const it=B.items[itemId];
    if(!it||!it.slot) return -1;
    return {head:0, chest:1, coat:2, legs:3, socks:4, feet:5}[it.slot];
  }
  addExp(n){
    this.exp+=n;
    this.expNext=60*this.level;
    while(this.exp>=this.expNext){
      this.exp-=this.expNext;
      this.level++;
      this.expNext=60*this.level;
      if(SC.AU && SC.AU.levelup) SC.AU.levelup();
    }
  }
  heldTool(){ const s=this.selected(); if(!s) return null; return B.items[s.id]; }
  hurt(dmg, kx, kz, g){
    if(this.dead || this.creative) return;
    if(this.mode===1) dmg*=0.5;
    dmg = Math.max(0.5, dmg / Math.min(3.5, this.resilienceMult()));
    this.health-=dmg;
    this.hurtT=0.35;
    this.regenT=0;
    SC.AU.hurt();
    if(kx||kz){ this.vx+=kx*2.6; this.vz+=kz*2.6; this.vy=Math.max(this.vy,3.0); }
    if(this.health<=0){ this.die(g); }
  }
  die(g){
    this.dead=true;
    this.health=0;
    if(g && g.onDeath) g.onDeath();
  }
  respawn(g){
    this.dead=false;
    this.health=this.maxHealth;
    this.food=this.maxFood*0.8;
    this.rest=this.maxRest;
    this.temp=11;
    this.breath=this.maxBreath;
    this.frost=0;
    this.sickT=0;
    if(g && g.spawn){ this.x=g.spawn.x; this.y=g.spawn.y; this.z=g.spawn.z; }
    this.vx=this.vy=this.vz=0;
  }
  eat(id, g){
    const it=B.items[id];
    if(!it || !it.food) return false;
    if(this.food>=this.maxFood-0.5 && this.health>=this.maxHealth) return false;
    this.food=Math.min(this.maxFood, this.food+it.food);
    if(it.heal) this.health=Math.min(this.maxHealth, this.health+it.heal);
    if(it.warmFood){ this.temp=Math.min(this.maxTemp, this.temp+it.warmFood); this.frost=Math.max(0, this.frost-0.35); }
    if(it.raw && !this.creative && Math.random()<0.25){
      this.sickT=10;
      if(SC.UI && SC.UI.toast) SC.UI.toast('吃生肉让你有点反胃…尽量烤熟再吃');
    }
    SC.AU.eat();
    return true;
  }
  sleepReason(g){
    const world=g.world;
    const bx=Math.floor(this.x), by=Math.floor(this.y), bz=Math.floor(this.z);
    const under=world.getBlock(bx,by-1,bz);
    const atFeet=world.getBlock(bx,by,bz);
    const onBed = (under>0 && B.defs[under].en==='bed') || (atFeet>0 && B.defs[atFeet].en==='bed');
    if(!onBed){
      if(under<=0) return '需要站在柔软方块或床铺上才能入睡';
      const soft=['grass','dirt','planks','oak_log','birch_log','spruce_log','poplar_log','sand','workbench','snow_block','soil','moist_soil','oak_leaves','birch_leaves','spruce_leaves','poplar_leaves'];
      const un=B.defs[under];
      if(!(un && (soft.indexOf(un.en)>=0 || un.tool==='shovel' || un.tool==='axe'))) return '地面太硬了，请在草地、泥土、木板或床铺上入睡';
    }
    if(B.isOpaque(world.getBlock(bx,by+1,bz)) || B.isOpaque(world.getBlock(bx,by+2,bz))) return '头顶空间不足，无法躺下入睡';
    if(!this.creative && g.entities){
      for(const m of g.entities){
        if(m.def && m.def.hostile && !m.dead && U.dist(m.x,m.y,m.z,this.x,this.y,this.z)<10) return '附近有危险野兽游荡，无法安心入睡';
      }
    }
    return null;
  }
  canSleep(g){ return this.sleepReason(g)===null; }
  sleep(g){
    if(!this.canSleep(g)) return false;
    g.sleeping=true;
    g.sleepT=0;
    SC.AU.sleep();
    return true;
  }

  mount(m){
    if(!m || this.riding || m.dead || m.remove) return false;
    this.riding=m; m.ridden=true; m.rider=this; m.state='ridden';
    this.vx=this.vy=this.vz=0;
    this.fallStart=null;
    this.yaw=m.yaw;
    return true;
  }
  dismount(g){
    const m=this.riding;
    if(!m) return false;
    m.ridden=false; m.rider=null; m.state='idle';
    const sx=Math.cos(m.yaw), sz=-Math.sin(m.yaw);
    const bx=m.x+sx*1.2, bz=m.z+sz*1.2;
    const world=g&&g.world;
    let px=bx, pz=bz;
    if(world){
      const w=this.width, h=this.height;
      const tries=[[bx,bz],[m.x-sx*1.2,m.z-sz*1.2],[m.x-Math.sin(m.yaw)*1.6,m.z-Math.cos(m.yaw)*1.6]];
      for(const t of tries){
        if(!blockCollides(world,t[0],m.y,t[1],w,h,w) && !blockCollides(world,t[0],m.y+1,t[1],w,h,w)){ px=t[0]; pz=t[1]; break; }
      }
    }
    this.x=px; this.z=pz; this.y=m.y;
    this.vx=this.vy=this.vz=0;
    this.onGround=false;
    this.fallStart=null;
    this.riding=null;
    return true;
  }

  update(dt, g){
    const world=g.world;
    const input=g.input;
    if(this.dead){
      this.vy-=22*dt;
      this.y=Math.max(0,this.y+this.vy*dt);
      if(this.riding){ const m=this.riding; m.ridden=false; m.rider=null; m.state='idle'; this.riding=null; }
      return;
    }
    if(this.riding){
      const m=this.riding;
      if(m.dead || m.remove){ this.riding=null; m.ridden=false; m.rider=null; }
      else {
        this.x=m.x; this.z=m.z;
        this.y=m.y+m.def.size[1]*0.78;
        this.vx=m.vx; this.vz=m.vz; this.vy=0;
        this.onGround=m.onGround;
        this.fallStart=null;
        this.sneakAmount=0;
        this.inWater=false; this.headInWater=false; this.underwater=false;
        this.bob+=Math.hypot(m.vx,m.vz)*dt*0.6;
        this.yaw=m.yaw;
        this.hurtT=Math.max(0,this.hurtT-dt);
        if(this.attackCd>0) this.attackCd-=dt;
        if(this.useCd>0) this.useCd-=dt;
        if(this.breakCd>0) this.breakCd-=dt;
        if(this.swing>0) this.swing=Math.max(0,this.swing-dt*3.2);
        return;
      }
    }
    if(this.passOut>0){
      this.passOut-=dt;
      this.vy=0;
      if(this.passOut<=0){ this.rest=this.maxRest*0.6; }
      return;
    }
    if(g.sleeping){ return; }
    const wasGround=this.onGround;
    this.hurtT=Math.max(0,this.hurtT-dt);
    if(this.attackCd>0) this.attackCd-=dt;
    if(this.useCd>0) this.useCd-=dt;
    if(this.breakCd>0) this.breakCd-=dt;
    if(this.swing>0) this.swing=Math.max(0,this.swing-dt*3.2);

    const sneak=input.sneak && this.onGround && !this.creative;
    this.sneakAmount=sneak?1:0;
    const underId = world.getBlock(Math.floor(this.x), Math.floor(this.y-0.08), Math.floor(this.z));
    this.onIce = !!(this.onGround && underId>0 && B.defs[underId] && B.defs[underId].slippery);

    let speed=4.2 * (1 + Math.min(0.15, (this.level-1)*0.015));
    if(sneak) speed=1.75;
    if(input.sprint && input.mz<-0.1 && this.food>0 && !sneak && this.stamina>0.4) speed=5.8 * (1 + Math.min(0.12, (this.level-1)*0.01));
    if(this.stamina<=0.4) speed*=0.74;
    if(this.frost>0.5) speed*=(1-(this.frost-0.5)*0.9);
    if(this.rest<4) speed*=0.72;
    if(this.food<=0) speed*=0.8;
    if(this.sickT>0) speed*=0.82;

    const mx=input.mx||0, mz=input.mz||0;
    const len=Math.hypot(mx,mz);
    let dx=0, dz=0;
    if(len>0.001){
      const sy=Math.sin(this.yaw), cy=Math.cos(this.yaw);
      let vx=sy*mz+cy*mx;
      let vz=cy*mz-sy*mx;
      const l2=Math.hypot(vx,vz)||1;
      dx=vx/l2; dz=vz/l2;
    }
    const accel = this.onIce ? 1.8 : ((this.onGround||this.inWater)?14:4);
    this.vx=U.lerp(this.vx,dx*speed,Math.min(1,dt*accel));
    this.vz=U.lerp(this.vz,dz*speed,Math.min(1,dt*accel));

    const fId=world.getBlock(Math.floor(this.x),Math.floor(this.y+0.35),Math.floor(this.z));
    const feetDef = fId>0 ? B.defs[fId] : null;
    const tId=world.getBlock(Math.floor(this.x),Math.floor(this.y+1.1),Math.floor(this.z));
    const torsoDef = tId>0 ? B.defs[tId] : null;
    this.inWater=!!(feetDef && feetDef.liquid && feetDef.en==='water');
    this.inMagma=!!(feetDef && feetDef.liquid && feetDef.en==='magma');
    this.onLadder=!!((feetDef && feetDef.climbable) || (torsoDef && torsoDef.climbable));

    const hId=world.getBlock(Math.floor(this.x),Math.floor(this.y+EYE),Math.floor(this.z));
    const headDef = hId>0 ? B.defs[hId] : null;
    this.headInWater=!!(headDef && headDef.liquid && headDef.en==='water');
    this.underwater=this.headInWater;
    this.waterTime = this.inWater ? 0.35 : Math.max(0, (this.waterTime||0)-dt);

    if(this.onLadder && !this.creative){
      this.fallStart=null;
      if(input.jump || input.mz<-0.2) this.vy=3.8;
      else if(input.sneak || input.mz>0.2) this.vy=-3.0;
      else this.vy=0;
      this.vx*=0.65; this.vz*=0.65;
    } else if(this.inWater || this.inMagma){
      const drag = this.inMagma ? 0.14 : 0.35;
      this.vy -= (this.inMagma ? 5 : 8)*dt;
      if(input.jump) this.vy=Math.min(this.vy+16*dt, this.inMagma?1.9:2.8);
      this.vy=Math.max(this.vy, this.inMagma?-1.6:-2.6);
      this.vx*=Math.pow(drag,dt); this.vz*=Math.pow(drag,dt);
      if(this.inWater && !this.wasInWater) SC.AU.splash();
      this.fallStart=null;
    } else {
      this.vy-=26*dt;
      if(this.vy<-58) this.vy=-58;
    }
    this.wasInWater=this.inWater;

    if(this.creative && this.fly!==false){
      const flySpeed=input.sprint?14:7;
      this.vy=0;
      if(input.jump) this.vy=flySpeed;
      else if(input.sneak||input.down) this.vy=-flySpeed;
      else if(this.onGround) this.vy=-0.5;
      this.vx=U.lerp(this.vx,dx*flySpeed,Math.min(1,dt*8));
      this.vz=U.lerp(this.vz,dz*flySpeed,Math.min(1,dt*8));
    } else if(input.jump && this.onGround && !this.inWater && !this.onLadder){
      this.vy=8.65;
      this.onGround=false;
      this.stamina=Math.max(0,this.stamina-0.55);
    }

    const w=this.width, h=this.height;
    let hitWall=false;
    let nx=this.x+this.vx*dt;
    if(sneak && this.onGround && !blockCollides(world,nx,this.y-0.28,this.z,w,0.28,w)){
      this.vx=0;
    } else if(!blockCollides(world,nx,this.y,this.z,w,h,w)){
      this.x=nx;
    } else {
      hitWall=true;
      if((this.onGround||this.inWater||this.waterTime>0) && !this.creative && this.stepUp(world, nx, this.y, this.z, dx, dz)) {}
      else this.vx=0;
    }
    let nz=this.z+this.vz*dt;
    if(sneak && this.onGround && !blockCollides(world,this.x,this.y-0.28,nz,w,0.28,w)){
      this.vz=0;
    } else if(!blockCollides(world,this.x,this.y,nz,w,h,w)){
      this.z=nz;
    } else {
      hitWall=true;
      if((this.onGround||this.inWater||this.waterTime>0) && !this.creative && this.stepUp(world, this.x, this.y, nz, dx, dz)) {}
      else this.vz=0;
    }
    if(hitWall && input.jump && !this.creative && (this.onGround || this.waterTime>0)){
      if(!blockCollides(world,this.x,this.y+1.05,this.z,w,h,w)){
        this.vy=8.4;
        this.onGround=false;
      }
    }
    let ny=this.y+this.vy*dt;
    this.onGround=false;
    if(!blockCollides(world,this.x,ny,this.z,w,h,w)){
      this.y=ny;
      if(this.y<0){ this.y=0; this.onGround=true; }
    } else {
      if(this.vy<0) this.onGround=true;
      this.vy=0;
    }
    if(!wasGround && this.onGround){
      if(this.fallStart!==null){
        const fall=this.fallStart-this.y;
        if(fall>3.4 && !this.inWater && !this.creative) this.hurt(Math.floor((fall-3.2)*1.4), 0,0, g);
        this.fallStart=null;
      }
    }
    if(this.onGround) this.fallStart=null;
    else if(this.vy<0){ if(this.fallStart===null) this.fallStart=this.y; else this.fallStart=Math.max(this.fallStart,this.y); }
    this.x=U.clamp(this.x,-3e7,3e7);
    this.z=U.clamp(this.z,-3e7,3e7);
    if(this.y>W.HEIGHT-2) { this.y=W.HEIGHT-2; this.vy=Math.min(this.vy,0); }

    const hv=Math.hypot(this.vx,this.vz);
    if(this.onGround && hv>0.5){
      this.bob+=dt*hv*(input.sprint?2.0:1.5);
      const under=world.getBlock(Math.floor(this.x),Math.floor(this.y-0.2),Math.floor(this.z));
      if(under>0) SC.AU.step(B.defs[under]);
      else if(under<0) SC.AU.step('dirt');
    }
    this.survival(dt, g, sneak);
    if(this.health<=0 && !this.dead) this.die(g);
  }
  stepUp(world, x,y,z, dx,dz){
    if(!dx && !dz) return false;
    const w=this.width,h=this.height;
    if(blockCollides(world,x,y+0.6,z,w,h,w)) return false;
    const oldY=this.y;
    this.y+=0.6;
    let moved=false;
    if(!blockCollides(world,x,this.y,z,w,h,w)){ this.x=x; this.z=z; moved=true; }
    else if(blockCollides(world,this.x,this.y,this.z,w,h,w)){ this.y=oldY; return false; }
    return moved;
  }
  survival(dt, g, sneaking){
    const world=g.world;
    if(this.creative){ this.food=this.maxFood; this.rest=this.maxRest; this.temp=11; this.breath=this.maxBreath; this.frost=0; this.sickT=0; return; }
    const speed2=Math.hypot(this.vx,this.vz);
    let foodDrain=0.0055 + speed2*0.0024;
    if(sneaking) foodDrain*=0.7;
    if(this.sickT>0){ this.sickT=Math.max(0,this.sickT-dt); foodDrain*=2.2; }
    const sprinting=g.input.sprint && speed2>3.5 && this.onGround;
    if(sprinting) this.stamina=Math.max(0,this.stamina-0.55*dt);
    else if(!g.input.jump) this.stamina=Math.min(this.maxStamina,this.stamina+1.15*dt);

    const bx=Math.floor(this.x), by=Math.floor(this.y), bz=Math.floor(this.z);
    const sheltered = !world.canSeeSky(bx, by+1, bz);

    /* Strong heat sources (campfire, lit furnace, magma) vs mild torches */
    let heatBonus=0, nearStrongFire=false;
    for(let dx=-4;dx<=4;dx+=2) for(let dy=-2;dy<=3;dy+=2) for(let dz=-4;dz<=4;dz+=2){
      const id=world.getBlock(bx+dx, by+dy, bz+dz);
      if(id<=0) continue;
      const en=B.defs[id].en;
      const m=world.getMeta(bx+dx, by+dy, bz+dz);
      if(en==='campfire' || en==='magma' || (en==='furnace' && (m&4))){ heatBonus=Math.max(heatBonus, 8.5); nearStrongFire=true; }
      else if(B.defs[id].light>=12){ heatBonus=Math.max(heatBonus, 2.5); }
    }

    if(this.inWater) this.wetness=Math.min(this.maxWetness,this.wetness+3.5*dt);
    else if((world.weather.raining||world.weather.snowing) && !sheltered) this.wetness=Math.min(this.maxWetness,this.wetness+0.72*dt);
    else this.wetness=Math.max(0,this.wetness-(nearStrongFire?2.4:0.50)*dt);

    this.food=Math.max(0,this.food-foodDrain*dt);
    this.rest=Math.max(0,this.rest-(0.0020+speed2*0.00055)*dt);
    if(this.rest<=0 && this.passOut<=0 && this.onGround){
      this.passOut=6;
      SC.AU.sleep();
    }
    if(this.food>16 && this.health<this.maxHealth && this.sickT<=0){
      this.regenT+=dt;
      if(this.regenT>3.5){ this.regenT=0; this.health=Math.min(this.maxHealth,this.health+1); }
    } else this.regenT=0;
    if(this.food<=0){
      this.starveT+=dt;
      if(this.starveT>5){ this.starveT=0; this.hurt(1,0,0,g); }
    }

    const biome=world.biomeAt(bx,bz);
    let target=11;
    if(biome===BIOME_SNOW) target=2; else if(biome===4) target=17; else if(biome===6) target=6; else if(biome===1) target=12; else if(biome===8) target=9;
    if(g.seasonTemp) target+=g.seasonTemp;
    const hour=g.timeOfDay;
    if(hour<0.22||hour>0.78) target-=3;
    if(this.inWater) target-=5;
    if((world.weather.raining||world.weather.snowing) && !sheltered) target-=3;
    if(sheltered) target+=1.2;
    target+=heatBonus;
    const {warm}=this.armorPoints();
    target+=warm*1.15;
    target-=this.wetness*0.14;
    target=U.clamp(target,0,20);
    this.temp+=(target-this.temp)*Math.min(1,dt*0.06);
    if(this.temp<3){
      const wetF=1+this.wetness*0.04;
      this.frost=Math.min(1, this.frost+(0.012+(3-this.temp)*0.022)*wetF*dt);
    } else if(this.temp>6){
      this.frost=Math.max(0, this.frost-(nearStrongFire?0.36:0.16)*dt);
    }
    if(this.frost>=1){
      this.freezeT=(this.freezeT||0)+dt;
      if(this.freezeT>0.55){ this.freezeT=0; this.hurt(2,0,0,g); }
    } else this.freezeT=0;
    if(this.temp>18.5){
      this.damageTrickle+=dt;
      if(this.damageTrickle>5){ this.damageTrickle=0; this.hurt(1,0,0,g); }
    } else this.damageTrickle=0;
    if(this.headInWater){
      this.breath-=dt;
      if(this.breath<0){ this.breath=0; this.starveT+=dt; if(this.starveT>1.5){ this.starveT=0; this.hurt(2,0,0,g); } }
    } else {
      this.breath=Math.min(this.maxBreath,this.breath+dt*4);
    }

    /* Real cactus side-contact thorns (checks expanded hull against inset cactus box) */
    const cHit = blockCollides(world, this.x, this.y+0.1, this.z, this.width+0.16, this.height-0.2, this.width+0.16);
    if(cHit && B.defs[cHit.id] && B.defs[cHit.id].en==='cactus'){
      this.cactusT+=dt;
      if(this.cactusT>0.75){
        this.cactusT=0;
        const kx=this.x-(cHit.x+0.5), kz=this.z-(cHit.z+0.5), kl=Math.hypot(kx,kz)||1;
        this.hurt(1.5, kx/kl*0.8, kz/kl*0.8, g);
      }
    } else this.cactusT=0;

    /* Real magma immersion burning */
    if(this.inMagma){
      this.magmaT+=dt;
      if(this.magmaT>0.55){ this.magmaT=0; this.hurt(3.5, 0,0, g); }
    } else this.magmaT=0;
  }

  mineTick(dt, g){
    const input=g.input;
    const t=g.target;
    const s=this.selected();
    const tool=this.heldTool();
    if(!input.attack || !t || this.dead){
      this.breakProgress=0; this.breakTarget=null;
      return;
    }
    if(this.creative){
      if(this.breakCd>0) return;
      this.breakCd=0.16;
      g.breakBlock(t.x,t.y,t.z,false);
      this.swing=1;
      return;
    }
    if(!this.breakTarget || this.breakTarget.x!==t.x || this.breakTarget.y!==t.y || this.breakTarget.z!==t.z){
      this.breakTarget={x:t.x,y:t.y,z:t.z};
      this.breakProgress=0;
    }
    const def=B.defs[t.id];
    if(def.hard>=1e8) return;
    let speed=1;
    if(tool && tool.tool){
      const correct = (def.tool && tool.tool===def.tool);
      if(correct) speed=tool.speed||1;
      else speed=1+(tool.speed||1)*0.10;
    }
    speed *= Math.min(1.4, this.strengthMult());
    const req=def.tier||0;
    const canHarvest = !def.tool || !tool || !tool.tool ? req===0 : (tool.tool===def.tool && (tool.tier||0)>=req);
    const rate=speed/(def.hard*1.2);
    this.breakProgress+=rate*dt;
    if(this.frame !== g.frame){
      this.frame=g.frame;
      if(Math.random()<0.25) SC.AU.dig(def);
      g.blockParticles(t.x,t.y,t.z, 2);
    }
    if(this.breakProgress>=1){
      g.breakBlock(t.x,t.y,t.z, canHarvest);
      this.breakProgress=0;
      this.breakTarget=null;
      this.swing=1;
      if(tool && tool.dur){
        if(s){ s.dur=(s.dur||tool.dur)-1; if(s.dur<=0){ this.inv[this.hotbar]=null; SC.AU.breakBlock(tool); } }
      }
    }
  }

  useItem(g){
    const s=this.selected();
    const t=g.target;
    if(!s || this.useCd>0) return;
    const it=B.items[s.id];
    if(!it) return;

    /* 1. Shovel tilling: right-click grass or dirt -> soil / moist_soil */
    if(it.tool==='shovel' && t){
      const tdef=B.defs[t.id];
      if(tdef && (tdef.en==='grass'||tdef.en==='dirt') && g.world.getBlock(t.x,t.y+1,t.z)===0){
        const wet = g.isNearWater ? g.isNearWater(t.x,t.y,t.z) : false;
        g.world.setBlock(t.x,t.y,t.z, wet ? B.byEn.moist_soil.id : B.byEn.soil.id);
        this.swing=1; this.useCd=0.22;
        if(SC.AU && SC.AU.till) SC.AU.till(); else SC.AU.place(B.byEn.dirt);
        g.blockParticles(t.x,t.y,t.z, 6, B.byEn.dirt.id);
        if(!this.creative && it.dur){ s.dur=(s.dur||it.dur)-1; if(s.dur<=0) this.inv[this.hotbar]=null; }
        return;
      }
    }

    /* 2. Bucket scoop / pour (water & magma) */
    if(it.tool==='bucket'){
      const eye=this.eyePos(), dir=this.dirVec();
      const hitL=g.world.raycast(eye[0],eye[1],eye[2],dir[0],dir[1],dir[2],5.0,true,true);
      if(s.id==='bucket' && hitL){
        const hd=B.defs[hitL.id];
        if(hd && (hd.en==='water'||hd.en==='magma')){
          g.world.setBlock(hitL.x,hitL.y,hitL.z,0);
          const filled = hd.en==='water' ? 'water_bucket' : 'magma_bucket';
          if(s.count>1){ s.count--; this.addItem(filled,1); } else { this.inv[this.hotbar]={id:filled,count:1}; }
          this.swing=1; this.useCd=0.25;
          if(SC.AU && SC.AU.bucket) SC.AU.bucket(); else SC.AU.splash();
          if(SC.UI && SC.UI.refreshHotbar) SC.UI.refreshHotbar(true);
          return;
        }
      } else if((s.id==='water_bucket'||s.id==='magma_bucket') && t){
        const placeId = s.id==='water_bucket' ? B.byEn.water.id : B.byEn.magma.id;
        if(g.world.getBlock(t.px,t.py,t.pz)===0){
          g.world.setBlock(t.px,t.py,t.pz,placeId);
          if(!this.creative) this.inv[this.hotbar]={id:'bucket',count:1};
          this.swing=1; this.useCd=0.25;
          if(SC.AU && SC.AU.bucket) SC.AU.bucket(); else SC.AU.splash();
          if(SC.UI && SC.UI.refreshHotbar) SC.UI.refreshHotbar(true);
          return;
        }
      }
    }

    /* 3. Throwable Spear (classic SC2 ranged hunting!) */
    if(it.tool==='spear'){
      const eye=this.eyePos(), d=this.dirVec();
      const spd = 21.5;
      const dmg = (it.throwDmg || (it.dmg*2)) * this.strengthMult();
      g.manager.spawnProjectile('spear', s.id,
        eye[0]+d[0]*0.7, eye[1]+d[1]*0.7-0.1, eye[2]+d[2]*0.7,
        d[0]*spd, d[1]*spd+1.4, d[2]*spd, dmg, s.dur);
      if(!this.creative) this.inv[this.hotbar]=null;
      this.stamina=Math.max(0,this.stamina-1.4);
      this.swing=1; this.useCd=0.35;
      if(SC.AU && SC.AU.spearThrow) SC.AU.spearThrow(); else SC.AU.swing();
      if(SC.UI && SC.UI.refreshHotbar) SC.UI.refreshHotbar(false);
      return;
    }

    /* 4. Wooden Bow + Arrows */
    if(it.tool==='bow'){
      if(!this.creative && this.countItem('arrow')<1){
        if(SC.UI && SC.UI.toast) SC.UI.toast('背包里没有箭矢');
        return;
      }
      if(!this.creative) this.removeItem('arrow',1);
      const eye=this.eyePos(), d=this.dirVec();
      const spd = 29.0;
      const dmg = 7.5 * this.strengthMult();
      g.manager.spawnProjectile('arrow', 'arrow',
        eye[0]+d[0]*0.7, eye[1]+d[1]*0.7-0.08, eye[2]+d[2]*0.7,
        d[0]*spd, d[1]*spd+1.2, d[2]*spd, dmg, 0);
      if(!this.creative && it.dur){ s.dur=(s.dur||it.dur)-1; if(s.dur<=0) this.inv[this.hotbar]=null; }
      this.stamina=Math.max(0,this.stamina-1.0);
      this.swing=1; this.useCd=0.40;
      if(SC.AU && SC.AU.bow) SC.AU.bow(); else SC.AU.swing();
      if(SC.UI && SC.UI.refreshHotbar) SC.UI.refreshHotbar(false);
      return;
    }

    /* 5. Pure Food (eat anytime on right-click!) */
    if(it.food && it.place===undefined){
      if(this.eat(s.id, g)){
        this.consumeSelected(1);
        this.swing=1; this.useCd=0.35;
        if(SC.UI && SC.UI.refreshHotbar) SC.UI.refreshHotbar(false);
      } else if(SC.UI && SC.UI.toast) SC.UI.toast('现在不饿');
      return;
    }

    /* 6. Placeable Block (with directional orientation / wall-torch meta) */
    if(it.place!==undefined){
      if(t){
        const id=it.place;
        const bdef=B.defs[id];
        let meta=0;
        if(bdef && bdef.model==='torch'){
          /* Attach torch to hit side wall if side face hit */
          if(t.face===0) meta=2;      /* hit +X face -> torch at px attaches to -X wall */
          else if(t.face===1) meta=1; /* hit -X face -> attaches to +X wall */
          else if(t.face===4) meta=4; /* hit +Z face -> attaches to -Z wall */
          else if(t.face===5) meta=3; /* hit -Z face -> attaches to +Z wall */
          else meta=0;
        } else if(bdef && bdef.model==='ladder'){
          if(t.face===0) meta=3;
          else if(t.face===1) meta=2;
          else if(t.face===4) meta=1;
          else if(t.face===5) meta=0;
          else meta=yawToDir(this.yaw);
        } else if(bdef && bdef.directional){
          meta = yawToDir(this.yaw);
        }
        if(g.setBlockFromPlayer(t.px,t.py,t.pz,id,meta)){ this.swing=1; this.useCd=0.14; }
        return;
      }
      /* Pumpkin: edible when looking into air */
      if(it.food){
        if(this.eat(s.id, g)){ this.consumeSelected(1); this.swing=1; this.useCd=0.35; }
      }
    }
  }
  dropSelected(g){
    const s=this.selected();
    if(!s) return;
    const d=this.dirVec();
    const e=g.spawnItem(s.id,1,this.x+d[0]*0.6,this.y+EYE-0.3,this.z+d[2]*0.6, d[0]*4, 2, d[2]*4);
    if(e && s.dur) e.dur=s.dur;
    this.consumeSelected(1);
  }
  serialize(){
    return {x:this.x,y:this.y,z:this.z,yaw:this.yaw,pitch:this.pitch,health:this.health,food:this.food,rest:this.rest,temp:this.temp,breath:this.breath,stamina:this.stamina,wetness:this.wetness,frost:this.frost,exp:this.exp,expNext:this.expNext,level:this.level,inv:this.inv,armor:this.armor,hotbar:this.hotbar,creative:this.creative,mode:this.mode,dead:this.dead};
  }
  load(d){
    if(!d) return;
    Object.assign(this,d);
    if(!Array.isArray(this.inv)) this.inv=new Array(40).fill(null);
    if(this.inv.length<40){ const n=new Array(40).fill(null); for(let i=0;i<this.inv.length;i++) n[i]=this.inv[i]; this.inv=n; }
    if(!Array.isArray(this.armor)) this.armor=[null,null,null,null,null,null];
    if(this.armor.length===4){ const old=this.armor; this.armor=[old[0]||null, old[1]||null, null, old[2]||null, null, old[3]||null]; }
    else if(this.armor.length<6){ while(this.armor.length<6) this.armor.push(null); }
    if(this.stamina===undefined) this.stamina=this.maxStamina||20;
    if(this.wetness===undefined) this.wetness=0;
    if(this.frost===undefined) this.frost=0;
    if(this.exp===undefined){ this.exp=0; this.expNext=60; this.level=1; }
    this.hotbar=Math.max(0,Math.min(9,this.hotbar|0));
    this.riding=null;
  }
}
const BIOME_SNOW=5;
SC.Player = Player;
})();

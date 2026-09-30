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
    const boxes=B.boxes[id];
    if(!boxes.length) continue;
    for(const b of boxes){
      if(x-w/2 < xx+b[3] && x+w/2 > xx+b[0] && y < yy+b[4] && y+h > yy+b[1] && z-l/2 < zz+b[5] && z+l/2 > zz+b[2]) return {x:xx,y:yy,z:zz,id};
    }
  }
  return null;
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
    this.riding=null;          /* the Mob currently being ridden, if any */
    this.underwater=false;
    this.inWater=false;
    this.headInWater=false;
    this.hurtT=0;
    this.bob=0;
    this.swing=0;
    this.attackCd=0;
    this.eatT=0;
    this.regenT=0;
    this.starveT=0;
    this.damageTrickle=0;
    this.breakProgress=0;
    this.breakTarget=null;
    this.passOut=0;
    this.breakCd=0;
    this.heldLight=1;
    this.sleepQ=0;
    this.frame=-1;
  }
  eyePos(){
    /* while riding, the eye sits on the mount's back + most of the player height */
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
  armorPoints(){ let a=0, warm=0; for(const s of this.armor){ if(s){ const it=B.items[s.id]; if(it){ a+=it.armor||0; warm+=it.warm||0; } } } return {a,warm}; }
  slotIndexOf(itemId){
    const it=B.items[itemId];
    if(!it||!it.slot) return -1;
    return {head:0, chest:1, coat:2, legs:3, socks:4, feet:5}[it.slot];
  }
  addExp(n){
    this.exp+=n;
    this.expNext=60*this.level;
    while(this.exp>=this.expNext){ this.exp-=this.expNext; this.level++; this.expNext=60*this.level; }
  }
  heldTool(){ const s=this.selected(); if(!s) return null; return B.items[s.id]; }
  hurt(dmg, kx, kz, g){
    if(this.dead || this.creative) return;
    if(this.mode===1) dmg*=0.5;
    const {a}=this.armorPoints();
    dmg=Math.max(0.5, dmg*(1-a*0.06));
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
    if(g && g.spawn){ this.x=g.spawn.x; this.y=g.spawn.y; this.z=g.spawn.z; }
    this.vx=this.vy=this.vz=0;
  }
  eat(id, g){
    const it=B.items[id];
    if(!it || !it.food) return false;
    if(this.food>=this.maxFood-0.5 && this.health>=this.maxHealth) return false;
    this.food=Math.min(this.maxFood, this.food+it.food);
    if(id==='cooked_meat'||id==='cooked_fish'||id==='bread') this.health=Math.min(this.maxHealth,this.health+2);
    SC.AU.eat();
    return true;
  }
  canSleep(g){
    const world=g.world;
    const bx=Math.floor(this.x), by=Math.floor(this.y), bz=Math.floor(this.z);
    const under=world.getBlock(bx,by-1,bz);
    if(under<=0) return false;
    const soft=['grass','dirt','planks','oak_log','birch_log','spruce_log','sand','workbench','leaves','snow_block','soil','moist_soil'];
    const un=B.defs[under];
    if(!(un && (soft.indexOf(un.en)>=0 || un.tool==='shovel' || un.tool==='axe'))) return false;
    for(let y=by+1;y<by+9;y++){ if(B.isOpaque(world.getBlock(bx,y,bz))) return false; }
    return true;
  }
  sleep(g){
    if(!this.canSleep(g)) return false;
    g.sleeping=true;
    g.sleepT=0;
    SC.AU.sleep();
    return true;
  }

  /* --- riding (SC2): the mount drives movement, the player just follows --- */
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
    /* step off to the mount's side so we do not spawn inside its collision box */
    const sx=Math.cos(m.yaw), sz=-Math.sin(m.yaw);
    const bx=m.x+sx*1.2, bz=m.z+sz*1.2;
    const world=g&&g.world;
    let px=bx, pz=bz;
    if(world){
      const w=this.width, h=this.height;
      /* try the side, then the other side, then straight behind */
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
    /* riding takes over completely: position is slaved to the mount and none of
       the walking / swimming / falling physics below should run */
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
        /* still age the player's own timers so nothing stalls while mounted */
        this.hurtT=Math.max(0,this.hurtT-dt);
        if(this.attackCd>0) this.attackCd-=dt;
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
    if(this.breakCd>0) this.breakCd-=dt;
    if(this.swing>0) this.swing=Math.max(0,this.swing-dt*3.2);
    const sneak=input.sneak && this.onGround && !this.creative;
    this.sneakAmount=sneak?1:0;
    let speed=4.15;
    if(sneak) speed=1.7;
    if(input.sprint && input.mz<-0.1 && this.food>0 && !sneak && this.stamina>0.4) speed=5.7;
    if(this.stamina<=0.4) speed*=0.74;
    if(this.frost>0.5) speed*=(1-(this.frost-0.5)*0.9);
    if(this.rest<4) speed*=0.72;
    if(this.food<=0) speed*=0.8;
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
    const accel=(this.onGround||this.inWater)?14:4;
    this.vx=U.lerp(this.vx,dx*speed,Math.min(1,dt*accel));
    this.vz=U.lerp(this.vz,dz*speed,Math.min(1,dt*accel));
    const feetId=(()=>{const id=world.getBlock(Math.floor(this.x),Math.floor(this.y+0.4),Math.floor(this.z)); return id>0?B.defs[id]:null;})();
    this.inWater=!!(feetId && feetId.liquid && feetId.en==='water');
    const headId=(()=>{const id=world.getBlock(Math.floor(this.x),Math.floor(this.y+EYE),Math.floor(this.z)); return id>0?B.defs[id]:null;})();
    this.headInWater=!!(headId && headId.liquid && headId.en==='water');
    this.underwater=this.headInWater;
    this.waterTime = this.inWater ? 0.35 : Math.max(0, (this.waterTime||0)-dt);
    if(this.inWater){
      this.vy-=8*dt;
      if(input.jump) this.vy=Math.min(this.vy+16*dt, 2.6);
      this.vy=Math.max(this.vy,-2.6);
      this.vx*=Math.pow(0.35,dt); this.vz*=Math.pow(0.35,dt);
      if(!this.wasInWater) SC.AU.splash();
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
    } else if(input.jump && this.onGround && !this.inWater){
      this.vy=8.6;
      this.onGround=false;
      this.stamina=Math.max(0,this.stamina-0.6);
    }
    const w=this.width, h=this.height;
    let hitWall=false;
    let nx=this.x+this.vx*dt;
    if(!blockCollides(world,nx,this.y,this.z,w,h,w)) this.x=nx;
    else {
      hitWall=true;
      if((this.onGround||this.inWater||this.waterTime>0) && !this.creative && this.stepUp(world, nx, this.y, this.z, dx, dz)) {}
      else this.vx=0;
    }
    let nz=this.z+this.vz*dt;
    if(!blockCollides(world,this.x,this.y,nz,w,h,w)) this.z=nz;
    else {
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
    const beforeY=this.y;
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
        if(fall>3.2 && !this.inWater && !this.creative) this.hurt(Math.floor((fall-3.2)*1.4), 0,0, g);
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
      /* the material table lives in the audio module, so just hand it the block */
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
    if(this.creative){ this.food=this.maxFood; this.rest=this.maxRest; this.temp=11; this.breath=this.maxBreath; return; }
    const speed2=Math.hypot(this.vx,this.vz);
    let foodDrain=0.006 + speed2*0.0025;
    if(sneaking) foodDrain*=0.7;
    const sprinting=g.input.sprint && speed2>3.5 && this.onGround;
    if(sprinting) this.stamina=Math.max(0,this.stamina-0.55*dt);
    else if(!g.input.jump) this.stamina=Math.min(this.maxStamina,this.stamina+1.1*dt);
    if(this.inWater) this.wetness=Math.min(this.maxWetness,this.wetness+3.5*dt);
    else if(world.weather.raining||world.weather.snowing) this.wetness=Math.min(this.maxWetness,this.wetness+0.7*dt);
    else this.wetness=Math.max(0,this.wetness-0.45*dt);
    this.food=Math.max(0,this.food-foodDrain*dt);
    this.rest=Math.max(0,this.rest-(0.0022+speed2*0.0006)*dt);
    if(this.rest<=0 && this.passOut<=0 && this.onGround){
      this.passOut=6;
      SC.AU.sleep();
    }
    if(this.food>16 && this.health<this.maxHealth){
      this.regenT+=dt;
      if(this.regenT>3.5){ this.regenT=0; this.health=Math.min(this.maxHealth,this.health+1); }
    } else this.regenT=0;
    if(this.food<=0){
      this.starveT+=dt;
      if(this.starveT>5){ this.starveT=0; this.hurt(1,0,0,g); }
    }
    const biome=world.biomeAt(Math.floor(this.x),Math.floor(this.z));
    let target=11;
    if(biome===BIOME_SNOW) target=2; else if(biome===4) target=17; else if(biome===6) target=6; else if(biome===1) target=12; else if(biome===8) target=9;
    if(g.seasonTemp) target+=g.seasonTemp;   /* seasons shift the whole world's climate */
    const hour=g.timeOfDay;
    if(hour<0.22||hour>0.78) target-=3;
    if(this.inWater) target-=5;
    if(world.weather.raining||world.weather.snowing) target-=3;
    let nearFire=false;
    for(let dx=-4;dx<=4;dx+=2) for(let dy=-2;dy<=3;dy+=2) for(let dz=-4;dz<=4;dz+=2){
      const id=world.getBlock(Math.floor(this.x)+dx,Math.floor(this.y)+dy,Math.floor(this.z)+dz);
      if(id>0 && B.defs[id].light>=12) nearFire=true;
    }
    if(nearFire) target+=7;
    const {warm}=this.armorPoints();
    target+=warm*1.2;
    target-=this.wetness*0.14;
    target=U.clamp(target,0,20);
    this.temp+=(target-this.temp)*Math.min(1,dt*0.06);
    if(this.creative) this.frost=0;
    if(this.temp<3){
      const wetF=1+this.wetness*0.04;
      this.frost=Math.min(1, this.frost+(0.012+(3-this.temp)*0.022)*wetF*dt);
    } else if(this.temp>6){
      this.frost=Math.max(0, this.frost-0.16*dt);
    }
    if(!this.creative && this.frost>=1){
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
    const feetId=world.getBlock(Math.floor(this.x),Math.floor(this.y),Math.floor(this.z));
    if(feetId>0 && B.defs[feetId].en==='cactus'){
      this.damageTrickle+=dt;
      if(this.damageTrickle>1.2){ this.damageTrickle=0; this.hurt(1,0,0,g); }
    }
    if(feetId>0 && B.defs[feetId].en==='magma'){
      this.damageTrickle+=dt;
      if(this.damageTrickle>0.6){ this.damageTrickle=0; this.hurt(3,0,0,g); }
    }
  }
  interactStart(g){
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
      const correct = (def.tool && tool.tool===def.tool) || (def.tool==='pickaxe'&&tool.tool==='pickaxe');
      if(correct) speed=tool.speed||1;
      else speed=1+(tool.speed||1)*0.08;
    }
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
  useItem(g, repeat){
    const s=this.selected();
    const t=g.target;
    if(!s) return;
    const it=B.items[s.id];
    if(it && it.place!==undefined){
      if(!t) return;
      let px=t.px, py=t.py, pz=t.pz;
      const id=it.place;
      if(g.setBlockFromPlayer(px,py,pz,id)) this.swing=1;
      return;
    }
    if(it && it.food && !t){
      if(this.eat(s.id,g)) this.consumeSelected(1);
      this.swing=1;
      return;
    }
  }
  dropSelected(g){
    const s=this.selected();
    if(!s) return;
    const d=this.dirVec();
    g.spawnItem(s.id,1,this.x+d[0]*0.6,this.y+EYE-0.3,this.z+d[2]*0.6, d[0]*4, 2, d[2]*4);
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
    /* mounts are not persisted (mobs are respawned on load), so a save made
       while riding must come back as "on foot" — never a dangling reference */
    this.riding=null;
  }
}
const BIOME_SNOW=5;
SC.Player = Player;
})();

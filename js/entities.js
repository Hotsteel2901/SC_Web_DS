(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B, W = SC.WORLD, TJ = SC.TJ, M4 = U.m4;

const P = {TOP:0, SIDE:1, SIDE2:2, BOT:3, HEAD:4, FACE:5, HEADTOP:6, FUR:7, MUZZLE:8, BELLY:9, LIMB:10, LIMB2:11, HORN:12, HORN2:13, TAIL:14, EXTRA:15};
function patchRect(cell){
  const cx=cell&3, cy=cell>>2;
  return [cx*0.25, 1-(cy+1)*0.25, 0.25, 0.25];
}
function rl2(d){ return Math.hypot(d[2],d[0])||1; }
function rects(map){
  let a=map._rects;
  if(!a){ a=map._rects=[]; for(let f=0;f<6;f++) a.push(patchRect(map[f])); }
  return a;
}
const _rotTmp=M4.create();
function partMatrixPivot(out, base, center, size, rx, ry, rz, lp){
  M4.fromRotationTranslation(_rotTmp, 0,0,0, rx||0, ry||0, rz||0, 1);
  const r00=_rotTmp[0], r10=_rotTmp[1], r20=_rotTmp[2];
  const r01=_rotTmp[4], r11=_rotTmp[5], r21=_rotTmp[6];
  const r02=_rotTmp[8], r12=_rotTmp[9], r22=_rotTmp[10];
  const sx=size[0], sy=size[1], sz=size[2];
  const px=(lp?(lp[0]-0.5):0)*sx, py=(lp?(lp[1]-0.5):0)*sy, pz=(lp?(lp[2]-0.5):0)*sz;
  const wx=r00*px+r01*py+r02*pz, wy=r10*px+r11*py+r12*pz, wz=r20*px+r21*py+r22*pz;
  out[0]=r00*sx; out[1]=r10*sx; out[2]=r20*sx; out[3]=0;
  out[4]=r01*sy; out[5]=r11*sy; out[6]=r21*sy; out[7]=0;
  out[8]=r02*sz; out[9]=r12*sz; out[10]=r22*sz; out[11]=0;
  out[12]=center[0]+px-wx-0.5*(out[0]+out[4]+out[8]);
  out[13]=center[1]+py-wy-0.5*(out[1]+out[5]+out[9]);
  out[14]=center[2]+pz-wz-0.5*(out[2]+out[6]+out[10]);
  out[15]=1;
  M4.mul(out, base, out);
  return out;
}

const MOB_TYPES = {
  cow_brown: {cn:'棕牛', skin:'mob_cow_brown', hp:10, passive:true, prey:true, speed:1.5, size:[0.9,1.1,1.5], legLen:0.62, bodyY:0.82, headSize:[0.5,0.45,0.45], snout:0.12, horns:true, neck:0.18, voice:'cow', drops:[['raw_meat',1,2],['leather',1,2]], biomes:[2,3]},
  cow_black: {cn:'黑牛', skin:'mob_cow_black', hp:10, passive:true, prey:true, speed:1.5, size:[0.9,1.1,1.5], legLen:0.62, bodyY:0.82, headSize:[0.5,0.45,0.45], snout:0.12, horns:true, neck:0.18, voice:'cow', drops:[['raw_meat',1,2],['leather',1,2]], biomes:[2,3,6]},
  boar: {cn:'野猪', skin:'mob_boar', hp:14, neutral:true, prey:true, dmg:3, speed:2.3, size:[0.8,0.85,1.25], legLen:0.42, bodyY:0.6, headSize:[0.45,0.42,0.42], snout:0.14, tusks:true, voice:'boar', drops:[['raw_meat',1,3],['fur',0,1]], biomes:[3,2,8]},
  bear_brown: {cn:'棕熊', skin:'mob_bear_brown', hp:24, hostile:true, hunter:true, dmg:5, speed:3.0, size:[1.0,1.15,1.7], legLen:0.5, bodyY:0.78, headSize:[0.55,0.5,0.5], snout:0.14, ears:true, voice:'bear', drops:[['raw_meat',2,3],['fur',1,2]], biomes:[3,6,7]},
  bear_black: {cn:'黑熊', skin:'mob_bear_black', hp:20, hostile:true, hunter:true, dmg:4.5, speed:3.2, size:[1.0,1.1,1.65], legLen:0.48, bodyY:0.74, headSize:[0.55,0.5,0.5], snout:0.14, ears:true, voice:'bear', drops:[['raw_meat',2,3],['fur',1,2]], biomes:[3,6]},
  bear_polar: {cn:'北极熊', skin:'mob_bear_polar', hp:28, hostile:true, hunter:true, dmg:5.5, speed:3.1, size:[1.05,1.2,1.8], legLen:0.52, bodyY:0.82, headSize:[0.56,0.5,0.52], snout:0.16, ears:true, voice:'bear', drops:[['raw_meat',2,4],['fur',2,3]], biomes:[5,6]},
  wolf: {cn:'灰狼', skin:'mob_wolf', hp:12, hostile:true, hunter:true, fireFear:true, pack:true, dmg:3.5, speed:3.6, size:[0.7,0.75,1.2], legLen:0.42, bodyY:0.52, headSize:[0.42,0.4,0.42], snout:0.14, ears:true, tail:0.34, neck:0.1, voice:'wolf', drops:[['fur',1,2]], biomes:[6,7,3,5]},
  hyena: {cn:'鬣狗', skin:'mob_hyena', hp:11, hostile:true, hunter:true, fireFear:true, pack:true, dmg:3.2, speed:3.7, size:[0.68,0.72,1.15], legLen:0.44, bodyY:0.62, headSize:[0.44,0.4,0.42], snout:0.13, ears:true, tail:0.28, neck:0.08, voice:'wolf', drops:[['fur',0,1],['raw_meat',1,1]], biomes:[4,3,8]},
  horse: {cn:'马', skin:'mob_horse', hp:16, passive:true, rideable:true, speed:2.7, size:[0.85,1.15,1.7], legLen:0.75, bodyY:0.9, headSize:[0.42,0.42,0.55], snout:0.16, tail:0.4, mane:true, neck:0.34, voice:'horse', drops:[['leather',1,2],['raw_meat',1,2]], biomes:[2,3]},
  deer: {cn:'鹿', skin:'mob_deer', hp:8, passive:true, prey:true, flee:true, speed:3.5, size:[0.7,1.0,1.45], legLen:0.82, bodyY:0.92, headSize:[0.4,0.42,0.5], snout:0.14, antlers:true, ears:true, tail:0.22, neck:0.3, voice:'cow', drops:[['raw_meat',1,2],['leather',1,1]], biomes:[3,6,2,7]},
  sheep: {cn:'绵羊', skin:'mob_sheep', hp:9, passive:true, prey:true, speed:1.5, size:[0.82,1.0,1.3], legLen:0.5, bodyY:0.72, headSize:[0.4,0.4,0.44], snout:0.12, ears:true, wool:true, voice:'cow', drops:[['raw_meat',1,2],['fur',1,2],['cotton',1,2]], biomes:[2,3,7]},
  camel: {cn:'骆驼', skin:'mob_camel', hp:18, passive:true, rideable:true, speed:2.4, size:[0.92,1.15,1.75], legLen:0.86, bodyY:1.0, headSize:[0.44,0.42,0.56], snout:0.16, humps:2, neck:0.46, tail:0.26, voice:'horse', drops:[['leather',1,2],['raw_meat',1,2]], biomes:[4,8]},
  tiger: {cn:'老虎', skin:'mob_tiger', hp:22, hostile:true, hunter:true, dmg:5.5, speed:4.0, size:[0.86,0.92,1.6], legLen:0.56, bodyY:0.78, headSize:[0.52,0.48,0.5], snout:0.14, ears:true, tail:0.5, neck:0.12, voice:'bear', drops:[['raw_meat',2,3],['fur',1,2]], biomes:[3,6,7]},
  ostrich: {cn:'鸵鸟', skin:'mob_ostrich', hp:12, neutral:true, dmg:3, speed:4.2, size:[0.6,0.85,1.0], legLen:0.9, bodyY:1.05, headSize:[0.26,0.28,0.3], beak:true, neck:0.62, tail:0.26, wings:true, voice:'duck', drops:[['raw_meat',1,2],['feather',2,4],['egg',0,1]], biomes:[4,8]},
  duck: {cn:'野鸭', skin:'mob_duck', hp:4, passive:true, fly:true, speed:2.0, size:[0.42,0.42,0.55], legLen:0.16, bodyY:0.28, headSize:[0.26,0.26,0.26], beak:true, wings:true, tail:0.18, neck:0.08, voice:'duck', drops:[['egg',0,1],['feather',1,2],['raw_meat',0,1]], biomes:[8,2,1]},
  seagull: {cn:'海鸥', skin:'mob_seagull', hp:4, passive:true, fly:true, speed:2.6, size:[0.4,0.4,0.6], legLen:0.14, bodyY:0.3, headSize:[0.24,0.24,0.26], beak:true, wings:true, tail:0.22, neck:0.06, voice:'duck', drops:[['feather',1,2],['egg',0,1]], biomes:[0,1,8]},
  shark: {cn:'鲨鱼', skin:'mob_shark', hp:14, hostile:true, water:true, dmg:4.5, speed:3.6, size:[0.8,0.65,1.9], legLen:0.0, bodyY:0.42, headSize:[0.5,0.42,0.5], snout:0.22, tail:0.55, fins:true, voice:'bear', drops:[['raw_meat',1,2],['raw_fish',1,2]], biomes:[0,1]},
  fish: {cn:'鱼', skin:'mob_fish', hp:3, passive:true, water:true, flee:true, speed:2.2, size:[0.28,0.32,0.68], legLen:0.0, bodyY:0.22, headSize:[0.24,0.24,0.22], tail:0.24, fins:true, voice:'duck', drops:[['raw_fish',1,1]], biomes:[0,1,8]},
  werewolf: {cn:'狼人', skin:'mob_werewolf', hp:28, hostile:true, hunter:true, pack:true, dmg:6.5, speed:4.0, size:[0.82,1.0,1.5],
    legLen:0.56, bodyY:0.86, headSize:[0.48,0.46,0.48], snout:0.18, ears:true, tail:0.36, neck:0.14, mane:true,
    fullMoon:true, voice:'bear', drops:[['fur',1,2],['raw_meat',1,2]], biomes:[3,6,7,2,5]}
};

const BODY_MAP=[P.TOP,P.SIDE,P.SIDE2,P.BOT,P.SIDE2,P.SIDE];
const LIMB_MAP=[P.LIMB,P.LIMB,P.LIMB,P.LIMB,P.LIMB,P.LIMB];
const LIMB2_MAP=[P.LIMB2,P.LIMB2,P.LIMB2,P.LIMB2,P.LIMB2,P.LIMB2];
const BONE_MAP=[P.HORN,P.HORN,P.HORN,P.HORN,P.HORN,P.HORN];
const BONE2_MAP=[P.HORN2,P.HORN2,P.HORN2,P.HORN2,P.HORN2,P.HORN2];
const TAIL_MAP=[P.TAIL,P.TAIL,P.TAIL,P.TAIL,P.TAIL,P.TAIL];
const MUZZLE_MAP=[P.MUZZLE,P.MUZZLE,P.MUZZLE,P.MUZZLE,P.MUZZLE,P.MUZZLE];
const R_MODEL_SCRATCH=M4.create();
const _baseM=M4.create();
const _entM=M4.create();
const _playerM=M4.create();
const _handM=M4.create();
const FULL_RECT=[[0,0,1,1]];
const _blobM=new Float32Array(16);

function buildCreatureParts(d){
  const parts=[];
  const w=d.size[0], h=d.size[1], l=d.size[2];
  const bodyY=d.bodyY;
  parts.push({kind:'body', c:[0, bodyY+0.02, l*0.12], s:[w, h, l*0.58], map:BODY_MAP, anim:'body'});
  parts.push({kind:'body', c:[0, bodyY-0.01, -l*0.26], s:[w*0.93, h*0.96, l*0.46], map:BODY_MAP, anim:'body'});
  const neckLen=d.neck||0;
  let headY=bodyY+h*0.46;
  let headZ=l*0.44;
  if(neckLen>0){
    parts.push({kind:'neck', c:[0, bodyY+h*0.36+neckLen*0.5, l*0.3+neckLen*0.2], s:[w*0.46, neckLen, w*0.46],
      map:BODY_MAP, lp:[0.5,0,0.5], anim:'neck'});
    headY=bodyY+h*0.36+neckLen*0.95;
    headZ=l*0.3+neckLen*0.5;
  }
  const hw=d.headSize[0], hh=d.headSize[1], hl=d.headSize[2];
  parts.push({kind:'head', c:[0, headY, headZ], s:[hw,hh,hl],
    map:[P.HEADTOP,P.HEAD,P.HEAD,P.BELLY,P.FACE,P.HEAD], anim:'head'});
  if(d.snout) parts.push({kind:'snout', c:[0, headY-hh*0.14, headZ+hl*0.5+d.snout*0.5],
    s:[hw*0.62, hh*0.52, d.snout], map:MUZZLE_MAP, anim:'head'});
  if(d.beak) parts.push({kind:'snout', c:[0, headY-hh*0.02, headZ+hl*0.5+0.1],
    s:[hw*0.4, hh*0.3, 0.2], map:MUZZLE_MAP, anim:'head'});
  if(d.ears){
    for(const sx of [-1,1]){
      const m=sx<0?BONE_MAP:BONE2_MAP;
      parts.push({kind:'ear', c:[sx*hw*0.34, headY+hh*0.46, headZ-hl*0.18], s:[hw*0.26,hh*0.42,hw*0.16],
        map:m, rot:[0,0,sx*0.18], lp:[0.5,0,0.5], anim:'head'});
      parts.push({kind:'ear', c:[sx*hw*0.42, headY+hh*0.8, headZ-hl*0.22], s:[hw*0.19,hh*0.32,hw*0.13],
        map:m, rot:[0,0,sx*0.42], lp:[0.5,0,0.5], anim:'head'});
    }
  }
  if(d.horns){
    for(const sx of [-1,1]){
      const m=sx<0?BONE_MAP:BONE2_MAP;
      parts.push({kind:'horn', c:[sx*hw*0.44, headY+hh*0.6, headZ-hl*0.22], s:[hw*0.16,hh*0.5,hw*0.16],
        map:m, rot:[0,0,sx*0.34], lp:[0.5,0,0.5], anim:'head'});
      parts.push({kind:'horn', c:[sx*hw*0.68, headY+hh*0.92, headZ-hl*0.18], s:[hw*0.13,hh*0.34,hw*0.13],
        map:m, rot:[0,0,sx*0.85], lp:[0.5,0,0.5], anim:'head'});
    }
  }
  if(d.antlers){
    for(const sx of [-1,1]){
      const m=sx<0?BONE_MAP:BONE2_MAP;
      parts.push({kind:'antler', c:[sx*hw*0.3, headY+hh*0.9, headZ-hl*0.12], s:[hw*0.12,hh*1.0,hw*0.12],
        map:m, rot:[0,0,-sx*0.2], lp:[0.5,0,0.5], anim:'head'});
      parts.push({kind:'antler', c:[sx*hw*0.62, headY+hh*1.6, headZ-hl*0.26], s:[hw*0.1,hh*0.52,hw*0.1],
        map:m, rot:[sx*0.5,0,-sx*0.7], lp:[0.5,0,0.5], anim:'head'});
      parts.push({kind:'antler', c:[sx*hw*0.34, headY+hh*1.5, headZ+hl*0.16], s:[hw*0.09,hh*0.44,hw*0.09],
        map:m, rot:[-sx*0.45,0,-sx*0.25], lp:[0.5,0,0.5], anim:'head'});
    }
  }
  if(d.tusks){
    for(const sx of [-1,1]){
      const m=sx<0?BONE_MAP:BONE2_MAP;
      parts.push({kind:'tusk', c:[sx*hw*0.26, headY-hh*0.3, headZ+hl*0.42], s:[hw*0.12,hh*0.4,hw*0.12],
        map:m, rot:[sx*0.15,0,0], lp:[0.5,1,0.5], anim:'head'});
    }
  }
  if(d.mane) parts.push({kind:'mane', c:[0, bodyY+h*0.42, l*0.2], s:[w*0.2, h*0.66, l*0.34], map:BONE_MAP, anim:'neck'});
  if(d.wool) parts.push({kind:'wool', c:[0, bodyY+0.02, -l*0.04], s:[w*1.08, h*1.10, l*0.94], map:BODY_MAP, anim:'body'});
  if(d.humps){
    for(let i=0;i<(d.humps|0);i++){
      const z=(d.humps>1? (i? -l*0.22 : l*0.16) : 0);
      parts.push({kind:'hump', c:[0, bodyY+h*0.62, z], s:[w*0.52,h*0.42,l*0.34], map:BODY_MAP, anim:'body'});
    }
  }
  if(d.fins){
    parts.push({kind:'fin', c:[0, bodyY+h*0.62, -l*0.02], s:[0.06,h*0.55,l*0.3], map:LIMB_MAP, anim:'body'});
    parts.push({kind:'fin', c:[-w*0.54, bodyY-h*0.16, l*0.04], s:[w*0.36,0.06,l*0.28], map:LIMB_MAP, rot:[0,0,-0.3], anim:'body'});
    parts.push({kind:'fin', c:[w*0.54, bodyY-h*0.16, l*0.04], s:[w*0.36,0.06,l*0.28], map:LIMB2_MAP, rot:[0,0,0.3], anim:'body'});
  }
  if(d.tail){
    const tl=d.tail;
    const th=d.water?h*0.5:w*0.16;
    parts.push({kind:'tail', c:[0, bodyY+(d.water?0:h*0.24), -l*0.5-tl*0.3], s:[w*0.16, th, tl*0.7],
      map:TAIL_MAP, lp:[0.5,0.5,1], anim:'tail'});
    parts.push({kind:'tail', c:[0, bodyY+(d.water?0:h*0.2), -l*0.5-tl*0.75], s:[w*0.12, th*1.25, tl*0.5],
      map:TAIL_MAP, lp:[0.5,0.5,1], anim:'tail'});
  }
  if(d.wings){
    for(const sx of [-1,1]){
      const m=sx<0?LIMB_MAP:LIMB2_MAP;
      parts.push({kind:'wing', c:[sx*w*0.58, bodyY+h*0.24, l*0.04], s:[w*0.16,h*0.34,l*0.5],
        map:m, lp:[sx<0?1:0,0.5,0.5], anim:'wing', side:sx});
      parts.push({kind:'wing', c:[sx*w*0.72, bodyY+h*0.2, -l*0.42], s:[w*0.13,h*0.28,l*0.52],
        map:m, lp:[sx<0?1:0,0.5,0], anim:'wing', side:sx});
    }
  }
  if(!d.water && d.legLen>0.01){
    const hipY=Math.max(0.06, bodyY+0.02-h*0.5);
    const shin=hipY*0.46, thigh=hipY-shin;
    const bird=!!d.wings;
    const lx=bird?w*0.24:w*0.33, lz=bird?0.02:l*0.31;
    const pairs=[];
    for(const sx of [-1,1]){ if(bird) pairs.push([sx,0]); else for(const sz of [-1,1]) pairs.push([sx,sz]); }
    for(const [sx,sz] of pairs){
      const m=((sx<0)===(sz<0))?LIMB_MAP:LIMB2_MAP;
      parts.push({kind:'leg', seg:'upper', c:[sx*lx, shin+thigh*0.5, sz*lz], s:[w*0.25, thigh, w*0.25],
        map:m, lp:[0.5,1,0.5], leg:[sx,sz], anim:'leg'});
      parts.push({kind:'leg', seg:'lower', c:[sx*lx, shin*0.5, sz*lz], s:[w*0.21, shin, w*0.21],
        map:m, lp:[0.5,1,0.5], leg:[sx,sz], anim:'leg'});
      parts.push({kind:'hoof', c:[sx*lx, 0.045, sz*lz], s:[w*(bird?0.3:0.23), 0.09, w*(bird?0.42:0.29)],
        map:BONE_MAP, leg:[sx,sz], anim:'leg'});
    }
  }
  return parts;
}

function collides(world, x,y,z, w,h,l){
  const x0=Math.floor(x-w/2), x1=Math.floor(x+w/2-1e-6);
  const y0=Math.floor(y), y1=Math.floor(y+h-1e-6);
  const z0=Math.floor(z-l/2), z1=Math.floor(z+l/2-1e-6);
  for(let yy=y0;yy<=y1;yy++) for(let zz=z0;zz<=z1;zz++) for(let xx=x0;xx<=x1;xx++){
    const id=world.getBlock(xx,yy,zz);
    if(id<=0) continue;
    const boxes=B.getBoxes(id, world.getMeta(xx,yy,zz));
    if(!boxes || !boxes.length) continue;
    for(const b of boxes){
      if(x-w/2 < xx+b[3] && x+w/2 > xx+b[0] && y < yy+b[4] && y+h > yy+b[1] && z-l/2 < zz+b[5] && z+l/2 > zz+b[2]) return true;
    }
  }
  return false;
}

class Mob {
  constructor(type, x,y,z, seed){
    const def=MOB_TYPES[type];
    this.type=type; this.def=def; this.skin=def.skin;
    this.x=x; this.y=y; this.z=z;
    this.vx=0; this.vy=0; this.vz=0;
    this.yaw=Math.random()*6.28; this.targetYaw=this.yaw;
    this.hp=def.hp; this.maxHp=def.hp;
    this.state='idle'; this.stateT=1+Math.random()*3;
    this.gait=0; this.age=Math.random()*10; this.hurtT=0; this.atkCd=0;
    this.aggro=0; this.aggroT=0; this.panicT=0; this.grazeT=0;
    this.preyTarget=null;
    this.onGround=false;
    this.dead=false; this.deathT=0; this.dropped=false;
    this.rng=U.mulberry32((seed||1)>>>0);
    this.fly=!!def.fly;
    this.parts=this.buildParts();
    this.voiceCd=3+Math.random()*8;
    this.ridden=false;
    this.rider=null;
  }
  buildParts(){ return buildCreatureParts(this.def); }
  aabb(){ const d=this.def; return [this.x-d.size[0]/2, this.y, this.z-d.size[2]/2, d.size[0], d.size[1], d.size[2]]; }
  hurt(dmg, kx, kz, g){
    if(this.dead) return;
    this.hp-=dmg;
    this.hurtT=0.35;
    this.vx+=kx*3.5; this.vz+=kz*3.5; this.vy=Math.max(this.vy,2.5);
    SC.AU.mobVoice('hit');
    if(this.hp<=0){ this.die(g); return; }
    if(this.def.passive){
      this.panicT=7.0;
      if(g) for(const m of g.entities){
        if(m!==this && m.def && m.type===this.type && !m.dead && U.dist(m.x,m.y,m.z,this.x,this.y,this.z)<10) m.panicT=5.0;
      }
    } else {
      this.aggro=1;
      this.aggroT=(g && g.player && g.player.mode>=3) ? 32 : 18;
    }
    if(this.def.pack && g){
      for(const m of g.entities){
        if(m!==this && m.def && m.def.pack && !m.dead && U.dist(m.x,m.y,m.z,this.x,this.y,this.z)<15){ m.aggro=1; m.aggroT=18; }
      }
    }
  }
  die(g){
    this.dead=true; this.deathT=0;
    SC.AU.mobVoice('death');
    if(!this.dropped && g){
      this.dropped=true;
      for(const d of this.def.drops){
        const n=d[1]+Math.floor(this.rng()*(d[2]-d[1]+1));
        for(let i=0;i<n;i++) g.spawnItem(d[0],1,this.x+(this.rng()-0.5)*0.5, this.y+0.6, this.z+(this.rng()-0.5)*0.5);
      }
    }
  }
  _nearFire(world){
    const bx=Math.floor(this.x), by=Math.floor(this.y), bz=Math.floor(this.z);
    for(let dz=-5;dz<=5;dz+=2) for(let dx=-5;dx<=5;dx+=2){
      const id=world.getBlock(bx+dx, by, bz+dz);
      if(id>0 && (B.defs[id].en==='campfire' || B.defs[id].en==='magma')) return [bx+dx+0.5, bz+dz+0.5];
    }
    return null;
  }
  update(dt, g){
    const world=g.world;
    if(!world.isGenerated(Math.floor(this.x/16), Math.floor(this.z/16))) return;
    this.age+=dt;
    if(this.dead){ this.deathT+=dt; if(this.deathT>2.6) this.remove=true; return; }
    if(this.hurtT>0) this.hurtT-=dt;
    if(this.atkCd>0) this.atkCd-=dt;
    if(this.aggroT>0){ this.aggroT-=dt; if(this.aggroT<=0) this.aggro=0; }
    if(this.panicT>0) this.panicT-=dt;
    if(this.grazeT>0) this.grazeT-=dt;
    this.voiceCd-=dt;
    const p=g.player;
    const dist=U.dist(this.x,this.y,this.z,p.x,p.y,p.z);
    if(this.voiceCd<=0){
      this.voiceCd=6+this.rng()*14;
      if(dist<30 && !this.def.water){
        const d=p.dirVec();
        const right=[-d[2]/rl2(d), 0, d[0]/rl2(d)];
        const pan=Math.max(-1,Math.min(1,((this.x-p.x)*right[0]+(this.z-p.z)*right[2])/6));
        SC.AU.mobVoice(this.def.voice, pan, dist);
      }
    }
    const def=this.def;
    const WATER_ID=B.byEn.water.id;
    /* --- 3D aquatic AI for Shark & Fish --- */
    if(def.water){
      let moveX=0, moveY=0, moveZ=0;
      const inW = world.getBlock(Math.floor(this.x), Math.floor(this.y+0.3), Math.floor(this.z))===WATER_ID;
      if(!inW){
        this.vy-=18*dt;
      } else {
        const hostileOK = !p.creative && (p.mode===undefined || p.mode>=2);
        if(def.hostile && p.inWater && !p.dead && hostileOK && dist<22){
          const dx=p.x-this.x, dy=(p.y+0.5)-this.y, dz=p.z-this.z, dl=Math.hypot(dx,dy,dz)||1;
          moveX=dx/dl; moveY=dy/dl; moveZ=dz/dl;
          this.targetYaw=Math.atan2(moveX, moveZ);
          if(dist<2.1 && this.atkCd<=0){ this.atkCd=1.35; p.hurt(def.dmg||4, moveX, moveZ, g); }
        } else if(def.flee && p.inWater && dist<9){
          const dx=this.x-p.x, dz=this.z-p.z, dl=Math.hypot(dx,dz)||1;
          moveX=dx/dl; moveZ=dz/dl;
          this.targetYaw=Math.atan2(moveX, moveZ);
        } else {
          this.stateT-=dt;
          if(this.stateT<=0){ this.stateT=2+this.rng()*4; this.walkA=this.rng()*6.283; }
          moveX=Math.sin(this.walkA); moveZ=Math.cos(this.walkA);
          this.targetYaw=Math.atan2(moveX, moveZ);
        }
        const wantY = U.clamp(W.SEA - 1.4, Math.max(4, world.topSolidY(this.x,this.z)+1.3), W.SEA-0.6);
        moveY += U.clamp((wantY - this.y)*0.8, -0.7, 0.7);
        this.vy = U.lerp(this.vy, moveY*def.speed*0.55, Math.min(1,dt*4));
      }
      this.yaw=U.angleLerp(this.yaw,this.targetYaw,Math.min(1,dt*4));
      this.vx=U.lerp(this.vx, moveX*def.speed, Math.min(1,dt*4));
      this.vz=U.lerp(this.vz, moveZ*def.speed, Math.min(1,dt*4));
      const w=def.size[0], h=def.size[1], l=def.size[2];
      const nx=this.x+this.vx*dt, nz=this.z+this.vz*dt, ny=this.y+this.vy*dt;
      if(!collides(world,nx,this.y,this.z,w,h,l) && world.getBlock(Math.floor(nx),Math.floor(this.y+0.3),Math.floor(this.z))===WATER_ID) this.x=nx; else { this.walkA=(this.walkA||0)+2.1; this.vx=0; }
      if(!collides(world,this.x,this.y,nz,w,h,l) && world.getBlock(Math.floor(this.x),Math.floor(this.y+0.3),Math.floor(nz))===WATER_ID) this.z=nz; else { this.walkA=(this.walkA||0)+2.1; this.vz=0; }
      if(!collides(world,this.x,ny,this.z,w,h,l)) this.y=U.clamp(ny, 2, W.SEA-0.3); else this.vy=0;
      this.gait+=dt*(3.0+Math.hypot(this.vx,this.vz)*2.6);
      return;
    }

    let moveX=0, moveZ=0, wantJump=false;
    if(this.ridden && this.rider && !this.rider.dead){
      const inp=g.input||{};
      this.state='ridden';
      const mx=inp.mx||0, mz=inp.mz||0;
      const mlen=Math.hypot(mx,mz);
      if(mlen>0.001){
        const sy=Math.sin(this.yaw), cy=Math.cos(this.yaw);
        const wx=sy*mz+cy*mx, wz=cy*mz-sy*mx;
        const wl=Math.hypot(wx,wz)||1;
        moveX=wx/wl; moveZ=wz/wl;
      }
      wantJump=!!inp.jump;
      if(wantJump && this.onGround){ this.vy=7.4; this.onGround=false; }
    } else if(this.ridden){
      this.ridden=false; this.rider=null; this.state='idle';
    }
    const fx=Math.floor(this.x), fy=Math.floor(this.y+1), fz=Math.floor(this.z);
    const lSky=world.getSky(fx,fy,fz)/15*(g.day||0.5);
    const lBlk=world.getBlk(fx,fy,fz)/15;
    const dark=Math.max(lSky,lBlk)<0.5;
    const challenge = (p.mode>=3);
    const hostileOK = !p.creative && (p.mode===undefined || p.mode>=2);
    const detectR = challenge ? 32 : 22;
    const holdingFire = g.heldItem && (g.heldItem.id==='torch'||g.heldItem.id==='campfire');
    const fireScared = def.fireFear && !this.aggro && !challenge && (holdingFire && dist<10);
    const awake = !this.ridden && !def.passive && !p.dead && !fireScared &&
                  (this.aggro || (dist<detectR && (dark || challenge) && hostileOK));
    const preyFlee = !this.ridden && !awake && ((def.flee && !p.dead && dist<13) || this.panicT>0 || fireScared);
    const chaseRange = challenge ? 64 : 44;

    if(awake && dist<chaseRange){
      this.state='chase';
      const dx=p.x-this.x, dz=p.z-this.z, dl=Math.hypot(dx,dz)||1;
      moveX=dx/dl; moveZ=dz/dl;
      this.targetYaw=Math.atan2(moveX, moveZ);
      if(dist<2.35 && this.atkCd<=0 && Math.abs(p.y-this.y)<2.6){
        this.atkCd=challenge ? 1.15 : 1.35;
        const dmg = (def.dmg||3) * (challenge ? 1.35 : 1.0);
        p.hurt(dmg, moveX, moveZ, g);
        this.gait+=2;
      }
      const ahead=world.getBlock(Math.floor(this.x+moveX*0.85), Math.floor(this.y), Math.floor(this.z+moveZ*0.85));
      const aheadUp=world.getBlock(Math.floor(this.x+moveX*0.85), Math.floor(this.y+1), Math.floor(this.z+moveZ*0.85));
      if(ahead>0 && B.defs[ahead].solid && B.defs[ahead].model!=='fence' && !(aheadUp>0&&B.defs[aheadUp].solid)) wantJump=true;
    } else if(preyFlee){
      this.state='flee';
      const dx=this.x-p.x, dz=this.z-p.z, dl=Math.hypot(dx,dz)||1;
      moveX=dx/dl; moveZ=dz/dl;
      this.targetYaw=Math.atan2(moveX, moveZ);
      const ahead=world.getBlock(Math.floor(this.x+moveX*0.85), Math.floor(this.y), Math.floor(this.z+moveZ*0.85));
      const aheadUp=world.getBlock(Math.floor(this.x+moveX*0.85), Math.floor(this.y+1), Math.floor(this.z+moveZ*0.85));
      if(ahead>0 && B.defs[ahead].solid && B.defs[ahead].model!=='fence' && !(aheadUp>0&&B.defs[aheadUp].solid)) wantJump=true;
      if(this.fly && this.onGround && this.rng()<0.08) this.vy=3.8;
    } else if(!this.ridden){
      /* Predators also hunt nearby prey (wolves hunting sheep/deer — living SC2 ecosystem) */
      if(def.hunter && (!this.preyTarget || this.preyTarget.dead || this.preyTarget.remove || U.dist(this.x,this.y,this.z,this.preyTarget.x,this.preyTarget.y,this.preyTarget.z)>22)){
        this.preyTarget=null;
        if(this.rng()<0.015){
          for(const m of g.entities){
            if(m!==this && m.def && m.def.prey && !m.dead && U.dist(this.x,this.y,this.z,m.x,m.y,m.z)<16){ this.preyTarget=m; break; }
          }
        }
      }
      const firePos = def.fireFear ? this._nearFire(world) : null;
      if(firePos){
        const dx=this.x-firePos[0], dz=this.z-firePos[1], dl=Math.hypot(dx,dz)||1;
        moveX=dx/dl; moveZ=dz/dl; this.targetYaw=Math.atan2(moveX,moveZ); this.state='flee';
      } else if(this.preyTarget){
        const pr=this.preyTarget;
        const dx=pr.x-this.x, dz=pr.z-this.z, dl=Math.hypot(dx,dz)||1;
        moveX=dx/dl; moveZ=dz/dl; this.targetYaw=Math.atan2(moveX,moveZ); this.state='chase';
        if(dl<1.9 && this.atkCd<=0){ this.atkCd=1.4; pr.hurt(def.dmg||3, moveX, moveZ, g); }
      } else {
        this.stateT-=dt;
        if(this.stateT<=0){
          this.stateT=2+this.rng()*5;
          const r=this.rng();
          if(r<0.65){ this.walkA=this.rng()*6.283; this.state='wander'; this.walkT=1.5+this.rng()*3; }
          else { this.state='idle'; if(def.passive && this.rng()<0.55) this.grazeT=2.4; }
        }
        if(this.state==='wander'){
          this.walkT-=dt;
          moveX=Math.sin(this.walkA); moveZ=Math.cos(this.walkA);
          this.targetYaw=Math.atan2(moveX,moveZ);
          if(this.walkT<=0 || (moveX!==0 && collides(world,this.x+moveX*0.65,this.y,this.z+moveZ*0.65,def.size[0],def.size[1],def.size[2]))) this.state='idle';
        }
      }
    }

    this.yaw=U.angleLerp(this.yaw,this.targetYaw,Math.min(1,dt*(this.ridden?3.8:6)));
    const speed=this.ridden ? Math.max(def.speed*2.6, 6.4)
              : (this.state==='chase'||this.state==='flee') ? def.speed*(this.panicT>0?1.25:1.0) : def.speed*0.45;
    const accel=this.ridden?4.5:6;
    this.vx=U.lerp(this.vx, moveX*speed, Math.min(1,dt*accel));
    this.vz=U.lerp(this.vz, moveZ*speed, Math.min(1,dt*accel));
    this.vy-=22*dt;
    const inWater=world.getBlock(Math.floor(this.x),Math.floor(this.y+0.3),Math.floor(this.z))===WATER_ID;
    if(inWater){ this.vy=Math.max(this.vy,-1.0); this.vy+=20*dt; }
    if(this.fly){
      this.vy=Math.max(this.vy,-0.7);
      if(this.onGround && this.state==='wander' && this.rng()<0.008) this.vy=2.6;
      const top=world.topSolidY(this.x,this.z);
      if(this.y > top+8) this.vy-=4*dt;
    }
    const w=def.size[0], h=def.size[1], l=def.size[2];
    let nx=this.x+this.vx*dt;
    if(!collides(world,nx,this.y,this.z,w,h,l)) this.x=nx; else { this.vx=0; if(wantJump&&this.onGround) this.vy=6.6; }
    let nz=this.z+this.vz*dt;
    if(!collides(world,this.x,this.y,nz,w,h,l)) this.z=nz; else { this.vz=0; if(wantJump&&this.onGround) this.vy=6.6; }
    this.onGround=false;
    let ny=this.y+this.vy*dt;
    if(!collides(world,this.x,ny,this.z,w,h,l)) this.y=ny;
    else { if(this.vy<0) this.onGround=true; this.vy=0; }
    if(this.y<0){ this.y=0; this.onGround=true; }
    if(this.y>W.HEIGHT-4) this.y=W.HEIGHT-4;
    const speed2=Math.hypot(this.vx,this.vz);
    this.gait+=dt*(2.2+speed2*2.2);
  }
  draw(p, g, cam, shadowOnly){
    const gl=SC.R.gl;
    const def=this.def;
    const lean=this.dead?Math.min(1,this.deathT*4)*Math.PI*0.5:0;
    const base=_baseM;
    M4.fromRotationTranslation(base, this.x, this.y+(this.dead?0.06:0), this.z, lean, this.yaw, this.hurtT>0?Math.sin(this.age*60)*0.06:0, 1);
    if(!shadowOnly){
      const world=g.world;
      const sky=Math.max(world.getSky(Math.floor(this.x),Math.floor(this.y+1),Math.floor(this.z))/15, 0.06);
      SC.R.setEntitySkin(p, this.skin, Math.max(sky, world.getBlk(Math.floor(this.x),Math.floor(this.y+1),Math.floor(this.z))/15));
      if(this.hurtT>0) gl.uniform4f(SC.R.uni(p,'u_color'), 1.0, 0.42, 0.42, 1);
    } else {
      gl.uniform1f(SC.R.uni(p,'u_tile'), TJ.layer[this.skin]!==undefined?TJ.layer[this.skin]:TJ.layer['missing']);
    }
    const parts=this.parts;
    const speed2=Math.hypot(this.vx,this.vz);
    const amp=Math.min(1, speed2/2.2);
    const graze = this.grazeT>0 ? Math.sin(Math.min(1, this.grazeT)*Math.PI*0.5)*0.55 : 0;
    const scratch=R_MODEL_SCRATCH;
    for(let i=0;i<parts.length;i++){
      const pt=parts[i];
      let rx=pt.rot?pt.rot[0]:0, ry=pt.rot?pt.rot[1]:0, rz=pt.rot?pt.rot[2]:0, dy=0;
      const ph=this.gait + (pt.leg?((pt.leg[1]>0?0:Math.PI)+(pt.leg[0]>0?Math.PI:0)):0);
      switch(pt.anim){
        case 'leg':
          if(pt.seg==='upper') rx+=Math.sin(ph)*0.62*amp;
          else if(pt.seg==='lower') rx+=-Math.max(0,Math.sin(ph+0.9))*0.5*amp;
          else rx+=Math.sin(ph)*0.18*amp;
          break;
        case 'body': dy=Math.abs(Math.sin(this.gait))*0.03*amp; break;
        case 'head':
          ry+=Math.sin(this.age*0.7)*0.08;
          rx+=Math.sin(this.gait*2)*0.05*amp + graze;
          break;
        case 'neck':
          rx+=Math.sin(this.age*0.55)*0.05 + Math.sin(this.gait*2)*0.035*amp + graze*0.8;
          break;
        case 'tail':
          if(def.water) ry+=Math.sin(this.gait*1.4)*0.45;
          else { rz+=Math.sin(this.age*1.6)*0.2; ry+=Math.sin(this.age*1.05)*0.12; }
          break;
        case 'wing':
          rz+=Math.sin(this.age*5.5 + (pt.side>0?1.6:0))*(this.fly?0.55:0.22);
          break;
      }
      partMatrixPivot(scratch, base, [pt.c[0], pt.c[1]+dy, pt.c[2]], pt.s, rx, ry, rz, pt.lp);
      SC.R.setPatches(p, rects(pt.map));
      gl.uniformMatrix4fv(SC.R.uni(p,'u_model'), false, scratch);
      gl.drawElements(gl.TRIANGLES, SC.R.cube.count, gl.UNSIGNED_SHORT, 0);
    }
    /* Render visible leather saddle on ridden horses / camels */
    if(this.ridden && !shadowOnly){
      const w=def.size[0], h=def.size[1], l=def.size[2];
      gl.uniform1f(SC.R.uni(p,'u_tile'), TJ.layer['pl_leather']||TJ.layer['missing']);
      gl.uniform4f(SC.R.uni(p,'u_color'), 0.62,0.40,0.22,1);
      SC.R.setPatches(p, FULL_RECT);
      partMatrixPivot(scratch, base, [0, def.bodyY+h*0.52, l*0.02], [w*1.04, 0.10, l*0.42], 0,0,0, null);
      gl.uniformMatrix4fv(SC.R.uni(p,'u_model'), false, scratch);
      gl.drawElements(gl.TRIANGLES, SC.R.cube.count, gl.UNSIGNED_SHORT, 0);
    }
    if(!shadowOnly && this.hurtT>0) gl.uniform4f(SC.R.uni(p,'u_color'), 1,1,1,1);
  }
  drawShadow(p, g){
    if(this.def.water) return;
    const gl=SC.R.gl;
    const world=g.world;
    const top=world.topSolidY(this.x,this.z);
    const gy=(this.y-top<2.0)?top+1:this.y;
    const s=Math.max(this.def.size[0],this.def.size[2])*1.05+0.25;
    const m=_blobM;
    m[0]=s; m[1]=0; m[2]=0; m[3]=0;
    m[4]=0; m[5]=1; m[6]=0; m[7]=0;
    m[8]=0; m[9]=0; m[10]=s; m[11]=0;
    m[12]=this.x-s/2; m[13]=gy+0.035; m[14]=this.z-s/2; m[15]=1;
    gl.uniformMatrix4fv(SC.R.uni(p,'u_model'),false,m);
    gl.uniform1f(SC.R.uni(p,'u_tile'), SC.TJ.layer['shadow_blob']);
    SC.R.setPatches(p, FULL_RECT);
    gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,36);
  }
}

/* Physical Ranged Projectile (Thrown SC2 Spear / Fired Arrow) */
class Projectile {
  constructor(kind, itemId, x,y,z, vx,vy,vz, dmg, dur){
    this.isProj=true;
    this.kind=kind;          /* 'spear' | 'arrow' */
    this.itemId=itemId;
    this.x=x; this.y=y; this.z=z;
    this.vx=vx; this.vy=vy; this.vz=vz;
    this.dmg=dmg||6;
    this.dur=dur;
    this.age=0;
    this.stuck=false;
    this.stuckT=0;
    this.remove=false;
    this.yaw=Math.atan2(vx, vz);
    this.pitch=-Math.atan2(vy, Math.hypot(vx, vz));
  }
  update(dt, g){
    const world=g.world;
    this.age+=dt;
    if(this.age>25){ this.remove=true; return; }
    if(this.stuck){
      this.stuckT+=dt;
      /* Allow player to walk over stuck spear/arrow to retrieve it */
      const p=g.player;
      if(this.stuckT>0.25 && U.dist(this.x,this.y,this.z,p.x,p.y+0.8,p.z)<1.8){
        const slot = this.dur ? {id:this.itemId, count:1, dur:Math.max(1,this.dur-1)} : null;
        if(slot){
          for(let i=0;i<40;i++) if(!p.inv[i]){ p.inv[i]=slot; this.remove=true; SC.AU.pickup(); break; }
        } else if(p.addItem(this.itemId, 1)){
          this.remove=true; SC.AU.pickup();
        }
      }
      return;
    }
    this.vy -= (this.kind==='spear' ? 16.5 : 13.5)*dt;
    const nx=this.x+this.vx*dt, ny=this.y+this.vy*dt, nz=this.z+this.vz*dt;
    this.yaw=Math.atan2(this.vx, this.vz);
    this.pitch=-Math.atan2(this.vy, Math.hypot(this.vx, this.vz)||1e-4);
    /* Hit check against mobs */
    for(const e of g.entities){
      if(!e.def || e.dead || e.remove) continue;
      const hw=e.def.size[0]*0.65+0.25, hh=e.def.size[1]+0.35;
      if(Math.abs(nx-e.x)<hw && Math.abs(nz-e.z)<hw && ny>=e.y-0.15 && ny<=e.y+hh){
        const spd=Math.hypot(this.vx,this.vy,this.vz);
        const dl=Math.hypot(this.vx,this.vz)||1;
        const hitDmg = this.dmg * U.clamp(spd/16, 0.5, 1.35);
        e.hurt(hitDmg, this.vx/dl, this.vz/dl, g);
        if(e.dead && g.player) g.player.addExp(5);
        if(SC.AU && SC.AU.arrowHit) SC.AU.arrowHit();
        const s=SC.TJ.layer['ember'];
        for(let i=0;i<8;i++) g.particles.push({x:nx,y:ny,z:nz,vx:(Math.random()-0.5)*2.5,vy:1+Math.random()*2,vz:(Math.random()-0.5)*2.5,life:0.45,max:0.45,size:0.06,tile:s,stretch:1,cr:0.85,cg:0.15,cb:0.12,a:0.9,grav:10,rx:0});
        /* Spears drop on impact so you can recover them */
        if(this.kind==='spear' && (!this.dur || this.dur>1)){
          const it=g.spawnItem(this.itemId, 1, nx, ny, nz, 0, 1.5, 0);
          if(it && this.dur) it.dur=this.dur-1;
        }
        this.remove=true;
        return;
      }
    }
    /* Hit check against solid blocks */
    if(collides(world, nx, ny, nz, 0.14, 0.14, 0.14)){
      this.vx=this.vy=this.vz=0;
      this.stuck=true;
      if(SC.AU && SC.AU.arrowHit) SC.AU.arrowHit();
      return;
    }
    this.x=nx; this.y=ny; this.z=nz;
  }
  draw(p, g){
    const gl=SC.R.gl;
    const len = this.kind==='spear' ? 1.25 : 0.65;
    const th = this.kind==='spear' ? 0.045 : 0.028;
    M4.fromRotationTranslation(_entM, this.x, this.y, this.z, this.pitch, this.yaw, 0, 1);
    SC.R.setPatches(p, FULL_RECT);
    /* wooden shaft */
    partMatrixPivot(R_MODEL_SCRATCH, _entM, [0,0,0], [th, th, len], 0,0,0, null);
    gl.uniformMatrix4fv(SC.R.uni(p,'u_model'), false, R_MODEL_SCRATCH);
    gl.uniform1f(SC.R.uni(p,'u_tile'), TJ.layer['planks']);
    gl.uniform4f(SC.R.uni(p,'u_color'), 0.85,0.64,0.42,1);
    gl.drawElements(gl.TRIANGLES, SC.R.cube.count, gl.UNSIGNED_SHORT, 0);
    /* metal/tier tip */
    partMatrixPivot(R_MODEL_SCRATCH, _entM, [0,0,len*0.52], [th*1.7, th*1.4, len*0.22], 0,0,0, null);
    gl.uniformMatrix4fv(SC.R.uni(p,'u_model'), false, R_MODEL_SCRATCH);
    gl.uniform1f(SC.R.uni(p,'u_tile'), TJ.layer['white']);
    const isDia = this.itemId.indexOf('diamond')>=0, isCop = this.itemId.indexOf('copper')>=0;
    gl.uniform4f(SC.R.uni(p,'u_color'), isDia?0.4:isCop?0.88:0.84, isDia?0.92:isCop?0.50:0.86, isDia?0.96:isCop?0.28:0.90, 1);
    gl.drawElements(gl.TRIANGLES, SC.R.cube.count, gl.UNSIGNED_SHORT, 0);
    gl.uniform4f(SC.R.uni(p,'u_color'), 1,1,1,1);
  }
  drawShadow(){}
}

/* Ignited Small Gunpowder Keg (SC2 Explosive) */
class PrimedKeg {
  constructor(x,y,z){
    this.x=x; this.y=y; this.z=z;
    this.vx=0; this.vy=2.0; this.vz=0;
    this.fuse=3.0;
    this.age=0;
    this.remove=false;
  }
  update(dt, g){
    const world=g.world;
    this.age+=dt; this.fuse-=dt;
    this.vy-=18*dt;
    const ny=this.y+this.vy*dt;
    if(!collides(world, this.x, ny, this.z, 0.72, 0.85, 0.72)) this.y=ny; else this.vy=0;
    if(Math.random()<0.65){
      g.particles.push({
        x:this.x+(Math.random()-0.5)*0.15, y:this.y+0.95, z:this.z+(Math.random()-0.5)*0.15,
        vx:(Math.random()-0.5)*1.4, vy:1.6+Math.random()*1.8, vz:(Math.random()-0.5)*1.4,
        life:0.35, max:0.35, size:0.06, tile:TJ.layer['ember'], stretch:1,
        cr:1, cg:0.75, cb:0.25, a:0.95, grav:4, rx:0
      });
    }
    if(this.fuse<=0){
      this.remove=true;
      if(g.explode) g.explode(this.x, this.y+0.4, this.z, 4.2);
    }
  }
  draw(p, g){
    const gl=SC.R.gl;
    const pulse = 0.74 + Math.sin(this.age*24)*0.05;
    const flash = ((this.age*10)|0)&1;
    M4.fromRotationTranslation(_entM, this.x-pulse*0.5, this.y, this.z-pulse*0.5, 0,0,0, pulse);
    SC.R.setPatches(p, FULL_RECT);
    gl.uniformMatrix4fv(SC.R.uni(p,'u_model'), false, _entM);
    gl.uniform1f(SC.R.uni(p,'u_tile'), TJ.layer['keg_side']);
    gl.uniform1f(SC.R.uni(p,'u_flags'), flash ? 1 : 0);
    gl.uniform4f(SC.R.uni(p,'u_color'), 1, flash?0.85:1, flash?0.85:1, 1);
    gl.drawElements(gl.TRIANGLES, SC.R.cube.count, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(SC.R.uni(p,'u_flags'), 0);
    gl.uniform4f(SC.R.uni(p,'u_color'), 1,1,1,1);
  }
  drawShadow(){}
}

class ItemEnt {
  constructor(id, count, x,y,z, vx,vy,vz){
    this.id=id; this.count=count;
    this.x=x; this.y=y; this.z=z;
    this.vx=vx||0; this.vy=vy===undefined?1.5:vy; this.vz=vz||0;
    this.age=0; this.pickDelay=0.45; this.remove=false;
    this.isBlock=B.placeOf(id)!==undefined;
  }
  update(dt, g){
    const world=g.world;
    if(!world.isGenerated(Math.floor(this.x/16), Math.floor(this.z/16))) return;
    this.age+=dt; this.pickDelay-=dt;
    this.vy-=18*dt;
    const w=0.25;
    let nx=this.x+this.vx*dt;
    if(!collides(world,nx,this.y,this.z,w,0.25,w)) this.x=nx; else this.vx*=-0.4;
    let nz=this.z+this.vz*dt;
    if(!collides(world,this.x,this.y,nz,w,0.25,w)) this.z=nz; else this.vz*=-0.4;
    let ny=this.y+this.vy*dt;
    if(!collides(world,this.x,ny,this.z,w,0.25,w)) this.y=ny;
    else { if(this.vy<0){ this.vx*=0.6; this.vz*=0.6; } this.vy=0; }
    const p=g.player;
    if(this.pickDelay<=0){
      const d=U.dist(this.x,this.y,this.z,p.x,p.y+0.9,p.z);
      if(d<1.9){
        if(this.dur){
          for(let i=0;i<40;i++) if(!p.inv[i]){ p.inv[i]={id:this.id,count:1,dur:this.dur}; this.remove=true; SC.AU.pickup(); break; }
        } else if(p.addItem(this.id,this.count)){
          this.remove=true; SC.AU.pickup();
        }
      }
    }
    if(this.age>240) this.remove=true;
  }
  draw(p, g, cam){
    const gl=SC.R.gl;
    const bob=Math.sin(this.age*2.2)*0.06;
    const yaw=this.age*1.1;
    const m=_entM;
    M4.fromRotationTranslation(m,this.x,this.y+0.18+bob,this.z,0,yaw,0,this.isBlock?0.28:0.34);
    SC.R.setPatches(p, FULL_RECT);
    const world=g.world;
    const sky=Math.max(world.getSky(Math.floor(this.x),Math.floor(this.y+0.5),Math.floor(this.z))/15, 0.08);
    gl.uniform1f(SC.R.uni(p,'u_light'), Math.max(sky, world.getBlk(Math.floor(this.x),Math.floor(this.y+0.5),Math.floor(this.z))/15));
    if(this.isBlock){
      const def=B.defs[B.placeOf(this.id)];
      for(let f=0;f<6;f++){
        gl.uniform1f(SC.R.uni(p,'u_tile'), B.faceTile(def,f));
        gl.uniformMatrix4fv(SC.R.uni(p,'u_model'),false,m);
        gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,f*12);
      }
    } else {
      const icon=B.items[this.id]?B.items[this.id].icon:this.id;
      gl.uniform1f(SC.R.uni(p,'u_tile'), SC.TJ.layer[icon]!==undefined?SC.TJ.layer[icon]:SC.TJ.layer['missing']);
      gl.uniformMatrix4fv(SC.R.uni(p,'u_model'),false,m);
      gl.drawElements(gl.TRIANGLES,6,gl.UNSIGNED_SHORT,48);
    }
  }
  drawShadow(){}
}

class Manager {
  constructor(){
    this.entities=[];
    this.spawnT=3;
    this.caps={passive:22, hostile:12};
  }
  spawnMob(type,x,y,z,g){
    const m=new Mob(type,x,y,z, (Math.random()*1e9)|0);
    this.entities.push(m);
    return m;
  }
  spawnItem(id,count,x,y,z,vx,vy,vz){
    if(!B.items[id]) return null;
    const e=new ItemEnt(id,count,x,y,z,
      vx!==undefined?vx:(Math.random()-0.5)*1.5,
      vy!==undefined?vy:1.2+Math.random(),
      vz!==undefined?vz:(Math.random()-0.5)*1.5);
    this.entities.push(e);
    return e;
  }
  spawnProjectile(kind,itemId,x,y,z,vx,vy,vz,dmg,dur){
    const pr=new Projectile(kind,itemId,x,y,z,vx,vy,vz,dmg,dur);
    this.entities.push(pr);
    return pr;
  }
  spawnKeg(x,y,z){
    const k=new PrimedKeg(x,y,z);
    this.entities.push(k);
    return k;
  }
  update(dt, g){
    this.spawnT-=dt;
    if(this.spawnT<=0){
      this.spawnT=2.2;
      this.trySpawn(g);
    }
    for(let i=0;i<this.entities.length;i++) this.entities[i].update(dt,g);
    for(let i=this.entities.length-1;i>=0;i--){
      const e=this.entities[i];
      if(e.remove){ this.entities.splice(i,1); continue; }
      if(e.ridden) continue;
      const d=U.dist(e.x,e.y,e.z,g.player.x,g.player.y,g.player.z);
      if(d>140){ this.entities.splice(i,1); continue; }
      if(e.def && !e.def.passive && !e.def.water && !e.dead){
        const t=Math.floor(e.y+1);
        const light=Math.max(g.world.getSky(Math.floor(e.x),t,Math.floor(e.z))/15*(g.day||0.5), g.world.getBlk(Math.floor(e.x),t,Math.floor(e.z))/15);
        if(light>0.55 && d>44) this.entities.splice(i,1);
      }
    }
  }
  trySpawn(g){
    const world=g.world, p=g.player;
    let passive=0, hostile=0;
    for(const e of this.entities){ if(!e.def) continue; if(e.def.passive) passive++; else hostile++; }
    for(let i=0;i<8;i++){
      const a=Math.random()*6.283, r=17+Math.random()*26;
      const x=Math.floor(p.x+Math.cos(a)*r), z=Math.floor(p.z+Math.sin(a)*r);
      if(!world.isGenerated(Math.floor(x/16),Math.floor(z/16))) continue;
      const biome0=world.biomeAt(x,z);
      if((biome0===0||biome0===1||biome0===8) && Math.random()<0.45){
        const wy=W.SEA-2;
        if(world.getBlock(x,wy,z)===B.byEn.water.id && world.getBlock(x,wy+1,z)===B.byEn.water.id){
          if(Math.random()<0.35 && hostile<this.caps.hostile && biome0!==8){
            this.spawnMob('shark', x+0.5, wy-0.4, z+0.5, g); return;
          } else if(passive<this.caps.passive){
            this.spawnMob('fish', x+0.5, wy, z+0.5, g); return;
          }
        }
      }
      const y=world.highestAt(x,z,true)+1;
      if(y<W.SEA+1) continue;
      const below=world.getBlock(x,y-1,z);
      if(below<=0 || !B.defs[below].solid) continue;
      if(world.getBlock(x,y,z)!==0 || world.getBlock(x,y+1,z)!==0) continue;
      const biome=world.biomeAt(x,z);
      const sky=(world.getSky(x,y+1,z)/15)*g.day;
      const blk=world.getBlk(x,y+1,z)/15;
      const light=Math.max(sky,blk);
      const night=light<0.42;
      const candidates=[];
      if(night){
        for(const k in MOB_TYPES){
          const d=MOB_TYPES[k];
          if(d.hostile || (d.neutral&&Math.random()<0.4)){
            if(d.fullMoon && !g.fullMoon) continue;
            if(d.water) continue;
            if(d.biomes.indexOf(biome)>=0) candidates.push(k);
          }
        }
      }
      if(candidates.length && hostile<this.caps.hostile){
        this.spawnMob(candidates[(Math.random()*candidates.length)|0], x+0.5, y, z+0.5, g);
        return;
      }
      if(!night && passive<this.caps.passive){
        const pc=[];
        for(const k in MOB_TYPES){ const d=MOB_TYPES[k]; if(d.passive && !d.water && d.biomes.indexOf(biome)>=0) pc.push(k); }
        if(pc.length){ this.spawnMob(pc[(Math.random()*pc.length)|0], x+0.5, y, z+0.5, g); return; }
      }
    }
  }
  initialSpawn(g){
    for(let i=0;i<24;i++){
      const a=Math.random()*6.283, r=8+Math.random()*22;
      const x=Math.floor(g.player.x+Math.cos(a)*r), z=Math.floor(g.player.z+Math.sin(a)*r);
      if(!g.world.isGenerated(Math.floor(x/16),Math.floor(z/16))) continue;
      const y=g.world.highestAt(x,z,true)+1;
      if(y<W.SEA+1) continue;
      const biome=g.world.biomeAt(x,z);
      const pc=[];
      for(const k in MOB_TYPES){ const d=MOB_TYPES[k]; if(d.passive && !d.water && d.biomes.indexOf(biome)>=0) pc.push(k); }
      if(pc.length) this.spawnMob(pc[(Math.random()*pc.length)|0], x+0.5, y, z+0.5, g);
    }
  }
}

SC.ENT = {Mob, ItemEnt, Projectile, PrimedKeg, Manager, MOB_TYPES, patchRect, rects, collides};

/* Cast real mob shadows into shadow cascade 0 */
SC.R.drawEntityShadows = function(g, shadowVP){
  const gl=SC.R.gl, prog=SC.R.prog.entityShadow;
  if(!prog) return;
  gl.useProgram(prog.p);
  gl.uniformMatrix4fv(SC.R.uni(prog,'u_vp'), false, shadowVP);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, SC.R.texAtlas);
  gl.uniform1i(SC.R.uni(prog,'u_atlas'), 0);
  gl.bindVertexArray(SC.R.cube.vao);
  const p=g.player;
  for(const e of g.entities){
    if(e.remove || !e.def || e.def.water) continue;
    if(U.dist(e.x,e.y,e.z,p.x,p.y,p.z) > 40) continue;
    e.draw(prog, g, null, true);
  }
};

/* ==================================================================
   Player character model (SC2 layered clothing + metallic armor +
   third-person held item + seated riding posture)
   ================================================================== */
const PLAYER_PART_TILE={head:'pl_head', skin:'pl_skin', cloth:'pl_cloth', leather:'pl_leather', fur:'pl_fur', armor:'pl_armor'};
const SKINT=[1.0,0.88,0.76];
const SHIRT=[0.46,0.54,0.78];
const PANTS=[0.42,0.36,0.34];
const SHOE=[0.24,0.20,0.18];

function clothTint(id, fallback){
  if(!id) return fallback||[1,1,1];
  if(id.indexOf('fur')>=0) return [0.58,0.45,0.30];
  if(id.indexOf('leather')>=0) return [0.70,0.50,0.32];
  if(id.indexOf('socks')>=0) return [0.92,0.90,0.84];
  if(id.indexOf('old_shirt')>=0) return [0.64,0.70,0.80];
  if(id.indexOf('old_hat')>=0) return [0.62,0.56,0.46];
  if(id.indexOf('old')>=0) return [0.78,0.76,0.70];
  if(id.indexOf('diamond')>=0) return [0.46,0.88,0.92];
  if(id.indexOf('iron')>=0) return [0.82,0.85,0.90];
  if(id.indexOf('copper')>=0) return [0.86,0.54,0.32];
  return [0.88,0.88,0.90];
}
function tileForArmor(id, defTile){
  if(!id) return defTile;
  if(id.indexOf('iron')>=0||id.indexOf('copper')>=0||id.indexOf('diamond')>=0) return PLAYER_PART_TILE.armor;
  if(id.indexOf('fur')>=0) return PLAYER_PART_TILE.fur;
  if(id.indexOf('leather')>=0) return PLAYER_PART_TILE.leather;
  return defTile;
}

function buildPlayerParts(p){
  const armor=(p&&p.armor)||[];
  const eq=i=>(armor[i]&&armor[i].id)||null;
  const T=PLAYER_PART_TILE;
  const all0=[0,0,0,0,0,0];
  const headMap=[4,4,0,2,5,4];
  const parts=[];
  for(const sx of [-1,1]){
    parts.push({kind:'pleg', seg:'upper', c:[sx*0.12, 0.63, 0], s:[0.22,0.38,0.22], tile:T.cloth, map:all0,
      color:PANTS, lp:[0.5,1,0.5], leg:[sx,0], anim:'pleg'});
    parts.push({kind:'pleg', seg:'lower', c:[sx*0.12, 0.27, 0], s:[0.21,0.35,0.21], tile:T.cloth, map:all0,
      color:PANTS, lp:[0.5,1,0.5], leg:[sx,0], anim:'pleg'});
    parts.push({kind:'pfoot', c:[sx*0.12, 0.05, 0.03], s:[0.23,0.10,0.29], tile:T.leather, map:all0,
      color:SHOE, leg:[sx,0], anim:'pleg'});
  }
  parts.push({kind:'ptorso', c:[0,1.06,0], s:[0.50,0.62,0.26], tile:T.cloth, map:[0,0,0,0,2,0],
    color:SHIRT, anim:'body'});
  for(const sx of [-1,1]){
    parts.push({kind:'parm', seg:'upper', c:[sx*0.375,1.25,0], s:[0.17,0.30,0.19], tile:T.cloth, map:all0,
      color:SHIRT, lp:[0.5,1,0.5], arm:[sx], anim:'parm'});
    parts.push({kind:'parm', seg:'lower', c:[sx*0.375,0.98,0], s:[0.155,0.26,0.18], tile:T.skin, map:all0,
      color:SKINT, lp:[0.5,1,0.5], arm:[sx], anim:'parm'});
    parts.push({kind:'phand', c:[sx*0.375,0.82,0], s:[0.16,0.10,0.19], tile:T.skin, map:[1,1,1,1,1,1],
      color:SKINT, arm:[sx], anim:'parm'});
  }
  parts.push({kind:'pneck', c:[0,1.42,0], s:[0.17,0.09,0.17], tile:T.skin, map:all0, color:SKINT, anim:'head'});
  parts.push({kind:'phead', c:[0,1.62,0], s:[0.36,0.36,0.36], tile:T.head, map:headMap, color:[1,1,1], anim:'head'});
  const hat=eq(0), chest=eq(1), coat=eq(2), legs=eq(3), socks=eq(4), feet=eq(5);
  if(chest) parts.push({kind:'pchest', c:[0,1.06,0], s:[0.53,0.64,0.29], tile:tileForArmor(chest,T.cloth), map:[0,0,0,0,2,0],
    color:clothTint(chest,SHIRT), anim:'body'});
  if(coat) parts.push({kind:'pcoat', c:[0,1.06,0], s:[0.56,0.68,0.32], tile:tileForArmor(coat,T.cloth), map:all0,
    color:clothTint(coat,[0.58,0.48,0.36]), anim:'body'});
  if(coat) for(const sx of [-1,1])
    parts.push({kind:'psleeve', seg:'upper', c:[sx*0.38,1.25,0], s:[0.20,0.33,0.22], tile:tileForArmor(coat,T.cloth), map:all0,
      color:clothTint(coat,[0.58,0.48,0.36]), lp:[0.5,1,0.5], arm:[sx], anim:'parm'});
  if(legs) for(const sx of [-1,1]){
    parts.push({kind:'plegwear', seg:'upper', c:[sx*0.12,0.63,0], s:[0.245,0.40,0.245], tile:tileForArmor(legs,T.cloth), map:all0,
      color:clothTint(legs,PANTS), lp:[0.5,1,0.5], leg:[sx,0], anim:'pleg'});
    parts.push({kind:'plegwear', seg:'lower', c:[sx*0.12,0.27,0], s:[0.235,0.37,0.235], tile:tileForArmor(legs,T.cloth), map:all0,
      color:clothTint(legs,PANTS), lp:[0.5,1,0.5], leg:[sx,0], anim:'pleg'});
  }
  if(socks) for(const sx of [-1,1])
    parts.push({kind:'psock', c:[sx*0.12,0.17,0], s:[0.215,0.20,0.215], tile:T.cloth, map:all0,
      color:clothTint(socks,[0.9,0.88,0.84]), leg:[sx,0], anim:'pleg'});
  if(feet) for(const sx of [-1,1])
    parts.push({kind:'pboot', c:[sx*0.12,0.06,0.03], s:[0.245,0.14,0.31], tile:tileForArmor(feet,T.leather), map:all0,
      color:clothTint(feet,SHOE), leg:[sx,0], anim:'pleg'});
  if(hat){
    const isHelm = hat.indexOf('helmet')>=0;
    parts.push({kind:'phat', c:[0, isHelm?1.76:1.80, 0], s:[0.41, isHelm?0.19:0.12, 0.41], tile:tileForArmor(hat,T.leather), map:all0,
      color:clothTint(hat,[0.62,0.52,0.40]), anim:'head'});
  }
  return parts;
}

SC.R.drawPlayerModel=function(p, model, player, light, vp, g){
  const gl=SC.R.gl;
  const parts=(SC.R._playerParts && SC.R._playerPartsKey===partKey(player))
    ? SC.R._playerParts : (SC.R._playerPartsKey=partKey(player), SC.R._playerParts=buildPlayerParts(player));
  const arm=player||{};
  const swing=arm.swing||0, walk=arm.walkPhase||arm.bob||0;
  const amp=arm.moveAmp!==undefined?arm.moveAmp:0;
  const riding=!!arm.riding;
  const scratch=R_MODEL_SCRATCH;
  const tile=(name)=>TJ.layer[name]!==undefined?TJ.layer[name]:TJ.layer['missing'];
  for(let i=0;i<parts.length;i++){
    const pt=parts[i];
    let rx=0, ry=0, rz=0;
    const ph=walk + (pt.leg?((pt.leg[0]>0?Math.PI:0)):0);
    const aph=walk + (pt.arm&&pt.arm[0]>0?Math.PI:0);
    if(pt.anim==='pleg'){
      if(riding){
        if(pt.seg==='upper') { rx = -1.15; rz = pt.leg[0]*0.32; }
        else rx = -0.35;
      } else {
        if(pt.seg==='upper') rx+=Math.sin(ph)*0.62*amp;
        else if(pt.seg==='lower') rx+=-Math.max(0,Math.sin(ph+0.9))*0.5*amp;
      }
    } else if(pt.anim==='parm'){
      const sw = pt.arm && pt.arm[0]<0 ? swing : 0; /* right hand in local +Z facing is -X */
      if(pt.seg==='upper') rx+=-Math.sin(aph)*0.5*amp - sw*1.5;
      else if(pt.seg==='lower') rx+=-Math.max(0,Math.sin(aph+1.0))*0.35*amp - sw*0.5;
      else rx+=-sw*0.4;
    } else if(pt.anim==='head'){
      ry+=Math.sin(arm.age*0.4||0)*0.03;
    }
    partMatrixPivot(scratch, model, [pt.c[0], pt.c[1], pt.c[2]], pt.s, rx, ry, rz, pt.lp);
    gl.uniformMatrix4fv(SC.R.uni(p,'u_model'), false, scratch);
    gl.uniform1f(SC.R.uni(p,'u_tile'), tile(pt.tile));
    gl.uniform4f(SC.R.uni(p,'u_color'), pt.color[0], pt.color[1], pt.color[2], 1);
    SC.R.setPatches(p, rects(pt.map));
    gl.drawElements(gl.TRIANGLES, SC.R.cube.count, gl.UNSIGNED_SHORT, 0);
  }
  /* Render held item/tool in player's right hand in third-person view */
  if(arm.heldId && SC.R.drawHeldItem3D){
    M4.fromRotationTranslation(_rotTmp, -0.38, 0.84, 0.14, 1.15 - swing*1.4, 0, 0, 1.15);
    M4.mul(_handM, model, _rotTmp);
    SC.R.drawHeldItem3D(p, _handM, arm.heldId, g);
  }
  gl.uniform4f(SC.R.uni(p,'u_color'), 1,1,1,1);
};
function partKey(p){
  if(!p||!p.armor) return 'default';
  return p.armor.map(s=>s?s.id:'-').join(',');
}

SC.R.drawPlayer=function(g, cam){
  const game=SC.G;
  if(!game || !game.camMode) return;
  const p=g.player;
  if(!p || p.dead) return;
  const gl=SC.R.gl, prog=SC.R.prog.entity;
  gl.useProgram(prog.p);
  gl.uniformMatrix4fv(SC.R.uni(prog,'u_vp'), false, cam.vp);
  const world=g.world;
  const sky=Math.max(world.getSky(Math.floor(p.x),Math.floor(p.y+1),Math.floor(p.z))/15, 0.06);
  const light=Math.max(sky, world.getBlk(Math.floor(p.x),Math.floor(p.y+1),Math.floor(p.z))/15);
  SC.R.setEntitySkin(prog, 'pl_cloth', light);
  gl.uniform3f(SC.R.uni(prog,'u_camPos'),cam.pos[0],cam.pos[1],cam.pos[2]);
  gl.uniform3f(SC.R.uni(prog,'u_sunDir'),g.sunDir[0],g.sunDir[1],g.sunDir[2]);
  gl.uniform3f(SC.R.uni(prog,'u_sunColor'),g.sunColor[0],g.sunColor[1],g.sunColor[2]);
  gl.uniform3f(SC.R.uni(prog,'u_skyAmbient'),g.skyAmbient[0],g.skyAmbient[1],g.skyAmbient[2]);
  gl.uniform3f(SC.R.uni(prog,'u_blockColor'),0.95,0.58,0.28);
  gl.uniform3f(SC.R.uni(prog,'u_fogColor'),g.fogColor[0],g.fogColor[1],g.fogColor[2]);
  gl.uniform1f(SC.R.uni(prog,'u_fogRange'),g.fogRange||64);
  gl.uniform1f(SC.R.uni(prog,'u_fogStart'),g.fogStart||0);
  gl.uniform1f(SC.R.uni(prog,'u_shadowEnable'),SC.R.shadowOn?1:0);
  gl.uniform1f(SC.R.uni(prog,'u_flags'),0);
  if(SC.R.bindHandLight) SC.R.bindHandLight(prog);
  bindShadow(prog);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,SC.R.texAtlas);
  gl.uniform1i(SC.R.uni(prog,'u_atlas'),0);
  gl.bindVertexArray(SC.R.cube.vao);
  const model=_playerM;
  const py = p.riding ? p.y - 0.18 : p.y;
  M4.fromRotationTranslation(model, p.x, py, p.z, 0, p.yaw+Math.PI, 0, 1);
  const held=p.selected();
  const pose={armor:p.armor, swing:p.swing, bob:p.bob, walkPhase:p.bob, riding:!!p.riding,
    heldId:held?held.id:null, moveAmp:Math.min(1,Math.hypot(p.vx,p.vz)/4)};
  SC.R.drawPlayerModel(prog, model, pose, light, cam.vp, g);
};
function bindShadow(prog){
  const s0=(SC.R.shadowFBO&&SC.R.shadowFBO[0])?SC.R.shadowFBO[0].depth:SC.R.dummyDepth;
  const s1=(SC.R.shadowFBO&&SC.R.shadowFBO[1])?SC.R.shadowFBO[1].depth:s0;
  const gl=SC.R.gl;
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,s0);
  gl.uniform1i(SC.R.uni(prog,'u_shadow0'),4);
  gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D,s1);
  gl.uniform1i(SC.R.uni(prog,'u_shadow1'),5);
  if(SC.R.shadowVP){
    gl.uniformMatrix4fv(SC.R.uni(prog,'u_shadowVP0'),false,SC.R.shadowVP[0]);
    gl.uniformMatrix4fv(SC.R.uni(prog,'u_shadowVP1'),false,SC.R.shadowVP[1]||SC.R.shadowVP[0]);
  }
  gl.uniform1f(SC.R.uni(prog,'u_shadowSplit'),SC.R.split0||46);
  gl.uniform1f(SC.R.uni(prog,'u_shadowRange'),SC.R.shadowRange||170);
  const biasLoc=SC.R.uni(prog,'u_shadowBias');
  if(biasLoc) gl.uniform1f(biasLoc, 0.75/Math.max(256, SC.R.shadowSize||1024));
}
})();

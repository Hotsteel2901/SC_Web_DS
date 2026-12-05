(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B;

const W = SC.WORLD = SC.WORLD || {};
W.CHUNK = 16;
W.HEIGHT = 128;
W.SEA = 46;
W.SECT = 32;
W.SECTIONS = W.HEIGHT / W.SECT;

const ID = {};
for(const d of B.defs) ID[d.en] = d.id;

const BIOME = {
  OCEAN:0, BEACH:1, PLAINS:2, FOREST:3, DESERT:4, SNOW:5, TAIGA:6, MOUNTAIN:7, SWAMP:8
};
W.BIOME = BIOME;

function smoothstep(a,b,x){ const t=U.clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); }

class WorldGen {
  constructor(seed, type){
    this.seed = seed>>>0;
    this.type = type||0;
    const s = this.seed;
    this.nCont = new SC.Simplex(s+1);
    this.nHill = new SC.Simplex(s+2);
    this.nTemp = new SC.Simplex(s+3);
    this.nHumid = new SC.Simplex(s+4);
    this.nCave = new SC.Simplex(s+5);
    this.nCave2 = new SC.Simplex(s+6);
    this.nRock = new SC.Simplex(s+7);
    this.nDetail = new SC.Simplex(s+8);
    this.nMount = new SC.Simplex(s+9);
    this.genCache = new Map();
  }

  column(x,z){
    const ck = x*8388608 + z;
    const hit = this.genCache.get(ck);
    if(hit) return hit;
    let temp = this.nTemp.fbm2(x*0.0012, z*0.0012, 2);
    let humid = this.nHumid.fbm2(x*0.0015, z*0.0015, 2);
    const cont = this.nCont.fbm2(x*0.0009, z*0.0009, 3);
    const hills = this.nHill.fbm2(x*0.0075, z*0.0075, 3);
    const detail = this.nDetail.fbm2(x*0.03, z*0.03, 2);
    const mountN = this.nMount.fbm2(x*0.0022, z*0.0022, 3);
    let mount = smoothstep(0.22, 0.72, mountN);
    let base, hillAmp = 11, sea = W.SEA;
    if(this.type===1){ base = sea + 3 + cont*34; hillAmp = 8; }
    else if(this.type===2){ base = sea + 8 + cont*18; hillAmp = 16; mount = Math.max(mount, 0.4); }
    else if(this.type===3){ base = sea + 7 + cont*10; hillAmp = 7; temp += 0.45; humid -= 0.35; }
    else { base = sea + 5 + cont*26; hillAmp = 12; }
    let h = base + hills*hillAmp*(1+mount*1.6) + detail*2.2 + mount*mount*42;
    if(h < 3) h = 3;
    if(h > W.HEIGHT-10) h = W.HEIGHT-10;
    h = Math.round(h);
    let ice = false, biome;
    if(h <= sea-2) biome = BIOME.OCEAN;
    else if(h <= sea+1) biome = BIOME.BEACH;
    else if(h > sea+34 && h > 80) biome = BIOME.MOUNTAIN;
    else if(temp > 0.30 && humid < 0.18) biome = BIOME.DESERT;
    else if(temp < -0.26) biome = BIOME.SNOW;
    else if(temp < -0.08 && humid > -0.05) biome = BIOME.TAIGA;
    else if(humid > 0.16 && h < sea+16) biome = BIOME.SWAMP;
    else if(humid > 0.10) biome = BIOME.FOREST;
    else biome = BIOME.PLAINS;
    if(biome === BIOME.SNOW || (biome === BIOME.TAIGA && temp < -0.2)) ice = true;
    const res = {h, biome, temp, humid, ice, mount};
    if(this.genCache.size > 50000) this.genCache.clear();
    this.genCache.set(ck, res);
    return res;
  }

  _grids(x0, z0){
    const CG=5, CY=33, s=0.055;
    const n1=new Float32Array(CG*CY*CG), n2=new Float32Array(CG*CY*CG),
          big=new Float32Array(CG*CY*CG), rk=new Float32Array(CG*CY*CG), rk2=new Float32Array(CG*CY*CG);
    for(let gz=0; gz<CG; gz++) for(let gx=0; gx<CG; gx++){
      const wx=x0+gx*4, wz=z0+gz*4;
      for(let gy=0; gy<CY; gy++){
        const wy=gy*4;
        const idx=((gz*CG+gx)*CY)+gy;
        n1[idx]=this.nCave.noise3(wx*s, wy*s*1.7, wz*s);
        n2[idx]=this.nCave2.noise3(wx*s+50, wy*s*1.7, wz*s+50);
        big[idx]=this.nCave2.fbm3(wx*0.018, wy*0.03, wz*0.018, 2);
        rk[idx]=this.nRock.noise3(wx*0.045, wy*0.09, wz*0.045);
        rk2[idx]=this.nRock.noise3(wx*0.02+100, wy*0.04, wz*0.02);
      }
    }
    return {n1,n2,big,rk,rk2};
  }
  tri(grid, lx, ly, lz){
    let ix=lx|0, iy=ly|0, iz=lz|0;
    if(ix>3) ix=3; if(iy>31) iy=31; if(iz>3) iz=3;
    const tx=lx-ix, ty=ly-iy, tz=lz-iz;
    const i=(a,b,c)=>((c*5+a)*33+b);
    const c000=grid[i(ix,iy,iz)], c100=grid[i(ix+1,iy,iz)], c010=grid[i(ix,iy+1,iz)], c110=grid[i(ix+1,iy+1,iz)];
    const c001=grid[i(ix,iy,iz+1)], c101=grid[i(ix+1,iy,iz+1)], c011=grid[i(ix,iy+1,iz+1)], c111=grid[i(ix+1,iy+1,iz+1)];
    const x00=U.lerp(c000,c100,tx), x10=U.lerp(c010,c110,tx);
    const x01=U.lerp(c001,c101,tx), x11=U.lerp(c011,c111,tx);
    return U.lerp(U.lerp(x00,x10,ty), U.lerp(x01,x11,ty), tz);
  }

  biomeTop(biome, h, y, x, z){
    if(biome === BIOME.DESERT) return 'sand';
    if(biome === BIOME.BEACH){
      /* Clay pockets along wet beaches & shorelines */
      return (h <= W.SEA && U.hash2(x>>2, z>>2, this.seed+91) < 0.22) ? 'clay' : 'sand';
    }
    if(biome === BIOME.SNOW && h > W.SEA+2) return 'snow_block';
    if(biome === BIOME.MOUNTAIN && h > 92) return 'snow_block';
    if(biome === BIOME.MOUNTAIN && h > 80) return 'granite';
    if(biome === BIOME.OCEAN){
      return (h >= W.SEA-5 && U.hash2(x>>2, z>>2, this.seed+93) < 0.24) ? 'clay' : 'gravel';
    }
    if(biome === BIOME.SWAMP) return 'grass';
    return 'grass';
  }

  generate(cx, cz, blocks, meta, world){
    const CH = W.CHUNK;
    const x0 = cx*CH, z0 = cz*CH;
    const heights = new Uint8Array(256);
    const biomes = new Uint8Array(256);
    const G_=this._grids(x0,z0);
    for(let lz=0; lz<CH; lz++){
      for(let lx=0; lx<CH; lx++){
        const x=x0+lx, z=z0+lz;
        const gx=lx*0.25, gz=lz*0.25;
        const c = this.column(x,z);
        let h = c.h;
        const biome = c.biome;
        heights[lz*CH+lx] = h;
        biomes[lz*CH+lx] = biome;
        const top = this.biomeTop(biome, h, 0, x, z);
        const soilBlock = (biome===BIOME.DESERT||biome===BIOME.BEACH) ? ID.sand
                        : (biome===BIOME.MOUNTAIN && h>80 ? ID.gravel : ID.dirt);
        for(let y=0; y<=h; y++){
          let id;
          if(y <= 2) id = (y===2 && U.hash3(x,y,z,this.seed) < 0.45) ? ID.granite : ID.bedrock;
          else if(y < h-4){
            id = ID.granite;
            const gy=y*0.25;
            const r = this.tri(G_.rk, gx, gy, gz);
            const r2 = this.tri(G_.rk2, gx, gy, gz);
            if(biome===BIOME.DESERT && y > h-12) id = ID.sandstone;
            else if(y < 18 && r > 0.40) id = ID.basalt;
            else if(r2 > 0.50) id = ID.limestone;
            else if(r2 < -0.54) id = ID.marble;
            else if(r > 0.56 && y > 8) id = ID.gravel;
          }
          else if(y < h){
            id = (biome===BIOME.DESERT && y <= h-3) ? ID.sandstone : soilBlock;
          }
          else id = ID[top];
          blocks[(y<<8)|(lz<<4)|lx] = id;
        }
        for(let y=3; y<=h; y++){
          if(y>110) break;
          const gy=y*0.25;
          const v1=this.tri(G_.n1, gx, gy, gz);
          if(v1 > -0.075 && v1 < 0.075){
            const v2=this.tri(G_.n2, gx, gy, gz);
            if(v2 > -0.16 && v2 < 0.16){
              let id = blocks[(y<<8)|(lz<<4)|lx];
              if(id===ID.bedrock) continue;
              blocks[(y<<8)|(lz<<4)|lx] = y<9 ? ID.magma : 0;
              continue;
            }
          }
          if(y<60){
            const big=this.tri(G_.big, gx, gy, gz);
            if(big > 0.52){
              let id = blocks[(y<<8)|(lz<<4)|lx];
              if(id===ID.bedrock) continue;
              blocks[(y<<8)|(lz<<4)|lx] = y<9 ? ID.magma : 0;
            }
          }
        }
        if(h < W.SEA){
          for(let y=h+1; y<=W.SEA; y++) if(!blocks[(y<<8)|(lz<<4)|lx]) blocks[(y<<8)|(lz<<4)|lx] = ID.water;
          if(c.ice) blocks[(W.SEA<<8)|(lz<<4)|lx] = ID.ice;
          if(blocks[(h<<8)|(lz<<4)|lx] === 0) blocks[(h<<8)|(lz<<4)|lx] = ID.gravel;
        }
        if(c.biome === BIOME.SNOW && h > W.SEA && !blocks[((h+1)<<8)|(lz<<4)|lx]) blocks[((h+1)<<8)|(lz<<4)|lx] = ID.snow;
      }
    }
    this.ores(cx, cz, blocks);
    this.structures(cx, cz, blocks, heights, biomes, meta, world);
    return {heights, biomes};
  }

  caveAt(x,y,z){
    if(y < 3 || y > 110) return false;
    const s = 0.055;
    const n1 = this.nCave.noise3(x*s, y*s*1.7, z*s);
    const n2 = this.nCave2.noise3(x*s+50, y*s*1.7, z*s+50);
    if(Math.abs(n1) < 0.075 && Math.abs(n2) < 0.16) return true;
    const big = this.nCave2.fbm3(x*0.018, y*0.03, z*0.018, 2);
    if(big > 0.52 && y < 60) return true;
    return false;
  }

  ores(cx, cz, blocks){
    const CH=W.CHUNK;
    const rng = U.mulberry32((cx*73856093 ^ cz*19349663 ^ this.seed)>>>0);
    const veins = [
      {id:ID.coal_ore, count:9, min:6, max:98, size:8},
      {id:ID.copper_ore, count:7, min:5, max:74, size:6},
      {id:ID.iron_ore, count:6, min:4, max:60, size:5},
      {id:ID.sulfur_ore, count:3, min:4, max:46, size:4},
      {id:ID.saltpeter_ore, count:3, min:4, max:44, size:4},
      {id:ID.germanium_ore, count:2, min:4, max:30, size:4},
      {id:ID.diamond_ore, count:2, min:3, max:18, size:3}
    ];
    for(const v of veins){
      const n = (rng()*v.count)|0;
      for(let i=0;i<n;i++){
        let x=(rng()*CH)|0, y=v.min+(rng()*(v.max-v.min))|0, z=(rng()*CH)|0;
        const len = 2 + (rng()*v.size)|0;
        for(let k=0;k<len;k++){
          if(x>=0&&x<CH&&z>=0&&z<CH&&y>2&&y<v.max+8){
            const idx=(y<<8)|(z<<4)|x;
            if(blocks[idx]===ID.granite||blocks[idx]===ID.limestone||blocks[idx]===ID.marble||blocks[idx]===ID.basalt) blocks[idx]=v.id;
          }
          x += ((rng()*3)|0)-1; y += ((rng()*3)|0)-1; z += ((rng()*3)|0)-1;
        }
      }
    }
  }

  treeAt(x,z,biome,h){
    if(h <= W.SEA+1) return null;
    if(biome===BIOME.DESERT){
      if((((x%4)+4)%4)!==0||(((z%4)+4)%4)!==0) return null;
      return U.hash2(x,z,this.seed+77) < 0.10 ? {type:'cactus', h:2+((U.hash2(x,z,this.seed+78)*3)|0)} : null;
    }
    if(biome===BIOME.OCEAN||biome===BIOME.BEACH||(biome===BIOME.MOUNTAIN&&h>88)) return null;
    let dens = 0;
    if(biome===BIOME.FOREST) dens = 0.42;
    else if(biome===BIOME.PLAINS) dens = 0.09;
    else if(biome===BIOME.TAIGA) dens = 0.40;
    else if(biome===BIOME.SNOW) dens = 0.18;
    else if(biome===BIOME.SWAMP) dens = 0.26;
    else dens = 0.08;
    if((((x%5)+5)%5)!==0 || (((z%5)+5)%5)!==0) return null;
    const r = U.hash2(x,z,this.seed+31);
    if(r >= dens) return null;
    let type;
    if(biome===BIOME.TAIGA || biome===BIOME.SNOW) type='spruce';
    else {
      const r2 = U.hash2(x,z,this.seed+32);
      type = r2<0.52?'oak': r2<0.78?'birch':'poplar';
    }
    const th = type==='birch'?5+((U.hash2(x,z,this.seed+33)*3)|0)
             : type==='spruce'?6+((U.hash2(x,z,this.seed+34)*6)|0)
             : 4+((U.hash2(x,z,this.seed+35)*3)|0);
    return {type, h:th};
  }

  structures(cx, cz, blocks, heights, biomes, meta, world){
    const CH=W.CHUNK, x0=cx*CH, z0=cz*CH;
    const set=(x,y,z,id,onlyAir,m)=>{
      if(x<x0||x>=x0+CH||z<z0||z>=z0+CH) return;
      if(y<0||y>=W.HEIGHT) return;
      const idx=(y<<8)|((z-z0)<<4)|(x-x0);
      if(onlyAir && blocks[idx]!==0) return;
      blocks[idx]=id;
      if(meta && m!==undefined) meta[idx]=m;
    };
    const M = 4;
    for(let bz=z0-M; bz<z0+CH+M; bz++){
      for(let bx=x0-M; bx<x0+CH+M; bx++){
        const c = this.column(bx,bz);
        const tree = this.treeAt(bx,bz,c.biome,c.h);
        if(!tree) continue;
        const baseY = c.h+1;
        if(tree.type==='cactus'){
          for(let k=0;k<tree.h;k++) set(bx,baseY+k,bz,ID.cactus,true);
          continue;
        }
        const th = tree.h;
        if(tree.type==='spruce'){
          for(let k=0;k<th;k++) set(bx,baseY+k,bz,ID.spruce_log);
          const topS = baseY+th;
          for(let ly=baseY+2; ly<=topS; ly++){
            const t=(ly-baseY)/th;
            let r;
            if(ly<=baseY+2) r = 1;
            else if(t<0.42) r = 2;
            else if(t<0.78) r = 1;
            else r = 0;
            for(let dz=-r; dz<=r; dz++) for(let dx=-r; dx<=r; dx++){
              if(r>1 && Math.abs(dx)+Math.abs(dz) > 3) continue;
              if(dx===0&&dz===0&&ly<=topS-1) continue;
              set(bx+dx,ly,bz+dz,ID.spruce_leaves,true);
            }
          }
          set(bx,topS+1,bz,ID.spruce_leaves,true);
        } else {
          const leafId = tree.type==='birch'?ID.birch_leaves: tree.type==='poplar'?ID.poplar_leaves: ID.oak_leaves;
          const logId = tree.type==='birch'?ID.birch_log: tree.type==='poplar'?ID.poplar_log: ID.oak_log;
          const narrow = tree.type==='poplar';
          for(let k=0;k<th;k++) set(bx,baseY+k,bz,logId);
          const topY = baseY+th;
          for(let dy=-2; dy<=1; dy++){
            const ly = topY+dy;
            let rr;
            if(dy===-1 || dy===0) rr = narrow?1:2;
            else if(dy===1) rr = 1;
            else rr = narrow?0:1;
            for(let dz=-rr; dz<=rr; dz++) for(let dx=-rr; dx<=rr; dx++){
              if(dx===0&&dz===0&&ly<topY) continue;
              if(rr>1 && Math.abs(dx)===rr && Math.abs(dz)===rr && U.hash3(bx+dx,ly,bz+dz,this.seed)<0.68) continue;
              set(bx+dx,ly,bz+dz,leafId,true);
            }
          }
        }
      }
    }

    /* Ground flora: tall grass, wildflowers, pumpkins, wild rye & wild cotton */
    for(let lz=0; lz<CH; lz++) for(let lx=0; lx<CH; lx++){
      const x=x0+lx, z=z0+lz;
      const h = heights[lz*CH+lx], biome = biomes[lz*CH+lx];
      const topIdx = ((h+1)<<8)|(lz<<4)|lx;
      if(blocks[topIdx] !== 0) continue;
      const below = blocks[(h<<8)|(lz<<4)|lx];
      if(below === ID.grass){
        const r = U.hash2(x,z,this.seed+55);
        if(biome===BIOME.FOREST || biome===BIOME.PLAINS || biome===BIOME.SWAMP){
          if(r < 0.155) blocks[topIdx] = ID.tall_grass;
          else if(r < 0.174) blocks[topIdx] = ID.flower_white;
          else if(r < 0.188) blocks[topIdx] = ID.flower_red;
          else if(r < 0.204) blocks[topIdx] = ID.flower_yellow;
          else if(r < 0.214 && ID.cotton_plant) blocks[topIdx] = ID.cotton_plant;
          else if(r < 0.222) blocks[topIdx] = ID.rye;
          else if(r < 0.227) blocks[topIdx] = ID.pumpkin;
        } else if(biome===BIOME.TAIGA || biome===BIOME.SNOW){
          if(r < 0.068) blocks[topIdx] = ID.tall_grass;
        }
      } else if(below === ID.sand && biome===BIOME.DESERT){
        const r = U.hash2(x,z,this.seed+56);
        if(r < 0.012) blocks[topIdx] = ID.cactus;
        else if(r > 0.90 && r < 0.914) blocks[topIdx] = ID.flower_yellow;
      }
    }

    /* Scattered SC2-style surface features per chunk: fallen logs, boulders & rare tombstones */
    const crng = U.mulberry32((cx*92837111 ^ cz*689287499 ^ (this.seed+409))>>>0);
    const fx = 3 + ((crng()*10)|0), fz = 3 + ((crng()*10)|0);
    const fh = heights[fz*CH+fx], fb = biomes[fz*CH+fx];
    if(fh > W.SEA+2 && fh < W.HEIGHT-12){
      const roll = crng();
      if(roll < 0.14 && (fb===BIOME.FOREST || fb===BIOME.TAIGA)){
        /* Fallen mossy log */
        const logId = fb===BIOME.TAIGA ? ID.spruce_log : ID.oak_log;
        const horiz = crng()<0.5;
        const len = 3 + ((crng()*3)|0);
        for(let k=0;k<len;k++){
          const lx = fx + (horiz?k:0), lz = fz + (horiz?0:k);
          if(lx>=CH || lz>=CH) break;
          const lh = heights[lz*CH+lx];
          if(Math.abs(lh-fh)<=1 && blocks[(lh<<8)|(lz<<4)|lx]===ID.grass){
            set(x0+lx, lh+1, z0+lz, logId, true);
          }
        }
      } else if(roll < 0.24 && (fb===BIOME.PLAINS || fb===BIOME.MOUNTAIN || fb===BIOME.TAIGA)){
        /* Surface granite boulder */
        const bId = crng()<0.5 ? ID.granite : ID.cobblestone;
        set(x0+fx, fh+1, z0+fz, bId, true);
        if(fx+1<CH && Math.abs(heights[fz*CH+fx+1]-fh)<=1) set(x0+fx+1, heights[fz*CH+fx+1]+1, z0+fz, bId, true);
        if(fz+1<CH && Math.abs(heights[(fz+1)*CH+fx]-fh)<=1) set(x0+fx, heights[(fz+1)*CH+fx]+1, z0+fz+1, bId, true);
      } else if(roll < 0.285 && ID.tombstone && (fb===BIOME.PLAINS || fb===BIOME.FOREST || fb===BIOME.DESERT || fb===BIOME.SNOW)){
        /* Iconic SC2 wilderness gravestone with a buried treasure chest 2 blocks beneath! */
        const wx=x0+fx, wz=z0+fz;
        if(blocks[((fh+1)<<8)|(fz<<4)|fx]===0 && fh>W.SEA+3){
          set(wx, fh+1, wz, ID.tombstone, false, (crng()*4)|0);
          set(wx, fh, wz, ID.cobblestone, false, 0);
          set(wx, fh-1, wz, ID.dirt, false, 0);
          set(wx, fh-2, wz, ID.chest, false, 0);
          if(world && world.getChest){
            const ch = world.getChest(wx, fh-2, wz);
            const lootPool = [
              ['coal', 4, 10], ['bread', 1, 3], ['arrow', 4, 12], ['torch', 3, 8],
              ['copper_ingot', 1, 3], ['iron_ingot', 1, 2], ['leather', 2, 5],
              ['compass', 1, 1], ['stone_spear', 1, 1], ['copper_pickaxe', 1, 1],
              ['string', 2, 4], ['gunpowder', 2, 5], ['pumpkin_soup', 1, 2]
            ];
            const picks = 3 + ((crng()*3)|0);
            for(let p=0;p<picks;p++){
              const lp = lootPool[(crng()*lootPool.length)|0];
              const cnt = lp[1] + ((crng()*(lp[2]-lp[1]+1))|0);
              const md = B.maxDur(lp[0]);
              ch.slots[p] = md ? {id:lp[0], count:1, dur:Math.ceil(md*(0.5+crng()*0.5))} : {id:lp[0], count:cnt};
            }
          }
        }
      }
    }
  }

  findSpawn(){
    let best=null, bestScore=-1e9;
    for(let r=6; r<160; r+=4){
      for(let a=0; a<10; a++){
        const x = Math.round(Math.cos(a/10*6.283)*r), z = Math.round(Math.sin(a/10*6.283)*r);
        const c = this.column(x,z);
        if(c.h <= W.SEA+1 || c.h > 68 || c.biome===BIOME.OCEAN || c.biome===BIOME.BEACH) continue;
        let flat=0, minH=999, maxH=-999;
        for(let dz=-2;dz<=2;dz++) for(let dx=-2;dx<=2;dx++){
          const cc=this.column(x+dx,z+dz);
          minH=Math.min(minH,cc.h); maxH=Math.max(maxH,cc.h);
          if(cc.h <= W.SEA) flat-=3;
        }
        const spread=maxH-minH;
        const score = -spread*3 - Math.abs(maxH-(W.SEA+9))*0.25 - r*0.02 + flat*0.2;
        if(score>bestScore){ bestScore=score; best={x:x+0.5, y:maxH+1, z:z+0.5}; }
      }
      if(best && r>28) break;
    }
    return best || {x:0.5, y:W.SEA+8, z:0.5};
  }
}
W.WorldGen = WorldGen;
})();

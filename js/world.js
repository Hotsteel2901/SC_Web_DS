(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B, W = SC.WORLD;

const CH = W.CHUNK, HH = W.HEIGHT, SEC = W.SECT, NSEC = W.SECTIONS;

const FACES = [
  {n:[1,0,0],  o:[1,0,0], u:[0,0,1],  v:[0,1,0]},
  {n:[-1,0,0], o:[0,0,1], u:[0,0,-1], v:[0,1,0]},
  {n:[0,1,0],  o:[0,1,0], u:[0,0,1],  v:[1,0,0]},
  {n:[0,-1,0], o:[0,0,0], u:[1,0,0],  v:[0,0,1]},
  {n:[0,0,1],  o:[0,0,1], u:[1,0,0],  v:[0,1,0]},
  {n:[0,0,-1], o:[1,0,0], u:[-1,0,0], v:[0,1,0]}
];
const DUS = [-1,1,1,-1], DVS = [-1,-1,1,1];
/* Facing dir 0..3 -> world face index: 0:+Z(4), 1:-Z(5), 2:+X(0), 3:-X(1) */
const DIR_FACE = [4, 5, 0, 1];
const LP_HALF = 1<<20, LP_AXIS = 1<<21, LP_Y = 1<<7;

/* Static fallback boxes (meta === 0) kept for compatibility */
B.boxes = B.defs.map(d=>{
  switch(d.model){
    case 'none': case 'cross': case 'torch': case 'ladder': case 'liquid': return [];
    case 'slab': return [[0,0,0,1,0.5,1]];
    case 'layer': return [[0,0,0,1,0.125,1]];
    case 'stairs': return [[0,0,0,1,0.5,1],[0,0.5,0,1,1,0.5]];
    case 'campfire': return [[0,0,0,1,0.25,1]];
    case 'cactus': return [[0.0625,0,0.0625,0.9375,1,0.9375]];
    case 'door': return [[0,0,0.82,1,1,1]];
    case 'trapdoor': return [[0,0,0,1,0.18,1]];
    case 'fence': return [[0.34,0,0.34,0.66,1.45,0.66]];
    case 'keg': return [[0.12,0,0.12,0.88,0.92,0.88]];
    case 'bed': return [[0,0,0,1,0.32,1]];
    case 'tombstone': return [[0.18,0,0.36,0.82,0.95,0.64]];
    default: return d.solid ? [[0,0,0,1,1,1]] : [];
  }
});

/* Dynamic meta-aware collision boxes (stairs, doors, trapdoors, fences) */
const STAIR_BOXES = [
  [[0,0,0,1,0.5,1],[0,0.5,0,1,1,0.5]],     /* dir 0 (+Z front -> back step on -Z) */
  [[0,0,0,1,0.5,1],[0,0.5,0.5,1,1,1]],     /* dir 1 (-Z front -> back step on +Z) */
  [[0,0,0,1,0.5,1],[0,0.5,0,0.5,1,1]],     /* dir 2 (+X front -> back step on -X) */
  [[0,0,0,1,0.5,1],[0.5,0.5,0,1,1,1]]      /* dir 3 (-X front -> back step on +X) */
];
const DOOR_CLOSED = [
  [[0,0,0.82,1,1,1]],                      /* dir 0: +Z edge */
  [[0,0,0,1,1,0.18]],                      /* dir 1: -Z edge */
  [[0.82,0,0,1,1,1]],                      /* dir 2: +X edge */
  [[0,0,0,0.18,1,1]]                       /* dir 3: -X edge */
];
const DOOR_OPEN = [
  [[0,0,0,0.18,1,1]],                      /* swung open 90 deg */
  [[0.82,0,0,1,1,1]],
  [[0,0,0,1,1,0.18]],
  [[0,0,0.82,1,1,1]]
];
const TRAP_CLOSED = [[0,0,0,1,0.18,1]];
const TRAP_OPEN = [
  [[0,0,0,1,1,0.18]],
  [[0,0,0.82,1,1,1]],
  [[0,0,0,0.18,1,1]],
  [[0.82,0,0,1,1,1]]
];
B.getBoxes = function(id, meta){
  if(id<=0) return [];
  const d=B.defs[id];
  if(!d) return [];
  if(!meta) return B.boxes[id];
  const dir = meta & 3;
  const open = !!(meta & 4);
  if(d.model==='stairs') return STAIR_BOXES[dir];
  if(d.model==='door') return open ? DOOR_OPEN[dir] : DOOR_CLOSED[dir];
  if(d.model==='trapdoor') return open ? TRAP_OPEN[dir] : TRAP_CLOSED;
  return B.boxes[id];
};

B.isOpaque = id=> id!==0 && B.defs[id].opaque;
B.isLiquid = id=> id!==0 && !!B.defs[id].liquid;
B.isSolid = id=> id!==0 && B.defs[id].solid && !B.defs[id].liquid;
B.blockLight = (id, meta)=>{
  if(id===0) return 0;
  const d=B.defs[id];
  if(!d) return 0;
  if(d.en==='furnace' && (meta&4)) return 13;
  return d.light||0;
};

class MeshBuf {
  constructor(){ this.data = new Uint8Array(1<<16); this.len=0; this.inds = new Uint32Array(1<<13); this.icount=0; this.vcount=0; }
  ensure(n){
    if(this.len+n > this.data.length){ const d=new Uint8Array(Math.max(this.data.length*2, this.len+n)); d.set(this.data.subarray(0,this.len)); this.data=d; }
  }
  ensureIdx(n){
    if(this.icount+n > this.inds.length){ const d=new Uint32Array(Math.max(this.inds.length*2, this.icount+n)); d.set(this.inds.subarray(0,this.icount)); this.inds=d; }
  }
  reset(){ this.len=0; this.icount=0; this.vcount=0; }
}

class Chunk {
  constructor(cx,cz){
    this.cx=cx; this.cz=cz;
    this.blocks = new Uint8Array(CH*CH*HH);
    this.meta = new Uint8Array(CH*CH*HH);
    this.sky = new Uint8Array(CH*CH*HH);
    this.blk = new Uint8Array(CH*CH*HH);
    this.heights = new Uint8Array(CH*CH);
    this.biomes = new Uint8Array(CH*CH);
    this.generated = false;
    this.lit = false;
    this.meshes = [null,null,null,null];
    this.dirty = [true,true,true,true];
    this.queued = [false,false,false,false];
    this.dirtyCount = 0;
    this.lightDirty = true;
    this.empty = [true,true,true,true];
  }
}

class World {
  constructor(gen, seed){
    this.gen = gen;
    this.seed = seed;
    this.chunks = new Map();
    this.edits = new Map();
    this.editsByChunk = new Map();
    this.chests = new Map();
    this.furnaces = new Map();
    this.crops = new Map();
    this.saplings = new Map();
    this.meshQueue = [];
    this.genQueue = [];
    this.fallingQueue = [];
    this.liquidQueue = [];
    this.time = 0;
    this.dayTime = 0.30;
    this.weather = {type:1, raining:false, snowing:false, intensity:0, timer: 600, target:0};
    this.pendingLights = [];
    this.lightQueue = [];
    this._lightHead = 0;
    this.lightCarry = [];
    this.lightDirtyChunks = new Set();
    this.reseedChunks = new Set();
    this._bufO = new MeshBuf();
    this._bufW = new MeshBuf();
    this.stats = {chunks:0, meshes:0, verts:0, lightSlices:0};
  }

  key(cx,cz){ return (cx+2097152)*4194304 + (cz+2097152); }
  unloadChunk(cx,cz){
    const k=this.key(cx,cz);
    const c=this.chunks.get(k);
    if(!c) return;
    for(let s=0;s<NSEC;s++) SC.R.freeSectionKey(cx+','+s+','+cz);
    this.chunks.delete(k);
    if(this._last===c){ this._last=null; }
  }
  getFurnace(x,y,z){
    const k=x+','+y+','+z;
    let f=this.furnaces.get(k);
    if(!f){
      f={input:[null],fuel:[null],output:[null],burn:0,burnMax:0,cook:0,cookMax:0};
      this.furnaces.set(k,f);
    }
    return f;
  }
  getChest(x,y,z){
    const k=x+','+y+','+z;
    let c=this.chests.get(k);
    if(!c){ c={slots:new Array(30).fill(null)}; this.chests.set(k,c); }
    return c;
  }
  getChunk(cx,cz,create){
    const k=this.key(cx,cz);
    let c=this.chunks.get(k);
    if(!c && create){
      c=new Chunk(cx,cz);
      this.chunks.set(k,c);
      this.genQueue.push(c);
    }
    return c;
  }
  chunkAt(cx,cz){
    if(this._last && this._lcx===cx && this._lcz===cz) return this._last;
    const c=this.chunks.get(this.key(cx,cz));
    this._last=c||null; this._lcx=cx; this._lcz=cz;
    return c;
  }
  isGenerated(cx,cz){ const c=this.chunkAt(cx,cz); return c && c.generated; }
  canMesh(c){
    for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++){
      if(dx===0&&dz===0) continue;
      if(!this.isGenerated(c.cx+dx,c.cz+dz)) return false;
    }
    return true;
  }

  idx(x,y,z){ return (y<<8)|(z<<4)|x; }

  getBlock(x,y,z){
    if(y<0||y>=HH) return 0;
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunkAt(cx,cz);
    if(!c||!c.generated) return -1;
    return c.blocks[this.idx(x-cx*CH, y, z-cz*CH)];
  }
  getMeta(x,y,z){
    if(y<0||y>=HH) return 0;
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunkAt(cx,cz);
    if(!c||!c.generated) return 0;
    return c.meta[this.idx(x-cx*CH, y, z-cz*CH)];
  }
  getBlockDef(x,y,z){ const id=this.getBlock(x,y,z); return id<=0?null:B.defs[id]; }
  getSky(x,y,z){
    if(y<0) return 0; if(y>=HH) return 15;
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunkAt(cx,cz);
    if(!c||!c.generated) return 15;
    return c.sky[this.idx(x-cx*CH, y, z-cz*CH)];
  }
  getBlk(x,y,z){
    if(y<0||y>=HH) return 0;
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunkAt(cx,cz);
    if(!c||!c.generated) return 0;
    return c.blk[this.idx(x-cx*CH, y, z-cz*CH)];
  }
  setSkyRaw(x,y,z,v){
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return;
    c.sky[this.idx(x-cx*CH,y,z-cz*CH)]=v;
  }
  setBlkRaw(x,y,z,v){
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return;
    c.blk[this.idx(x-cx*CH,y,z-cz*CH)]=v;
  }

  packLight(x,y,z){ return ((x+LP_HALF)*LP_AXIS + (z+LP_HALF))*LP_Y + y; }
  unpackX(p){ return Math.floor(p/(LP_AXIS*LP_Y))-LP_HALF; }
  unpackY(p){ return p%LP_Y; }
  unpackZ(p){ return Math.floor(p/LP_Y)%LP_AXIS-LP_HALF; }

  generateChunk(c){
    if(c.generated) return;
    const data = this.gen.generate(c.cx, c.cz, c.blocks, c.meta, this);
    c.heights.set(data.heights);
    c.biomes.set(data.biomes);
    const em = this.editsByChunk.get(c.cx+','+c.cz);
    if(em) for(const [i,v] of em){
      if(Array.isArray(v)){ c.blocks[i] = v[0]; c.meta[i] = v[1]|0; }
      else { c.blocks[i] = v; c.meta[i] = 0; }
    }
    c.generated = true;
    this.seedLight(c);
    this.reseedChunks.add(c.cx+','+c.cz);
    this.lightDirtyChunks.add(c.cx+','+c.cz);
    this.markNeighborsDirty(c.cx,c.cz);
    this.scheduleMesh(c.cx,c.cz);
  }

  flushLightDirty(){
    if(this.reseedChunks.size){
      for(const k of this.reseedChunks){
        const i=k.indexOf(',');
        const c=this.chunkAt(+k.slice(0,i),+k.slice(i+1));
        if(c && c.generated) this.reseedFromNeighbors(c);
      }
      this.reseedChunks.clear();
    }
    if(!this.lightDirtyChunks.size) return;
    for(const k of this.lightDirtyChunks){
      const i=k.indexOf(',');
      const cx=+k.slice(0,i), cz=+k.slice(i+1);
      const c=this.chunkAt(cx,cz);
      if(c && c.generated){
        c.dirty[0]=c.dirty[1]=c.dirty[2]=c.dirty[3]=true;
        this.scheduleMesh(cx,cz);
      }
    }
    this.lightDirtyChunks.clear();
  }

  scheduleMesh(cx,cz){
    const c=this.chunkAt(cx,cz);
    if(!c||!c.generated) return;
    for(let s=0;s<NSEC;s++){
      if(c.dirty[s] && !c.queued[s]){ c.queued[s]=true; this.meshQueue.push([cx,cz,s]); }
    }
  }
  markNeighborsDirty(cx,cz){
    for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++){
      const c=this.chunkAt(cx+dx,cz+dz);
      if(c && c.generated){
        c.dirty[0]=c.dirty[1]=c.dirty[2]=c.dirty[3]=true;
        this.scheduleMesh(cx+dx,cz+dz);
      }
    }
  }
  markBlockDirty(x,y,z){
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunkAt(cx,cz);
    if(!c) return;
    const s=Math.max(0,Math.min(NSEC-1, y/SEC|0));
    c.dirty[s]=true;
    if(y%SEC<2 && s>0) c.dirty[s-1]=true;
    if(y%SEC>SEC-3 && s<NSEC-1) c.dirty[s+1]=true;
    if(x-cx*CH===0) this.dirtyChunkSection(cx-1,cz,s);
    if(x-cx*CH===CH-1) this.dirtyChunkSection(cx+1,cz,s);
    if(z-cz*CH===0) this.dirtyChunkSection(cx,cz-1,s);
    if(z-cz*CH===CH-1) this.dirtyChunkSection(cx,cz+1,s);
    this.scheduleMesh(cx,cz);
  }
  dirtyChunkSection(cx,cz,s){
    const c=this.chunkAt(cx,cz);
    if(c && c.generated){ c.dirty[s]=true; this.scheduleMesh(cx,cz); }
  }
  markSectionRangeDirty(minX,minY,minZ,maxX,maxY,maxZ){
    const cx0=Math.floor((minX-1)/CH), cx1=Math.floor((maxX+1)/CH);
    const cz0=Math.floor((minZ-1)/CH), cz1=Math.floor((maxZ+1)/CH);
    const sy0=Math.max(0, Math.floor((minY-1)/SEC)), sy1=Math.min(NSEC-1, Math.floor((maxY+1)/SEC));
    for(let cz=cz0;cz<=cz1;cz++) for(let cx=cx0;cx<=cx1;cx++){
      const c=this.chunkAt(cx,cz);
      if(!c||!c.generated) continue;
      for(let s=sy0;s<=sy1;s++) c.dirty[s]=true;
      this.scheduleMesh(cx,cz);
    }
  }

  seedLight(c){
    let q=this.pendingLights;
    q.length=0;
    const x0=c.cx*CH, z0=c.cz*CH;
    for(let z=0;z<CH;z++) for(let x=0;x<CH;x++){
      const top=this.idx(x,HH-1,z);
      if(c.blocks[top]===0){ c.sky[top]=15; q.push(this.packLight(x0+x,HH-1,z0+z)); }
      for(let yy=0; yy<HH; yy++){
        const ii=this.idx(x,yy,z);
        const id=c.blocks[ii];
        if(id){
          const bl=B.blockLight(id, c.meta[ii]);
          if(bl>0){ c.blk[ii]=bl; q.push(this.packLight(x0+x,yy,z0+z)); }
        }
      }
    }
    this.enqueueLights(q);
    q.length=0;
  }

  reseedFromNeighbors(c){
    const q=[];
    const x0=c.cx*CH, z0=c.cz*CH, CHH=CH*CH;
    for(let d=0;d<4;d++){
      const dx=d===0?-1:(d===1?1:0), dz=d===2?-1:(d===3?1:0);
      const nc=this.chunkAt(c.cx+dx,c.cz+dz);
      if(!nc||!nc.generated) continue;
      const ncx0=nc.cx*CH, ncz0=nc.cz*CH;
      const nbx=dx!==0 ? (dx<0?x0-1:x0+CH) : x0;
      const nbz=dz!==0 ? (dz<0?z0-1:z0+CH) : z0;
      const lbx=dx<0?0:(dx>0?CH-1:0);
      const lbz=dz<0?0:(dz>0?CH-1:0);
      for(let i=0;i<CH;i++) for(let y=0;y<HH;y++){
        const nx=dx!==0?nbx:x0+i, nz=dz!==0?nbz:z0+i;
        const li=(nx-ncx0)+(nz-ncz0)*CH+y*CHH;
        const nsky=nc.sky[li], nblk=nc.blk[li];
        if(nsky<=1 && nblk<=1) continue;
        const ti=(dx!==0?lbx:i)+(dz!==0?lbz:i)*CH+y*CHH;
        const id=c.blocks[ti];
        if(id!==0 && B.defs[id].opaque) continue;
        const cost=(id!==0 && B.defs[id].liquid) ? 2 : 1;
        if(nsky>1 && nsky-cost>c.sky[ti]) q.push(this.packLight(nx,y,nz));
        else if(nblk>1 && nblk-cost>c.blk[ti]) q.push(this.packLight(nx,y,nz));
      }
    }
    if(q.length) this.enqueueLights(q);
  }

  enqueueLights(list){
    const lq=this.lightQueue;
    for(let i=0;i<list.length;i++) lq.push(list[i]);
  }

  drainLights(budgetMs){
    const lq=this.lightQueue;
    if(!lq.length) return 0;
    const t0=performance.now();
    const CH_=CH, HH_=HH;
    let work=0;
    while(lq.length){
      if(performance.now()-t0 > budgetMs) break;
      for(let k=0;k<64 && lq.length;k++){
        const p=lq.pop();
        const x=this.unpackX(p), y=this.unpackY(p), z=this.unpackZ(p);
        const cx=Math.floor(x/CH_), cz=Math.floor(z/CH_);
        const c=this.chunkAt(cx,cz);
        if(!c||!c.generated) continue;
        const lx=x-cx*CH_, lz=z-cz*CH_;
        const li=lx+(lz<<4)+(y<<8);
        const sky=c.sky[li], blk=c.blk[li];
        if(sky<=0 && blk<=0) continue;
        for(let f=0;f<6;f++){
          const fx=FACES[f].n;
          const nx=x+fx[0], ny=y+fx[1], nz=z+fx[2];
          if(ny<0||ny>=HH_) continue;
          const ncx=Math.floor(nx/CH_), ncz=Math.floor(nz/CH_);
          let nc=c, nlx=nx-cx*CH_, nlz=nz-cz*CH_;
          if(ncx!==cx||ncz!==cz){ nc=this.chunkAt(ncx,ncz); if(!nc||!nc.generated) continue; nlx=nx-ncx*CH_; nlz=nz-ncz*CH_; }
          const ni=nlx+(nlz<<4)+(ny<<8);
          const id=nc.blocks[ni];
          if(id!==0 && B.defs[id].opaque) continue;
          const cost=(id!==0 && B.defs[id].liquid) ? 2 : 1;
          if(sky>1){
            const v=(f===3 && sky===15 && id===0) ? 15 : sky-cost;
            if(v>nc.sky[ni]){ nc.sky[ni]=v; lq.push(this.packLight(nx,ny,nz)); }
          }
          if(blk>1){
            const v=blk-cost;
            if(v>nc.blk[ni]){ nc.blk[ni]=v; lq.push(this.packLight(nx,ny,nz)); }
          }
        }
        work++;
      }
    }
    this.stats.lightSlices++;
    this.stats.lightWork=(this.stats.lightWork||0)+work;
    return lq.length;
  }

  lightsPending(){ return this.lightQueue.length>0; }

  costFor(id){ return (id!==0 && B.defs[id].liquid) ? 2 : 1; }
  flushLight(q, bounds){
    let guard = 0;
    while(q.length){
      if(++guard > 400000) break;
      const p=q.pop();
      const x=this.unpackX(p), y=this.unpackY(p), z=this.unpackZ(p);
      let sky=this.getSky(x,y,z), blk=this.getBlk(x,y,z);
      if(sky<=0 && blk<=0) continue;
      for(let f=0;f<6;f++){
        const fx=FACES[f].n;
        const nx=x+fx[0], ny=y+fx[1], nz=z+fx[2];
        if(ny<0||ny>=HH) continue;
        const id=this.getBlock(nx,ny,nz);
        if(id<0) continue;
        if(id!==0 && B.defs[id].opaque) continue;
        const cost=this.costFor(id);
        let changed=false;
        if(sky>1){
          const v = (f===3 && sky===15 && id===0) ? 15 : sky-cost;
          if(v>this.getSky(nx,ny,nz)){ this.setSkyRaw(nx,ny,nz,v); q.push(this.packLight(nx,ny,nz)); changed=true; }
        }
        if(blk>1){
          const v=blk-cost;
          if(v>this.getBlk(nx,ny,nz)){ this.setBlkRaw(nx,ny,nz,v); q.push(this.packLight(nx,ny,nz)); changed=true; }
        }
        if(changed && bounds){
          if(nx<bounds[0]) bounds[0]=nx; if(ny<bounds[1]) bounds[1]=ny; if(nz<bounds[2]) bounds[2]=nz;
          if(nx>bounds[3]) bounds[3]=nx; if(ny>bounds[4]) bounds[4]=ny; if(nz>bounds[5]) bounds[5]=nz;
        }
      }
    }
  }

  /* True BFS light removal: clears propagated light when a torch is broken or
     an opaque roof blocks sunlight, then re-floods surviving border emitters. */
  removeBlockLight(x,y,z, oldVal, reseed, bounds){
    if(oldVal<=0) return;
    this.setBlkRaw(x,y,z,0);
    const rq=[[x,y,z,oldVal]];
    let head=0;
    while(head<rq.length && head<16000){
      const cur=rq[head++];
      const cx=cur[0], cy=cur[1], cz=cur[2], v=cur[3];
      for(let f=0;f<6;f++){
        const fn=FACES[f].n;
        const nx=cx+fn[0], ny=cy+fn[1], nz=cz+fn[2];
        if(ny<0||ny>=HH) continue;
        const nv=this.getBlk(nx,ny,nz);
        if(nv<=0) continue;
        const nid=this.getBlock(nx,ny,nz);
        const own=nid>0 ? B.blockLight(nid, this.getMeta(nx,ny,nz)) : 0;
        if(nv < v && own===0){
          this.setBlkRaw(nx,ny,nz,0);
          rq.push([nx,ny,nz,nv]);
          if(bounds){
            if(nx<bounds[0]) bounds[0]=nx; if(ny<bounds[1]) bounds[1]=ny; if(nz<bounds[2]) bounds[2]=nz;
            if(nx>bounds[3]) bounds[3]=nx; if(ny>bounds[4]) bounds[4]=ny; if(nz>bounds[5]) bounds[5]=nz;
          }
        } else if(nv >= v || own>0){
          if(own>0 && nv < own) this.setBlkRaw(nx,ny,nz,own);
          reseed.push(this.packLight(nx,ny,nz));
        }
      }
    }
  }

  removeSkyLight(x,y,z, oldVal, reseed, bounds){
    if(oldVal<=0) return;
    this.setSkyRaw(x,y,z,0);
    const rq=[[x,y,z,oldVal]];
    let head=0;
    while(head<rq.length && head<24000){
      const cur=rq[head++];
      const cx=cur[0], cy=cur[1], cz=cur[2], v=cur[3];
      for(let f=0;f<6;f++){
        const fn=FACES[f].n;
        const nx=cx+fn[0], ny=cy+fn[1], nz=cz+fn[2];
        if(ny<0||ny>=HH) continue;
        const nv=this.getSky(nx,ny,nz);
        if(nv<=0) continue;
        const downDirect = (f===3 && v===15 && nv===15);
        if(downDirect || nv < v){
          this.setSkyRaw(nx,ny,nz,0);
          rq.push([nx,ny,nz,nv]);
          if(bounds){
            if(nx<bounds[0]) bounds[0]=nx; if(ny<bounds[1]) bounds[1]=ny; if(nz<bounds[2]) bounds[2]=nz;
            if(nx>bounds[3]) bounds[3]=nx; if(ny>bounds[4]) bounds[4]=ny; if(nz>bounds[5]) bounds[5]=nz;
          }
        } else if(nv >= v){
          reseed.push(this.packLight(nx,ny,nz));
        }
      }
    }
  }

  _recordEdit(cx,cz,x,y,z,i,id,meta){
    const val = meta ? [id, meta] : id;
    this.edits.set(x+','+y+','+z, val);
    const ck=cx+','+cz;
    let em=this.editsByChunk.get(ck);
    if(!em){ em=new Map(); this.editsByChunk.set(ck, em); }
    em.set(i, val);
  }

  setMeta(x,y,z,meta,silent){
    if(y<0||y>=HH) return false;
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return false;
    const i=this.idx(x-cx*CH,y,z-cz*CH);
    const oldMeta=c.meta[i];
    if(oldMeta===meta) return false;
    const id=c.blocks[i];
    const oldBL=B.blockLight(id, oldMeta);
    const newBL=B.blockLight(id, meta);
    c.meta[i]=meta;
    if(!silent){
      this._recordEdit(cx,cz,x,y,z,i,id,meta);
      if(oldBL !== newBL){
        const bounds=[x,y,z,x,y,z];
        const reseed=[];
        if(oldBL > newBL) this.removeBlockLight(x,y,z, Math.max(oldBL, c.blk[i]), reseed, bounds);
        if(newBL > 0){ c.blk[i]=newBL; reseed.push(this.packLight(x,y,z)); }
        for(let f=0;f<6;f++){
          const fn=FACES[f].n;
          const nx=x+fn[0], ny=y+fn[1], nz=z+fn[2];
          if(this.getBlk(nx,ny,nz)>0) reseed.push(this.packLight(nx,ny,nz));
        }
        if(reseed.length) this.flushLight(reseed, bounds);
        this.markSectionRangeDirty(bounds[0],bounds[1],bounds[2],bounds[3],bounds[4],bounds[5]);
      }
    }
    this.markBlockDirty(x,y,z);
    this.flushEdit(cx,cz,x,y,z);
    return true;
  }

  setBlock(x,y,z,id,silent,meta){
    if(y<0||y>=HH) return false;
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return false;
    const i=this.idx(x-cx*CH,y,z-cz*CH);
    const old=c.blocks[i];
    const oldMeta=c.meta[i];
    const newMeta=(meta||0)&255;
    if(old===id && oldMeta===newMeta) return false;
    const oldSky=c.sky[i], oldBlk=c.blk[i];
    const oldLight=B.blockLight(old, oldMeta);
    const newLight=B.blockLight(id, newMeta);
    const oldOpaque = old!==0 && B.defs[old].opaque;
    const newOpaque = id!==0 && B.defs[id].opaque;
    c.blocks[i]=id;
    c.meta[i]=newMeta;
    c.empty[y/SEC|0] = false;
    if(!silent){
      this._recordEdit(cx,cz,x,y,z,i,id,newMeta);
      const bounds=[x,y,z,x,y,z];
      const reseed=[];
      /* 1. Block light removal if an emitter disappeared or opaque cut off light */
      if(oldLight > newLight || (newOpaque && oldBlk > 0)){
        this.removeBlockLight(x,y,z, Math.max(oldBlk, oldLight), reseed, bounds);
      }
      /* 2. Sky light removal if placing an opaque block blocks sky light */
      if(newOpaque && oldSky > 0){
        this.removeSkyLight(x,y,z, oldSky, reseed, bounds);
      }
      /* 3. Seed new emitter or admit neighbour light into opened cell */
      if(newLight > 0){
        c.blk[i] = newLight;
        reseed.push(this.packLight(x,y,z));
      }
      if(!newOpaque){
        for(let f=0;f<6;f++){
          const fn=FACES[f].n;
          const nx=x+fn[0], ny=y+fn[1], nz=z+fn[2];
          if(ny>=HH){ c.sky[i]=15; reseed.push(this.packLight(x,y,z)); continue; }
          if(ny<0) continue;
          if(this.getSky(nx,ny,nz)>0) reseed.push(this.packLight(nx,ny,nz));
          if(this.getBlk(nx,ny,nz)>0) reseed.push(this.packLight(nx,ny,nz));
        }
      }
      if(reseed.length){
        this.flushLight(reseed, bounds);
      }
      if(bounds[0]!==x||bounds[3]!==x||bounds[1]!==y||bounds[4]!==y||bounds[2]!==z||bounds[5]!==z){
        this.markSectionRangeDirty(bounds[0],bounds[1],bounds[2],bounds[3],bounds[4],bounds[5]);
      }
      /* Schedule gravity checks for falling blocks above or at this cell */
      if(id>0 && B.defs[id].falling) this.scheduleGravity(x,y,z);
      if(id===0 || B.defs[id].liquid){
        const up=this.getBlock(x,y+1,z);
        if(up>0 && B.defs[up].falling) this.scheduleGravity(x,y+1,z);
      }
      /* Schedule bounded liquid flow if water/magma placed or opened adjacent */
      if(id>0 && B.defs[id].liquid) this.scheduleLiquid(x,y,z, 6);
      else if(id===0){
        for(let f=0;f<6;f++){
          const fn=FACES[f].n;
          const nb=this.getBlock(x+fn[0],y+fn[1],z+fn[2]);
          if(nb>0 && B.defs[nb].liquid) this.scheduleLiquid(x+fn[0],y+fn[1],z+fn[2], 5);
        }
      }
      /* Clean up unsupported plants/torches directly above a removed solid block */
      if(oldOpaque && !newOpaque){
        const upId=this.getBlock(x,y+1,z);
        if(upId>0 && B.defs[upId].plant && B.defs[upId].en!=='cactus' && (B.defs[upId].model!=='torch' || this.getMeta(x,y+1,z)===0)){
          this.setBlock(x,y+1,z,0,false,0);
        }
      }
    }
    this.markBlockDirty(x,y,z);
    this.flushEdit(cx,cz,x,y,z);
    return true;
  }

  scheduleGravity(x,y,z){
    if(this.fallingQueue.length < 256) this.fallingQueue.push([x,y,z,0.08]);
  }
  updateFalling(dt){
    const q=this.fallingQueue;
    if(!q.length) return;
    for(let i=q.length-1;i>=0;i--){
      q[i][3]-=dt;
      if(q[i][3]>0) continue;
      const [x,y,z]=q[i];
      q.splice(i,1);
      if(y<=1) continue;
      const id=this.getBlock(x,y,z);
      if(id<=0 || !B.defs[id].falling) continue;
      const below=this.getBlock(x,y-1,z);
      if(below===0 || (below>0 && B.defs[below].liquid)){
        this.setBlock(x,y,z,0,false,0);
        this.setBlock(x,y-1,z,id,false,0);
        this.scheduleGravity(x,y-1,z);
        const above=this.getBlock(x,y+1,z);
        if(above>0 && B.defs[above].falling) this.scheduleGravity(x,y+1,z);
      }
    }
  }

  scheduleLiquid(x,y,z,ttl){
    if(ttl<=0 || this.liquidQueue.length>128) return;
    this.liquidQueue.push([x,y,z,ttl,0.22]);
  }
  updateLiquids(dt){
    const q=this.liquidQueue;
    if(!q.length) return;
    const WATER=B.byEn.water.id, MAGMA=B.byEn.magma.id, COB=B.byEn.cobblestone.id;
    let steps=0;
    for(let i=q.length-1;i>=0 && steps<12;i--){
      q[i][4]-=dt;
      if(q[i][4]>0) continue;
      const [x,y,z,ttl]=q[i];
      q.splice(i,1);
      steps++;
      const id=this.getBlock(x,y,z);
      if(id!==WATER && id!==MAGMA) continue;
      /* Check magma + water interaction -> cobblestone + sizzle */
      const dirs=[[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
      let fell=false;
      for(let d=0;d<dirs.length;d++){
        const nx=x+dirs[d][0], ny=y+dirs[d][1], nz=z+dirs[d][2];
        if(ny<=1||ny>=HH-1) continue;
        const nb=this.getBlock(nx,ny,nz);
        if(nb<0) continue;
        if((id===WATER && nb===MAGMA) || (id===MAGMA && nb===WATER)){
          this.setBlock(nx,ny,nz,COB,false,0);
          if(SC.AU && SC.AU.sizzle) SC.AU.sizzle();
          continue;
        }
        if(d===0 && nb===0){
          this.setBlock(nx,ny,nz,id,false,0);
          if(ttl>1) this.scheduleLiquid(nx,ny,nz,ttl-1);
          fell=true;
          break;
        }
        if(d>0 && !fell && nb===0 && ttl>2){
          const support=this.getBlock(x,y-1,z);
          if(support>0 && support!==id && B.defs[support].solid){
            this.setBlock(nx,ny,nz,id,false,0);
            this.scheduleLiquid(nx,ny,nz,ttl-2);
          }
        }
      }
    }
  }

  flushEdit(cx,cz,x,y,z){
    const c=this.chunkAt(cx,cz);
    if(!c || !c.generated || !this.canMesh(c)) return;
    const s=Math.max(0,Math.min(NSEC-1, y/SEC|0));
    if(c.dirty[s]) this.rebuildSection(cx,cz,s);
    /* Also immediately rebuild touched neighbour edge sections so edits never lag a frame */
    const lx=x-cx*CH, lz=z-cz*CH;
    if(lx===0) this.rebuildSection(cx-1,cz,s);
    if(lx===CH-1) this.rebuildSection(cx+1,cz,s);
    if(lz===0) this.rebuildSection(cx,cz-1,s);
    if(lz===CH-1) this.rebuildSection(cx,cz+1,s);
  }
  rebuildSection(cx,cz,s){
    const c=this.chunkAt(cx,cz);
    if(!c || !c.generated || !this.canMesh(c)) return;
    c.dirty[s]=false; c.queued[s]=false;
    const mesh=this.buildMesh(cx,cz,s);
    if(mesh && SC.R && SC.R.uploadSection) SC.R.uploadSection(cx,cz,s,mesh);
    c.meshes[s]=!!mesh;
  }

  raycast(ox,oy,oz, dx,dy,dz, maxDist, hitLiquid, skipPlants){
    let x=Math.floor(ox), y=Math.floor(oy), z=Math.floor(oz);
    const stepX=dx>0?1:-1, stepY=dy>0?1:-1, stepZ=dz>0?1:-1;
    const tDX=Math.abs(1/(dx||1e-9)), tDY=Math.abs(1/(dy||1e-9)), tDZ=Math.abs(1/(dz||1e-9));
    let tMX=((dx>0? x+1-ox : ox-x))*tDX;
    let tMY=((dy>0? y+1-oy : oy-y))*tDY;
    let tMZ=((dz>0? z+1-oz : oz-z))*tDZ;
    let face=-1, t=0;
    for(let i=0;i<512;i++){
      if(t>maxDist) break;
      const id=this.getBlock(x,y,z);
      if(id>0 && (hitLiquid || !B.defs[id].liquid)){
        const d0=B.defs[id];
        if(!(skipPlants && (d0.model==='cross' || d0.model==='torch' || d0.model==='campfire'))){
          let fx=0,fy=0,fz=0;
          if(face===0) fx=1; else if(face===1) fx=-1;
          else if(face===2) fy=1; else if(face===3) fy=-1;
          else if(face===4) fz=1; else if(face===5) fz=-1;
          return {x,y,z,id,face,px:x+fx,py:y+fy,pz:z+fz,dist:t};
        }
      }
      if(tMX<tMY && tMX<tMZ){ x+=stepX; t=tMX; tMX+=tDX; face=stepX>0?1:0; }
      else if(tMY<tMZ){ y+=stepY; t=tMY; tMY+=tDY; face=stepY>0?3:2; }
      else { z+=stepZ; t=tMZ; tMZ+=tDZ; face=stepZ>0?5:4; }
    }
    return null;
  }

  topSolidY(x,z){
    const xi=Math.floor(x), zi=Math.floor(z);
    const cx=Math.floor(xi/CH), cz=Math.floor(zi/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return W.SEA;
    for(let y=HH-1; y>0; y--){
      const id=c.blocks[this.idx(xi-cx*CH,y,zi-cz*CH)];
      if(id>0 && B.defs[id].solid && !B.defs[id].liquid) return y;
    }
    return 0;
  }
  highestAt(x,z,includeLiquid){
    const xi=Math.floor(x), zi=Math.floor(z);
    const cx=Math.floor(xi/CH), cz=Math.floor(zi/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return -1;
    for(let y=HH-1;y>=0;y--){
      const id=c.blocks[this.idx(xi-cx*CH,y,zi-cz*CH)];
      if(id>0 && (includeLiquid || !B.defs[id].liquid)) return y;
    }
    return -1;
  }
  biomeAt(x,z){
    const xi=Math.floor(x), zi=Math.floor(z);
    const cx=Math.floor(xi/CH), cz=Math.floor(zi/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return 2;
    return c.biomes[((zi-cz*CH)<<4)|(xi-cx*CH)];
  }
  isRaining(){ return this.weather.raining || this.weather.snowing; }
  canSeeSky(x,y,z){
    for(let yy=y+1; yy<HH; yy++) if(B.isOpaque(this.getBlock(x,yy,z))) return false;
    return true;
  }

  buildMesh(cx,cz,sy){
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return null;
    if(!this.canMesh(c)) return null;
    const y0=sy*SEC, y1=Math.min(HH,y0+SEC);
    const opaque=this._bufO, water=this._bufW;
    opaque.reset(); water.reset();
    const x0=cx*CH, z0=cz*CH;
    const self=this;
    let any=false;
    function put(buf, px,py,pz, tile, u, v, face, ao, sky, blk, flags){
      buf.ensure(20);
      const d=buf.data, o=buf.len;
      d[o]=px&255; d[o+1]=(px>>8)&255;
      d[o+2]=py&255; d[o+3]=(py>>8)&255;
      d[o+4]=pz&255; d[o+5]=(pz>>8)&255;
      d[o+6]=tile&255; d[o+7]=(tile>>8)&255;
      d[o+8]=face|flags;
      d[o+9]=u; d[o+10]=v;
      d[o+11]=ao[0]; d[o+12]=ao[1]; d[o+13]=ao[2]; d[o+14]=ao[3];
      d[o+15]=sky[0]|(sky[1]<<4); d[o+16]=sky[2]|(sky[3]<<4);
      d[o+17]=blk[0]|(blk[1]<<4); d[o+18]=blk[2]|(blk[3]<<4);
      d[o+19]=0;
      buf.len+=20;
      any=true;
    }
    /* Winding-preserving quad triangulation with AO anisotropy diagonal flip */
    function tri(buf, base, flip, altDiag){
      buf.ensureIdx(6);
      const a=buf.inds;
      if(!altDiag){
        if(flip){ a[buf.icount++]=base; a[buf.icount++]=base+2; a[buf.icount++]=base+1; a[buf.icount++]=base; a[buf.icount++]=base+3; a[buf.icount++]=base+2; }
        else    { a[buf.icount++]=base; a[buf.icount++]=base+1; a[buf.icount++]=base+2; a[buf.icount++]=base; a[buf.icount++]=base+2; a[buf.icount++]=base+3; }
      } else {
        if(flip){ a[buf.icount++]=base+1; a[buf.icount++]=base; a[buf.icount++]=base+3; a[buf.icount++]=base+1; a[buf.icount++]=base+3; a[buf.icount++]=base+2; }
        else    { a[buf.icount++]=base+1; a[buf.icount++]=base+2; a[buf.icount++]=base+3; a[buf.icount++]=base+1; a[buf.icount++]=base+3; a[buf.icount++]=base; }
      }
      buf.vcount+=4;
    }
    const sampleLight=(x,y,z)=>{
      const id=self.getBlock(x,y,z);
      if(id<0) return -1;
      return (self.getSky(x,y,z)<<5) | (self.getBlk(x,y,z)<<1) | ((id!==0 && B.defs[id].opaque)?1:0);
    };
    const emitFace=(buf, lx,ly,lz, wx,wy,wz, face, min, max, tile, flags)=>{
      const F=FACES[face];
      const hs=[0,0,0,0], lsky=[0,0,0,0], lblk=[0,0,0,0];
      const nx=wx+F.n[0], ny=wy+F.n[1], nz=wz+F.n[2];
      const ux=F.u[0], uy=F.u[1], uz=F.u[2], vx=F.v[0], vy=F.v[1], vz=F.v[2];
      const cid=self.getBlock(nx,ny,nz);
      const S=[
        sampleLight(nx-ux-vx, ny-uy-vy, nz-uz-vz),
        sampleLight(nx-vx,    ny-vy,    nz-vz),
        sampleLight(nx+ux-vx, ny+uy-vy, nz+uz-vz),
        sampleLight(nx-ux,    ny-uy,    nz-uz),
        cid<0 ? -1 : ((self.getSky(nx,ny,nz)<<5)|(self.getBlk(nx,ny,nz)<<1)|((cid!==0 && B.defs[cid].opaque)?1:0)),
        sampleLight(nx+ux,    ny+uy,    nz+uz),
        sampleLight(nx-ux+vx, ny-uy+vy, nz-uz+vz),
        sampleLight(nx+vx,    ny+vy,    nz+vz),
        sampleLight(nx+ux+vx, ny+uy+vy, nz+uz+vz)
      ];
      const DEF=15<<5;
      for(let k=0;k<4;k++){
        const du=DUS[k], dv=DVS[k];
        let s0=S[4];
        let s1=S[4+du];
        let s2=S[(dv+1)*3+1];
        let s3=S[(dv+1)*3+(du+1)];
        if(s0<0) s0=DEF;
        if(s1<0) s1=s0; if(s2<0) s2=s0; if(s3<0) s3=s0;
        const o1=s1&1, o2=s2&1, o3=s3&1;
        const ao = (o1&&o2)?0:(3-(o1+o2+o3));
        hs[k]=Math.round(ao/3*255);
        let sk=0, bl=0, n=0;
        if(!(s0&1)){ sk+=s0>>5; bl+=(s0>>1)&15; n++; }
        if(!(s1&1)){ sk+=s1>>5; bl+=(s1>>1)&15; n++; }
        if(!(s2&1)){ sk+=s2>>5; bl+=(s2>>1)&15; n++; }
        if(!(s3&1)){ sk+=s3>>5; bl+=(s3>>1)&15; n++; }
        lsky[k]=Math.round(sk/Math.max(1,n));
        lblk[k]=Math.round(bl/Math.max(1,n));
      }
      const base=buf.len/20;
      for(let k=0;k<4;k++){
        const cu=(k===1||k===2)?1:0, cv=(k>=2)?1:0;
        const px=lx+min[0]+(max[0]-min[0])*(F.o[0]+F.u[0]*cu+F.v[0]*cv);
        const py=ly+min[1]+(max[1]-min[1])*(F.o[1]+F.u[1]*cu+F.v[1]*cv);
        const pz=lz+min[2]+(max[2]-min[2])*(F.o[2]+F.u[2]*cu+F.v[2]*cv);
        put(buf, Math.round(px*16), Math.round(py*8), Math.round(pz*16), tile,
          cu?255:0, cv?255:0, face, hs, lsky, lblk, flags);
      }
      const altDiag = (hs[0] + hs[2]) < (hs[1] + hs[3]);
      tri(buf, base, face===0 || face===1, altDiag);
    };
    const emitSubBox=(lx,ly,lz, wx,wy,wz, def, box, tileOverride, extraFlags, skipCull)=>{
      const min=box[0], max=box[1];
      for(let f=0;f<6;f++){
        if(!skipCull){
          const F=FACES[f];
          const touchBoundary = (f===0&&max[0]>=0.999)||(f===1&&min[0]<=0.001)||(f===2&&max[1]>=0.999)||(f===3&&min[1]<=0.001)||(f===4&&max[2]>=0.999)||(f===5&&min[2]<=0.001);
          if(touchBoundary){
            const nb=self.getBlock(wx+F.n[0],wy+F.n[1],wz+F.n[2]);
            if(nb<0) continue;
            if(nb!==0 && B.defs[nb].opaque) continue;
          }
        }
        const tile = typeof tileOverride==='function' ? tileOverride(f) : (tileOverride!==undefined ? tileOverride : B.faceTile(def,f));
        emitFace(opaque, lx,ly,lz, wx,wy,wz, f, min, max, tile, extraFlags||0);
      }
    };
    const emitCube=(lx,ly,lz, wx,wy,wz,id,def, box, meta)=>{
      const min=box[0], max=box[1];
      const frontFace = def.directional ? DIR_FACE[meta&3] : 4;
      const isLitFurnace = def.en==='furnace' && !!(meta&4);
      const frontTileLit = isLitFurnace ? B.addTile('furnace_front_lit') : -1;
      const frontTileDef = (def.tex && def.tex.front) ? B.addTile(def.tex.front) : -1;
      const sideTileDef = (def.tex && def.tex.side) ? B.addTile(def.tex.side) : -1;
      for(let f=0;f<6;f++){
        const F=FACES[f];
        const nx=wx+F.n[0], ny=wy+F.n[1], nz=wz+F.n[2];
        const nb=self.getBlock(nx,ny,nz);
        if(nb<0) continue;
        if(nb!==0 && B.defs[nb].opaque) continue;
        if(nb===id && def.model==='cube') continue;
        let flags=0;
        if(def.light>0) flags|=128;
        if(def.en==='grass' && f===2) flags|=32;
        else if(def.en==='oak_leaves'||def.en==='birch_leaves'||def.en==='poplar_leaves') flags|=64;
        else if(def.en==='spruce_leaves') flags|=96;
        let tile = B.faceTile(def,f);
        if(def.directional && f!==2 && f!==3 && frontTileDef>=0){
          if(f===frontFace){
            tile = isLitFurnace ? frontTileLit : frontTileDef;
            if(isLitFurnace) flags |= 128;
          } else if(sideTileDef>=0){
            tile = sideTileDef;
          }
        }
        emitFace(opaque, lx,ly,lz, wx,wy,wz, f, min, max, tile, flags);
      }
    };

    const fireTile=B.addTile('fire');
    const torchTile=B.addTile('torch');
    const planksTile=B.addTile('planks');
    const graniteTile=B.addTile('granite');
    const ladderTile=B.addTile('ladder');

    for(let ly=0; ly<y1-y0; ly++){
      const y=y0+ly;
      for(let lz=0; lz<CH; lz++){
        for(let lx=0; lx<CH; lx++){
          const ii=this.idx(lx,y,lz);
          const id=c.blocks[ii];
          if(id===0) continue;
          const meta=c.meta[ii];
          const def=B.defs[id];
          const wx=x0+lx, wz=z0+lz;
          if(def.model==='liquid'){
            if(def.en!=='water'){ emitCube(lx,ly,lz,wx,y,wz,id,def,[[0,0,0],[1,0.92,1]],meta); continue; }
            const top = self.getBlock(wx,y+1,wz)!==id;
            const min=[0,0,0], max=[1,top?0.875:1,1];
            for(let f=0;f<6;f++){
              const F=FACES[f];
              const nb=self.getBlock(wx+F.n[0],y+F.n[1],wz+F.n[2]);
              if(nb===id) continue;
              if(nb!==0 && B.defs[nb].opaque) continue;
              emitFace(water, lx,ly,lz, wx,y,wz, f, min, max, B.faceTile(def,f), 8);
            }
            continue;
          }
          if(def.en==='glass'||def.en==='framed_glass'||def.en==='ice'){
            for(let f=0;f<6;f++){
              const F=FACES[f];
              const nb=self.getBlock(wx+F.n[0],y+F.n[1],wz+F.n[2]);
              if(nb===id) continue;
              if(nb!==0 && B.defs[nb].opaque) continue;
              emitFace(water, lx,ly,lz, wx,y,wz, f, [0,0,0],[1,1,1], B.faceTile(def,f), 8|32);
            }
            continue;
          }
          if(def.model==='cube'||def.model==='furnace'||def.model==='workbench'||def.model==='chest'){
            emitCube(lx,ly,lz,wx,y,wz,id,def,[[0,0,0],[1,1,1]],meta);
            continue;
          }
          if(def.model==='cactus'){
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.0625,0,0.0625],[0.9375,1,0.9375]],undefined,0,false);
            continue;
          }
          if(def.model==='slab'||def.model==='layer'){
            const h=def.model==='slab'?0.5:0.125;
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0,0,0],[1,h,1]],undefined,0,false);
            continue;
          }
          if(def.model==='stairs'){
            const boxes=STAIR_BOXES[meta&3];
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[boxes[0][0],boxes[0][1],boxes[0][2]],[boxes[0][3],boxes[0][4],boxes[0][5]]],undefined,0,false);
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[boxes[1][0],boxes[1][1],boxes[1][2]],[boxes[1][3],boxes[1][4],boxes[1][5]]],undefined,0,true);
            continue;
          }
          if(def.model==='door'){
            const b=(meta&4 ? DOOR_OPEN : DOOR_CLOSED)[meta&3][0];
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[b[0],b[1],b[2]],[b[3],b[4],b[5]]],undefined,0,true);
            continue;
          }
          if(def.model==='trapdoor'){
            const b=(meta&4 ? TRAP_OPEN[meta&3] : TRAP_CLOSED)[0];
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[b[0],b[1],b[2]],[b[3],b[4],b[5]]],undefined,0,true);
            continue;
          }
          if(def.model==='fence'){
            /* Center post + auto-connecting rails toward adjacent fences / opaque blocks */
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.375,0,0.375],[0.625,1,0.625]],planksTile,0,true);
            const conn=(dx,dz)=>{
              const nb=self.getBlock(wx+dx,y,wz+dz);
              if(nb<=0) return false;
              const nd=B.defs[nb];
              return nd.model==='fence' || (nd.solid && nd.opaque);
            };
            if(conn(1,0)){
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.625,0.22,0.43],[1,0.38,0.57]],planksTile,0,true);
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.625,0.68,0.43],[1,0.84,0.57]],planksTile,0,true);
            }
            if(conn(-1,0)){
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0,0.22,0.43],[0.375,0.38,0.57]],planksTile,0,true);
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0,0.68,0.43],[0.375,0.84,0.57]],planksTile,0,true);
            }
            if(conn(0,1)){
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.43,0.22,0.625],[0.57,0.38,1]],planksTile,0,true);
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.43,0.68,0.625],[0.57,0.84,1]],planksTile,0,true);
            }
            if(conn(0,-1)){
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.43,0.22,0],[0.57,0.38,0.375]],planksTile,0,true);
              emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.43,0.68,0],[0.57,0.84,0.375]],planksTile,0,true);
            }
            continue;
          }
          if(def.model==='ladder'){
            const dir=meta&3;
            const lb = dir===0 ? [[0.06,0,0.88],[0.94,1,0.98]]
                     : dir===1 ? [[0.06,0,0.02],[0.94,1,0.12]]
                     : dir===2 ? [[0.88,0,0.06],[0.98,1,0.94]]
                     :           [[0.02,0,0.06],[0.12,1,0.94]];
            emitSubBox(lx,ly,lz,wx,y,wz,def,lb,ladderTile,0,true);
            continue;
          }
          if(def.model==='keg'){
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.14,0,0.14],[0.86,0.90,0.86]],undefined,0,true);
            continue;
          }
          if(def.model==='bed'){
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.02,0,0.02],[0.98,0.32,0.98]],undefined,0,true);
            continue;
          }
          if(def.model==='tombstone'){
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.12,0,0.28],[0.88,0.16,0.72]],graniteTile,0,true);
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.22,0.16,0.40],[0.78,0.92,0.60]],undefined,0,true);
            continue;
          }
          if(def.model==='campfire'){
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.06,0,0.32],[0.94,0.22,0.68]],undefined,0,true);
            emitSubBox(lx,ly,lz,wx,y,wz,def,[[0.32,0,0.06],[0.68,0.22,0.94]],undefined,0,true);
            emitCross(opaque, lx,ly,lz, fireTile, 0.72, 0.12, 0.96, 128, self.getSky(wx,y,wz), self.getBlk(wx,y,wz));
            any=true;
            continue;
          }
          if(def.model==='cross'){
            const tile=B.faceTile(def,4);
            let flags=16;
            if(def.en==='tall_grass'||def.en==='rye') flags|=32;
            emitCross(opaque, lx,ly,lz, tile, 1.0, 0, 1.0, flags, self.getSky(wx,y,wz), self.getBlk(wx,y,wz));
            any=true;
            continue;
          }
          if(def.model==='torch'){
            /* 3D shaft + flame cross; supports floor (meta=0) & 4 wall-mounted tilts (meta=1..4) */
            const wall = meta & 7;
            const ox = wall===1 ? 0.24 : wall===2 ? -0.24 : 0;
            const oz = wall===3 ? 0.24 : wall===4 ? -0.24 : 0;
            const oy = wall ? 0.14 : 0;
            emitCross(opaque, lx+ox, ly+oy, lz+oz, torchTile, 0.44, 0.0, 0.92, 128, self.getSky(wx,y,wz), self.getBlk(wx,y,wz));
            any=true;
            continue;
          }
        }
      }
    }
    if(!any) return {empty:true};
    if(this.lightQueue.length) this.lightDirtyChunks.add(cx+','+cz);
    return {opaque, water};
  }
}

function emitCross(buf, lx,ly,lz, tile, size, y0f, y1f, flags, sky, blk){
  const hw=size*0.5;
  const c=lx+0.5, czz=lz+0.5;
  const yy0=Math.round((ly+y0f)*8), yy1=Math.round((ly+y1f)*8);
  const putQ=(ax,az,bx,bz)=>{
    const base=buf.len/20;
    const pts=[[ax,yy0,az],[bx,yy0,bz],[bx,yy1,bz],[ax,yy1,az]];
    for(let k=0;k<4;k++){
      buf.ensure(20);
      const d=buf.data,o=buf.len;
      const px=Math.max(0, Math.round(pts[k][0]*16)), py=Math.max(0, pts[k][1]), pz=Math.max(0, Math.round(pts[k][2]*16));
      d[o]=px&255; d[o+1]=(px>>8)&255;
      d[o+2]=py&255; d[o+3]=(py>>8)&255;
      d[o+4]=pz&255; d[o+5]=(pz>>8)&255;
      d[o+6]=tile&255; d[o+7]=(tile>>8)&255;
      d[o+8]=4|16|(flags&0xE0);
      d[o+9]=k===1||k===2?255:0; d[o+10]=k>=2?255:0;
      d[o+11]=255;d[o+12]=255;d[o+13]=255;d[o+14]=255;
      d[o+15]=(sky&15)|((sky&15)<<4); d[o+16]=d[o+15];
      d[o+17]=(blk&15)|((blk&15)<<4); d[o+18]=d[o+17];
      d[o+19]=0;
      buf.len+=20;
    }
    buf.ensureIdx(12);
    const a=buf.inds;
    a[buf.icount++]=base;a[buf.icount++]=base+1;a[buf.icount++]=base+2;
    a[buf.icount++]=base;a[buf.icount++]=base+2;a[buf.icount++]=base+3;
    a[buf.icount++]=base;a[buf.icount++]=base+2;a[buf.icount++]=base+1;
    a[buf.icount++]=base;a[buf.icount++]=base+3;a[buf.icount++]=base+2;
    buf.vcount+=4;
  };
  putQ(c-hw, czz-hw, c+hw, czz+hw);
  putQ(c-hw, czz+hw, c+hw, czz-hw);
}

W.World = World;
W.MeshBuf = MeshBuf;
})();

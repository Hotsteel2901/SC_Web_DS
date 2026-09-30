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
/* Layout of a packed light-queue entry: 21 bits for each horizontal axis,
   7 bits for y (HEIGHT is 128). Kept in a plain number, so the whole packing
   stays an exact integer below 2^53. */
const LP_HALF = 1<<20, LP_AXIS = 1<<21, LP_Y = 1<<7;

B.boxes = B.defs.map(d=>{
  switch(d.model){
    case 'none': return [];
    case 'slab': return [[0,0,0,1,0.5,1]];
    case 'layer': return [[0,0,0,1,0.125,1]];
    case 'stairs': return [[0,0,0,1,0.5,1],[0,0.5,0,1,1,0.5]];
    case 'campfire': return [[0,0,0,1,0.25,1]];
    case 'cross': case 'torch': return [];
    default: return d.solid ? [[0,0,0,1,1,1]] : [];
  }
});
B.isOpaque = id=> id!==0 && B.defs[id].opaque;
B.isLiquid = id=> id!==0 && !!B.defs[id].liquid;
B.isSolid = id=> id!==0 && B.defs[id].solid && !B.defs[id].liquid;
B.blockLight = id=> id===0?0:(B.defs[id].light||0);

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
    this.meshQueue = [];
    this.genQueue = [];
    this.time = 0;
    this.dayTime = 0.30;
    this.weather = {type:1, raining:false, snowing:false, intensity:0, timer: 600, target:0};
    this.pendingLights = [];
    /* Deferred light propagation. generateChunk() used to run seedLight() ->
       flushLight() as one synchronous flood fill, which was the single biggest
       source of the "hitch every time terrain loads" complaint: the cost of a
       chunk is unbounded, so a per-frame chunk *count* budget could never
       prevent it. Instead the light queue is drained incrementally, a slice
       per frame, with a time budget. */
    this.lightQueue = [];
    this._lightHead = 0;
    this.lightCarry = [];
    this.lightDirtyChunks = new Set();
    this.reseedChunks = new Set();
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

  /* Light queue entries are packed as exact doubles, not int32 bit fields.
     The bitwise version spent 10 bits per axis, so it only round-tripped world
     coords in [-512,511]: outside that window every seed decoded to a wrong
     position, and the chunk that owned it never received its sunlight — the
     whole world past 512 blocks went pitch black. With doubles each axis gets
     21 bits (±1048575 blocks, i.e. ±64k chunks) and the packed value stays an
     exact integer below 2^53. */
  packLight(x,y,z){ return ((x+LP_HALF)*LP_AXIS + (z+LP_HALF))*LP_Y + y; }
  unpackX(p){ return Math.floor(p/(LP_AXIS*LP_Y))-LP_HALF; }
  unpackY(p){ return p%LP_Y; }
  unpackZ(p){ return Math.floor(p/LP_Y)%LP_AXIS-LP_HALF; }

  generateChunk(c){
    if(c.generated) return;
    const data = this.gen.generate(c.cx, c.cz, c.blocks);
    c.heights.set(data.heights);
    c.biomes.set(data.biomes);
    const em = this.editsByChunk.get(c.cx+','+c.cz);
    if(em) for(const [i,v] of em) c.blocks[i] = v;
    c.generated = true;
    this.seedLight(c);
    this.reseedChunks.add(c.cx+','+c.cz);
    /* remember which chunk the queued seeds belong to, so once the deferred
       light has settled we can rebuild its mesh (and its neighbours') with the
       final light values instead of the half-propagated ones */
    this.lightDirtyChunks.add(c.cx+','+c.cz);
    this.markNeighborsDirty(c.cx,c.cz);
    this.scheduleMesh(c.cx,c.cz);
  }

  /* Called from the streaming scheduler once the light queue has drained.
     First re-admits the light that was lost while a chunk did not exist yet
     (see reseedFromNeighbors) — deliberately *here* rather than right after
     generateChunk, because by now the new chunk has lit itself and the filter
     can skip the border cells it already lights brighter; run against a still
     dark chunk it would re-queue every lit border cell. Then re-queues the
     sections that were meshed from unsettled light. */
  flushLightDirty(){
    if(this.reseedChunks.size){
      for(const k of this.reseedChunks){
        const i=k.indexOf(',');
        const c=this.chunkAt(+k.slice(0,i),+k.slice(i+1));
        if(c && c.generated) this.reseedFromNeighbors(c);
      }
      this.reseedChunks.clear();
      /* the re-seeded cells are queued again, so this pass has more light to
         settle and the sections below are rebuilt on the next settle */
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

  seedLight(c){
    let q=this.pendingLights;
    q.length=0;
    const x0=c.cx*CH, z0=c.cz*CH;
    for(let z=0;z<CH;z++) for(let x=0;x<CH;x++){
      const top=this.idx(x,HH-1,z);
      if(c.blocks[top]===0){ c.sky[top]=15; q.push(this.packLight(x0+x,HH-1,z0+z)); }
      for(let yy=0; yy<HH; yy++){
        const id=c.blocks[this.idx(x,yy,z)];
        if(id && (B.defs[id].light||0)>0){
          c.blk[this.idx(x,yy,z)] = B.defs[id].light;
          q.push(this.packLight(x0+x,yy,z0+z));
        }
      }
    }
    /* hand the seeds to the deferred drain instead of flooding synchronously */
    this.enqueueLights(q);
    q.length=0;
  }

  /* Re-admit the light that was lost while this chunk did not exist yet.
     Propagation into a chunk that has not been generated is dropped (there is
     no array to write to), and the deferred queue never revisits it — so a
     chunk streaming in next to lit terrain keeps its caves and overhangs pitch
     black forever, until something re-dirties it. Re-seeding is cheap because
     the four border planes are filtered against the new chunk: a cell is only
     queued when its light would actually raise the value on the other side,
     which in open terrain filters out essentially everything (both sides are
     already 15). Light from a diagonal neighbour arrives transitively, since it
     had already settled into the side chunk we do read. */
  reseedFromNeighbors(c){
    const q=[];
    const x0=c.cx*CH, z0=c.cz*CH, CHH=CH*CH;
    for(let d=0;d<4;d++){
      const dx=d===0?-1:(d===1?1:0), dz=d===2?-1:(d===3?1:0);
      const nc=this.chunkAt(c.cx+dx,c.cz+dz);
      if(!nc||!nc.generated) continue;
      const ncx0=nc.cx*CH, ncz0=nc.cz*CH;
      /* the neighbour column that sits against c, and (fixing the other axis)
         the column inside c that it feeds; both walk the full height */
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
        /* the step being re-admitted is the lateral one, so the straight-down
           shortcut of drainLights() does not apply to this test */
        const cost=(id!==0 && B.defs[id].liquid) ? 2 : 1;
        if(nsky>1 && nsky-cost>c.sky[ti]) q.push(this.packLight(nx,y,nz));
        else if(nblk>1 && nblk-cost>c.blk[ti]) q.push(this.packLight(nx,y,nz));
      }
    }
    if(q.length) this.enqueueLights(q);
  }

  /* Append seeds to the deferred light queue. */
  enqueueLights(list){
    const lq=this.lightQueue;
    for(let i=0;i<list.length;i++) lq.push(list[i]);
  }

  /* Drain the light queue for at most `budgetMs` milliseconds. Called once per
     frame from the streaming scheduler, so terrain light always settles within
     a few frames instead of stalling the frame that generated the chunk.
     Neighbour access is resolved against the carrying chunk's flat arrays with
     a cached chunk reference, which removes ~8 Map lookups per visited cell
     versus going through getSky/getBlk/setSkyRaw/setBlkRaw. */
  drainLights(budgetMs){
    const lq=this.lightQueue;
    if(!lq.length) return 0;
    const t0=performance.now();
    const CH_=CH, HH_=HH;
    let work=0;
    while(lq.length){
      if(performance.now()-t0 > budgetMs) break;
      /* bounded inner batch keeps the clock check cheap */
      for(let k=0;k<64 && lq.length;k++){
        const p=lq.pop();
        const x=this.unpackX(p), y=this.unpackY(p), z=this.unpackZ(p);
        /* cache the owning chunk + local coords for this cell.
           Math.floor, not |0: truncation is only equal to floor for positive
           values, so every negative world coord resolved to the neighbouring
           chunk (and a negative local index), which silently wrote light into
           unrelated cells and left the whole negative half of the world dark. */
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

  /* True while deferred lighting still has work queued. Terrain sections
     affected by pending light are re-queued once it settles. */
  lightsPending(){ return this.lightQueue.length>0; }

  addLight(x,y,z,skyVal,blkVal){
    let q=this.pendingLights;
    if(skyVal!==undefined && skyVal>this.getSky(x,y,z)){ this.setSkyRaw(x,y,z,skyVal); q.push(this.packLight(x,y,z)); }
    if(blkVal!==undefined && blkVal>this.getBlk(x,y,z)){ this.setBlkRaw(x,y,z,blkVal); q.push(this.packLight(x,y,z)); }
    if(q.length) this.flushLight(q);
  }

  costFor(id){ return (id!==0 && B.defs[id].liquid) ? 2 : 1; }
  flushLight(q){
    let guard = 0;
    while(q.length){
      if(++guard > 4000000) break;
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
        if(sky>1){
          let v = (f===3 && sky===15 && id===0) ? 15 : sky-cost;
          if(v>this.getSky(nx,ny,nz)){ this.setSkyRaw(nx,ny,nz,v); q.push(this.packLight(nx,ny,nz)); }
        }
        if(blk>1){
          const v=blk-cost;
          if(v>this.getBlk(nx,ny,nz)){ this.setBlkRaw(nx,ny,nz,v); q.push(this.packLight(nx,ny,nz)); }
        }
      }
    }
  }

  relightArea(x,y,z){
    const r=16;
    const q=this.pendingLights;
    q.length=0;
    for(let dz=-r;dz<=r;dz+=4) for(let dx=-r;dx<=r;dx+=4) for(let dy=-r;dy<=r;dy+=4){
      const xx=x+dx, yy=y+dy, zz=z+dz;
      if(yy<0||yy>=HH) continue;
      if(this.getSky(xx,yy,zz)>0) q.push(this.packLight(xx,yy,zz));
      if(this.getBlk(xx,yy,zz)>0) q.push(this.packLight(xx,yy,zz));
    }
    this.flushLight(q);
  }

  setBlock(x,y,z,id,silent){
    if(y<0||y>=HH) return false;
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return false;
    const i=this.idx(x-cx*CH,y,z-cz*CH);
    const old=c.blocks[i];
    if(old===id) return false;
    c.blocks[i]=id;
    c.empty[y/SEC|0] = false;
    if(!silent){
      this.edits.set(x+','+y+','+z, id);
      const ck=cx+','+cz;
      let em=this.editsByChunk.get(ck);
      if(!em){ em=new Map(); this.editsByChunk.set(ck, em); }
      em.set(i, id);
      this.clearLightAt(x,y,z);
      const ns=[];
      if(id!==0 && (B.defs[id].light||0)>0){ c.blk[i]=B.defs[id].light; ns.push(this.packLight(x,y,z)); }
      for(let f=0;f<6;f++){
        const n=FACES[f].n;
        const nx=x+n[0],ny=y+n[1],nz=z+n[2];
        if(this.getSky(nx,ny,nz)>0) ns.push(this.packLight(nx,ny,nz));
        if(this.getBlk(nx,ny,nz)>0) ns.push(this.packLight(nx,ny,nz));
      }
      if(ns.length){ this.pendingLights=ns; this.flushLight(this.pendingLights); this.pendingLights=[]; }
    }
    this.markBlockDirty(x,y,z);
    this.flushEdit(cx,cz,x,y,z);
    return true;
  }
  flushEdit(cx,cz,x,y,z){
    const c=this.chunkAt(cx,cz);
    if(!c || !c.generated || !this.canMesh(c)) return;
    const s=Math.max(0,Math.min(NSEC-1, y/SEC|0));
    if(c.dirty[s]) this.rebuildSection(cx,cz,s);
  }
  rebuildSection(cx,cz,s){
    const c=this.chunkAt(cx,cz);
    if(!c || !c.generated || !this.canMesh(c)) return;
    c.dirty[s]=false; c.queued[s]=false;
    const mesh=this.buildMesh(cx,cz,s);
    if(mesh && SC.R && SC.R.uploadSection) SC.R.uploadSection(cx,cz,s,mesh);
    c.meshes[s]=mesh||null;
  }
  clearLightAt(x,y,z){
    const v=this.getSky(x,y,z);
    this.setSkyRaw(x,y,z,0);
    this.setBlkRaw(x,y,z,0);
    if(v>0) this.relightArea(x,y,z);
  }

  raycast(ox,oy,oz, dx,dy,dz, maxDist, hitLiquid, skipPlants){
    let x=Math.floor(ox), y=Math.floor(oy), z=Math.floor(oz);
    const stepX=dx>0?1:-1, stepY=dy>0?1:-1, stepZ=dz>0?1:-1;
    const tDX=Math.abs(1/dx), tDY=Math.abs(1/dy), tDZ=Math.abs(1/dz);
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
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return W.SEA;
    let y=HH-1;
    for(; y>0; y--){ const id=c.blocks[this.idx(x-cx*CH,y,z-cz*CH)]; if(id>0 && B.defs[id].solid && !B.defs[id].liquid) return y; }
    return 0;
  }
  highestAt(x,z,includeLiquid){
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return -1;
    for(let y=HH-1;y>=0;y--){
      const id=c.blocks[this.idx(x-cx*CH,y,z-cz*CH)];
      if(id>0 && (includeLiquid || !B.defs[id].liquid)) return y;
    }
    return -1;
  }
  biomeAt(x,z){
    const cx=Math.floor(x/CH), cz=Math.floor(z/CH);
    const c=this.chunks.get(this.key(cx,cz));
    if(!c||!c.generated) return 2;
    return c.biomes[((z-cz*CH)<<4)|(x-cx*CH)];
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
    const opaque=new MeshBuf(), water=new MeshBuf();
    const x0=cx*CH, z0=cz*CH;
    const self=this;
    let any=false;
    function put(buf, px,py,pz, tile, u, v, face, ao, sky, blk, tint, flags){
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
    function tri(buf, base, flip){
      buf.ensureIdx(6);
      const a=buf.inds;
      if(flip){ a[buf.icount++]=base; a[buf.icount++]=base+2; a[buf.icount++]=base+1; a[buf.icount++]=base; a[buf.icount++]=base+3; a[buf.icount++]=base+2; }
      else { a[buf.icount++]=base; a[buf.icount++]=base+1; a[buf.icount++]=base+2; a[buf.icount++]=base; a[buf.icount++]=base+2; a[buf.icount++]=base+3; }
      buf.vcount+=4;
    }
    /* Light samples are packed into an int (sky<<5 | blk<<1 | opaque) with -1
       for "outside the loaded world", so the inner loop neither allocates a
       small object per sample nor repeats voxel lookups. */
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
      /* the four corners only ever read the 3x3 neighbourhood of the face's
         outer cell, so sample those nine cells once instead of 17 times */
      const cid=self.getBlock(nx,ny,nz);
      const S=[
        sampleLight(nx-ux-vx, ny-uy-vy, nz-uz-vz),   /* -u -v */
        sampleLight(nx-vx,    ny-vy,    nz-vz),      /*    -v */
        sampleLight(nx+ux-vx, ny+uy-vy, nz+uz-vz),   /* +u -v */
        sampleLight(nx-ux,    ny-uy,    nz-uz),      /* -u    */
        cid<0 ? -1 : ((self.getSky(nx,ny,nz)<<5)|(self.getBlk(nx,ny,nz)<<1)|((cid!==0 && B.defs[cid].opaque)?1:0)),
        sampleLight(nx+ux,    ny+uy,    nz+uz),      /* +u    */
        sampleLight(nx-ux+vx, ny-uy+vy, nz-uz+vz),   /* -u +v */
        sampleLight(nx+vx,    ny+vy,    nz+vz),      /*    +v */
        sampleLight(nx+ux+vx, ny+uy+vy, nz+uz+vz)    /* +u +v */
      ];
      const DEF=15<<5;
      for(let k=0;k<4;k++){
        const du=DUS[k], dv=DVS[k];
        let s0=S[4];
        let s1=S[4+du];                    /* neighbour +/- u   */
        let s2=S[(dv+1)*3+1];              /* neighbour +/- v   */
        let s3=S[(dv+1)*3+(du+1)];         /* neighbour +/- u +/- v */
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
          cu?255:0, cv?255:0, face, [hs[0],hs[1],hs[2],hs[3]], lsky, lblk, 0, flags);
      }
      tri(buf, base, face===0 || face===1);
    };
    const emitCube=(lx,ly,lz, wx,wy,wz,id,def, box, skipMask)=>{
      const min=box[0], max=box[1];
      for(let f=0;f<6;f++){
        if(skipMask && (skipMask&(1<<f))) continue;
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
        const tile=B.faceTile(def,f);
        emitFace(opaque, lx,ly,lz, wx,wy,wz, f, min, max, tile, flags);
      }
    };
    for(let ly=0; ly<y1-y0; ly++){
      const y=y0+ly;
      for(let lz=0; lz<CH; lz++){
        for(let lx=0; lx<CH; lx++){
          const id=c.blocks[this.idx(lx,y,lz)];
          if(id===0) continue;
          const def=B.defs[id];
          const wx=x0+lx, wz=z0+lz;
          if(def.model==='liquid'){
            if(def.en!=='water'){ emitCube(lx,ly,lz,wx,y,wz,id,def,[[0,0,0],[1,1,1]]); continue; }
            const top = self.getBlock(wx,y+1,wz)!==id;
            const min=[0,0,0], max=[1,top?0.875:1,1];
            for(let f=0;f<6;f++){
              const F=FACES[f];
              const nb=self.getBlock(wx+F.n[0],y+F.n[1],wz+F.n[2]);
              if(nb===id) continue;
              if(nb!==0 && B.defs[nb].opaque) continue;
              emitFace(water, lx,ly,lz, wx,y,wz, f, min, max, B.faceTile(def,f), 8|(f===2?8:0));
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
            emitCube(lx,ly,lz,wx,y,wz,id,def,[[0,0,0],[1,1,1]]);
            continue;
          }
          if(def.model==='slab'||def.model==='layer'){
            const h=def.model==='slab'?0.5:0.125;
            emitCube(lx,ly,lz,wx,y,wz,id,def,[[0,0,0],[1,h,1]]);
            continue;
          }
          if(def.model==='stairs'){
            emitCube(lx,ly,lz,wx,y,wz,id,def,[[0,0,0],[1,0.5,1]]);
            emitCube(lx,ly,lz,wx,y,wz,id,def,[[0,0.5,0],[1,1,0.5]]);
            continue;
          }
          if(def.model==='campfire'){
            const logTile=B.addTile('campfire_log');
            const fireTile=B.addTile('fire');
            emitCube(lx,ly,lz,wx,y,wz,id,def,[[0.05,0,0.3],[0.95,0.22,0.7]]);
            emitCube(lx,ly,lz,wx,y,wz,id,def,[[0.3,0,0.05],[0.7,0.22,0.95]]);
            emitCross(opaque, lx,ly,lz, fireTile, 0.65, 0.1, 0.95, 128, self.getSky(wx,y,wz), self.getBlk(wx,y,wz));
            continue;
          }
          if(def.model==='cross'){
            const tile=B.faceTile(def,4);
            let flags=16;
            if(def.en==='tall_grass'||def.en==='rye') flags|=32;
            emitCross(opaque, lx,ly,lz, tile, 1.0, 0, 1.0, flags, self.getSky(wx,y,wz), self.getBlk(wx,y,wz));
            continue;
          }
          if(def.model==='torch'){
            const tile=B.addTile('torch');
            emitCross(opaque, lx,ly,lz, tile, 0.38, 0.0, 0.95, 128, self.getSky(wx,y,wz), self.getBlk(wx,y,wz));
            continue;
          }
        }
      }
    }
    if(!any) return {empty:true};
    /* Vertex lighting is baked here. If the deferred light queue is still
       draining, these values are only half-propagated — and the section is left
       permanently dark, because a neighbour generated a frame later re-meshes it
       *before* the light it spills over has landed, while flushLightDirty() only
       re-queues the chunk that was just generated. Registering every section
       built while light is pending closes that window: once the queue drains,
       flushLightDirty() rebuilds it with the settled values. */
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
      const px=Math.round(pts[k][0]*16), py=pts[k][1], pz=Math.round(pts[k][2]*16);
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

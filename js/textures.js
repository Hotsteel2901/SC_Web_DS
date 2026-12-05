(function(){
'use strict';
const SC = window.SC;
const U = SC.U, B = SC.B;
const TJ = SC.TJ = {pixels:{}, height:{}, mat:null, names:[], layer:{}, iconCache:{}, s:64};

TJ.init = function(){
  B.addTile('fire');
  B.addTile('ember');
  for(const d of B.defs){
    for(let f=0; f<6; f++) B.faceTile(d, f);
  }
  for(const n of B.texNames) TJ.gen(n);
  const iconNames = Object.keys(B.items).map(id=>B.items[id].icon);
  for(const n of iconNames) TJ.gen(n);
  const extra = [
    'mob_cow_brown','mob_cow_black','mob_boar','mob_bear_brown','mob_bear_black','mob_bear_polar',
    'mob_wolf','mob_duck','mob_horse','mob_shark','mob_fish',
    'mob_deer','mob_sheep','mob_camel','mob_tiger','mob_ostrich','mob_seagull','mob_hyena','mob_werewolf',
    'pl_head','pl_skin','pl_cloth','pl_armor','pl_leather','pl_fur'
  ];
  for(const n of extra) TJ.gen(n);
  TJ.allNames = B.texNames.concat(iconNames.filter(n=>B.texNames.indexOf(n)<0)).concat(extra);
  TJ.allNames = TJ.allNames.filter((n,i,a)=>a.indexOf(n)===i && n);
  TJ.allNames.forEach((n,i)=> TJ.layer[n]=i);
  TJ.genAll();
};

TJ.hash = function(s){ let h=2166136261; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0; };

function set(d,x,y,r,g,b,a){ const i=(((y&63)<<6)+(x&63))<<2; d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=a===undefined?255:a; }
function clear(d){ d.fill(0); }
function fill(d,r,g,b,a){ for(let i=0;i<4096;i++){ d[i*4]=r;d[i*4+1]=g;d[i*4+2]=b;d[i*4+3]=a===undefined?255:a; } }
function shade(v,f){ v=Math.round(v*(f===undefined?1:f)); return v<0?0:v>255?255:v; }
function tnoise(seed,g,x,y){
  const fx=x/64*g, fy=y/64*g;
  let ix=Math.floor(fx), iy=Math.floor(fy);
  const sx=U.smooth(fx-ix), sy=U.smooth(fy-iy);
  const wr=a=>((a%g)+g)%g;
  const h=(a,b)=>U.hash2(wr(a),wr(b),seed);
  const n00=h(ix,iy), n10=h(ix+1,iy), n01=h(ix,iy+1), n11=h(ix+1,iy+1);
  return U.lerp(U.lerp(n00,n10,sx), U.lerp(n01,n11,sx), sy);
}
function fbm(seed,x,y,oct){
  let a=0.5, f=2, s=0, n=0;
  for(let i=0;i<(oct||4);i++){ s+=a*tnoise(seed+i*17, f, x, y); n+=a; a*=0.5; f*=2; }
  return s/n;
}
function px2(d,x,y,r,g,b,a){ if(x<0||y<0||x>63||y>63) return; set(d,x|0,y|0,r,g,b,a); }
function rect(d,x0,y0,x1,y1,r,g,b,a){
  const xa=Math.max(0,x0|0), xb=Math.min(63,x1|0), ya=Math.max(0,y0|0), yb=Math.min(63,y1|0);
  for(let y=ya;y<=yb;y++) for(let x=xa;x<=xb;x++) set(d,x,y,r,g,b,a);
}
function hline(d,x0,x1,y,r,g,b,a){ if(y<0||y>63) return; for(let x=Math.max(0,x0|0);x<=Math.min(63,x1|0);x++) set(d,x,y|0,r,g,b,a); }
function vline(d,x,y0,y1,r,g,b,a){ if(x<0||x>63) return; for(let y=Math.max(0,y0|0);y<=Math.min(63,y1|0);y++) set(d,x|0,y,r,g,b,a); }
function tintedNoise(d,H,seed,c0,c1,amp,oct,heightAmp){
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const n = fbm(seed,x,y,oct||4);
    const n2 = tnoise(seed+91,24,x,y);
    let t = (n*0.80+n2*0.20)*amp + (1-amp)*0.5;
    t = U.clamp(t,0,1);
    px2(d,x,y, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t), 255);
    H[y*64+x] = 0.5 + (t-0.5)*(heightAmp||1);
  }
}
function speckle(d,seed,n,colors,smin,smax){
  const rng = U.mulberry32(seed);
  n = Math.round(n*0.45);
  for(let i=0;i<n;i++){
    const x=(rng()*64)|0, y=(rng()*64)|0, s=smin+rng()*(smax-smin);
    const c=colors[(rng()*colors.length)|0];
    rect(d,Math.round(x-s/2),Math.round(y-s/2),Math.round(x+s/2),Math.round(y+s/2),c[0],c[1],c[2],255);
  }
}
/* Fixed oreTex: proper shade(c, f) call + crisp mineral veins with dark host crevices */
function oreTex(base, seed, blob, edge, gems){
  return function(d,H,rng){
    TEX[base](d,H,rng);
    const R = U.mulberry32(seed);
    for(let i=0;i<9;i++){
      const cx = 6 + ((R()*52)|0), cy = 6 + ((R()*52)|0);
      const rx = 3.2 + R()*4.2, ry = 2.6 + R()*3.6;
      const ang = R()*3.14159;
      const ca=Math.cos(ang), sa=Math.sin(ang);
      const rad = Math.ceil(Math.max(rx,ry))+2;
      for(let dy=-rad;dy<=rad;dy++) for(let dx=-rad;dx<=rad;dx++){
        const lx = dx*ca - dy*sa, ly = dx*sa + dy*ca;
        const dist = Math.hypot(lx/rx, ly/ry);
        if(dist > 1.18) continue;
        const px = (cx+dx)&63, py = (cy+dy)&63;
        if(dist > 0.96){
          /* subtle dark rock seam framing the mineral pocket */
          const idx=(py*64+px)*4;
          d[idx]=shade(d[idx],0.68); d[idx+1]=shade(d[idx+1],0.68); d[idx+2]=shade(d[idx+2],0.68);
          H[py*64+px]=0.35;
          continue;
        }
        const facet = 0.72 + 0.36*Math.cos((dx*1.1 - dy*0.9) + i);
        const col = dist > 0.72 ? edge : blob;
        set(d, px, py, shade(col[0], facet), shade(col[1], facet), shade(col[2], facet), 255);
        H[py*64+px] = 0.86 - dist*0.24;
      }
      if(gems){
        for(let k=0;k<4;k++){
          const gx=((cx + (R()*2-1)*rx*0.6)|0)&63, gy=((cy + (R()*2-1)*ry*0.6)|0)&63;
          set(d,gx,gy,gems[0],gems[1],gems[2],255);
          H[gy*64+gx]=0.96;
        }
      }
    }
  };
}
const TEX = {};
function def(name, fn, rough, metal){ TEX[name]=fn; TJ.meta = TJ.meta||{}; TJ.meta[name]=[rough===undefined?0.92:rough, metal||0]; }
function E(name, fn, rough, metal){ def(name, fn, rough, metal); }

def('missing',(d)=>{ for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const c=(((x>>3)+(y>>3))&1)?[255,0,255]:[30,30,30]; px2(d,x,y,c[0],c[1],c[2],255);} });

/* Granite: iconic SC2 speckled crystalline grey stone */
def('granite',(d,H,rng)=>{
  tintedNoise(d,H,TJ.hash('granite'),[90,89,93],[146,144,142],0.85,4,1.9);
  const R=U.mulberry32(711);
  for(let i=0;i<260;i++){
    const x=(R()*64)|0, y=(R()*64)|0;
    const t=R();
    const c = t<0.4 ? [72,72,76] : t<0.8 ? [164,162,158] : [132,126,120];
    set(d,x,y,c[0],c[1],c[2],255);
    if(R()<0.35) set(d,(x+1)&63,y,c[0],c[1],c[2],255);
  }
  for(let i=0;i<4;i++){
    let x=(R()*64)|0, y=(R()*64)|0;
    for(let k=0;k<18;k++){
      set(d,x&63,y&63,76,75,78,255);
      H[(y&63)*64+(x&63)]=0.35;
      x+=(R()<0.7?1:0); y+=((R()*3)|0)-1;
    }
  }
});

/* Grass top: rich organic meadow turf with layered blades & earthy undertone */
def('grass_top',(d,H,rng)=>{
  tintedNoise(d,H,777,[74,116,48],[124,174,78],0.95,5,1.7);
  const r=U.mulberry32(551);
  for(let i=0;i<300;i++){
    const x=(r()*64)|0, y=(r()*64)|0;
    const kind=r();
    const c=kind<0.45?[56,92,36]:kind<0.82?[136,188,88]:[104,148,62];
    const len=1+((r()*2)|0);
    for(let k=0;k<len;k++) set(d,(x+k)&63,y, c[0],c[1],c[2],255);
    H[(y&63)*64+(x&63)]=kind<0.45?0.45:0.88;
  }
  speckle(d,913,55,[[50,84,32],[152,202,98],[88,136,54]],1,2);
});

/* Dirt: warm SC2 earth loam with crisp pebbles & soil clumps */
def('dirt',(d,H,rng)=>{
  tintedNoise(d,H,1234,[84,58,36],[128,92,58],0.92,4,1.9);
  const R=U.mulberry32(223);
  for(let i=0;i<220;i++){
    const x=(R()*64)|0, y=(R()*64)|0, t=R();
    const c=t<0.38?[64,44,26]:t<0.75?[140,104,68]:[118,112,102];
    set(d,x,y,c[0],c[1],c[2],255);
    if(t>=0.75){ set(d,(x+1)&63,y,106,100,92,255); H[y*64+x]=0.82; }
  }
  speckle(d,222,55,[[72,50,30],[138,100,64],[62,42,24]],1,2.5);
});

/* Grass side: rich dirt with organic overhanging turf fringe */
def('grass_side',(d,H,rng)=>{
  TEX.dirt(d,H,rng);
  const r2=U.mulberry32(99);
  for(let x=0;x<64;x++){
    const wave = Math.round(Math.sin(x*0.35)*2.5 + Math.cos(x*0.9)*1.5);
    const h = U.clamp(9 + wave + ((r2()*5)|0), 6, 17);
    for(let y=0;y<h;y++){
      const t=y/h;
      const g=tnoise(401,16,x,y);
      const rr=U.lerp(74,94,t)+g*14, gg=U.lerp(126,154,t)+g*20, bb=U.lerp(48,58,t)+g*8;
      set(d,x,y, shade(rr,1), shade(gg,1), shade(bb,1), 255);
      H[y*64+x]=0.88 - t*0.18;
    }
    /* dark shadow directly beneath overhanging grass lip */
    if(h<62){
      const idx=(h*64+x)*4;
      d[idx]=shade(d[idx],0.62); d[idx+1]=shade(d[idx+1],0.62); d[idx+2]=shade(d[idx+2],0.62);
      H[h*64+x]=0.32;
    }
  }
});

def('bedrock',(d,H,rng)=>{
  tintedNoise(d,H,31,[34,34,38],[76,76,82],0.95,3,2.5);
  speckle(d,32,120,[[22,22,25],[94,94,100],[16,16,18]],2,5);
});
def('basalt',(d,H,rng)=>{
  tintedNoise(d,H,88,[36,38,44],[68,70,78],0.85,3,2.2);
  const r2=U.mulberry32(89);
  for(let i=0;i<8;i++){
    const x=(r2()*64)|0;
    for(let y=0;y<64;y++){
      const xx=(x+((Math.sin(y*0.18+i)*1.5)|0))&63;
      set(d,xx,y,26,28,34,255);
      H[y*64+xx]=0.30;
    }
  }
});

/* Cobblestone: authentic interlocked rough stone blocks with crisp mortar joints */
def('cobblestone',(d,H,rng)=>{
  fill(d,54,52,50);
  H.fill(0.22);
  const R=U.mulberry32(444);
  const rows=4;
  for(let row=0;row<rows;row++){
    const y0=row*16, y1=y0+15;
    let x= (row&1)?-8:0;
    while(x<64){
      const w=14+((R()*10)|0);
      const base=96+R()*44;
      const tintR=0.96+R()*0.08, tintG=0.96+R()*0.07, tintB=0.95+R()*0.09;
      for(let yy=y0+1;yy<=y1-1;yy++){
        const dy = Math.min(yy-(y0+1), (y1-1)-yy);
        for(let xx=x+1;xx<x+w-1;xx++){
          const dx = Math.min(xx-(x+1), (x+w-2)-xx);
          if(dx===0 && dy===0) continue;
          const px=xx&63, py=yy&63;
          const n=fbm(446+row*7, px, py, 3);
          const edgeBevel = Math.min(1, (Math.min(dx,dy)+0.6)/3.2);
          const lit = (yy<y0+4 ? 1.08 : yy>y1-4 ? 0.84 : 1.0);
          const s = base*(0.78+n*0.36)*edgeBevel*lit;
          set(d, px, py, shade(s,tintR), shade(s,tintG), shade(s,tintB), 255);
          H[py*64+px] = 0.42 + edgeBevel*0.48;
        }
      }
      x += w;
    }
  }
  speckle(d,445,45,[[58,56,54],[144,142,138]],1,2);
});

/* Planks: warm SC2 lumber with clear grain, horizontal seams, staggered joints & nails */
def('planks',(d,H,rng)=>{
  const R=U.mulberry32(707);
  for(let y=0;y<64;y++){
    const row=(y>>4), ly=y&15, off=row*13;
    const rowTint = [0.95, 1.03, 0.92, 1.00][row];
    for(let x=0;x<64;x++){
      const g=fbm(700+row, x*0.35+off, y*1.8, 3);
      const streak=Math.sin((y+g*6)*1.4)*0.06;
      const s=(142+g*42+streak*50)*rowTint;
      const bevel = ly===1 ? 1.12 : ly===14 ? 0.85 : 1.0;
      set(d,x,y, shade(s*bevel,0.98), shade(s*bevel,0.74), shade(s*bevel,0.44), 255);
      H[y*64+x]=0.55+g*0.35;
    }
  }
  for(let r=0;r<4;r++){
    hline(d,0,63,r*16, 56,38,22,255);
    for(let x=0;x<64;x++) H[r*16*64+x]=0.22;
    const jx = ((r*23 + 12) % 52) + 6;
    vline(d,jx,r*16+1,r*16+15, 62,42,24,255);
    /* nail heads beside plank joint */
    set(d,(jx-2)&63,r*16+4, 46,42,40,255);
    set(d,(jx-2)&63,r*16+12, 46,42,40,255);
    set(d,(jx+2)&63,r*16+4, 46,42,40,255);
    set(d,(jx+2)&63,r*16+12, 46,42,40,255);
  }
});

function logTex(seed, bark0, bark1, isBirch){
  return function(d,H,rng){
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed, x*1.7, y*0.45, 4);
      const ridge=Math.sin(x*0.65 + g*4.0)*0.5+0.5;
      const s=U.clamp(g*0.65 + ridge*0.35, 0, 1);
      set(d,x,y, U.lerp(bark0[0],bark1[0],s), U.lerp(bark0[1],bark1[1],s), U.lerp(bark0[2],bark1[2],s), 255);
      H[y*64+x]=0.35 + s*0.6;
    }
    const R=U.mulberry32(seed+1);
    if(isBirch){
      /* authentic birch papery lenticel horizontal dashes & knots */
      for(let i=0;i<28;i++){
        const x=(R()*64)|0, y=(R()*64)|0, len=4+((R()*10)|0);
        const dark = 42+((R()*36)|0);
        for(let k=0;k<len;k++){
          const px=(x+k)&63;
          set(d,px,y, dark,dark-2,dark-4,255);
          if(k>1 && k<len-2 && R()<0.45) set(d,px,(y+1)&63, dark+24,dark+22,dark+18,255);
          H[y*64+px]=0.35;
        }
      }
    } else {
      for(let i=0;i<18;i++){
        const x=(R()*64)|0, y=(R()*64)|0, len=10+((R()*26)|0);
        for(let k=0;k<len;k++){
          const px=(x+(((R()*3)|0)-1))&63, py=(y+k)&63;
          set(d,px,py, shade(bark0[0],0.68), shade(bark0[1],0.68), shade(bark0[2],0.68), 255);
          H[py*64+px]=0.25;
        }
      }
    }
  };
}
E('oak_log_side', logTex(11,[68,46,26],[118,86,48],false));
E('birch_log_side', logTex(12,[198,194,182],[232,228,218],true));
E('spruce_log_side', logTex(13,[46,32,20],[84,58,34],false));
E('poplar_log_side', logTex(14,[114,98,68],[162,144,110],false));

function logTop(ringer, barkCol){ return function(d,H,rng){
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const dx=x-31.5, dy=y-31.5;
    const r=Math.hypot(dx,dy);
    if(r>27.5){
      const g=fbm(ringer,x,y,3);
      set(d,x,y, shade(barkCol[0],0.75+g*0.4), shade(barkCol[1],0.75+g*0.4), shade(barkCol[2],0.75+g*0.4), 255);
      H[y*64+x]=0.75;
    } else {
      const ring=Math.sin(r*1.25 + fbm(ringer+5,x,y,2)*2.0)*0.5+0.5;
      const s=0.62+ring*0.38;
      set(d,x,y, shade(162*s+18,1), shade(124*s+12,1), shade(76*s+6,1), 255);
      H[y*64+x]=0.45+ring*0.25;
    }
  }
};}
E('oak_log_top', logTop(21,[82,58,34]));
E('birch_log_top', logTop(22,[208,204,194]));
E('spruce_log_top', logTop(23,[58,42,26]));
E('poplar_log_top', logTop(24,[126,110,78]));

/* Clustered natural foliage */
function leavesTex(seed, c0, c1, holeColor){
  return function(d,H,rng){
    clear(d);
    const R=U.mulberry32(seed+9);
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed,x*1.5,y*1.5,4);
      const g2=tnoise(seed+41,16,x,y);
      const v=g*0.72+g2*0.28;
      if(v<0.36){ H[y*64+x]=0; continue; }
      const t=U.clamp((v-0.34)/0.52,0,1);
      set(d,x,y, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t), 255);
      H[y*64+x]=0.42+t*0.56;
    }
    /* small distinct leaf cluster highlights & twig shadows */
    for(let i=0;i<60;i++){
      const x=(R()*64)|0, y=(R()*64)|0;
      const bright=R()>0.45;
      const c=bright?c1:holeColor;
      set(d,x,y,c[0],c[1],c[2],255);
      set(d,(x+1)&63,y,c[0],c[1],c[2],255);
    }
  };
}
E('oak_leaves', leavesTex(301,[48,92,34],[94,148,56],[30,60,22]));
E('birch_leaves', leavesTex(302,[84,136,56],[144,188,88],[54,90,36]));
E('spruce_leaves', leavesTex(303,[26,68,40],[58,108,64],[16,44,26]));
E('poplar_leaves', leavesTex(304,[68,122,48],[122,172,72],[42,78,30]));

def('water',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(606,x*0.8,y*0.8,4);
    const g2=fbm(607,x*0.4,y*0.4,3);
    const t=g*0.6+g2*0.4;
    px2(d,x,y, U.lerp(28,58,t), U.lerp(92,144,t), U.lerp(164,214,t), 205);
    H[y*64+x]=t;
  }
});
def('magma',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(808,x*1.2,y*1.2,4);
    if(g>0.52){ const t=(g-0.52)/0.48; px2(d,x,y, 255, 118+t*132, 26+t*78, 255); H[y*64+x]=1; }
    else { const t=g/0.52; px2(d,x,y, 52+t*44, 16+t*18, 12+t*10, 255); H[y*64+x]=0.3; }
  }
});
def('sand',(d,H,rng)=>{
  tintedNoise(d,H,909,[198,184,136],[228,214,166],0.78,4,1.1);
  speckle(d,910,75,[[184,168,120],[238,226,182],[168,154,114]],1,2);
});
def('sandstone_top',(d,H,rng)=>{
  tintedNoise(d,H,911,[194,178,132],[224,210,162],0.7,3,0.9);
});
def('sandstone_side',(d,H,rng)=>{
  tintedNoise(d,H,912,[198,182,136],[226,212,164],0.7,3,0.9);
  hline(d,0,63,10, 168,152,108,255); hline(d,0,63,11, 234,220,174,255);
  for(let y=22;y<64;y+=14){ hline(d,0,63,y, 174,158,114,255); hline(d,0,63,y+1, 224,210,164,255); }
});
def('gravel',(d,H,rng)=>{
  tintedNoise(d,H,1010,[102,98,92],[160,154,146],0.95,3,2.0);
  speckle(d,1011,130,[[78,74,70],[150,144,136],[190,184,176],[64,60,56]],1,3);
});
def('clay',(d,H,rng)=> tintedNoise(d,H,1111,[140,146,158],[178,184,196],0.7,3,1.2));
def('glass',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++) px2(d,x,y, 192,224,238, 48);
  for(let i=0;i<64;i++){
    px2(d,i,0,224,242,252,210); px2(d,i,63,224,242,252,210);
    px2(d,0,i,224,242,252,210); px2(d,63,i,224,242,252,210);
    px2(d,i,1,168,204,222,120); px2(d,1,i,168,204,222,120);
  }
  for(let k=0;k<36;k++) px2(d,8+k, 48-k, 240,250,255, 110);
  for(let k=0;k<20;k++) px2(d,30+k, 38-k, 240,250,255, 75);
});
def('framed_glass',(d,H,rng)=>{
  TEX.glass(d,H,rng);
  rect(d,0,0,63,3, 112,80,44,255); rect(d,0,60,63,63,112,80,44,255);
  rect(d,0,0,3,63,112,80,44,255); rect(d,60,0,63,63,112,80,44,255);
  rect(d,30,0,33,63,112,80,44,255); rect(d,0,30,63,33,112,80,44,255);
});
def('ice',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1212,x,y,4);
    px2(d,x,y, U.lerp(148,204,g), U.lerp(202,238,g), U.lerp(236,255,g), 135);
    H[y*64+x]=0.5+g*0.3;
  }
  const R=U.mulberry32(1213);
  for(let i=0;i<16;i++){
    let x=(R()*64)|0,y=(R()*64)|0,a=R()*6.28;
    for(let k=0;k<16;k++){ px2(d,x,y, 232,246,255, 190); x+=Math.cos(a)*1.3; y+=Math.sin(a)*1.3; }
  }
});
def('snow',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1313,x,y,3);
    const v=220+g*30;
    px2(d,x,y, v, v+2, Math.min(255,v+10), 255);
    H[y*64+x]=0.6+g*0.3;
  }
});
def('snow_block',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1314,x,y,3);
    const v=224+g*26;
    px2(d,x,y, v, v+2, Math.min(255,v+8), 255);
    H[y*64+x]=0.5+g*0.4;
  }
  speckle(d,1315,30,[[255,255,255],[200,210,224]],1,2);
});
function cactusTex(seed, top){
  return function(d,H,rng){
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed,x*0.9,y*0.9,3);
      px2(d,x,y, U.lerp(42,80,g), U.lerp(106,148,g), U.lerp(44,68,g),255);
      H[y*64+x]=0.5+g*0.4;
    }
    for(let x=6;x<64;x+=13){ vline(d,x,0,63, 30,78,34,255); vline(d,x+1,0,63, 96,154,82,255); }
    const R=U.mulberry32(seed+3);
    for(let i=0;i<24;i++){ const x=(R()*64)|0,y=(R()*64)|0; px2(d,x,y, 236,236,204,255); px2(d,x,y+1, 214,214,184,255); }
    if(top){ for(let yy=0;yy<64;yy++) for(let xx=0;xx<64;xx++){ const r=Math.hypot(xx-32,yy-32); if(r<9) px2(d,xx,yy, 118,166,86,255); } }
  };
}
E('cactus_side', cactusTex(1414,false));
E('cactus_top', cactusTex(1415,true));
def('pumpkin_top',(d,H,rng)=>{
  TEX.pumpkin_side(d,H,rng);
  for(let y=20;y<44;y++) for(let x=20;x<44;x++){ const r=Math.hypot(x-32,y-32); if(r<7) px2(d,x,y, 108,146,60,255); else if(r<10) px2(d,x,y,82,116,46,255); }
});
def('pumpkin_side',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1515,x*0.6,y*0.6,3);
    const rib=Math.abs(Math.sin(x/64*Math.PI*4));
    const s=0.82+rib*0.24;
    px2(d,x,y, shade(U.lerp(192,232,g),s), shade(U.lerp(106,144,g),s), shade(U.lerp(22,40,g),s),255);
    H[y*64+x]=0.35+rib*0.55;
  }
  for(let x=8;x<64;x+=16){ vline(d,x,0,63, 154,82,18,255); }
});
def('wicker_lamp',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const weave = ((Math.sin(x*0.9)+Math.sin(y*0.9))>0)?1:0;
    const g=fbm(1616,x,y,3);
    const s=0.72+g*0.38;
    px2(d,x,y, (172+weave*42)*s, (132+weave*34)*s, (72+weave*20)*s,255);
    H[y*64+x]=0.5+weave*0.4;
  }
  for(let y=18;y<46;y++) for(let x=18;x<46;x++){
    const r=Math.hypot(x-32,y-32);
    if(r<14){ const t=1-r/14; px2(d,x,y, 255, 200+t*52, 110+t*110, 255); }
  }
});
def('campfire_log',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1717,x,y,3);
    const band=(y%20<10)?0.78:1;
    px2(d,x,y, (72+g*30)*band, (48+g*20)*band, (26+g*12)*band, 255);
    H[y*64+x]=0.5+g*0.5;
  }
  const R=U.mulberry32(1718);
  for(let i=0;i<8;i++){ const y=(R()*64)|0; hline(d,0,63,y, 38,26,16,255); }
});
function chestTex(seed, face, front){
  return function(d,H,rng){
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed,x*0.7,y*0.7,3);
      px2(d,x,y, U.lerp(116,158,g), U.lerp(76,106,g), U.lerp(38,56,g),255);
      H[y*64+x]=0.5+g*0.4;
    }
    rect(d,0,0,63,2, 74,50,26,255); rect(d,0,61,63,63, 74,50,26,255);
    rect(d,0,0,2,63, 74,50,26,255); rect(d,61,0,63,63, 74,50,26,255);
    for(let x=12;x<64;x+=13) vline(d,x,3,60, 92,58,28,255);
    if(face==='side'||face==='front'){
      hline(d,0,63,20, 56,40,22,255); hline(d,0,63,21, 168,136,78,255); hline(d,0,63,22, 70,48,24,255);
    }
    if(front){
      rect(d,26,18,37,33, 186,158,92,255);
      rect(d,28,20,35,31, 134,108,56,255);
      rect(d,30,24,33,28, 38,28,16,255);
    }
    if(face==='top'){ for(let y=16;y<64;y+=16) hline(d,3,60,y, 92,62,30,255); }
  };
}
E('chest_top', chestTex(1818,'top',false));
E('chest_side', chestTex(1819,'side',false));
E('chest_front', chestTex(1820,'front',true));

function furnaceTex(seed, face, lit){
  return function(d,H,rng){
    TEX.granite(d,H,rng);
    /* masonry stone joints */
    for(let y=16;y<64;y+=16) hline(d,0,63,y, 64,64,68,255);
    if(face==='side'){
      for(let x=16;x<64;x+=20) vline(d,x,0,63, 68,68,72,255);
    }
    if(face==='front'){
      /* upper stone oven mouth + lower ash grate */
      rect(d,10,12,53,36, 56,54,54,255);
      rect(d,14,16,49,33, 22,20,22,255);
      rect(d,16,44,47,56, 30,28,30,255);
      for(let x=20;x<=44;x+=6) vline(d,x,44,56, 78,76,74,255);
      if(lit){
        for(let y=18;y<33;y++) for(let x=16;x<48;x++){
          const g=fbm(1919,x*1.5,y*1.5,3);
          const core = 1 - Math.abs(x-32)/18;
          const v = g*0.8 + core*0.65;
          if(v>0.75) px2(d,x,y, 255, 224, 110, 255);
          else if(v>0.48) px2(d,x,y, 255, 134, 34, 255);
          else px2(d,x,y, 130, 40, 16, 255);
        }
        /* glowing coals in lower grate */
        for(let y=46;y<55;y++) for(let x=18;x<46;x+=2){
          if((x+y)%3===0) px2(d,x,y, 240, 96, 26, 255);
        }
      }
    }
    if(face==='top'){
      rect(d,16,16,47,47, 52,50,50,255);
      rect(d,22,22,41,41, 22,20,22,255);
    }
  };
}
E('furnace_top', furnaceTex(1920,'top',false));
E('furnace_side', furnaceTex(1921,'side',false));
E('furnace_front', furnaceTex(1922,'front',false));
E('furnace_front_lit', furnaceTex(1923,'front',true));

function wbTex(seed, face){
  return function(d,H,rng){
    TEX.planks(d,H,rng);
    if(face==='top'){
      rect(d,0,0,63,3, 82,54,28,255); rect(d,0,60,63,63,82,54,28,255);
      rect(d,0,0,3,63,82,54,28,255); rect(d,60,0,63,63,82,54,28,255);
      /* 3x3 crafting grid etched into workbench top */
      for(const p of [21,42]){ rect(d,p,4,p+1,59, 76,50,26,255); rect(d,4,p,59,p+1, 76,50,26,255); }
      /* small saw/hammer motif */
      rect(d,8,8,17,14, 160,164,172,255);
      rect(d,47,46,54,56, 124,84,46,255);
    }
    if(face==='front'){
      rect(d,10,18,22,44, 152,154,162,255);
      rect(d,34,18,52,28, 118,80,42,255);
      hline(d,0,63,56, 78,52,28,255);
    }
  };
}
E('workbench_top', wbTex(2020,'top'));
E('workbench_side', wbTex(2021,'side'));
E('workbench_front', wbTex(2022,'front'));

/* New SC2 Functional Block Textures */
def('wood_door',(d,H,rng)=>{
  TEX.planks(d,H,rng);
  rect(d,0,0,63,4, 72,48,26,255); rect(d,0,59,63,63, 72,48,26,255);
  rect(d,0,0,4,63, 72,48,26,255); rect(d,59,0,63,63, 72,48,26,255);
  /* upper window cutouts + recessed lower panel */
  rect(d,10,10,27,26, 20,16,12,0); rect(d,36,10,53,26, 20,16,12,0);
  rect(d,9,9,28,10, 68,46,24,255); rect(d,9,26,28,27, 68,46,24,255);
  rect(d,35,9,54,10, 68,46,24,255); rect(d,35,26,54,27, 68,46,24,255);
  rect(d,10,34,53,54, 108,76,42,255);
  rect(d,13,37,50,51, 132,96,54,255);
  /* iron hinges & latch */
  rect(d,2,12,11,17, 62,64,70,255); rect(d,2,46,11,51, 62,64,70,255);
  rect(d,48,30,55,36, 188,162,92,255);
});
def('iron_door',(d,H,rng)=>{
  tintedNoise(d,H,5411,[154,158,166],[198,202,210],0.55,3,1.0);
  rect(d,0,0,63,4, 96,100,108,255); rect(d,0,59,63,63, 96,100,108,255);
  rect(d,0,0,4,63, 96,100,108,255); rect(d,59,0,63,63, 96,100,108,255);
  /* barred peep window */
  rect(d,14,10,49,26, 0,0,0,0);
  for(let x=22;x<=42;x+=10) vline(d,x,10,26, 98,102,110,255);
  /* rivets */
  for(const y of [8,32,56]) for(const x of [8,24,40,56]) rect(d,x-1,y-1,x+1,y+1, 224,228,236,255);
  rect(d,48,31,56,38, 120,124,132,255);
});
def('trapdoor',(d,H,rng)=>{
  TEX.planks(d,H,rng);
  rect(d,0,0,63,6, 76,52,28,255); rect(d,0,57,63,63, 76,52,28,255);
  rect(d,0,0,6,63, 76,52,28,255); rect(d,57,0,63,63, 76,52,28,255);
  rect(d,12,12,26,26, 0,0,0,0); rect(d,37,12,51,26, 0,0,0,0);
  rect(d,12,37,26,51, 0,0,0,0); rect(d,37,37,51,51, 0,0,0,0);
  rect(d,6,29,57,34, 86,88,94,255);
});
def('ladder',(d,H,rng)=>{
  clear(d);
  /* sturdy wooden side rails + 4 rungs with alpha gaps */
  for(const rx of [10,48]){
    rect(d,rx,0,rx+5,63, 126,88,48,255);
    vline(d,rx,0,63, 158,116,66,255);
    vline(d,rx+5,0,63, 84,56,30,255);
  }
  for(const ry of [6,22,38,54]){
    rect(d,10,ry,53,ry+5, 138,98,54,255);
    hline(d,10,53,ry, 172,128,74,255);
    hline(d,10,53,ry+5, 88,60,32,255);
  }
  for(let y=0;y<64;y++) for(let x=0;x<64;x++) if(d[(y*64+x)*4+3]>0) H[y*64+x]=0.78;
});
def('keg_side',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(6123,x*0.8,y*0.5,3);
    const stave=(x%10===0)?0.68:1.0;
    set(d,x,y, shade((118+g*36)*stave,1), shade((76+g*24)*stave,1), shade((40+g*14)*stave,1), 255);
    H[y*64+x]=0.55+g*0.3;
  }
  /* iron hoops & crimson powder warning band */
  rect(d,0,8,63,14, 72,74,80,255); hline(d,0,63,9, 126,128,136,255);
  rect(d,0,48,63,54, 72,74,80,255); hline(d,0,63,49, 126,128,136,255);
  rect(d,0,26,63,37, 178,44,36,255); hline(d,0,63,26, 224,186,68,255); hline(d,0,63,37, 224,186,68,255);
  /* skull/blast diamond symbol */
  for(let y=28;y<=35;y++) for(let x=26;x<=37;x++){ if(Math.abs(x-31.5)+Math.abs(y-31.5)<4.5) set(d,x,y,245,224,120,255); }
});
def('keg_top',(d,H,rng)=>{
  TEX.planks(d,H,rng);
  rect(d,0,0,63,4, 72,74,80,255); rect(d,0,59,63,63, 72,74,80,255);
  rect(d,0,0,4,63, 72,74,80,255); rect(d,59,0,63,63, 72,74,80,255);
  /* braided fuse coil in center */
  rect(d,28,28,35,35, 38,34,30,255);
  rect(d,30,24,33,31, 226,216,184,255);
  px2(d,31,23, 255,130,30,255);
});
def('bed_top',(d,H,rng)=>{
  /* warm plaid blanket + cream cotton pillow */
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(7712,x,y,3);
    if(y<20){
      const v=214+g*30;
      set(d,x,y, v, v-4, v-14, 255);
    } else {
      const plaid = ((x>>3)&1)^((y>>3)&1);
      const s=plaid?1.0:0.84;
      set(d,x,y, shade((168+g*30)*s,1), shade((56+g*18)*s,1), shade((48+g*16)*s,1), 255);
    }
    H[y*64+x]=0.6+g*0.25;
  }
  hline(d,0,63,20, 146,138,120,255);
  rect(d,0,0,63,2, 118,84,48,255); rect(d,0,61,63,63, 118,84,48,255);
});
def('bed_side',(d,H,rng)=>{
  TEX.planks(d,H,rng);
  rect(d,0,0,63,28, 168,58,48,255);
  rect(d,0,0,18,24, 224,218,202,255);
  hline(d,0,63,28, 110,36,28,255);
});
def('tombstone',(d,H,rng)=>{
  TEX.granite(d,H,rng);
  rect(d,4,4,59,59, 108,108,112,255);
  rect(d,8,8,55,55, 132,132,136,255);
  /* engraved cross & lines */
  rect(d,30,14,33,34, 74,74,78,255);
  rect(d,22,20,41,23, 74,74,78,255);
  hline(d,16,47,42, 76,76,80,255);
  hline(d,20,43,48, 76,76,80,255);
  /* subtle moss specks at base */
  speckle(d,8321,35,[[68,106,48],[84,122,56]],1,2);
});

/* Vegetation: crisp tufts & delicate multi-bloom SC2 wildflowers */
def('tall_grass',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(2121);
  const tufts=[[10,50],[19,40],[27,54],[35,38],[43,48],[52,42],[57,30]];
  for(const t of tufts){
    const cx=t[0], tall=t[1];
    const blades=3+((R()*3)|0);
    for(let b=0;b<blades;b++){
      const x=cx+((R()*7)|0)-3;
      const h=tall*(0.65+R()*0.40);
      const bend=(R()*7-3.5);
      const w=R()<0.45?2:1;
      for(let k=0;k<h;k++){
        const f=k/h;
        const xx=x+(bend*f*f)|0, yy=63-k;
        const r=36+88*f, g=70+102*f, bl=28+40*f;
        px2(d,xx,yy, r, g, bl, 255);
        if(w===2) px2(d,xx+1,yy, r*0.86, g*0.9, bl*0.86, 255);
        if(k>h*0.72) px2(d,xx+(w===2?0:1),yy, r*1.12, g*1.1, bl*1.16, 240);
      }
      if(R()<0.20){
        const xx=x+(bend)|0;
        for(let k=0;k<3;k++) px2(d,xx-1+(k&1),63-h-k, 134,166,80, 255);
      }
    }
  }
});
def('rye',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(2122);
  for(let i=0;i<22;i++){
    const x=((R()*56)|0)+4, h=36+R()*24, bend=(R()*8-4);
    for(let k=0;k<h;k++){
      const t=k/h, xx=(x+bend*t*t)|0, yy=63-k;
      px2(d,xx,yy, 152+R()*38, 132+R()*30, 48, 255);
      if(k>h*0.52 && (k%3<2)){
        px2(d,xx+1,yy, 218+R()*28, 186+R()*28, 76, 255);
        px2(d,xx-1,yy, 198+R()*28, 168+R()*24, 62, 255);
      }
    }
  }
});
function ryeStage(seed, blades, maxH, green){
  return function(d,H,rng){
    clear(d);
    const R=U.mulberry32(seed);
    for(let i=0;i<blades;i++){
      const x=6+((R()*52)|0), h=maxH*(0.6+R()*0.4), bend=(R()*6-3);
      for(let k=0;k<h;k++){
        const t=k/h, xx=(x+bend*t*t)|0, yy=63-k;
        px2(d,xx,yy, green[0]+R()*24, green[1]+R()*28, green[2]+R()*16, 255);
        if(k>h*0.65) px2(d,xx+1,yy, green[0]+36, green[1]+42, green[2]+22, 255);
      }
    }
  };
}
def('rye0', ryeStage(3131, 14, 15, [86,144,58]));
def('rye1', ryeStage(4141, 18, 30, [118,164,56]));

/* Delicate multi-bloom wildflowers (replaces floating giant disc!) */
function flowerTex(seed, petal, petalDark, center){
  return function(d,H,rng){
    clear(d);
    const R=U.mulberry32(seed);
    /* basal green grass blades */
    for(let i=0;i<10;i++){
      const x=12+((R()*40)|0), h=14+((R()*16)|0), bend=(R()*8-4);
      for(let k=0;k<h;k++){
        const f=k/h;
        px2(d, (x+bend*f*f)|0, 63-k, 44+32*f, 94+48*f, 34+20*f, 255);
      }
    }
    /* 4 slender flower stalks with small delicate blossoms */
    const blooms=[[18,32,3],[32,22,4],[46,30,3],[26,40,3]];
    for(const [bx,by,rad] of blooms){
      const baseX = bx + ((R()*6-3)|0);
      for(let y=by+2;y<=63;y++){
        const f=(y-by)/(63-by);
        const sx=Math.round(U.lerp(bx, baseX, f*f));
        px2(d,sx,y, 48,108,42,255);
        px2(d,sx+1,y, 64,132,52,255);
      }
      /* small natural petals */
      for(let dy=-rad;dy<=rad;dy++) for(let dx=-rad;dx<=rad;dx++){
        const dist=Math.hypot(dx,dy);
        if(dist>rad+0.3) continue;
        const pCol = dist>rad-1.1 ? petalDark : petal;
        px2(d, bx+dx, by+dy, pCol[0], pCol[1], pCol[2], 255);
      }
      rect(d, bx-1, by-1, bx+1, by+1, center[0], center[1], center[2], 255);
    }
  };
}
E('flower_white', flowerTex(5101,[242,244,248],[204,210,220],[238,196,62]));
E('flower_red', flowerTex(5102,[218,52,48],[162,32,30],[44,34,26]));
E('flower_yellow', flowerTex(5103,[244,208,62],[204,158,34],[146,84,22]));

def('cotton_plant',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(5209);
  for(const bx of [18,32,46]){
    for(let y=28;y<=63;y++){
      px2(d,bx+((Math.sin(y*0.2)*1.5)|0),y, 62,102,42,255);
      px2(d,bx+1+((Math.sin(y*0.2)*1.5)|0),y, 46,80,32,255);
    }
  }
  const bolls=[[18,28],[32,20],[46,26],[25,38],[40,36]];
  for(const [cx,cy] of bolls){
    for(let dy=-5;dy<=5;dy++) for(let dx=-5;dx<=5;dx++){
      const dist=Math.hypot(dx,dy);
      if(dist<4.6){
        const shadeV = 228 + (1-dist/4.6)*26 + (R()*10-5);
        px2(d,cx+dx,cy+dy, shadeV, shadeV, shadeV-4, 255);
      }
    }
    rect(d,cx-3,cy+3,cx+3,cy+5, 58,92,38,255);
  }
});

def('sapling',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(5151);
  for(let k=0;k<28;k++){ px2(d,31,63-k, 96,68,40,255); px2(d,32,63-k, 76,52,30,255); }
  for(let i=0;i<70;i++){
    const x=14+((R()*36)|0), y=12+((R()*30)|0);
    if(Math.hypot(x-31,y-26)<17){
      const g=R();
      rect(d,x,y,x+1,y+1, 44+g*48, 118+g*74, 38+g*36, 255);
      H[y*64+x]=0.65;
    }
  }
});
def('soil',(d,H,rng)=>{
  TEX.dirt(d,H,rng);
  for(let y=6;y<64;y+=12){ hline(d,0,63,y, 56,38,22,255); hline(d,0,63,y+1, 70,48,28,255); hline(d,0,63,y+2, 114,82,50,255); }
});
def('moist_soil',(d,H,rng)=>{
  TEX.soil(d,H,rng);
  for(let i=0;i<4096;i++){ d[i*4]=shade(d[i*4],0.64); d[i*4+1]=shade(d[i*4+1],0.70); d[i*4+2]=shade(d[i*4+2],0.95); }
});
def('limestone',(d,H,rng)=> tintedNoise(d,H,2323,[168,164,148],[208,204,188],0.75,3,1.4));
def('marble',(d,H,rng)=>{
  tintedNoise(d,H,2424,[224,224,228],[246,246,250],0.45,3,0.8);
  const R=U.mulberry32(2425);
  for(let i=0;i<7;i++){
    let x=(R()*64)|0,y=(R()*64)|0;
    for(let k=0;k<70;k++){
      px2(d,x,y, 138+R()*38, 140+R()*38, 150+R()*38, 255);
      x+= (R()*3-1.5)|0; y+= 1;
      if(y>63) y=0;
    }
  }
});
def('brick',(d,H,rng)=>{
  fill(d,154,148,140);
  const R=U.mulberry32(2525);
  for(let row=0;row<8;row++){
    const off=(row%2)*8;
    for(let col=-1;col<5;col++){
      const x0=col*16+off, y0=row*8;
      const s=0.84+R()*0.32;
      rect(d,x0+1,y0+1,x0+14,y0+6, shade(162,s), shade(68,s), shade(50,s), 255);
      for(let y=y0+1;y<=y0+6;y++) for(let x=x0+1;x<=x0+14;x++) if(x>=0&&x<64&&y>=0&&y<64) H[y*64+x]=0.65;
    }
  }
});
def('solid_coal',(d,H,rng)=> tintedNoise(d,H,2626,[26,26,30],[64,64,70],0.85,4,1.8));
def('solid_iron',(d,H,rng)=>{
  tintedNoise(d,H,2727,[176,180,188],[222,226,234],0.55,3,1.2);
  rect(d,3,3,60,5, 240,244,250,255); rect(d,3,58,60,60, 126,130,138,255);
  rect(d,3,3,5,60, 232,236,244,255); rect(d,58,3,60,60, 126,130,138,255);
});
def('solid_copper',(d,H,rng)=>{
  tintedNoise(d,H,2828,[174,98,52],[230,144,82],0.65,3,1.4);
  rect(d,3,3,60,5, 246,166,104,255); rect(d,3,58,60,60, 128,68,34,255);
});

E('coal_ore', oreTex('granite',2929,[32,32,36],[16,16,20],[72,72,78]));
E('copper_ore', oreTex('granite',3030,[214,120,62],[146,74,34],[246,168,104]));
E('iron_ore', oreTex('granite',3131,[208,184,158],[156,126,98],[236,220,202]));
E('sulfur_ore', oreTex('granite',3232,[234,214,58],[172,148,26],[255,244,126]));
E('saltpeter_ore', oreTex('granite',3333,[234,234,228],[184,184,178],[255,255,252]));
E('germanium_ore', oreTex('granite',3434,[158,176,220],[102,118,164],[220,236,255]));
E('diamond_ore', oreTex('granite',3535,[86,222,234],[42,154,178],[220,255,255]));

def('torch',(d,H,rng)=>{
  clear(d);
  for(let y=24;y<64;y++){
    rect(d,26,y,37,y, 118,82,46,255);
    rect(d,26,y,28,y, 168,122,72,255);
    rect(d,35,y,37,y, 82,54,30,255);
    px2(d,27,y, 192,144,88,255);
    H[y*64+31]=0.85;
  }
  rect(d,25,23,38,27, 46,40,36,255);
  for(let y=7;y<24;y++){
    const f=(23-y)/17;
    const half=1+6.2*Math.sin(Math.min(1,f*1.2)*Math.PI*0.55);
    for(let x=Math.round(31.5-half);x<=Math.round(31.5+half);x++){
      const e=Math.abs(x-31.5)/Math.max(1,half);
      let r=255,g=154,b=42;
      if(e<0.45){ r=255; g=230; b=126; }
      else if(e>0.82){ r=216; g=82; b=24; }
      px2(d,x,y,r,g,b,255);
    }
  }
  for(let y=14;y<23;y++){ px2(d,31,y,255,252,216,255); px2(d,32,y,255,252,216,255); }
});
def('fire',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(3636);
  const tongues=[];
  for(let i=0;i<7;i++) tongues.push({x:10+i*6.5+R()*3, w:3+R()*3.5, h:26+R()*26, sway:R()*7-3.5, ph:R()*6.28});
  for(const t of tongues){
    for(let k=0;k<t.h;k++){
      const f=k/t.h;
      const cx=t.x + Math.sin(f*3.1+t.ph)*t.sway*f;
      const half=t.w*(0.55+0.45*(1-f))*(1-f*0.55);
      for(let x=Math.floor(cx-half);x<=Math.ceil(cx+half);x++){
        const e=Math.abs(x-cx)/Math.max(1,half);
        const yy=63-k;
        let r=255, g=120+f*120, b=24+f*40;
        if(e<0.42){ r=255; g=214+f*36; b=96+f*60; }
        else if(e>0.80){ r=206; g=64; b=20; }
        px2(d,x,yy,r,g,b,255);
      }
    }
  }
  for(let i=0;i<10;i++) px2(d, (8+R()*48)|0, (36+R()*26)|0, 255, 228, 150, 255);
});
def('ember',(d,H,rng)=>{ fill(d,255,180,80,255); });
def('crack0',(d)=>{ clear(d); crackDraw(d,0); });
def('crack1',(d)=>{ clear(d); crackDraw(d,1); });
def('crack2',(d)=>{ clear(d); crackDraw(d,2); });
def('crack3',(d)=>{ clear(d); crackDraw(d,3); });
def('crack4',(d)=>{ clear(d); crackDraw(d,4); });
def('crack5',(d)=>{ clear(d); crackDraw(d,5); });
def('crack6',(d)=>{ clear(d); crackDraw(d,6); });
def('crack7',(d)=>{ clear(d); crackDraw(d,7); });
function crackDraw(d,stage){
  const R=U.mulberry32(4000);
  const n = 2 + stage*3;
  for(let i=0;i<n;i++){
    let x=32+(R()*20-10)|0, y=32+(R()*20-10)|0, a=R()*6.28;
    const len = 8 + stage*5 + R()*8;
    for(let k=0;k<len;k++){
      px2(d,x,y, 12,10,10, 195);
      if(k%3===0) px2(d,x+1,y, 0,0,0, 130);
      a += (R()-0.5)*0.7;
      x += Math.cos(a)*1.2; y += Math.sin(a)*1.2;
    }
  }
}
def('white',(d)=> fill(d,255,255,255));
def('shadow_blob',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const r=Math.hypot(x-32,y-32)/32;
    if(r<1) px2(d,x,y,0,0,0, (1-r)*(1-r)*155);
  }
});

/* ---------------- Items & Tools Icons ---------------- */
function icon(name, fn){ def(name, fn); }

icon('stick',(d)=>{
  clear(d);
  for(let k=0;k<46;k++){
    const x=(12+k*0.85)|0, y=(54-k)|0;
    rect(d,x,y,x+4,y+2, 92,62,34,255);
    rect(d,x+1,y,x+3,y+1, 146,104,58,255);
    px2(d,x+1,y, 186,140,86,255);
  }
});
function lump(d,c0,c1,seed){
  const R=U.mulberry32(seed);
  for(let i=0;i<130;i++){
    const a=R()*6.28, r=R()*21;
    const x=32+Math.cos(a)*r, y=34+Math.sin(a)*r*0.85;
    const t=R();
    for(let yy=-3;yy<=3;yy++) for(let xx=-3;xx<=3;xx++){
      if(xx*xx+yy*yy>9) continue;
      const xx2=Math.round(x+xx), yy2=Math.round(y+yy);
      if(Math.hypot(xx2-32,(yy2-34)/0.85)<21) px2(d,xx2,yy2, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t),255);
    }
  }
}
icon('coal',(d)=>{ clear(d); lump(d,[18,18,22],[62,62,68],11); for(let k=0;k<18;k++) px2(d,20+k,40-((k*0.5)|0),96,96,104,255); });
icon('sulfur',(d)=>{ clear(d); lump(d,[198,182,36],[246,232,96],12); });
icon('saltpeter',(d)=>{ clear(d); lump(d,[212,212,206],[250,250,246],13); });
icon('gunpowder',(d)=>{ clear(d); lump(d,[66,66,72],[138,138,146],14); });
icon('cotton',(d)=>{ clear(d); lump(d,[218,218,214],[252,252,250],15); });
icon('flour',(d)=>{ clear(d); lump(d,[230,224,204],[252,248,236],16); });
icon('dough',(d)=>{ clear(d); lump(d,[206,174,118],[242,216,160],17); });
icon('string',(d)=>{
  clear(d);
  for(let a=0;a<620;a++){
    const t=a*0.035;
    const r=6+t*0.85;
    const x=32+Math.cos(t)*r, y=32+Math.sin(t)*r*0.78;
    rect(d,x|0,y|0,(x+2)|0,(y+1)|0, 224,218,200,255);
    px2(d,x|0,(y+1)|0, 174,166,148,255);
  }
});
icon('germanium',(d)=>{ clear(d); diamondShape(d,[150,170,214],[222,238,255]); });
icon('diamond',(d)=>{ clear(d); diamondShape(d,[64,204,220],[214,255,255]); });
function diamondShape(d,c0,c1){
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const dx=Math.abs(x-32)/18, dy=Math.abs(y-32)/22;
    if(dx+dy<=1){
      const t=1-(dx+dy);
      px2(d,x,y, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t),255);
    }
  }
  for(let k=0;k<24;k++) px2(d,16+k,20+((k*0.6)|0), 255,255,255, 210);
}
function ingot(d,c0,c1){
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    if(x>10 && x<54 && y>24 && y<46){
      const t=1-(Math.abs(x-32)/26);
      const edge=(y<28||y>43)?0.72:1;
      px2(d,x,y, U.lerp(c0[0],c1[0],t)*edge, U.lerp(c0[1],c1[1],t)*edge, U.lerp(c0[2],c1[2],t)*edge,255);
    }
  }
  rect(d,14,26,50,29, c1[0],c1[1],c1[2],255);
}
icon('copper_ingot',(d)=> ingot(d,[156,82,40],[242,156,92]));
icon('iron_ingot',(d)=> ingot(d,[152,156,164],[234,238,246]));

function hide(d,c0,c1,seed){
  clear(d);
  for(let y=8;y<58;y++) for(let x=8;x<58;x++){
    const a=(x-8)/50, b=(y-8)/50;
    const inside = a>0.08 && a<0.92 && b>0.06 && b<0.94 && !(a<0.25&&b<0.25) && !(a>0.75&&b<0.25);
    if(!inside) continue;
    const g=fbm(seed,x,y,3);
    px2(d,x,y, U.lerp(c0[0],c1[0],g), U.lerp(c0[1],c1[1],g), U.lerp(c0[2],c1[2],g),255);
  }
}
icon('leather',(d)=> hide(d,[130,88,48],[182,134,82],61));
icon('saddle',(d)=>{
  clear(d);
  const R=U.mulberry32(67);
  for(let x=8;x<56;x++){
    const t=(x-8)/48;
    const top=28-Math.round(Math.sin(t*Math.PI)*7);
    rect(d,x,top,x,50, 118,76,40,255);
    px2(d,x,top, 176,126,74,255);
    px2(d,x,top+1, 156,108,62,255);
    for(let y=top+3;y<50;y++) if(R()<0.16) px2(d,x,y, 100,64,34,255);
  }
  for(let y=16;y<32;y++){ rect(d,9,y,15,y, 104,66,34,255); rect(d,49,y,55,y, 104,66,34,255); }
  px2(d,12,16, 140,98,54,255); px2(d,52,16, 140,98,54,255);
  rect(d,14,48,50,52, 78,50,28,255);
  rect(d,29,47,35,53, 190,168,88,255);
  px2(d,31,49, 232,214,140,255);
  for(let x=11;x<54;x+=4) px2(d,x,51, 214,196,150,255);
});
icon('fur',(d)=>{ hide(d,[80,54,34],[140,104,66],62);
  const R=U.mulberry32(63);
  for(let i=0;i<240;i++){ const x=((R()*48)|0)+8,y=((R()*48)|0)+8; px2(d,x,y, 60+R()*80, 44+R()*60, 26+R()*40,255); }
});
icon('feather',(d)=>{
  clear(d);
  for(let k=0;k<40;k++){ const x=(20+k*0.5)|0,y=(54-k)|0; px2(d,x,y,200,200,205,255); }
  for(let k=0;k<30;k++){ const x=(22+k*0.7)|0,y=(50-k*0.9)|0; rect(d,x-4,y,x+4,y, 236,240,248,255); }
});
icon('rye_item',(d)=>{
  clear(d);
  for(let i=0;i<6;i++){
    const x=18+i*6;
    for(let k=0;k<40;k++) px2(d,x+((Math.sin(k*0.2+i)*2)|0), 58-k, 170,150,60,255);
    for(let k=20;k<40;k+=3) px2(d,x+2,58-k, 232,208,92,255);
  }
});
icon('brick_item',(d)=>{ clear(d); rect(d,12,22,52,44, 166,72,54,255); rect(d,12,22,52,26, 198,98,74,255); rect(d,12,40,52,44, 130,52,38,255); });
icon('raw_meat',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const r=Math.hypot(x-34,y-32); if(r<20){ const t=1-r/20; px2(d,x,y, U.lerp(186,232,t),U.lerp(66,108,t),U.lerp(70,108,t),255);} }
  rect(d,8,36,22,44, 228,224,210,255);
});
icon('cooked_meat',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const r=Math.hypot(x-34,y-32); if(r<20){ const t=1-r/20; px2(d,x,y, U.lerp(132,196,t),U.lerp(68,112,t),U.lerp(34,54,t),255);} }
  rect(d,8,36,22,44, 228,224,210,255);
});
icon('raw_fish',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const dx=(x-28)/21, dy=(y-32)/12;
    if(dx*dx+dy*dy<1){ const t=1-Math.hypot(dx,dy); px2(d,x,y, U.lerp(96,176,t), U.lerp(134,198,t), U.lerp(168,224,t), 255); }
  }
  for(let k=0;k<11;k++){ rect(d,48+k,32-k,49+k,32+k, 118,154,186,255); }
  rect(d,16,28,18,30, 18,22,26,255);
});
icon('cooked_fish',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const dx=(x-28)/21, dy=(y-32)/12; if(dx*dx+dy*dy<1){ const t=1-Math.hypot(dx,dy); px2(d,x,y, U.lerp(154,224,t),U.lerp(106,162,t),U.lerp(54,88,t),255);} }
  for(let k=0;k<11;k++) rect(d,48+k,32-k,49+k,32+k, 196,144,74,255);
  rect(d,16,28,18,30, 24,20,16,255);
});
icon('egg',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const dx=(x-32)/14, dy=(y-34)/19; if(dx*dx+dy*dy<1){ const t=1-Math.hypot(dx,dy); px2(d,x,y, U.lerp(220,252,t),U.lerp(216,248,t),U.lerp(200,236,t),255);} }
});
icon('bread',(d)=>{
  clear(d);
  for(let y=18;y<46;y++) for(let x=10;x<54;x++){
    const t=1-Math.abs(y-32)/14;
    px2(d,x,y, U.lerp(152,216,t), U.lerp(96,150,t), U.lerp(36,66,t),255);
  }
  for(let k=0;k<5;k++) hline(d,14,50, 20+k*6, 120,76,30,255);
});
icon('pumpkin_soup',(d)=>{
  clear(d);
  for(let y=28;y<54;y++) for(let x=10;x<54;x++){
    const dx=(x-32)/22, dy=(y-30)/22;
    if(dx*dx+dy*dy<1) px2(d,x,y, 128,84,46,255);
  }
  for(let y=24;y<38;y++) for(let x=14;x<50;x++){
    const dx=(x-32)/18, dy=(y-30)/7;
    if(dx*dx+dy*dy<1) px2(d,x,y, 238,144,38,255);
  }
  rect(d,26,28,36,30, 255,196,92,255);
  /* steam wisps */
  for(let k=0;k<10;k++){ px2(d,24+((Math.sin(k*0.6)*2)|0), 20-k, 236,240,246,160); px2(d,38+((Math.cos(k*0.6)*2)|0), 21-k, 236,240,246,160); }
});

/* Bow, Arrow, Buckets, Compass */
icon('bow',(d)=>{
  clear(d);
  /* taut bowstring */
  for(let k=0;k<40;k++){ const x=14+k, y=14+k; px2(d,x,y, 226,222,208,255); }
  /* curved oak bow limb */
  for(let a=-1.15;a<=1.15;a+=0.025){
    const cx=28+Math.cos(a-0.785)*24, cy=36+Math.sin(a-0.785)*24;
    rect(d,cx-2,cy-2,cx+2,cy+2, 138,94,48,255);
    px2(d,cx,cy, 178,128,72,255);
  }
});
icon('arrow',(d)=>{
  clear(d);
  for(let k=0;k<40;k++){
    const x=14+k, y=50-k;
    rect(d,x,y,x+2,y+1, 146,104,58,255);
  }
  /* steel arrowhead */
  for(let dy=0;dy<12;dy++) for(let dx=0;dx<12;dx++){
    if(dx+dy<12) px2(d,46+dx,6+dy, 206,212,220,255);
  }
  /* white feather fletching */
  rect(d,8,46,16,54, 238,240,246,255);
  rect(d,10,48,18,56, 214,68,58,255);
});
function bucketIcon(fillCol){
  return function(d){
    clear(d);
    /* iron handle arc */
    for(let a=0;a<Math.PI;a+=0.08){
      const x=32+Math.cos(a)*16, y=22-Math.sin(a)*14;
      rect(d,x-1,y-1,x+1,y+1, 152,156,164,255);
    }
    /* tapered bucket body */
    for(let y=22;y<54;y++){
      const hw = Math.round(U.lerp(18, 12, (y-22)/32));
      for(let x=32-hw;x<=32+hw;x++){
        const s = 0.72 + (1-Math.abs(x-28)/20)*0.34;
        px2(d,x,y, shade(176,s), shade(182,s), shade(192,s), 255);
      }
    }
    rect(d,14,20,50,24, 208,214,224,255);
    if(fillCol){
      for(let y=20;y<27;y++) for(let x=17;x<47;x++){
        const dx=(x-32)/15, dy=(y-23)/3.5;
        if(dx*dx+dy*dy<1) px2(d,x,y, fillCol[0], fillCol[1], fillCol[2], 255);
      }
    } else {
      rect(d,18,22,46,25, 62,66,72,255);
    }
  };
}
icon('bucket', bucketIcon(null));
icon('water_bucket', bucketIcon([52,138,222]));
icon('magma_bucket', bucketIcon([252,124,28]));
icon('compass',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const r=Math.hypot(x-32,y-32);
    if(r<23 && r>18) px2(d,x,y, 204,166,78,255);
    else if(r<=18) px2(d,x,y, 30,34,42,255);
  }
  /* cardinal ticks & red/white needle */
  rect(d,31,15,32,19, 232,226,204,255); rect(d,31,45,32,49, 232,226,204,255);
  rect(d,15,31,19,32, 232,226,204,255); rect(d,45,31,49,32, 232,226,204,255);
  for(let k=0;k<12;k++){ rect(d,31,20+k,32,20+k, 236,58,48,255); rect(d,31,32+k,32,32+k, 238,242,248,255); }
  rect(d,30,30,33,33, 232,194,92,255);
});

function armorIcon(name, type, c0, c1){
  icon(name,(d)=>{
    clear(d);
    const put=(x0,y0,x1,y1)=>{
      for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
        const t=(x-x0)/(x1-x0+1);
        const edge=(x===x0||x===x1||y===y0||y===y1)?0.72:1;
        px2(d,x,y, shade(U.lerp(c0[0],c1[0],t),edge), shade(U.lerp(c0[1],c1[1],t),edge), shade(U.lerp(c0[2],c1[2],t),edge),255);
      }
    };
    if(type==='hat'){ put(16,18,48,36); put(12,32,52,38); }
    else if(type==='helmet'){ put(16,14,48,38); rect(d,24,26,40,38, 0,0,0,0); put(30,24,34,34); }
    else if(type==='shirt'){ put(20,16,44,28); put(10,20,20,44); put(44,20,54,44); put(20,28,44,52); }
    else if(type==='chestplate'){ put(18,14,46,28); put(8,16,18,34); put(46,16,56,34); put(20,28,44,54); }
    else if(type==='tank'){ put(20,18,44,26); put(20,26,44,50); put(20,34,26,44); put(38,34,44,44); }
    else if(type==='pants'){ put(18,14,46,28); put(18,28,29,54); put(35,28,46,54); }
    else if(type==='boots'){ put(16,20,28,46); put(36,20,48,46); put(13,44,30,52); put(34,44,51,52); }
    else if(type==='socks'){ put(18,24,28,50); put(36,24,46,50); }
    else if(type==='sandals'){ put(16,44,30,50); put(34,44,48,50); put(18,36,26,44); put(38,36,46,44); }
    else if(type==='coat'){ put(20,14,44,28); put(10,20,20,50); put(44,20,54,50); put(20,28,44,54); }
  });
}
armorIcon('old_hat','hat',[96,88,74],[136,126,106]);
armorIcon('old_tank_top','tank',[150,146,130],[190,186,168]);
armorIcon('old_shirt','shirt',[120,126,140],[166,172,186]);
armorIcon('old_pants','pants',[92,96,112],[134,138,154]);
armorIcon('socks','socks',[190,188,178],[230,228,216]);
armorIcon('leather_sandals','sandals',[110,74,40],[166,118,66]);
armorIcon('leather_hat','hat',[120,80,44],[178,130,76]);
armorIcon('leather_shirt','shirt',[120,80,44],[178,130,76]);
armorIcon('leather_pants','pants',[110,72,38],[168,120,68]);
armorIcon('leather_boots','boots',[104,68,36],[162,114,64]);
armorIcon('fur_coat','coat',[72,50,32],[136,102,64]);
armorIcon('copper_helmet','helmet',[152,82,42],[236,148,86]);
armorIcon('copper_chestplate','chestplate',[152,82,42],[236,148,86]);
armorIcon('copper_leggings','pants',[146,78,40],[228,142,82]);
armorIcon('copper_boots','boots',[140,74,38],[220,136,78]);
armorIcon('iron_helmet','helmet',[146,150,158],[232,236,244]);
armorIcon('iron_chestplate','chestplate',[146,150,158],[232,236,244]);
armorIcon('iron_leggings','pants',[140,144,152],[224,228,236]);
armorIcon('iron_boots','boots',[134,138,146],[218,222,230]);
armorIcon('diamond_helmet','helmet',[58,190,206],[186,252,255]);
armorIcon('diamond_chestplate','chestplate',[58,190,206],[186,252,255]);
armorIcon('diamond_leggings','pants',[52,182,198],[178,248,255]);
armorIcon('diamond_boots','boots',[48,176,192],[170,244,252]);

const TOOLCOL = {
  wood:[148,104,58], stone:[134,134,140], copper:[212,118,60], iron:[214,220,228], diamond:[86,226,236]
};
icon('tool_base',(d)=>{});
function toolIcon(type, tier){
  const name='tool_'+type+'_'+tier;
  icon(name,(d)=>{
    clear(d);
    const c=TOOLCOL[tier];
    const hi=[Math.min(255,c[0]+48), Math.min(255,c[1]+48), Math.min(255,c[2]+48)];
    const lo=[shade(c[0],0.64), shade(c[1],0.64), shade(c[2],0.64)];
    /* sturdy diagonal wood shaft */
    const shaftLen = type==='spear' ? 42 : 36;
    for(let k=0;k<shaftLen;k++){
      const x=(10+k*0.85)|0, y=(54-k*0.85)|0;
      rect(d,x,y,x+4,y+3, 86,58,32,255);
      rect(d,x+1,y,x+3,y+2, 146,104,58,255);
      px2(d,x+1,y, 184,136,80,255);
    }
    if(type==='pickaxe'){
      for(let t=0;t<=44;t++){
        const f=t/44;
        const x=Math.round(14 + f*36);
        const y=Math.round(8 + f*36 - Math.sin(f*Math.PI)*16);
        rect(d,x-2,y-2,x+2,y+2, lo[0],lo[1],lo[2],255);
        rect(d,x-1,y-1,x+1,y+1, c[0],c[1],c[2],255);
        px2(d,x-1,y-1, hi[0],hi[1],hi[2],255);
      }
    } else if(type==='axe'){
      for(let y=8;y<36;y++) for(let x=26;x<54;x++){
        const dx=x-34, dy=y-22;
        if(dx*dx*0.6 + dy*dy < 180 && x>28 && (y<30 || x>36)){
          const edge = (x>48 || y<12);
          const col = edge ? hi : (x<33 ? lo : c);
          px2(d,x,y, col[0],col[1],col[2],255);
        }
      }
    } else if(type==='shovel'){
      for(let y=6;y<28;y++) for(let x=34;x<56;x++){
        const dx=(x-45)/10, dy=(y-17)/11;
        if(dx*dx+dy*dy < 1.05){
          const col = (dx+dy<-0.3) ? hi : (dx+dy>0.55 ? lo : c);
          px2(d,x,y, col[0],col[1],col[2],255);
        }
      }
    } else if(type==='machete'){
      for(let k=0;k<34;k++){
        const x=22+k, y=42-k;
        rect(d,x,y-3,x+3,y+2, lo[0],lo[1],lo[2],255);
        rect(d,x,y-2,x+2,y+1, c[0],c[1],c[2],255);
        px2(d,x,y-2, hi[0],hi[1],hi[2],255);
      }
      rect(d,18,38,28,44, 72,54,36,255);
    } else if(type==='spear'){
      for(let y=4;y<22;y++) for(let x=42;x<60;x++){
        if((60-x)+(y-4)<18 && (x-42)+(22-y)<18){
          const col=(x-y>34)?hi:c;
          px2(d,x,y, col[0],col[1],col[2],255);
        }
      }
    }
  });
}
for(const tier of Object.keys(TOOLCOL)) for(const type of ['pickaxe','axe','shovel','machete','spear']) toolIcon(type,tier);

/* ---------------- Creature Skins with Species Markings ---------------- */
function mobSkin(name, opts){
  def(name,(d,H,rng)=>{
    clear(d);
    const o = opts;
    const eyeC = o.eye || [18,18,20];
    const mzC = o.mz || o.horn || [120,96,84];
    const hornC = o.horn || o.mz || [164,142,110];
    const beakC = o.beak || [228,160,60];
    const wingC = o.w0 || [200,195,185];
    const tailC = o.tail || o.c0 || [90,70,50];
    const headC = o.head0 || o.c0;
    const limbC = o.limb0 || o.c0;
    const R = U.mulberry32(o.seed*97 + 13);
    for(let cy=0;cy<4;cy++) for(let cx=0;cx<4;cx++){
      const baseX=cx*16, baseY=cy*16;
      const kind=o.cells[cy*4+cx];
      for(let y=0;y<16;y++) for(let x=0;x<16;x++){
        const gx=baseX+x, gy=baseY+y;
        if(kind==='empty'){ H[gy*64+gx]=0; continue; }
        const g=fbm(o.seed*11+kind.length, gx*1.5, gy*1.5, 3);
        let col;
        if(kind==='fur'){
          col=[o.c0[0]+g*o.cdiff[0], o.c0[1]+g*o.cdiff[1], o.c0[2]+g*o.cdiff[2]];
          /* Species coat markings! */
          if(o.pattern==='stripes'){
            const stripe = Math.sin(x*1.15 + Math.sin(y*0.35)*1.4);
            if(stripe > 0.52) col=[28,24,22];
          } else if(o.pattern==='spots'){
            const sn = fbm(o.seed*31, gx*3.2, gy*3.2, 2);
            if(sn > 0.64) col=[o.p0[0], o.p0[1], o.p0[2]];
          } else if(o.pattern==='patches'){
            const pn = fbm(o.seed*19, gx*1.3, gy*1.3, 2);
            if(pn > 0.56) col=[o.p0[0]+g*20, o.p0[1]+g*20, o.p0[2]+g*20];
          } else if(o.pattern==='wool'){
            const curl = ((x^y)&3)===0 ? 18 : -8;
            col=[col[0]+curl, col[1]+curl, col[2]+curl];
          } else if(o.pattern==='scales'){
            const sc = ((x+((y&1)*2))&3)===0 ? 22 : -10;
            col=[col[0]+sc, col[1]+sc+6, col[2]+sc+10];
          }
        }
        else if(kind==='limb') col=[limbC[0]+g*o.cdiff[0]*0.7, limbC[1]+g*o.cdiff[1]*0.7, limbC[2]+g*o.cdiff[2]*0.7];
        else if(kind==='head'||kind==='face') col=[headC[0]+g*o.cdiff[0]*0.75, headC[1]+g*o.cdiff[1]*0.75, headC[2]+g*o.cdiff[2]*0.75];
        else if(kind==='belly') col=[o.b0[0]+g*28, o.b0[1]+g*24, o.b0[2]+g*20];
        else if(kind==='wing') col=[wingC[0]+g*22, wingC[1]+g*22, wingC[2]+g*22];
        else col=[o.c0[0],o.c0[1],o.c0[2]];
        px2(d,gx,gy, shade(col[0],1), shade(col[1],1), shade(col[2],1), 255);
        H[gy*64+gx]=0.5+g*0.45;
      }
    }
    if(o.eyeCell>=0){
      const ex=(o.eyeCell%4)*16, ey=((o.eyeCell/4)|0)*16;
      const eye=(x,y,c)=>{ rect(d,ex+x,ey+y,ex+x+1,ey+y+1,c[0],c[1],c[2],255); };
      eye(3,5,eyeC); eye(4,5,eyeC); eye(11,5,eyeC); eye(12,5,eyeC);
      if(!o.glowEyes){ eye(3,5,[255,255,255]); eye(11,5,[255,255,255]); }
      /* brow & nose bridge detail */
      rect(d,ex+6,ey+8,ex+9,ey+13, mzC[0],mzC[1],mzC[2],255);
    }
    if(o.muzzleCell>=0){
      const mx=(o.muzzleCell%4)*16, my=((o.muzzleCell/4)|0)*16;
      rect(d,mx+2,my+5,mx+13,my+14, mzC[0],mzC[1],mzC[2],255);
      rect(d,mx+5,my+8,mx+6,my+9, 20,20,22,255);
      rect(d,mx+9,my+8,mx+10,my+9, 20,20,22,255);
      hline(d,mx+5,mx+10,my+12, 34,26,24,255);
    }
    if(o.hornCell>=0){
      const hx=(o.hornCell%4)*16, hy=((o.hornCell/4)|0)*16;
      rect(d,hx+1,hy+1,hx+14,hy+14, hornC[0],hornC[1],hornC[2],255);
    }
    if(o.beakCell>=0){
      const bx=(o.beakCell%4)*16, by=((o.beakCell/4)|0)*16;
      rect(d,bx+1,by+2,bx+14,by+13, beakC[0],beakC[1],beakC[2],255);
    }
    if(o.wingCell>=0){
      const wx=(o.wingCell%4)*16, wy=((o.wingCell/4)|0)*16;
      for(let y=1;y<15;y++) rect(d,wx+1,wy+y,wx+14,wy+y, wingC[0],wingC[1],wingC[2],255);
    }
    if(o.tailCell>=0){
      const tx=(o.tailCell%4)*16, ty=((o.tailCell/4)|0)*16;
      rect(d,tx+2,ty+1,tx+13,ty+14, tailC[0],tailC[1],tailC[2],255);
    }
  });
}

mobSkin('mob_cow_brown',{seed:1,pattern:'patches',c0:[108,66,38],cdiff:[48,32,20],b0:[176,144,116],p0:[226,214,196],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[188,154,132],horn:[218,208,184]});
mobSkin('mob_cow_black',{seed:2,pattern:'patches',c0:[36,36,40],cdiff:[34,34,38],b0:[130,128,130],p0:[234,234,238],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[166,144,140],horn:[214,206,188]});
mobSkin('mob_boar',{seed:3,c0:[68,50,40],cdiff:[40,30,22],b0:[102,82,68],p0:[68,50,40],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[148,108,92],horn:[236,228,202]});
mobSkin('mob_bear_brown',{seed:4,c0:[78,52,30],cdiff:[48,32,18],b0:[124,92,62],p0:[78,52,30],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[152,118,86],horn:[64,42,24]});
mobSkin('mob_bear_black',{seed:5,c0:[32,32,36],cdiff:[28,28,32],b0:[76,74,78],p0:[32,32,36],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[118,104,92],horn:[28,28,30]});
mobSkin('mob_bear_polar',{seed:19,c0:[226,230,234],cdiff:[24,24,26],b0:[242,244,248],p0:[226,230,234],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[48,46,48],horn:[212,216,222]});
mobSkin('mob_wolf',{seed:6,c0:[116,118,124],cdiff:[58,58,64],b0:[208,208,214],p0:[116,118,124],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,eye:[232,186,52],mz:[74,70,68],horn:[96,98,104],tail:[148,148,154]});
mobSkin('mob_duck',{seed:7,c0:[152,136,114],cdiff:[44,38,32],head0:[32,102,62],b0:[218,214,204],w0:[116,102,86],cells:['fur','fur','fur','fur','head','face','head','fur','beak','belly','wing','wing','tail','empty','tail','empty'],eyeCell:5,beakCell:8,beak:[238,168,46],tailCell:14});
mobSkin('mob_horse',{seed:8,c0:[128,84,52],cdiff:[54,36,22],b0:[144,98,64],limb0:[78,52,32],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[86,58,38],horn:[42,30,22],tail:[40,28,20]});
mobSkin('mob_shark',{seed:9,c0:[76,92,110],cdiff:[32,38,44],b0:[224,228,232],p0:[76,92,110],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','tail','empty'],eyeCell:5,muzzleCell:8,tailCell:14,mz:[214,218,224],tail:[66,80,96]});
mobSkin('mob_fish',{seed:20,pattern:'scales',c0:[86,138,162],cdiff:[42,54,48],b0:[218,226,224],p0:[184,214,224],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','tail','empty'],eyeCell:5,muzzleCell:8,tailCell:14,mz:[148,186,200],tail:[114,154,174]});
mobSkin('mob_deer',{seed:11,pattern:'spots',c0:[144,98,58],cdiff:[44,32,20],b0:[224,208,180],p0:[232,216,184],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[66,48,36],horn:[196,178,144],tail:[236,228,210]});
mobSkin('mob_sheep',{seed:12,pattern:'wool',c0:[228,224,212],cdiff:[24,22,20],head0:[68,62,56],limb0:[68,62,56],b0:[238,236,226],p0:[228,224,212],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[54,48,44],horn:[56,50,46]});
mobSkin('mob_camel',{seed:13,c0:[198,164,110],cdiff:[40,32,20],b0:[228,202,154],p0:[198,164,110],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[156,128,88],horn:[150,120,76]});
mobSkin('mob_tiger',{seed:14,pattern:'stripes',c0:[218,134,46],cdiff:[38,24,12],b0:[242,226,198],p0:[26,22,20],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,eye:[238,198,42],mz:[238,228,214],horn:[210,126,44],tail:[212,128,44]});
mobSkin('mob_ostrich',{seed:15,c0:[40,38,42],cdiff:[28,26,30],head0:[196,164,148],limb0:[192,158,140],b0:[54,50,54],w0:[234,232,228],cells:['fur','fur','fur','fur','head','face','head','fur','beak','belly','wing','wing','tail','empty','tail','empty'],eyeCell:5,beakCell:8,beak:[232,178,76],tailCell:14});
mobSkin('mob_seagull',{seed:16,c0:[238,240,244],cdiff:[18,18,22],b0:[248,250,252],w0:[152,160,172],cells:['fur','fur','fur','fur','head','face','head','fur','beak','belly','wing','wing','tail','empty','tail','empty'],eyeCell:5,beakCell:8,beak:[242,188,52],tailCell:14});
mobSkin('mob_hyena',{seed:17,pattern:'spots',c0:[154,132,96],cdiff:[42,36,24],b0:[202,186,150],p0:[66,54,42],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[54,46,40],horn:[88,74,56]});
mobSkin('mob_werewolf',{seed:18,c0:[54,46,44],cdiff:[36,30,28],b0:[96,82,76],p0:[54,46,44],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,eye:[255,42,36],glowEyes:true,mz:[116,46,44],horn:[46,38,36],tail:[68,58,54]});

/* --- Player Character Parts --- */
def('pl_skin',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(77,x,y,2);
    px2(d,x,y, 228+g*22, 188+g*20, 154+g*18, 255);
    H[y*64+x]=0.5+g*0.4;
  }
  for(let y=0;y<16;y++) for(let x=16;x<32;x++) px2(d,x,y, 212,172,138,255);
});
def('pl_head',(d,H,rng)=>{
  clear(d);
  const hair=[48,38,32], hairHi=[66,54,46];
  const skin=[232,194,162];
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(78,x,y,2);
    const cx=(x/16)|0, cy=(y/16)|0;
    if(cy===1&&cx===1) px2(d,x,y, skin[0]+g*12, skin[1]+g*10, skin[2]+g*8, 255);
    else if(cy===1&&cx===0) px2(d,x,y, hair[0]+g*16, hair[1]+g*14, hair[2]+g*12, 255);
    else if(cy===0&&cx===0) px2(d,x,y, hairHi[0]+g*14, hairHi[1]+g*12, hairHi[2]+g*10, 255);
    else px2(d,x,y, 218+g*16, 180+g*14, 148+g*12, 255);
    H[y*64+x]=0.5+g*0.4;
  }
  const fx=16, fy=16;
  rect(d,fx+3,fy+5, fx+5,fy+6, 248,246,242,255);
  rect(d,fx+4,fy+5, fx+5,fy+6, 36,48,66,255);
  rect(d,fx+10,fy+5, fx+12,fy+6, 248,246,242,255);
  rect(d,fx+11,fy+5, fx+12,fy+6, 36,48,66,255);
  rect(d,fx+7,fy+6, fx+8,fy+9, 244,206,174,255);
  rect(d,fx+6,fy+7, fx+9,fy+8, 232,190,158,255);
  rect(d,fx+6,fy+10, fx+9,fy+10, 126,76,62,255);
  rect(d,fx+5,fy+11, fx+10,fy+11, 66,48,38,255);
  rect(d,fx+4,fy+13, fx+11,fy+14, 58,42,34,255);
  rect(d,fx+3,fy+15, fx+12,fy+15, 50,36,28,255);
  rect(d,fx+2,fy+3, fx+13,fy+3, hair[0],hair[1],hair[2],255);
});
def('pl_cloth',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(79,x,y,3);
    const cx=(x/16)|0, cy=(y/16)|0;
    let v=226+g*22;
    if(cx===1&&cy===0) v*=0.88;
    px2(d,x,y, v, v, v, 255);
    H[y*64+x]=0.55+g*0.3;
  }
  for(let k=0;k<5;k++) rect(d,16+7, 8+k*10, 16+8, 8+k*10, 124,120,114,255);
});
def('pl_armor',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(80,x,y,2);
    const band=((y/4)|0)%2;
    const v=(band?238:208)+g*20;
    px2(d,x,y, v, v+4, v+10, 255);
    H[y*64+x]=0.78;
  }
});
def('pl_leather',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(81,x,y,3);
    px2(d,x,y, 164+g*46, 118+g*34, 72+g*24, 255);
    H[y*64+x]=0.5+g*0.3;
  }
});
def('pl_fur',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(82,x,y,4);
    px2(d,x,y, 134+g*62, 102+g*46, 68+g*30, 255);
    H[y*64+x]=0.45+g*0.5;
  }
});

TJ.gen = function(name){
  if(!TJ.pixels) TJ.pixels={};
  if(!TJ.height) TJ.height={};
  if(TJ.pixels[name] && TJ.height[name]) return;
  const fn = TEX[name];
  const d = new Uint8ClampedArray(64*64*4);
  const H = new Float32Array(64*64);
  if(fn){
    try{ fn(d,H,U.mulberry32(TJ.hash(name))); }catch(e){ SC.log('tex fail '+name+': '+e.message); }
  } else {
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const c=(((x>>3)+(y>>3))&1)?[180,0,180]:[40,40,40]; set(d,x,y,c[0],c[1],c[2],255); }
  }
  TJ.pixels[name]=d;
  TJ.height[name]=H;
};

/* Calibrated PBR roughness / metalness LUT */
const MAT={
  glass:[0.14,0.10], framed_glass:[0.18,0.10], ice:[0.12,0.06],
  solid_iron:[0.32,0.90], solid_copper:[0.38,0.85], solid_coal:[0.56,0.05],
  iron_door:[0.36,0.82],
  granite:[0.78,0.0], marble:[0.64,0.0], limestone:[0.80,0.0], clay:[0.86,0.0],
  basalt:[0.76,0.0], sandstone_top:[0.82,0.0], sandstone_side:[0.82,0.0],
  copper_ore:[0.52,0.28], iron_ore:[0.52,0.32], coal_ore:[0.60,0.05],
  diamond_ore:[0.36,0.20], germanium_ore:[0.44,0.38], sulfur_ore:[0.60,0.0], saltpeter_ore:[0.68,0.0],
  snow:[0.68,0.0], snow_block:[0.70,0.0], magma:[0.52,0.0], furnace_front_lit:[0.55,0.0]
};
for(const k in MAT){ if(TJ.meta && TJ.meta[k]) TJ.meta[k]=MAT[k]; }

TJ.genAll = function(){
  if(!TJ.allNames || !TJ.allNames.length) TJ.allNames = B.texNames.slice();
  const n = TJ.allNames.length;
  const albedo = new Uint8Array(64*64*4*n);
  const normal = new Uint8Array(64*64*4*n);
  const mat = new Uint8Array(n*4);
  for(let i=0;i<n;i++){
    const name=TJ.allNames[i];
    TJ.gen(name);
    const d=TJ.pixels[name], H=TJ.height[name];
    const meta=(TJ.meta&&TJ.meta[name])||[0.92,0];
    mat[i*4]=U.clamp255(meta[0]*255); mat[i*4+1]=U.clamp255((meta[1]||0)*255); mat[i*4+2]=0; mat[i*4+3]=255;
    albedo.set(d, i*64*64*4);
    const off=i*64*64*4;
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const idx=y*64+x;
      const xl1=(x+62)&63, xr1=(x+2)&63, yu1=(y+62)&63, yd1=(y+2)&63;
      const hl=(H[y*64+xl1]+H[y*64+((x+63)&63)])*0.5, hr=(H[y*64+xr1]+H[y*64+((x+1)&63)])*0.5;
      const hu=(H[yu1*64+x]+H[((y+63)&63)*64+x])*0.5, hd=(H[yd1*64+x]+H[((y+1)&63)*64+x])*0.5;
      const sx=(hl-hr)*0.85, sy=(hu-hd)*0.85;
      let nx=sx, ny=sy, nz=1;
      const len=Math.hypot(nx,ny,nz)||1;
      nx/=len; ny/=len; nz/=len;
      const o=off+idx*4;
      normal[o]=(nx*0.5+0.5)*255; normal[o+1]=(ny*0.5+0.5)*255; normal[o+2]=(nz*0.5+0.5)*255;
      normal[o+3]=U.clamp255(H[idx]*255);
    }
  }
  TJ.albedo=albedo; TJ.normal=normal; TJ.mat=mat; TJ.layerCount=n;
};

TJ.iconURL = function(name){
  if(TJ.iconCache[name]) return TJ.iconCache[name];
  if(!TJ.pixels[name]) TJ.gen(name);
  const d = TJ.pixels[name];
  if(!d) return '';
  const cv=document.createElement('canvas'); cv.width=64; cv.height=64;
  const ctx=cv.getContext('2d');
  const id=ctx.createImageData(64,64);
  id.data.set(d);
  ctx.putImageData(id,0,0);
  const url=cv.toDataURL();
  TJ.iconCache[name]=url;
  return url;
};
})();

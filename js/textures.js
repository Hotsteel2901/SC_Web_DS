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
  const extra = ['mob_cow_brown','mob_cow_black','mob_boar','mob_bear_brown','mob_bear_black','mob_wolf','mob_duck','mob_horse','mob_shark',
    'mob_deer','mob_sheep','mob_camel','mob_tiger','mob_ostrich','mob_seagull','mob_hyena','mob_werewolf',
    'pl_head','pl_skin','pl_cloth','pl_armor','pl_leather','pl_fur'];
  for(const n of extra) TJ.gen(n);
  TJ.allNames = B.texNames.concat(iconNames.filter(n=>B.texNames.indexOf(n)<0)).concat(extra);
  TJ.allNames = TJ.allNames.filter((n,i,a)=>a.indexOf(n)===i && n);
  TJ.allNames.forEach((n,i)=> TJ.layer[n]=i);
  TJ.genAll();
};

TJ.hash = function(s){ let h=2166136261; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0; };

function set(d,x,y,r,g,b,a){ const i=(((y&63)<<6)+(x&63))<<2; d[i]=r;d[i+1]=g;d[i+2]=b;d[i+3]=a===undefined?255:a; }
function get(d,x,y){ const i=(((y&63)<<6)+(x&63))<<2; return [d[i],d[i+1],d[i+2],d[i+3]]; }
function clear(d){ d.fill(0); }
function fill(d,r,g,b,a){ for(let i=0;i<4096;i++){ d[i*4]=r;d[i*4+1]=g;d[i*4+2]=b;d[i*4+3]=a===undefined?255:a; } }
function shade(v,f){ v=Math.round(v*f); return v<0?0:v>255?255:v; }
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
function px2(d,x,y,r,g,b,a){ if(x<0||y<0||x>63||y>63) return; set(d,x,y,r,g,b,a); }
function rect(d,x0,y0,x1,y1,r,g,b,a){ for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) px2(d,x,y,r,g,b,a); }
function hline(d,x0,x1,y,r,g,b,a){ for(let x=x0;x<=x1;x++) px2(d,x,y,r,g,b,a); }
function vline(d,x,y0,y1,r,g,b,a){ for(let y=y0;y<=y1;y++) px2(d,x,y,r,g,b,a); }
function tintedNoise(d,H,seed,c0,c1,amp,oct,heightAmp){
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const n = fbm(seed,x,y,oct||4);
    const n2 = tnoise(seed+91,24,x,y);
    let t = (n*0.86+n2*0.14)*amp + (1-amp)*0.5;
    t = U.clamp(t,0,1);
    px2(d,x,y, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t), 255);
    H[y*64+x] = 0.5 + (t-0.5)*(heightAmp||1);
  }
}
function speckle(d,seed,n,colors,smin,smax){
  const rng = U.mulberry32(seed);
  n = Math.round(n*0.35);
  for(let i=0;i<n;i++){
    const x=(rng()*64)|0, y=(rng()*64)|0, s=smin+rng()*(smax-smin);
    const c=colors[(rng()*colors.length)|0];
    rect(d,Math.round(x-s/2),Math.round(y-s/2),Math.round(x+s/2),Math.round(y+s/2),c[0],c[1],c[2],255);
  }
}
function oreTex(base, seed, blob, edge, gems){
  return function(d,H,rng){
    TEX[base](d,H,rng);
    const R = U.mulberry32(seed);
    for(let i=0;i<7;i++){
      const cx = 8+ (R()*48)|0, cy = 8 + (R()*48)|0;
      const r = 4 + R()*4;
      for(let y=-r-2;y<=r+2;y++) for(let x=-r-2;x<=r+2;x++){
        const dist = Math.hypot(x,y);
        if(dist>r) continue;
        const t = dist/r;
        const shade2 = 0.55+0.45*Math.cos((x+y)*1.3);
        const col = dist>r-1.4 ? edge : blob;
        px2(d, ((cx+x)|0), ((cy+y)|0), shade(col[0]*shade2), shade(col[1]*shade2), shade(col[2]*shade2), 255);
        H[((cy+y)&63)*64+((cx+x)&63)] = 0.75 - t*0.25;
      }
      if(gems && R()<0.5){
        for(let k=0;k<3;k++){
          const gx=(cx-2+R()*4)|0, gy=(cy-2+R()*4)|0;
          px2(d,gx,gy,gems[0],gems[1],gems[2],255);
        }
      }
    }
  };
}
const TEX = {};
function def(name, fn, rough, metal){ TEX[name]=fn; TJ.meta = TJ.meta||{}; TJ.meta[name]=[rough===undefined?0.92:rough, metal||0]; }

def('missing',(d)=>{ for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const c=(((x>>3)+(y>>3))&1)?[255,0,255]:[30,30,30]; px2(d,x,y,c[0],c[1],c[2],255);} });
def('granite',(d,H,rng)=> tintedNoise(d,H,TJ.hash('granite'),[92,92,96],[142,140,138],0.9,4,2.2));
def('grass_top',(d,H,rng)=>{
  tintedNoise(d,H,777,[66,112,42],[124,182,78],1.0,5,1.9);
  /* clumps and blades give the surface readable detail instead of flat colour */
  const r=U.mulberry32(551);
  for(let i=0;i<220;i++){
    const x=(r()*64)|0, y=(r()*64)|0;
    const dark=r()<0.55;
    const c=dark?[52,88,34]:[140,196,92];
    const len=dark?1+((r()*2)|0):1;
    for(let k=0;k<len;k++) px2(d,(x+k)&63,y, c[0],c[1],c[2],255);
    H[((y&63)*64)+(x&63)]=dark?0.55:0.95;
  }
  speckle(d,913,70,[[46,80,30],[158,210,104],[96,152,62]],1,2);
});
def('grass_side',(d,H,rng)=>{
  TEX.dirt(d,H,rng);
  const r2=U.mulberry32(99);
  for(let x=0;x<64;x++){
    const h = 8 + ((r2()*8)|0);
    for(let y=0;y<h;y++){
      const t=y/h;
      px2(d,x,y, U.lerp(78,96,t), U.lerp(140,170,t), U.lerp(52,62,t),255);
      H[y*64+x]=0.9;
    }
    if(h>10) for(let k=0;k<2;k++){
      const yy=h+((r2()*4)|0);
      px2(d,x,yy, 70,120,46,255);
    }
  }
});
def('dirt',(d,H,rng)=>{
  tintedNoise(d,H,1234,[92,66,42],[132,98,62],0.95,4,2.0);
  speckle(d,222,70,[[80,56,34],[140,104,68],[70,50,30]],1,3);
});
def('bedrock',(d,H,rng)=>{
  tintedNoise(d,H,31,[40,40,44],[80,80,84],0.9,3,2.6);
  speckle(d,32,120,[[30,30,32],[95,95,98],[20,20,22]],2,5);
});
def('basalt',(d,H,rng)=>{
  tintedNoise(d,H,88,[38,40,46],[70,72,80],0.8,3,2.4);
  const r2=U.mulberry32(89);
  for(let i=0;i<6;i++){
    const x=(r2()*64)|0;
    for(let y=0;y<64;y++) px2(d,x+((Math.sin(y*0.2+i)*1.5)|0),y,30,32,38,255);
  }
});
def('cobblestone',(d,H,rng)=>{
  fill(d,64,62,60);
  const R=U.mulberry32(444);
  for(let i=0;i<26;i++){
    const cx=(R()*64)|0, cy=(R()*64)|0, r=4+R()*6;
    const base=100+R()*45;
    for(let y=-r;y<=r;y++) for(let x=-r;x<=r;x++){
      if(Math.hypot(x,y)>r) continue;
      const t=Math.hypot(x,y)/r, s=base*(1-t*0.25);
      px2(d,cx+x,cy+y, shade(s,0.98), shade(s,0.99), shade(s,1.02), 255);
      H[((cy+y)&63)*64+((cx+x)&63)]=0.5+ (1-t)*0.5;
    }
  }
  speckle(d,445,50,[[60,58,56],[130,128,124]],1,2);
});
def('planks',(d,H,rng)=>{
  const R=U.mulberry32(707);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const row=(y/16)|0, off=row*7;
    const g=fbm(700,x*0.5+off,y,3);
    const s=128+g*40;
    px2(d,x,y, shade(s,0.96), shade(s,0.72), shade(s,0.42),255);
    H[y*64+x]=0.5+g*0.4;
  }
  for(let r=0;r<4;r++){ hline(d,0,63,r*16, 60,44,28,255); }
  for(let r=0;r<4;r++){ for(let k=0;k<2;k++){ const x=((R()*60)|0)+2; vline(d,x,r*16+2,r*16+13, 70,52,32,255);} }
});
function logTex(seed, bark0, bark1, ringCol, ringDark){
  return function(d,H,rng){
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed,x,y,3);
      const v=(x/64);
      const s=(g*0.7+v*0.3);
      px2(d,x,y, U.lerp(bark0[0],bark1[0],s), U.lerp(bark0[1],bark1[1],s), U.lerp(bark0[2],bark1[2],s),255);
      H[y*64+x]=0.4+g*0.7;
    }
    const R=U.mulberry32(seed+1);
    for(let i=0;i<10;i++){
      const x=(R()*64)|0, y=(R()*64)|0, len=6+R()*20;
      for(let k=0;k<len;k++){ px2(d,x+((R()*2-1)|0),y+k, bark0[0]*0.7, bark0[1]*0.7, bark0[2]*0.7,255); }
    }
  };
}
E('oak_log_side', logTex(11,[74,52,30],[118,88,50]));
E('birch_log_side', logTex(12,[210,208,198],[234,232,222]));
E('spruce_log_side', logTex(13,[52,38,24],[86,62,38]));
E('poplar_log_side', logTex(14,[120,102,72],[168,150,116]));
function logTop(ringer){ return function(d,H,rng){
  const R=U.mulberry32(ringer);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const dx=x-32, dy=y-32; const r=Math.hypot(dx,dy);
    const ring=Math.sin(r*1.1)*0.5+0.5;
    const s=0.55+ring*0.45;
    px2(d,x,y, 150*s+20, 116*s+14, 72*s+8, 255);
    H[y*64+x]=0.5+ring*0.2;
  }
};
}
E('oak_log_top', logTop(21));
E('birch_log_top', logTop(22));
E('spruce_log_top', logTop(23));
E('poplar_log_top', logTop(24));
function leavesTex(seed, c0, c1, holeColor){
  return function(d,H,rng){
    clear(d);
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed,x*1.4,y*1.4,4);
      const a = g>0.42 ? 255 : (g>0.34?150:0);
      if(a===0){ H[y*64+x]=0; continue; }
      const t=U.clamp((g-0.3)/0.5,0,1);
      px2(d,x,y, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t), a);
      H[y*64+x]=0.4+t*0.6;
    }
    const R=U.mulberry32(seed+5);
    for(let i=0;i<26;i++){ const x=(R()*64)|0,y=(R()*64)|0; px2(d,x,y, holeColor[0],holeColor[1],holeColor[2],255); }
  };
}
E('oak_leaves', leavesTex(301,[46,98,32],[86,150,54],[30,64,22]));
E('birch_leaves', leavesTex(302,[92,150,60],[150,196,96],[60,100,40]));
E('spruce_leaves', leavesTex(303,[28,74,44],[56,110,66],[18,48,30]));
E('poplar_leaves', leavesTex(304,[70,130,50],[124,176,76],[44,84,34]));
def('water',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(606,x*0.8,y*0.8,4);
    const g2=fbm(607,x*0.4,y*0.4,3);
    const t=g*0.6+g2*0.4;
    px2(d,x,y, U.lerp(30,60,t), U.lerp(90,140,t), U.lerp(160,210,t), 200);
    H[y*64+x]=t;
  }
});
def('magma',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(808,x*1.2,y*1.2,4);
    const hot = g>0.55;
    if(hot){ const t=(g-0.55)/0.45; px2(d,x,y, 255, 120+t*120, 30+t*60, 255); H[y*64+x]=1; }
    else { const t=g/0.55; px2(d,x,y, 40+t*30, 14+t*10, 12+t*8, 255); H[y*64+x]=0.3; }
  }
});
def('sand',(d,H,rng)=>{
  tintedNoise(d,H,909,[206,192,142],[232,220,172],0.8,4,1.2);
  speckle(d,910,60,[[196,180,130],[240,228,184]],1,2);
});
def('sandstone_top',(d,H,rng)=>{
  tintedNoise(d,H,911,[200,184,136],[226,212,164],0.7,3,0.8);
});
def('sandstone_side',(d,H,rng)=>{
  tintedNoise(d,H,912,[204,188,140],[230,216,168],0.7,3,0.8);
  hline(d,0,63,10, 176,160,116,255);
  hline(d,0,63,11, 236,222,176,255);
  for(let y=20;y<64;y+=14){ hline(d,0,63,y, 182,166,120,255); }
});
def('gravel',(d,H,rng)=>{
  tintedNoise(d,H,1010,[110,104,98],[164,158,150],0.95,3,2.0);
  speckle(d,1011,110,[[86,82,76],[150,144,136],[190,184,176],[70,66,62]],1,3);
});
def('clay',(d,H,rng)=> tintedNoise(d,H,1111,[142,148,160],[178,184,196],0.7,3,1.2));
def('glass',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++) px2(d,x,y, 190,220,235, 55);
  for(let i=0;i<64;i++){ px2(d,i,0, 225,242,252, 200); px2(d,i,63, 225,242,252,200); px2(d,0,i,225,242,252,200); px2(d,63,i,225,242,252,200); }
  for(let k=0;k<40;k++) px2(d,6+k, 52-k, 235,248,255, 90);
  for(let k=0;k<26;k++) px2(d,28+k, 40-k, 235,248,255, 60);
});
def('framed_glass',(d,H,rng)=>{
  TEX.glass(d,H,rng);
  rect(d,0,0,63,3, 116,84,48,255); rect(d,0,60,63,63,116,84,48,255);
  rect(d,0,0,3,63,116,84,48,255); rect(d,60,0,63,63,116,84,48,255);
  rect(d,30,0,33,63,116,84,48,255); rect(d,0,30,63,33,116,84,48,255);
});
def('ice',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1212,x,y,4);
    px2(d,x,y, U.lerp(150,205,g), U.lerp(200,235,g), U.lerp(235,255,g), 120);
    H[y*64+x]=0.5+g*0.3;
  }
  const R=U.mulberry32(1213);
  for(let i=0;i<14;i++){
    let x=(R()*64)|0,y=(R()*64)|0,a=R()*6.28;
    for(let k=0;k<14;k++){ px2(d,x,y, 120,170,210, 170); x+=Math.cos(a)*1.4; y+=Math.sin(a)*1.4; }
  }
});
def('snow',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1313,x,y,3);
    const v=222+g*30;
    px2(d,x,y, v, v, v+8, 255);
    H[y*64+x]=0.6+g*0.3;
  }
});
def('snow_block',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1314,x,y,3);
    const v=226+g*26;
    px2(d,x,y, v, v, v+6, 255);
    H[y*64+x]=0.5+g*0.4;
  }
  speckle(d,1315,30,[[255,255,255],[205,212,225]],1,2);
});
function cactusTex(seed, top){
  return function(d,H,rng){
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed,x*0.9,y*0.9,3);
      px2(d,x,y, U.lerp(46,86,g), U.lerp(110,150,g), U.lerp(46,70,g),255);
      H[y*64+x]=0.5+g*0.4;
    }
    for(let x=6;x<64;x+=13){ vline(d,x,0,63, 34,84,38,255); vline(d,x+1,0,63, 96,150,84,255); }
    const R=U.mulberry32(seed+3);
    for(let i=0;i<20;i++){ const x=(R()*64)|0,y=(R()*64)|0; px2(d,x,y, 235,235,200,255); px2(d,x,y+1, 220,220,190,255); }
    if(top){ for(let yy=0;yy<64;yy++) for(let xx=0;xx<64;xx++){ const r=Math.hypot(xx-32,yy-32); if(r<9) px2(d,xx,yy, 120,170,90,255); } }
  };
}
E('cactus_side', cactusTex(1414,false));
E('cactus_top', cactusTex(1415,true));
def('pumpkin_top',(d,H,rng)=>{
  TEX.pumpkin_side(d,H,rng);
  for(let y=20;y<44;y++) for(let x=20;x<44;x++){ const r=Math.hypot(x-32,y-32); if(r<8) px2(d,x,y, 120,160,70,255); else if(r<10) px2(d,x,y,90,130,54,255); }
});
def('pumpkin_side',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1515,x*0.6,y*0.6,3);
    px2(d,x,y, U.lerp(196,236,g), U.lerp(110,150,g), U.lerp(24,44,g),255);
    H[y*64+x]=0.5+g*0.5;
  }
  for(let x=8;x<64;x+=16){ vline(d,x,0,63, 176,96,22,255); vline(d,x+1,0,63, 236,170,60,255); }
});
def('wicker_lamp',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const weave = ((Math.sin(x*0.9)+Math.sin(y*0.9))>0)?1:0;
    const g=fbm(1616,x,y,3);
    const s=0.7+g*0.4;
    px2(d,x,y, (170+weave*40)*s, (130+weave*34)*s, (72+weave*20)*s,255);
    H[y*64+x]=0.5+weave*0.4;
  }
  const R=U.mulberry32(1617);
  for(let i=0;i<3;i++){
    const cx=((R()*56)|0)+4, cy=((R()*56)|0)+4;
    for(let y=-4;y<=4;y++) for(let x=-4;x<=4;x++){ const r=Math.hypot(x,y); if(r<=4) px2(d,cx+x,cy+y, 255, 240- r*8, 180-r*12, 255); }
  }
});
def('campfire_log',(d,H,rng)=>{
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(1717,x,y,3);
    const band=(y%20<10)?0.75:1;
    px2(d,x,y, (70+g*30)*band, (46+g*20)*band, (26+g*12)*band, 255);
    H[y*64+x]=0.5+g*0.5;
  }
  const R=U.mulberry32(1718);
  for(let i=0;i<8;i++){ const y=(R()*64)|0; hline(d,0,63,y, 40,28,16,255); }
});
function chestTex(seed, face, front){
  return function(d,H,rng){
    for(let y=0;y<64;y++) for(let x=0;x<64;x++){
      const g=fbm(seed,x*0.7,y*0.7,3);
      px2(d,x,y, U.lerp(120,164,g), U.lerp(80,110,g), U.lerp(40,60,g),255);
      H[y*64+x]=0.5+g*0.5;
    }
    for(let x=0;x<64;x+=13) vline(d,x,0,63, 96,62,30,255);
    if(face==='side'||face==='front'){
      hline(d,0,63,18, 80,52,26,255); hline(d,0,63,19, 156,116,64,255);
      hline(d,0,63,20, 92,60,28,255);
    }
    if(front){
      rect(d,26,34,37,49, 176,146,84,255);
      rect(d,28,36,35,43, 120,96,48,255);
      rect(d,29,30,34,33, 190,160,96,255);
      px2(d,31,44,40,30,16,255);
    }
    if(face==='top'){ for(let y=0;y<64;y+=21) hline(d,0,63,y, 92,62,30,255); }
  };
}
E('chest_top', chestTex(1818,'top',false));
E('chest_side', chestTex(1819,'side',false));
E('chest_front', chestTex(1820,'front',true));
function furnaceTex(seed, face, front){
  return function(d,H,rng){
    TEX.granite(d,H,rng);
    if(face==='side'){
      for(let x=4;x<64;x+=20) vline(d,x,6,58, 70,70,74,255);
    }
    if(face==='front'){
      for(let y=20;y<56;y++) for(let x=12;x<52;x++) px2(d,x,y, 26,24,26,255);
      for(let y=24;y<52;y++) for(let x=16;x<48;x++){
        const g=fbm(1919,x,y,3);
        const v=g*1.4;
        if(v>0.5) px2(d,x,y, 255, 120+v*120, 40, 255);
        else px2(d,x,y, 60+v*60, 30+v*20, 20, 255);
      }
      rect(d,10,18,53,20, 60,58,56,255);
      rect(d,10,55,53,57, 60,58,56,255);
    }
    if(face==='top'){
      rect(d,18,18,46,46, 46,44,44,255);
      rect(d,24,24,40,40, 24,22,22,255);
    }
  };
}
E('furnace_top', furnaceTex(1920,'top',false));
E('furnace_side', furnaceTex(1921,'side',false));
E('furnace_front', furnaceTex(1922,'front',true));
function wbTex(seed, face){
  return function(d,H,rng){
    TEX.planks(d,H,rng);
    if(face==='top'){
      rect(d,0,0,63,3, 84,58,32,255); rect(d,0,60,63,63,84,58,32,255);
      rect(d,0,0,3,63,84,58,32,255); rect(d,60,0,63,63,84,58,32,255);
      rect(d,30,0,33,63,84,58,32,255); rect(d,0,30,63,33,84,58,32,255);
      rect(d,14,14,28,28, 150,150,158,255); rect(d,36,36,50,50, 150,150,158,255);
      rect(d,14,36,20,50, 120,80,44,255); rect(d,44,14,50,28, 120,80,44,255);
    }
    if(face==='front'){
      rect(d,8,20,24,44, 110,74,40,255);
      rect(d,36,18,52,30, 96,96,104,255);
      hline(d,0,63,56, 84,58,32,255);
    }
  };
}
E('workbench_top', wbTex(2020,'top'));
E('workbench_side', wbTex(2021,'side'));
E('workbench_front', wbTex(2022,'front'));
/* A tuft is a clump of blades, not a bundle of single-pixel wires: each blade
   gets a dark base, a bright tip and a one-pixel shadow side, so it still reads
   as grass when the texture is minified at distance. */
def('tall_grass',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(2121);
  const tufts=[[12,54],[20,40],[27,58],[35,36],[43,50],[52,44],[58,32]];
  for(const t of tufts){
    const cx=t[0], tall=t[1];
    const blades=3+((R()*3)|0);
    for(let b=0;b<blades;b++){
      const x=cx+((R()*7)|0)-3;
      const h=tall*(0.65+R()*0.45);
      const bend=(R()*7-3.5);
      const w=R()<0.45?2:1;
      for(let k=0;k<h;k++){
        const f=k/h;
        const xx=x+(bend*f*f)|0, yy=63-k;
        const r=34+92*f, g=68+104*f, bl=28+40*f;
        px2(d,xx,yy, r, g, bl, 255);
        if(w===2) px2(d,xx+1,yy, r*0.86, g*0.9, bl*0.86, 255);
        if(k>h*0.72) px2(d,xx+(w===2?0:1),yy, r*1.12, g*1.1, bl*1.16, 235);
      }
      /* seed head on a few stems */
      if(R()<0.22){
        const xx=x+(bend)|0;
        for(let k=0;k<3;k++) px2(d,xx-1+(k&1),63-h-k, 132,164,80, 255);
      }
    }
  }
});
def('rye',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(2122);
  for(let i=0;i<20;i++){
    const x=((R()*58)|0)+3, h=34+R()*28, bend=(R()*10-5);
    for(let k=0;k<h;k++){
      const t=k/h, xx=(x+bend*t)|0, yy=63-k;
      px2(d,xx,yy, 150+R()*40, 130+R()*30, 50, 255);
      if(k>h*0.55 && (k%4<2)) px2(d,xx+1,yy, 210+R()*30, 180+R()*30, 80, 255);
    }
  }
});
/* growth stages: short green shoots, then taller blades before it ripens */
function ryeStage(seed, blades, maxH, green){
  return function(d,H,rng){
    clear(d);
    const R=U.mulberry32(seed);
    for(let i=0;i<blades;i++){
      const x=6+((R()*52)|0), h=maxH*(0.6+R()*0.4), bend=(R()*8-4);
      for(let k=0;k<h;k++){
        const t=k/h, xx=(x+bend*t)|0, yy=63-k;
        px2(d,xx,yy, green[0]+R()*26, green[1]+R()*30, green[2]+R()*18, 255);
        if(k>h*0.7) px2(d,xx+1,yy, green[0]+40, green[1]+46, green[2]+26, 255);
      }
    }
  };
}
def('rye0', ryeStage(3131, 14, 12, [92,150,64]));
def('rye1', ryeStage(4141, 18, 26, [118,164,58]));
function flowerTex(petal, center){
  return function(d,H,rng){
    clear(d);
    for(let k=0;k<24;k++) px2(d,31+((Math.sin(k*0.4))*1.5|0), 63-k, 60,120,50,255);
    for(let k=0;k<10;k++){ px2(d,26,50+k, 60,120,50,255); px2(d,28,48+k, 70,140,60,255); }
    const cx=31, cy=28;
    const petals=[[0,-6],[4,-4],[6,0],[4,4],[0,6],[-4,4],[-6,0],[-4,-4]];
    for(const p of petals) rect(d,cx+p[0]-3,cy+p[1]-3,cx+p[0]+3,cy+p[1]+3,petal[0],petal[1],petal[2],255);
    rect(d,cx-2,cy-2,cx+2,cy+2,center[0],center[1],center[2],255);
  };
}
E('flower_white', flowerTex([235,238,242],[240,200,80]));
E('flower_red', flowerTex([210,60,60],[245,210,90]));
E('flower_yellow', flowerTex([238,206,72],[180,110,30]));
def('sapling',(d,H,rng)=>{
  clear(d);
  const R=U.mulberry32(5151);
  for(let k=0;k<22;k++) px2(d,31,63-k, 96,70,42,255);
  for(let i=0;i<40;i++){
    const x=14+((R()*36)|0), y=16+((R()*28)|0);
    if(Math.hypot(x-31,y-29)<16){
      const g=R();
      px2(d,x,y, 40+g*50, 120+g*80, 40+g*40,255);
      H[y*64+x]=0.6;
    }
  }
});
def('soil',(d,H,rng)=>{
  TEX.dirt(d,H,rng);
  for(let y=6;y<64;y+=16){ hline(d,0,63,y, 62,44,28,255); hline(d,0,63,y+1, 74,52,34,255); }
  const R=U.mulberry32(2221);
  for(let i=0;i<24;i++){ const x=(R()*64)|0; vline(d,x,5+((R()*10)|0), 60+((R()*10)|0), 58,40,26,255); }
});
def('moist_soil',(d,H,rng)=>{
  TEX.soil(d,H,rng);
  for(let i=0;i<4096;i++){ d[i*4]=shade(d[i*4],0.72); d[i*4+1]=shade(d[i*4+1],0.8); d[i*4+2]=shade(d[i*4+2],1.1); }
});
def('limestone',(d,H,rng)=> tintedNoise(d,H,2323,[168,164,150],[206,202,188],0.75,3,1.4));
def('marble',(d,H,rng)=>{
  tintedNoise(d,H,2424,[222,222,226],[246,246,250],0.5,3,0.8);
  const R=U.mulberry32(2425);
  for(let i=0;i<7;i++){
    let x=(R()*64)|0,y=(R()*64)|0;
    for(let k=0;k<70;k++){
      px2(d,x,y, 130+R()*40, 132+R()*40, 142+R()*40, 150);
      x+= (R()*3-1.5)|0; y+= 1;
      if(y>63) y=0;
    }
  }
});
def('brick',(d,H,rng)=>{
  fill(d,150,144,136);
  const R=U.mulberry32(2525);
  for(let row=0;row<8;row++){
    const off=(row%2)*8;
    for(let col=-1;col<4;col++){
      const x0=col*16+off, y0=row*8;
      const s=0.8+R()*0.4;
      rect(d,x0+1,y0+1,x0+14,y0+6, shade(160*s,1), shade(66*s,1), shade(50*s,1), 255);
      for(let y=y0+1;y<=y0+6;y++) for(let x=x0+1;x<=x0+14;x++) H[((y&63)<<6)+(x&63)]=0.6;
    }
  }
});
def('solid_coal',(d,H,rng)=> tintedNoise(d,H,2626,[28,28,30],[62,62,66],0.8,4,1.8));
def('solid_iron',(d,H,rng)=>{
  tintedNoise(d,H,2727,[178,180,186],[222,226,232],0.6,3,1.2);
  rect(d,4,4,59,6, 240,244,250,255); rect(d,4,57,59,59, 130,134,140,255);
});
def('solid_copper',(d,H,rng)=> tintedNoise(d,H,2828,[170,96,50],[226,140,80],0.7,3,1.4));
E('coal_ore', oreTex('granite',2929,[30,30,32],[14,14,16]));
E('copper_ore', oreTex('granite',3030,[190,110,60],[120,66,34]));
E('iron_ore', oreTex('granite',3131,[196,180,160],[150,132,112]));
E('sulfur_ore', oreTex('granite',3232,[216,200,60],[160,140,30]));
E('saltpeter_ore', oreTex('granite',3333,[225,225,220],[170,170,168]));
E('germanium_ore', oreTex('granite',3434,[170,180,210],[110,120,160],[220,230,255]));
E('diamond_ore', oreTex('granite',3535,[110,220,226],[50,150,170],[220,255,255]));
def('torch',(d,H,rng)=>{
  clear(d);
  /* a torch should read as a fist-sized stick, not a one-texel wire */
  for(let y=24;y<64;y++){
    rect(d,26,y,37,y, 118,82,46,255);
    rect(d,26,y,28,y, 168,122,72,255);
    rect(d,35,y,37,y, 84,56,32,255);
    px2(d,27,y, 190,142,86,255);
    H[y*64+31]=0.85;
  }
  /* flame: layered teardrop with a hot core */
  for(let y=8;y<25;y++){
    const f=(24-y)/17;
    const half=1+6*Math.sin(Math.min(1,f*1.2)*Math.PI*0.55);
    for(let x=Math.round(31.5-half);x<=Math.round(31.5+half);x++){
      const e=Math.abs(x-31.5)/Math.max(1,half);
      let r=255,g=150,b=40;
      if(e<0.45){ r=255; g=226; b=120; }
      else if(e>0.82){ r=214; g=82; b=24; }
      px2(d,x,y,r,g,b,255);
    }
  }
  for(let y=14;y<24;y++) px2(d,31,y,255,250,210,255), px2(d,32,y,255,250,210,255);
});
def('fire',(d,H,rng)=>{
  clear(d);
  /* Separate flame tongues with transparent gaps.  The old version filled the
     whole lower tile, so a campfire read as one glowing orange slab. */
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
  /* embers / sparks at the tips */
  for(let i=0;i<10;i++) px2(d, (8+R()*48)|0, (36+R()*26)|0, 255, 228, 150, 255);
});
def('ember',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++) px2(d,x,y, 255, 180, 80, 255);
});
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
      px2(d,x,y, 12,10,10, 190);
      if(k%3===0) px2(d,x+1,y, 0,0,0, 120);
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
    if(r<1) px2(d,x,y,0,0,0, (1-r)*(1-r)*150);
  }
});
function E(name, fn, rough, metal){ def(name, fn, rough, metal); }

function icon(name, fn){ def(name, fn); }

icon('stick',(d)=>{
  clear(d);
  for(let k=0;k<46;k++){ const x=12+k*0.85|0, y=54-k|0; rect(d,x,y,x+3,y+1, 140,100,58,255); rect(d,x,y,x,y, 176,132,80,255); }
});
function lump(d,c0,c1,seed){
  const R=U.mulberry32(seed);
  for(let i=0;i<120;i++){
    const a=R()*6.28, r=R()*22;
    const x=32+Math.cos(a)*r, y=34+Math.sin(a)*r*0.85;
    const t=R();
    for(let yy=-3;yy<=3;yy++) for(let xx=-3;xx<=3;xx++){
      if(xx*xx+yy*yy>9) continue;
      const xx2=Math.round(x+xx), yy2=Math.round(y+yy);
      if(Math.hypot(xx2-32,(yy2-34)/0.85)<21) px2(d,xx2,yy2, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t),255);
    }
  }
}
icon('coal',(d)=>{ clear(d); lump(d,[16,16,18],[58,58,62],11); for(let k=0;k<20;k++) px2(d,20+k,40-((k*0.5)|0),90,90,96,255); });
icon('sulfur',(d)=>{ clear(d); lump(d,[196,180,40],[240,226,90],12); });
icon('saltpeter',(d)=>{ clear(d); lump(d,[214,214,208],[248,248,244],13); });
icon('gunpowder',(d)=>{ clear(d); lump(d,[70,70,74],[140,140,146],14); });
icon('germanium',(d)=>{ clear(d); diamondShape(d,[150,170,210],[220,235,255]); });
icon('diamond',(d)=>{ clear(d); diamondShape(d,[70,200,215],[210,255,255]); });
function diamondShape(d,c0,c1){
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const dx=Math.abs(x-32)/18, dy=Math.abs(y-32)/22;
    if(dx+dy<=1){
      const t=1-(dx+dy);
      px2(d,x,y, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t),255);
    }
  }
  for(let k=0;k<26;k++) px2(d,14+k,20+k*0.6|0, 255,255,255, 200);
}
function ingot(d,c0,c1){
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    if(x>10 && x<54 && y>26 && y<46){
      const t=1-(Math.abs(x-32)/26);
      const edge=(y<29||y>43)?0.7:1;
      px2(d,x,y, U.lerp(c0[0],c1[0],t)*edge, U.lerp(c0[1],c1[1],t)*edge, U.lerp(c0[2],c1[2],t)*edge,255);
    }
  }
  rect(d,14,28,50,30, c1[0],c1[1],c1[2],255);
}
icon('copper_ingot',(d)=> ingot(d,[150,80,40],[235,150,90]));
icon('iron_ingot',(d)=> ingot(d,[150,152,158],[230,234,240]));
function hide(d,c0,c1,seed){
  const R=U.mulberry32(seed);
  clear(d);
  for(let y=8;y<58;y++) for(let x=8;x<58;x++){
    const a=(x-8)/50, b=(y-8)/50;
    const inside = a>0.08 && a<0.92 && b>0.06 && b<0.94 && !(a<0.25&&b<0.25) && !(a>0.75&&b<0.25);
    if(!inside) continue;
    const g=fbm(seed,x,y,3);
    px2(d,x,y, U.lerp(c0[0],c1[0],g), U.lerp(c0[1],c1[1],g), U.lerp(c0[2],c1[2],g),255);
  }
}
icon('leather',(d)=> hide(d,[130,88,48],[180,132,80],61));
/* saddle: leather seat with a raised pommel/cantle and a brass buckle */
icon('saddle',(d)=>{
  clear(d);
  const R=U.mulberry32(67);
  /* seat: a shallow arc, thicker in the middle */
  for(let x=8;x<56;x++){
    const t=(x-8)/48;
    const top=28-Math.round(Math.sin(t*Math.PI)*7);
    rect(d,x,top,x,50, 118,76,40,255);
    /* grain + top highlight */
    px2(d,x,top, 176,126,74,255);
    px2(d,x,top+1, 156,108,62,255);
    for(let y=top+3;y<50;y++) if(R()<0.16) px2(d,x,y, 100,64,34,255);
  }
  /* pommel (front) and cantle (back) rise above the seat */
  for(let y=16;y<32;y++){ rect(d,9,y,15,y, 104,66,34,255); rect(d,49,y,55,y, 104,66,34,255); }
  px2(d,12,16, 140,98,54,255); px2(d,52,16, 140,98,54,255);
  /* girth strap across the underside */
  rect(d,14,48,50,52, 78,50,28,255);
  /* brass buckle at the centre */
  rect(d,29,47,35,53, 190,168,88,255);
  px2(d,31,49, 232,214,140,255);
  /* stitching along the seat edge */
  for(let x=11;x<54;x+=4) px2(d,x,51, 214,196,150,255);
});
icon('fur',(d)=>{ hide(d,[80,54,34],[140,104,66],62);
  const R=U.mulberry32(63);
  for(let i=0;i<240;i++){ const x=((R()*48)|0)+8,y=((R()*48)|0)+8; px2(d,x,y, 60+R()*80, 44+R()*60, 26+R()*40,255); }
});
icon('feather',(d)=>{
  clear(d);
  for(let k=0;k<40;k++){ const x=20+k*0.5|0,y=54-k|0; px2(d,x,y,200,200,205,255); }
  for(let k=0;k<30;k++){ const x=22+k*0.7|0,y=50-k*0.9|0; rect(d,x-4,y,x+4,y, 235,238,245,255); }
});
icon('rye_item',(d)=>{
  clear(d);
  for(let i=0;i<6;i++){
    const x=18+i*6;
    for(let k=0;k<40;k++) px2(d,x+((Math.sin(k*0.2+i)*2)|0), 58-k, 170,150,60,255);
    for(let k=20;k<40;k+=3) px2(d,x+2,58-k, 230,205,90,255);
  }
});
icon('brick_item',(d)=>{ clear(d); rect(d,12,22,52,44, 166,72,54,255); rect(d,12,22,52,26, 196,96,72,255); rect(d,12,40,52,44, 130,52,38,255); });
icon('raw_meat',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const r=Math.hypot(x-34,y-32); if(r<20){ const t=1-r/20; px2(d,x,y, U.lerp(190,230,t),U.lerp(70,110,t),U.lerp(74,110,t),255);} }
  rect(d,8,36,22,44, 225,220,205,255);
});
icon('cooked_meat',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const r=Math.hypot(x-34,y-32); if(r<20){ const t=1-r/20; px2(d,x,y, U.lerp(130,190,t),U.lerp(70,110,t),U.lerp(36,54,t),255);} }
  rect(d,8,36,22,44, 225,220,205,255);
});
icon('cooked_fish',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const dx=(x-30)/22, dy=(y-32)/12; if(dx*dx+dy*dy<1){ const t=1-Math.hypot(dx,dy); px2(d,x,y, U.lerp(150,220,t),U.lerp(110,160,t),U.lerp(60,90,t),255);} }
  for(let k=0;k<12;k++) px2(d,52+k,32-k, 210,170,90,255);
  px2(d,20,28,20,20,20,255);
});
icon('egg',(d)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){ const dx=(x-32)/14, dy=(y-34)/19; if(dx*dx+dy*dy<1){ const t=1-Math.hypot(dx,dy); px2(d,x,y, U.lerp(220,252,t),U.lerp(216,248,t),U.lerp(200,236,t),255);} }
});
icon('bread',(d)=>{
  clear(d);
  for(let y=18;y<46;y++) for(let x=10;x<54;x++){
    const t=1-Math.abs(y-32)/14;
    px2(d,x,y, U.lerp(150,210,t), U.lerp(96,146,t), U.lerp(38,66,t),255);
  }
  for(let k=0;k<5;k++) hline(d,14,50, 20+k*6, 120,76,30,255);
});
function armorIcon(name, type, c0, c1){
  icon(name,(d)=>{
    clear(d);
    const put=(x0,y0,x1,y1)=>{ for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){ const t=(x-x0)/(x1-x0+1); px2(d,x,y, U.lerp(c0[0],c1[0],t), U.lerp(c0[1],c1[1],t), U.lerp(c0[2],c1[2],t),255); } };
    if(type==='hat'){ put(18,20,46,34); put(14,30,50,36); }
    else if(type==='shirt'){ put(22,18,42,30); put(12,22,22,44); put(42,22,52,44); put(22,30,42,52); }
    else if(type==='tank'){ put(20,18,44,26); put(20,26,44,50); put(20,34,26,44); put(38,34,44,44); }
    else if(type==='pants'){ put(18,16,46,28); put(18,28,28,54); put(36,28,46,54); }
    else if(type==='boots'){ put(16,22,28,46); put(36,22,48,46); put(14,44,30,52); put(34,44,50,52); }
    else if(type==='socks'){ put(18,24,28,50); put(36,24,46,50); }
    else if(type==='sandals'){ put(16,44,30,50); put(34,44,48,50); put(18,36,26,44); put(38,36,46,44); }
    else if(type==='coat'){ put(20,16,44,30); put(10,22,20,50); put(44,22,54,50); put(20,30,44,54); }
  });
}
armorIcon('old_hat','hat',[96,88,74],[130,120,100]);
armorIcon('old_tank_top','tank',[150,146,130],[185,180,162]);
armorIcon('old_shirt','shirt',[120,126,138],[160,166,178]);
armorIcon('old_pants','pants',[92,96,110],[128,132,148]);
armorIcon('socks','socks',[190,188,178],[225,222,210]);
armorIcon('leather_sandals','sandals',[110,74,40],[166,118,66]);
armorIcon('leather_hat','hat',[120,80,44],[176,128,74]);
armorIcon('leather_shirt','shirt',[120,80,44],[176,128,74]);
armorIcon('leather_pants','pants',[110,72,38],[166,118,66]);
armorIcon('leather_boots','boots',[104,68,36],[160,112,62]);
armorIcon('fur_coat','coat',[70,48,30],[130,96,60]);
const TOOLCOL = {
  wood:[140,100,56], stone:[128,128,132], copper:[196,110,58], iron:[214,218,224], diamond:[110,225,230]
};
icon('tool_base',(d)=>{});
function toolIcon(type, tier){
  const name='tool_'+type+'_'+tier;
  icon(name,(d)=>{
    clear(d);
    const c=TOOLCOL[tier];
    for(let k=0;k<34;k++){ const x=18+k*0.6|0, y=52-k|0; rect(d,x,y,x+3,y+1, 130,94,54,255); px2(d,x,y,170,126,76,255); }
    if(type==='pickaxe'){
      for(let x=6;x<58;x++){ const y=18+Math.sin((x-6)/52*3.14)*8; rect(d,x,y|0,x,y+3|0,c[0],c[1],c[2],255); }
      for(let x=6;x<58;x++) px2(d,x,(18+Math.sin((x-6)/52*3.14)*8)|0, Math.min(255,c[0]+40), Math.min(255,c[1]+40), Math.min(255,c[2]+40),255);
    } else if(type==='axe'){
      for(let y=6;y<34;y++) for(let x=30;x<56;x++){
        const edge=(x+(y<20?12:0))<56;
        if(edge) px2(d,x,y, c[0],c[1],c[2],255);
      }
      for(let x=30;x<44;x++) px2(d,x,7, c[0]*1.2|0, c[1]*1.2|0, c[2]*1.2|0,255);
    } else if(type==='shovel'){
      for(let y=8;y<24;y++) for(let x=24;x<42;x++) px2(d,x,y, c[0],c[1],c[2],255);
      hline(d,24,41,8, Math.min(255,c[0]+30),Math.min(255,c[1]+30),Math.min(255,c[2]+30),255);
    } else if(type==='machete'){
      for(let k=0;k<30;k++){ const x=34+k; const y=42-k; rect(d,x,y,x,y+3, c[0],c[1],c[2],255); }
      px2(d,62,10, 255,255,255,220);
    } else if(type==='spear'){
      for(let k=0;k<34;k++){ const x=22+k, y=50-k; rect(d,x,y,x+1,y+1, 130,94,54,255); }
      for(let y=6;y<18;y++) for(let x=48;x<58;x++){ if((x-48)+(y-6)<16) px2(d,x,y,c[0],c[1],c[2],255); }
    }
  });
}
for(const tier of Object.keys(TOOLCOL)) for(const type of ['pickaxe','axe','shovel','machete','spear']) toolIcon(type,tier);

function mobSkin(name, opts){
  def(name,(d,H,rng)=>{
    clear(d);
    const o = opts;
    const eyeC = o.eye || [20,20,20];
    const mzC = o.mz || o.horn || [120,96,84];
    const hornC = o.horn || o.mz || [150,125,95];
    const beakC = o.beak || [228,160,60];
    const wingC = o.w0 || [200,195,185];
    const tailC = o.tail || o.c0 || [90,70,50];
    for(let cy=0;cy<4;cy++) for(let cx=0;cx<4;cx++){
      const baseX=cx*16, baseY=cy*16;
      const kind=o.cells[cy*4+cx];
      for(let y=0;y<16;y++) for(let x=0;x<16;x++){
        const gx=baseX+x, gy=baseY+y;
        if(kind==='empty'){ H[gy*64+gx]=0; continue; }
        const g=fbm(o.seed+kind.length, gx, gy, 3);
        let col;
        if(kind==='fur'||kind==='limb') col=[o.c0[0]+g*o.cdiff[0], o.c0[1]+g*o.cdiff[1], o.c0[2]+g*o.cdiff[2]];
        else if(kind==='belly') col=[o.b0[0]+g*30, o.b0[1]+g*26, o.b0[2]+g*22];
        else if(kind==='patch') col=[o.p0[0]+g*40, o.p0[1]+g*40, o.p0[2]+g*40];
        else col=[o.c0[0],o.c0[1],o.c0[2]];
        px2(d,gx,gy,col[0],col[1],col[2],255);
        H[gy*64+gx]=0.5+g*0.5;
      }
    }
    if(o.eyeCell>=0){
      const ex=(o.eyeCell%4)*16, ey=((o.eyeCell/4)|0)*16;
      const eye=(x,y,c)=>{ rect(d,ex+x,ey+y,ex+x+1,ey+y+1,c[0],c[1],c[2],255); };
      eye(3,6,eyeC); eye(4,6,eyeC); eye(11,6,eyeC); eye(12,6,eyeC);
      eye(3,5,[255,255,255]); eye(11,5,[255,255,255]);
    }
    if(o.muzzleCell>=0){
      const mx=(o.muzzleCell%4)*16, my=((o.muzzleCell/4)|0)*16;
      rect(d,mx+3,my+8,mx+12,my+14, mzC[0],mzC[1],mzC[2],255);
      px2(d,mx+6,my+10,20,20,20,255); px2(d,mx+9,my+10,20,20,20,255);
    }
    if(o.hornCell>=0){
      const hx=(o.hornCell%4)*16, hy=((o.hornCell/4)|0)*16;
      rect(d,hx+2,hy+2,hx+5,hy+13, hornC[0],hornC[1],hornC[2],255);
      rect(d,hx+10,hy+2,hx+13,hy+13, hornC[0],hornC[1],hornC[2],255);
    }
    if(o.beakCell>=0){
      const bx=(o.beakCell%4)*16, by=((o.beakCell/4)|0)*16;
      rect(d,bx+2,by+4,bx+13,by+11, beakC[0],beakC[1],beakC[2],255);
    }
    if(o.wingCell>=0){
      const wx=(o.wingCell%4)*16, wy=((o.wingCell/4)|0)*16;
      for(let y=2;y<14;y++) rect(d,wx+2,wy+y,wx+13,wy+y, wingC[0],wingC[1],wingC[2],255);
    }
    if(o.tailCell>=0){
      const tx=(o.tailCell%4)*16, ty=((o.tailCell/4)|0)*16;
      rect(d,tx+4,ty+2,tx+11,ty+13, tailC[0],tailC[1],tailC[2],255);
    }
  });
}
mobSkin('mob_cow_brown',{seed:1,c0:[88,58,38],cdiff:[60,40,26],b0:[150,120,96],p0:[88,58,38],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14});
mobSkin('mob_cow_black',{seed:2,c0:[38,36,38],cdiff:[40,40,44],b0:[120,118,120],p0:[38,36,38],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14});
mobSkin('mob_boar',{seed:3,c0:[64,50,42],cdiff:[40,30,24],b0:[96,80,68],p0:[64,50,42],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[120,96,84]});
mobSkin('mob_bear_brown',{seed:4,c0:[76,52,30],cdiff:[50,34,20],b0:[130,100,70],p0:[76,52,30],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[150,120,90]});
mobSkin('mob_bear_black',{seed:5,c0:[34,32,34],cdiff:[30,30,32],b0:[90,88,90],p0:[34,32,34],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[110,104,100]});
mobSkin('mob_wolf',{seed:6,c0:[120,120,124],cdiff:[60,60,66],b0:[200,200,206],p0:[120,120,124],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[70,66,64]});
mobSkin('mob_duck',{seed:7,c0:[228,224,214],cdiff:[40,36,30],b0:[228,224,214],p0:[228,224,214],cells:['fur','fur','fur','fur','head','face','head','fur','beak','belly','wing','wing','tail','empty','empty','empty'],eyeCell:5,beakCell:8,beak:[232,160,60],tailCell:12,w0:[210,205,196]});
mobSkin('mob_horse',{seed:8,c0:[120,84,56],cdiff:[60,40,26],b0:[120,84,56],p0:[120,84,56],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[80,56,38]});
mobSkin('mob_shark',{seed:9,c0:[86,96,110],cdiff:[30,34,40],b0:[210,212,214],p0:[86,96,110],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[220,220,224]});

/* --- Survivalcraft 2 style animal set: extra species --- */
mobSkin('mob_deer',{seed:11,c0:[132,92,58],cdiff:[50,36,22],b0:[214,196,168],p0:[132,92,58],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','horn','horn','tail','empty'],eyeCell:5,muzzleCell:8,hornCell:12,tailCell:14,mz:[64,48,36]});
mobSkin('mob_sheep',{seed:12,c0:[226,222,212],cdiff:[26,24,22],b0:[238,236,228],p0:[226,222,212],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[74,64,58]});
mobSkin('mob_camel',{seed:13,c0:[196,162,110],cdiff:[40,32,20],b0:[224,198,150],p0:[196,162,110],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[150,124,86]});
mobSkin('mob_tiger',{seed:14,c0:[206,140,66],cdiff:[40,26,14],b0:[236,214,180],p0:[206,140,66],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[228,222,214]});
mobSkin('mob_ostrich',{seed:15,c0:[46,42,44],cdiff:[30,28,30],b0:[54,50,52],p0:[46,42,44],cells:['fur','fur','fur','fur','head','face','head','fur','beak','belly','wing','wing','tail','empty','empty','empty'],eyeCell:5,beakCell:8,beak:[226,178,86],tailCell:12,w0:[40,36,38]});
mobSkin('mob_seagull',{seed:16,c0:[238,238,240],cdiff:[22,22,24],b0:[248,248,250],p0:[238,238,240],cells:['fur','fur','fur','fur','head','face','head','fur','beak','belly','wing','wing','tail','empty','empty','empty'],eyeCell:5,beakCell:8,beak:[236,180,60],tailCell:12,w0:[218,218,222]});
mobSkin('mob_hyena',{seed:17,c0:[142,124,92],cdiff:[46,40,28],b0:[196,180,146],p0:[142,124,92],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[60,54,48]});
mobSkin('mob_werewolf',{seed:18,c0:[70,58,50],cdiff:[40,34,28],b0:[126,110,96],p0:[70,58,50],cells:['fur','fur','fur','fur','head','face','head','fur','muzzle','belly','limb','limb','tail','empty','empty','empty'],eyeCell:5,muzzleCell:8,tailCell:12,mz:[150,60,50]});

/* --- player character parts (tinted at draw time, SC2 layered clothing) --- */
def('pl_skin',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(77,x,y,2);
    px2(d,x,y, 226+g*22, 186+g*20, 152+g*18, 255);
    H[y*64+x]=0.5+g*0.4;
  }
  /* cell 1: hands (a little darker) */
  for(let y=0;y<16;y++) for(let x=16;x<32;x++) px2(d,x,y, 208,168,136,255);
});
def('pl_head',(d,H,rng)=>{
  clear(d);
  const hair=[42,34,30], hairHi=[58,48,42];
  const skin=[230,192,160];
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(78,x,y,2);
    const cx=(x/16)|0, cy=(y/16)|0;
    if(cy===1&&cx===1) px2(d,x,y, skin[0]+g*12, skin[1]+g*10, skin[2]+g*8, 255);        /* face +z */
    else if(cy===1&&cx===0) px2(d,x,y, hair[0]+g*16, hair[1]+g*14, hair[2]+g*12, 255);  /* sides */
    else if(cy===0&&cx===0) px2(d,x,y, hairHi[0]+g*14, hairHi[1]+g*12, hairHi[2]+g*10, 255); /* top */
    else px2(d,x,y, 216+g*16, 178+g*14, 146+g*12, 255);
    H[y*64+x]=0.5+g*0.4;
  }
  /* face details (cell cx=1,cy=1): small eyes, nose, moustache, beard */
  const fx=16, fy=16;
  rect(d,fx+3,fy+5, fx+5,fy+6, 246,244,240,255);   /* left eye white */
  rect(d,fx+4,fy+5, fx+5,fy+6, 34,30,32,255);      /* left pupil */
  rect(d,fx+10,fy+5, fx+12,fy+6, 246,244,240,255); /* right eye white */
  rect(d,fx+11,fy+5, fx+12,fy+6, 34,30,32,255);    /* right pupil */
  rect(d,fx+7,fy+6, fx+8,fy+9, 244,206,174,255);   /* nose */
  rect(d,fx+6,fy+7, fx+9,fy+8, 232,190,158,255);
  rect(d,fx+6,fy+10, fx+9,fy+10, 118,72,60,255);   /* mouth */
  rect(d,fx+5,fy+11, fx+10,fy+11, 62,46,38,255);   /* moustache */
  rect(d,fx+4,fy+13, fx+11,fy+14, 54,40,34,255);   /* short beard */
  rect(d,fx+3,fy+15, fx+12,fy+15, 46,34,28,255);
  rect(d,fx+2,fy+3, fx+13,fy+3, hair[0],hair[1],hair[2],255); /* fringe */
});
def('pl_cloth',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(79,x,y,3);
    const cx=(x/16)|0, cy=(y/16)|0;
    let v=222+g*24;
    if(cx===1&&cy===0) v*=0.86;                 /* seam column */
    px2(d,x,y, v, v, v, 255);
    H[y*64+x]=0.55+g*0.3;
  }
  /* cell 2: buttons down the front */
  for(let k=0;k<5;k++) rect(d,16+7, 8+k*10, 16+8, 8+k*10, 120,116,110,255);
});
def('pl_armor',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(80,x,y,2);
    const band=((y/4)|0)%2;
    const v=(band?236:206)+g*22;
    px2(d,x,y, v, v+6, v+12, 255);
    H[y*64+x]=0.75;
  }
});
def('pl_leather',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(81,x,y,3);
    px2(d,x,y, 150+g*46, 106+g*34, 64+g*24, 255);
    H[y*64+x]=0.5+g*0.3;
  }
});
def('pl_fur',(d,H,rng)=>{
  clear(d);
  for(let y=0;y<64;y++) for(let x=0;x<64;x++){
    const g=fbm(82,x,y,4);
    px2(d,x,y, 118+g*62, 88+g*46, 58+g*30, 255);
    H[y*64+x]=0.45+g*0.5;
  }
});

TJ.gen = function(name){
  if(!TJ.pixels) TJ.pixels={};
  if(!TJ.height) TJ.height={};                    /* released after GPU upload */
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

/* Per-material specular response.  Previously every texture used the default
   roughness 0.92, which the shader compares against 0.85 - so the specular
   lobe never executed and gems, glass, ice and metal all read as flat matte.
   These are the materials that should actually catch the sun. */
const MAT={
  glass:[0.16,0.10], framed_glass:[0.20,0.10], ice:[0.14,0.05],
  solid_iron:[0.34,0.90], solid_copper:[0.40,0.85], solid_coal:[0.58,0.05],
  granite:[0.78,0.0], marble:[0.68,0.0], limestone:[0.80,0.0], clay:[0.86,0.0],
  basalt:[0.78,0.0], sandstone_top:[0.82,0.0], sandstone_side:[0.82,0.0],
  copper_ore:[0.54,0.25], iron_ore:[0.54,0.30], coal_ore:[0.60,0.05],
  diamond_ore:[0.40,0.15], germanium_ore:[0.48,0.35], sulfur_ore:[0.62,0.0], saltpeter_ore:[0.70,0.0],
  snow:[0.70,0.0], snow_block:[0.72,0.0], magma:[0.55,0.0]
};
for(const k in MAT){ if(TJ.meta && TJ.meta[k]) TJ.meta[k]=MAT[k]; }

TJ.genAll = function(){
  if(!TJ.allNames || !TJ.allNames.length) TJ.allNames = B.texNames.slice();
  const n = TJ.allNames.length;
  const albedo = new Uint8Array(64*64*4*n);
  const normal = new Uint8Array(64*64*4*n);
  /* one RGBA texel per tile instead of a full 64x64 RGBA layer per texture:
     r = roughness, g = metalness.  ~2.5 MB of VRAM and a per-pixel fetch of a
     fat texture array become 4 bytes per tile. */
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
      const sx=(hl-hr)*0.8, sy=(hu-hd)*0.8;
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

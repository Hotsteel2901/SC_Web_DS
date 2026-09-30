(function(){
'use strict';
const SC = window.SC = window.SC || {};

const U = SC.U = {};

U.clamp = (v,a,b)=> v<a?a:(v>b?b:v);
U.lerp = (a,b,t)=> a+(b-a)*t;
U.smooth = t=> t*t*(3-2*t);
U.smoother = t=> t*t*t*(t*(t*6-15)+10);
U.mix = U.lerp;
U.fract = x=> x-Math.floor(x);
U.sign = x=> x<0?-1:(x>0?1:0);
U.mod = (a,b)=> ((a%b)+b)%b;
U.dist2 = (x0,y0,z0,x1,y1,z1)=>{const dx=x1-x0,dy=y1-y0,dz=z1-z0;return dx*dx+dy*dy+dz*dz;};
U.dist = (x0,y0,z0,x1,y1,z1)=> Math.sqrt(U.dist2(x0,y0,z0,x1,y1,z1));
U.aabb = (a,b)=> a[0]<b[0]+b[3]&&a[0]+a[3]>b[0]&&a[1]<b[1]+b[4]&&a[1]+a[4]>b[1]&&a[2]<b[2]+b[5]&&a[2]+a[5]>b[2];
U.angleLerp = (a,b,t)=>{let d=U.mod(b-a+Math.PI,Math.PI*2)-Math.PI;return a+d*t;};

U.mulberry32 = function(seed){
  let a = seed>>>0;
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a>>>15, 1 | a);
    t = t + Math.imul(t ^ t>>>7, 61 | t) ^ t;
    return ((t ^ t>>>14) >>> 0) / 4294967296;
  };
};
U.hash2 = function(x,y,s){
  let h = Math.imul(x|0, 0x27d4eb2d) ^ Math.imul(y|0, 0x165667b1) ^ Math.imul(s|0, 0x9e3779b1);
  h = Math.imul(h ^ (h>>>15), 0x85ebca6b);
  h ^= h>>>13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h>>>16;
  return (h>>>0)/4294967296;
};
U.hash3 = function(x,y,z,s){
  let h = Math.imul(x|0, 0x27d4eb2d) ^ Math.imul(y|0, 0x165667b1) ^ Math.imul(z|0, 0x1b56c4e9) ^ Math.imul(s|0, 0x9e3779b1);
  h = Math.imul(h ^ (h>>>15), 0x85ebca6b);
  h ^= h>>>13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h>>>16;
  return (h>>>0)/4294967296;
};

const F2 = 0.5*(Math.sqrt(3)-1), G2 = (3-Math.sqrt(3))/6;
const GRAD2 = [[1,1],[-1,1],[1,-1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
function Simplex(seed){
  const rng = U.mulberry32(seed||1);
  const perm = new Uint8Array(512), p = new Uint8Array(256);
  for(let i=0;i<256;i++) p[i]=i;
  for(let i=255;i>0;i--){const j=(rng()*(i+1))|0; const t=p[i];p[i]=p[j];p[j]=t;}
  for(let i=0;i<512;i++) perm[i]=p[i&255];
  this.perm = perm;
}
Simplex.prototype.noise2 = function(xin,yin){
  const perm=this.perm;
  let n0=0,n1=0,n2=0;
  const s=(xin+yin)*F2;
  const i=Math.floor(xin+s), j=Math.floor(yin+s);
  const t=(i+j)*G2;
  const x0=xin-(i-t), y0=yin-(j-t);
  let i1,j1;
  if(x0>y0){i1=1;j1=0;}else{i1=0;j1=1;}
  const x1=x0-i1+G2, y1=y0-j1+G2;
  const x2=x0-1+2*G2, y2=y0-1+2*G2;
  const ii=i&255, jj=j&255;
  let t0=0.5-x0*x0-y0*y0;
  if(t0>=0){const g=GRAD2[perm[ii+perm[jj]]&7];t0*=t0;n0=t0*t0*(g[0]*x0+g[1]*y0);}
  let t1=0.5-x1*x1-y1*y1;
  if(t1>=0){const g=GRAD2[perm[ii+i1+perm[jj+j1]]&7];t1*=t1;n1=t1*t1*(g[0]*x1+g[1]*y1);}
  let t2=0.5-x2*x2-y2*y2;
  if(t2>=0){const g=GRAD2[perm[ii+1+perm[jj+1]]&7];t2*=t2;n2=t2*t2*(g[0]*x2+g[1]*y2);}
  return 70*(n0+n1+n2);
};
const GRAD3 = [[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]];
Simplex.prototype.noise3 = function(xin,yin,zin){
  const perm=this.perm;
  const F3=1/3, G3=1/6;
  let n0=0,n1=0,n2=0,n3=0;
  const s=(xin+yin+zin)*F3;
  const i=Math.floor(xin+s), j=Math.floor(yin+s), k=Math.floor(zin+s);
  const t=(i+j+k)*G3;
  const x0=xin-(i-t), y0=yin-(j-t), z0=zin-(k-t);
  let i1,j1,k1,i2,j2,k2;
  if(x0>=y0){
    if(y0>=z0){i1=1;j1=0;k1=0;i2=1;j2=1;k2=0;}
    else if(x0>=z0){i1=1;j1=0;k1=0;i2=1;j2=0;k2=1;}
    else {i1=0;j1=0;k1=1;i2=1;j2=0;k2=1;}
  } else {
    if(y0<z0){i1=0;j1=0;k1=1;i2=0;j2=1;k2=1;}
    else if(x0<z0){i1=0;j1=1;k1=0;i2=0;j2=1;k2=1;}
    else {i1=0;j1=1;k1=0;i2=1;j2=1;k2=0;}
  }
  const x1=x0-i1+G3, y1=y0-j1+G3, z1=z0-k1+G3;
  const x2=x0-i2+2*G3, y2=y0-j2+2*G3, z2=z0-k2+2*G3;
  const x3=x0-1+3*G3, y3=y0-1+3*G3, z3=z0-1+3*G3;
  const ii=i&255, jj=j&255, kk=k&255;
  let t0=0.6-x0*x0-y0*y0-z0*z0;
  if(t0>=0){const g=GRAD3[perm[ii+perm[jj+perm[kk]]]%12];t0*=t0;n0=t0*t0*(g[0]*x0+g[1]*y0+g[2]*z0);}
  let t1=0.6-x1*x1-y1*y1-z1*z1;
  if(t1>=0){const g=GRAD3[perm[ii+i1+perm[jj+j1+perm[kk+k1]]]%12];t1*=t1;n1=t1*t1*(g[0]*x1+g[1]*y1+g[2]*z1);}
  let t2=0.6-x2*x2-y2*y2-z2*z2;
  if(t2>=0){const g=GRAD3[perm[ii+i2+perm[jj+j2+perm[kk+k2]]]%12];t2*=t2;n2=t2*t2*(g[0]*x2+g[1]*y2+g[2]*z2);}
  let t3=0.6-x3*x3-y3*y3-z3*z3;
  if(t3>=0){const g=GRAD3[perm[ii+1+perm[jj+1+perm[kk+1]]]%12];t3*=t3;n3=t3*t3*(g[0]*x3+g[1]*y3+g[2]*z3);}
  return 32*(n0+n1+n2+n3);
};
Simplex.prototype.fbm2 = function(x,y,oct,lac,gain){
  oct=oct||4; lac=lac||2; gain=gain||0.5;
  let a=1,f=1,s=0,n=0;
  for(let i=0;i<oct;i++){ s+=a*this.noise2(x*f,y*f); n+=a; a*=gain; f*=lac; }
  return s/n;
};
Simplex.prototype.fbm3 = function(x,y,z,oct,lac,gain){
  oct=oct||4; lac=lac||2; gain=gain||0.5;
  let a=1,f=1,s=0,n=0;
  for(let i=0;i<oct;i++){ s+=a*this.noise3(x*f,y*f,z*f); n+=a; a*=gain; f*=lac; }
  return s/n;
};
SC.Simplex = Simplex;

const M4 = U.m4 = {};
M4.create = ()=> new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
M4.identity = m=>{m[0]=1;m[1]=0;m[2]=0;m[3]=0;m[4]=0;m[5]=1;m[6]=0;m[7]=0;m[8]=0;m[9]=0;m[10]=1;m[11]=0;m[12]=0;m[13]=0;m[14]=0;m[15]=1;return m;};
M4.copy = (o,a)=>{for(let i=0;i<16;i++)o[i]=a[i];return o;};
M4.mul = function(o,a,b){
  const a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7],
        a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
  for(let i=0;i<4;i++){
    const b0=b[i*4],b1=b[i*4+1],b2=b[i*4+2],b3=b[i*4+3];
    o[i*4]  =b0*a00+b1*a10+b2*a20+b3*a30;
    o[i*4+1]=b0*a01+b1*a11+b2*a21+b3*a31;
    o[i*4+2]=b0*a02+b1*a12+b2*a22+b3*a32;
    o[i*4+3]=b0*a03+b1*a13+b2*a23+b3*a33;
  }
  return o;
};
M4.perspective = function(o,fovy,aspect,near,far){
  const f=1/Math.tan(fovy/2), nf=1/(near-far);
  o[0]=f/aspect;o[1]=0;o[2]=0;o[3]=0;
  o[4]=0;o[5]=f;o[6]=0;o[7]=0;
  o[8]=0;o[9]=0;o[10]=(far+near)*nf;o[11]=-1;
  o[12]=0;o[13]=0;o[14]=2*far*near*nf;o[15]=0;
  return o;
};
M4.ortho = function(o,l,r,b,t,n,f){
  const lr=1/(l-r), bt=1/(b-t), nf=1/(n-f);
  o[0]=-2*lr;o[1]=0;o[2]=0;o[3]=0;
  o[4]=0;o[5]=-2*bt;o[6]=0;o[7]=0;
  o[8]=0;o[9]=0;o[10]=2*nf;o[11]=0;
  o[12]=(l+r)*lr;o[13]=(t+b)*bt;o[14]=(f+n)*nf;o[15]=1;
  return o;
};
M4.lookAt = function(o,eye,center,up){
  let z0=eye[0]-center[0],z1=eye[1]-center[1],z2=eye[2]-center[2];
  let len=1/Math.hypot(z0,z1,z2); z0*=len;z1*=len;z2*=len;
  let x0=up[1]*z2-up[2]*z1, x1=up[2]*z0-up[0]*z2, x2=up[0]*z1-up[1]*z0;
  len=Math.hypot(x0,x1,x2); if(!len){x0=0;x1=0;x2=0;} else {len=1/len;x0*=len;x1*=len;x2*=len;}
  const y0=z1*x2-z2*x1, y1=z2*x0-z0*x2, y2=z0*x1-z1*x0;
  o[0]=x0;o[1]=y0;o[2]=z0;o[3]=0;
  o[4]=x1;o[5]=y1;o[6]=z1;o[7]=0;
  o[8]=x2;o[9]=y2;o[10]=z2;o[11]=0;
  o[12]=-(x0*eye[0]+x1*eye[1]+x2*eye[2]);
  o[13]=-(y0*eye[0]+y1*eye[1]+y2*eye[2]);
  o[14]=-(z0*eye[0]+z1*eye[1]+z2*eye[2]);
  o[15]=1;
  return o;
};
M4.fromRotationTranslation = function(o,x,y,z,rx,ry,rz,scale){
  const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
  const s=scale===undefined?1:scale;
  const m00=cy*cz+sx*sy*sz, m01=cx*sz, m02=-sy*cz+sx*cy*sz;
  const m10=-cy*sz+sx*sy*cz, m11=cx*cz, m12=sy*sz+sx*cy*cz;
  const m20=cx*sy, m21=-sx, m22=cx*cy;
  o[0]=m00*s;o[1]=m01*s;o[2]=m02*s;o[3]=0;
  o[4]=m10*s;o[5]=m11*s;o[6]=m12*s;o[7]=0;
  o[8]=m20*s;o[9]=m21*s;o[10]=m22*s;o[11]=0;
  o[12]=x;o[13]=y;o[14]=z;o[15]=1;
  return o;
};
M4.invert = function(o,a){
  const a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7],
        a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,
        b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,
        b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  let det=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if(!det) return null;
  det=1/det;
  o[0]=(a11*b11-a12*b10+a13*b09)*det; o[1]=(a02*b10-a01*b11-a03*b09)*det;
  o[2]=(a31*b05-a32*b04+a33*b03)*det; o[3]=(a22*b04-a21*b05-a23*b03)*det;
  o[4]=(a12*b08-a10*b11-a13*b07)*det; o[5]=(a00*b11-a02*b08+a03*b07)*det;
  o[6]=(a32*b02-a30*b05-a33*b01)*det; o[7]=(a20*b05-a22*b02+a23*b01)*det;
  o[8]=(a10*b10-a11*b08+a13*b06)*det; o[9]=(a01*b08-a00*b10-a03*b06)*det;
  o[10]=(a30*b04-a31*b02+a33*b00)*det; o[11]=(a21*b02-a20*b04-a23*b00)*det;
  o[12]=(a11*b07-a10*b09-a12*b06)*det; o[13]=(a00*b09-a01*b07+a02*b06)*det;
  o[14]=(a31*b01-a30*b03-a32*b00)*det; o[15]=(a20*b03-a21*b01+a22*b00)*det;
  return o;
};
M4.transformPoint = function(out,m,x,y,z){
  const w = m[3]*x+m[7]*y+m[11]*z+m[15] || 1;
  out[0]=(m[0]*x+m[4]*y+m[8]*z+m[12])/w;
  out[1]=(m[1]*x+m[5]*y+m[9]*z+m[13])/w;
  out[2]=(m[2]*x+m[6]*y+m[10]*z+m[14])/w;
  return out;
};

U.Frustum = function(){ this.planes = new Float32Array(24); };
U.Frustum.prototype.fromMatrix = function(m){
  const p = this.planes;
  const set=(i,a,b,c,d)=>{const l=Math.hypot(a,b,c)||1;p[i*4]=a/l;p[i*4+1]=b/l;p[i*4+2]=c/l;p[i*4+3]=d/l;};
  set(0,m[0]+m[3],m[4]+m[7],m[8]+m[11],m[12]+m[15]);
  set(1,m[3]-m[0],m[7]-m[4],m[11]-m[8],m[15]-m[12]);
  set(2,m[1]+m[3],m[5]+m[7],m[9]+m[11],m[13]+m[15]);
  set(3,m[3]-m[1],m[7]-m[5],m[11]-m[9],m[15]-m[13]);
  set(4,m[2]+m[3],m[6]+m[7],m[10]+m[11],m[14]+m[15]);
  set(5,m[3]-m[2],m[7]-m[6],m[11]-m[10],m[15]-m[14]);
  return this;
};
U.Frustum.prototype.boxVisible = function(x0,y0,z0,x1,y1,z1){
  const p=this.planes;
  for(let i=0;i<6;i++){
    const a=p[i*4],b=p[i*4+1],c=p[i*4+2],d=p[i*4+3];
    const px=a>0?x1:x0, py=b>0?y1:y0, pz=c>0?z1:z0;
    if(a*px+b*py+c*pz+d<0) return false;
  }
  return true;
};

U.now = ()=> performance.now();
U.clamp255 = v=> v<0?0:(v>255?255:v|0);
U.rgb = (r,g,b)=>(r<<16)|(g<<8)|b;
U.rgba = (r,g,b,a)=>[r/255,g/255,b/255,a];

SC.DEFAULT_SETTINGS = {
  render: 8, fov: 75, scale: 100, sens: 120, vol: 70,
  shadow: 1, post: 1, godray: 1, pom: 1, smooth: 1, debug: 0, hand: 1, music: 1, msgSound: 1,
  vmouse: 1, vmouseSens: 100,
  quality: 2
};
SC.settings = Object.assign({}, SC.DEFAULT_SETTINGS);
try{
  const s = localStorage.getItem('sc_settings');
  if(s) Object.assign(SC.settings, JSON.parse(s));
}catch(e){}
SC.saveSettings = function(){
  try{ localStorage.setItem('sc_settings', JSON.stringify(SC.settings)); }catch(e){}
};

SC.log = function(msg){
  const el = document.getElementById('dbglog');
  if(el){ el.textContent += msg + '\n'; el.scrollTop = el.scrollHeight; }
  if(window.console) console.log(msg);
};
window.addEventListener('error', e=>{
  SC.lastError = (e.message||'') + ' @' + (e.filename||'') + ':' + (e.lineno||'');
  const el = document.getElementById('loadtip');
  if(el && !SC.started) el.textContent = '错误: ' + SC.lastError;
  if(window.console) console.error(e.error || e.message);
});
})();

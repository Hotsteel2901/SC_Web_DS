import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
await c.eval('document.getElementById("modeSeg").querySelector(\'[data-m="0"]\').click();document.getElementById("btnPlay").click();');
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(2500);
await c.eval(`(()=>{const g=SC.G,w=g.world,p=g.player,B=SC.B;
 const bx=Math.round(p.x), bz=Math.round(p.z); const gy=w.topSolidY(bx,bz)+8;
 for(let x=-12;x<=12;x++) for(let z=-12;z<=12;z++) w.setBlock(bx+x,gy-1,bz+z,B.byEn.granite.id);
 for(let x=-8;x<=8;x++) for(let y=0;y<6;y++) w.setBlock(bx+x,gy+y,bz-6,B.byEn.cobblestone.id);
 p.x=bx+0.5;p.z=bz+0.5;p.y=gy+0.1;p.yaw=0;p.pitch=0.3;return 1;})()`);
await sleep(3000);
const out=await c.eval(`(()=>{
  const R=SC.R, gl=R.gl; R.scaleMul=1; R.resize(); R.ssaoOn=true;
  const cw=R.canvas.width, ch=R.canvas.height, aw=R.ssaoFBO.w, ah=R.ssaoFBO.h;
  const mk1=(v)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([v,v,v,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);return t;};
  const texW=mk1(255), texB=mk1(0);
  const oldS=R.passSSAO, oldB=R.passBlur;
  const paint=(tex)=>{ R.passSSAO=function(){ const g2=R.gl;
      g2.bindFramebuffer(g2.FRAMEBUFFER,R.ssaoFBO.fbo); g2.viewport(0,0,aw,ah); g2.disable(g2.DEPTH_TEST);
      g2.useProgram(R.prog.down.p); g2.bindVertexArray(R.quadVAO);
      g2.activeTexture(g2.TEXTURE0); g2.bindTexture(g2.TEXTURE_2D,tex);
      const l=g2.getUniformLocation(R.prog.down.p,'u_tex'); g2.uniform1i(l,0);
      g2.drawArrays(g2.TRIANGLES,0,3); g2.enable(g2.DEPTH_TEST); };
    R.passBlur=function(){}; };
  paint(texW); R.render(SC.G); const A=new Uint8Array(cw*ch*4); gl.readPixels(0,0,cw,ch,gl.RGBA,gl.UNSIGNED_BYTE,A);
  paint(texB); R.render(SC.G); const B=new Uint8Array(cw*ch*4); gl.readPixels(0,0,cw,ch,gl.RGBA,gl.UNSIGNED_BYTE,B);
  R.passSSAO=oldS; R.passBlur=oldB;
  let geom=0, dark=0; const colDark=new Array(cw).fill(0), colGeom=new Array(cw).fill(0);
  for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const i=(y*cw+x)*4;
    const la=(A[i]+A[i+1]+A[i+2])/3, lb=(B[i]+B[i+1]+B[i+2])/3;
    if(la<10) continue; geom++;
    if(lb<la*0.85){ dark++; colDark[x]++; } colGeom[x]++; }
  let lo=-1,hi=-1; const holes=[];
  for(let x=0;x<cw;x++){ const r=colGeom[x]?colDark[x]/colGeom[x]:1; if(r>0.5){ if(lo<0)lo=x; hi=x; } else if(colGeom[x]>50) holes.push(x+':'+(r*100|0)+'%'); }
  gl.deleteTexture(texW); gl.deleteTexture(texB);
  return JSON.stringify({aw,ah,uv:R.uvScale.map(v=>v.toFixed(3)).join(','),cw,ch,geomPixels:geom,
    darkenedPct:(dark/Math.max(1,geom)*100).toFixed(1), darkColFrom:lo, darkColTo:hi, holes:holes.slice(0,12)});
})()`);
console.log(out);
c.close();

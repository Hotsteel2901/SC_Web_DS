import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:800,height:500,deviceScaleFactor:1,mobile:false});
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
await c.eval('document.getElementById("modeSeg").querySelector(\'[data-m="0"]\').click();document.getElementById("wSeed").value="77";document.getElementById("btnPlay").click();');
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(2500);
console.log(await c.eval(`(()=>{
  const g=SC.G,w=g.world,B=SC.B,p=g.player,R=SC.R,gl=R.gl,out=[];
  const bx=Math.round(p.x), bz=Math.round(p.z), gy=w.topSolidY(bx,bz)+1;
  for(let x=-6;x<=6;x++) for(let z=-6;z<=6;z++){ for(let y=0;y<8;y++) w.setBlock(bx+x,gy+y,bz+z,0); w.setBlock(bx+x,gy-1,bz+z,B.byEn.granite.id); }
  p.x=bx+0.5; p.z=bz+2.5; p.y=gy+1.0; p.yaw=0; p.pitch=0.0; g.camMode=0;
  const cx=Math.floor(bx/16), cz=Math.floor(bz/16), sy=gy>>5;
  const cw=R.canvas.width, ch=R.canvas.height;
  const rebuild=()=>{ const m=w.buildMesh(cx,cz,sy); if(m&&!m.empty) R.uploadSection(cx,cz,sy,m); };
  const grab=()=>{ const b=new Uint8Array(cw*ch*4); gl.readPixels(0,0,cw,ch,gl.RGBA,gl.UNSIGNED_BYTE,b); return b; };
  const test=(name,id)=>{
    w.setBlock(bx,gy,bz-2,0); rebuild(); R.render(g); const A=grab();
    if(id) { w.setBlock(bx,gy,bz-2,id); rebuild(); }
    R.render(g); const Bd=grab();
    let n=0,minx=1e9,maxx=-1,miny=1e9,maxy=-1;
    for(let y=0;y<ch;y++) for(let x=0;x<cw;x++){ const i=(y*cw+x)*4;
      const d=(Math.abs(A[i]-Bd[i])+Math.abs(A[i+1]-Bd[i+1])+Math.abs(A[i+2]-Bd[i+2]))/3;
      if(d>6){ n++; if(x<minx)minx=x; if(x>maxx)maxx=x; if(y<miny)miny=y; if(y>maxy)maxy=y; } }
    out.push(name.padEnd(14)+' 差异像素='+String(n).padStart(6)+(n?('  bbox x['+minx+','+maxx+'] y['+miny+','+maxy+']'):'  ← 没渲染'));
  };
  test('granite(对照)', B.byEn.granite.id);
  test('torch', B.byEn.torch.id);
  test('flower_red', B.byEn.flower_red.id);
  test('tall_grass', B.byEn.tall_grass.id);
  test('sapling', B.byEn.sapling.id);
  test('campfire', B.byEn.campfire.id);
  // 关掉 alpha test 再看火把
  const p2=R.prog.terrain; gl.useProgram(p2.p);
  gl.uniform1f(gl.getUniformLocation(p2.p,'u_alphaTest'), 0.0);
  w.setBlock(bx,gy,bz-2,0); rebuild(); R.passTerrain?0:0; R.render(g); const A2=grab();
  w.setBlock(bx,gy,bz-2,B.byEn.torch.id); rebuild(); R.render(g); const B2=grab();
  let n2=0; for(let i=0;i<cw*ch;i++){ const j=i*4;
    const d=(Math.abs(A2[j]-B2[j])+Math.abs(A2[j+1]-B2[j+1])+Math.abs(A2[j+2]-B2[j+2]))/3; if(d>6) n2++; }
  out.push('alphaTest=0 时 torch 差异像素='+n2);
  return out.join('\\n');
})()`));
c.close();

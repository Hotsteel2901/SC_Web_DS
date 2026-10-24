import { connect, sleep } from './cdp.mjs';
const c=await connect(9222);
const errs=[];
c.on(m=>{ if(m.method==='Runtime.exceptionThrown') errs.push((m.params.exceptionDetails.exception?.description||'').split('\n')[0]); });
await c.send('Page.enable'); await c.send('Runtime.enable');
await c.send('Emulation.setDeviceMetricsOverride',{width:900,height:600,deviceScaleFactor:1,mobile:false});
await c.go("http://127.0.0.1:8099/index.html");
await c.waitFor('!!(window.SC&&SC.R&&SC.R.ready&&!document.getElementById("screen-menu").classList.contains("hidden"))',120000);
await c.eval('document.getElementById("modeSeg").querySelector(\'[data-m="0"]\').click();document.getElementById("btnPlay").click();');
await c.waitFor('window.SC&&SC.G&&SC.G.started',180000);
await sleep(1200);
let pass=0,fail=0;
const chk=(n,g,w)=>{const ok=JSON.stringify(g)===JSON.stringify(w);console.log((ok?'  PASS ':'  FAIL ')+n+' = '+JSON.stringify(g)+(ok?'':' want '+JSON.stringify(w)));ok?pass++:fail++;};
console.log(await c.eval(`(()=>{
  const AU=SC.AU; AU.init(); AU.resume();
  const out=[];
  out.push('ctx='+(!!AU.ctx)+' state='+(AU.ctx&&AU.ctx.state));
  // 统计节点创建，验证音乐确实在生成多层声部
  const ctx=AU.ctx;
  let osc=0,buf=0,conv=0;
  const o1=ctx.createOscillator.bind(ctx), b1=ctx.createBufferSource.bind(ctx);
  ctx.createOscillator=function(){osc++;return o1();};
  ctx.createBufferSource=function(){buf++;return b1();};
  // 音效全量触发
  const defs=SC.B.defs;
  const byEn=n=>defs.find(d=>d.en===n);
  ['grass','dirt','sand','snow','granite','cobblestone','oak_log','planks','oak_leaves','water','glass','iron_ore'].forEach(n=>{
    const d=byEn(n); if(!d) return;
    AU.step(d); AU.dig(d); AU.breakBlock(d); AU.place(d);
  });
  AU.hurt(); AU.eat(); AU.craft(); AU.click(); AU.chest(); AU.furnace(); AU.splash();
  AU.thunder(); AU.sleep(); AU.levelup(); AU.notify('bad'); AU.notify('good'); AU.notify('info');
  AU.pickup(); AU.swing(); AU.tone(440,0.2,'sine',0.1); AU.noise(0.2,'lowpass',800,0.1);
  ['cow','boar','bear','wolf','duck','horse','bird','hit','death'].forEach(k=>AU.mobVoice(k,0.3,6));
  out.push('音效触发后节点数: osc='+osc+' buffer='+buf);
  osc=0;buf=0;
  AU.startMusic();
  out.push('musicPlaying='+AU.musicPlaying+' mood='+AU.mood);
  return out.join('\\n');
})()`));
await sleep(4000);
console.log(await c.eval(`(()=>{
  const AU=SC.AU, ctx=AU.ctx;
  let osc=0,buf=0;
  const o1=ctx.createOscillator.bind(ctx), b1=ctx.createBufferSource.bind(ctx);
  ctx.createOscillator=function(){osc++;return o1();};
  ctx.createBufferSource=function(){buf++;return b1();};
  AU.musicStep=0; AU.musicNext=ctx.currentTime; AU.scheduleMusic();
  return '单次调度(约 8 个八分音符) 生成 osc='+osc+' buffer='+buf+'  进度 step='+AU.musicStep+'  musicNext-now='+(AU.musicNext-ctx.currentTime).toFixed(2)+'s';
})()`));
chk('音乐在播放', await c.eval('SC.AU.musicPlaying'), true);
chk('氛围层已建立', await c.eval('!!(SC.AU.windGain && SC.AU.rainGain && SC.AU.revIn && SC.AU.delayIn)'), true);
chk('材质表覆盖多种方块', await c.eval(`(()=>{const A=SC.AU,B=SC.B;const s=new Set();
  for(const d of B.defs) if(d.id) s.add(A.materialOf(d)); return [...s].sort().join(',');})()`), 'dirt,glass,grass,leaf,ore,sand,snow,stone,water,wood');
chk('水面环境层已建立', await c.eval('!!SC.AU.waterGain'), true);
chk('音乐低通（水下/洞穴）已建立', await c.eval('!!SC.AU.musicFilter && !!SC.AU.limiter'), true);
chk('情绪跟随天气', await c.eval(`(()=>{const A=SC.AU,G=SC.G,w=G.world.weather;
  const oldR=w.raining,oldS=w.snowing; w.raining=true;w.snowing=false; const r=A.moodFromWorld();
  w.raining=false;w.snowing=true; const s=A.moodFromWorld();
  w.raining=oldR;w.snowing=oldS; return r+','+s;})()`), 'rain,snow');
chk('情绪跟随昼夜', await c.eval(`(()=>{const A=SC.AU,G=SC.G; const d=G.day; G.day=0.05;
  const n=A.moodFromWorld(); G.day=d; return n;})()`), 'night');
chk('音效不再为每次触发分配噪声缓冲', await c.eval(`(()=>{const A=SC.AU,ctx=A.ctx;
  const orig=ctx.createBuffer; let n=0; ctx.createBuffer=function(){n++;return orig.apply(ctx,arguments);};
  const d=SC.B.defs.find(x=>x.en==='granite');
  for(let i=0;i<24;i++){ A.breakBlock(d); A.step(d); A.dig(d); }
  ctx.createBuffer=orig; return n;})()`), 0);
await c.eval('SC.AU.setMusic(false)');
chk('可停止音乐', await c.eval('SC.AU.musicPlaying'), false);
// 用分析器量实际输出电平（能发现“整条总线没接上/爆音”）
console.log(await c.eval(`(()=>{const AU=SC.AU,ctx=AU.ctx;
  window.__an=window.__an||ctx.createAnalyser();
  window.__an.fftSize=2048;
  try{ AU.master.connect(window.__an); }catch(e){} return 'analyser ready';})()`));
async function level(label, ms){
  let srms=0, peak=0, n=0;
  const t0=Date.now();
  while(Date.now()-t0 < (ms||200)){
    const r=await c.eval(`(()=>{const an=window.__an;const b=new Float32Array(an.fftSize);an.getFloatTimeDomainData(b);
      let s=0,p=0; for(const v of b){ s+=v*v; if(Math.abs(v)>p)p=Math.abs(v); }
      return [Math.sqrt(s/b.length), p];})()`);
    srms+=r[0]; if(r[1]>peak) peak=r[1]; n++;
    await sleep(25);
  }
  const rms=srms/Math.max(1,n);
  console.log('    '+label+'  RMS='+rms.toFixed(4)+'  峰值='+peak.toFixed(3)+'  (采样 '+n+' 次)');
  return [rms,peak];
}
await c.eval('SC.AU.setMusic(true);SC.AU.resume();'); await sleep(2500);
const lm=await level('音乐(白天)',0);
await sleep(400);
const lm2=await level('音乐(白天)',0);
chk('音乐有实际输出', lm[0]+lm2[0] > 0.002, true);
chk('音乐没有削顶', Math.max(lm[1],lm2[1]) < 0.99, true);
await c.eval('SC.AU.setMusic(false)'); await sleep(300);
const l0=await level('静默(音乐已停)',0);
const lbP=c.eval(`SC.AU.breakBlock(SC.B.defs.find(d=>d.en==='granite'))`);
const lb=await level('破坏石头',260); await lbP;
chk('音效有实际输出', lb[0] > 0.001 || lb[1] > 0.01, true);
// 压力：雷声 + 破坏 + 音乐同时
await c.eval('SC.AU.setMusic(true)'); await sleep(600);
const stressP=(async()=>{ await c.eval(`(()=>{const A=SC.AU,B=SC.B;
  A.thunder(); for(let i=0;i<3;i++) A.breakBlock(B.defs.find(d=>d.en==='granite'));
  A.mobVoice('bear',0,2);})()`); })();
const ls=await level('雷声+破坏+音乐',300); await stressP;
chk('压力下不削顶', ls[1] < 0.98, true);
chk('总线压缩器已接入', await c.eval('!!SC.AU.comp'), true);
chk('无 JS 异常', errs.length, 0);
if(errs.length) console.log(errs.slice(0,4));
console.log('\n'+pass+' 通过 / '+fail+' 失败');
c.close();
process.exit(fail?1:0);

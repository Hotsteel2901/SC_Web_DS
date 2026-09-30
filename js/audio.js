(function(){
'use strict';
const SC = window.SC;
/* ---------------------------------------------------------------------------
   Audio engine
   - one master gain feeding three buses (sfx / music / ambience)
   - a procedurally generated convolution reverb plus a feedback delay used as
     sends, which is what makes both the music and the world sounds sit in a
     space instead of clicking dry in your ear
   - music is generated from a chord progression per "mood" (day / night /
     cave / rain / snow) with four layered instruments, so it evolves instead
     of looping one pad
   - sound effects are material driven: the same action on grass, wood, stone,
     sand, snow, metal or glass has its own noise band, thump and tail
--------------------------------------------------------------------------- */
const AU = SC.AU = {
  ctx:null, master:null, ready:false, ambient:null, rainGain:null, windGain:null,
  lastStep:0, muted:false, mood:'day'
};

/* ---------------- helpers ---------------- */
function noiseBuf(ctx, dur){
  const n = Math.max(1, Math.floor(ctx.sampleRate*dur));
  const buf = ctx.createBuffer(1,n,ctx.sampleRate);
  const d = buf.getChannelData(0);
  for(let i=0;i<n;i++) d[i]=Math.random()*2-1;
  return buf;
}
/* decaying stereo noise used as an impulse response */
function makeIR(ctx, dur, decay){
  const n=Math.floor(ctx.sampleRate*dur);
  const buf=ctx.createBuffer(2,n,ctx.sampleRate);
  for(let c=0;c<2;c++){
    const d=buf.getChannelData(c);
    for(let i=0;i<n;i++){
      const t=i/n;
      /* a couple of early reflections make it read as a room, not just a tail */
      let s=(Math.random()*2-1)*Math.pow(1-t,decay);
      if(i===Math.floor(n*0.011)||i===Math.floor(n*0.019)) s*=2.4;
      d[i]=s;
    }
  }
  return buf;
}
const PITCH={C:0,'C#':1,D:2,'D#':3,E:4,F:5,'F#':6,G:7,'G#':8,A:9,'A#':10,B:11};
function mtof(m){ return 440*Math.pow(2,(m-69)/12); }
function rnd(a,b){ return a+Math.random()*(b-a); }

AU.init = function(){
  if(AU.ready) return;
  const AC = window.AudioContext||window.webkitAudioContext;
  if(!AC) return;
  try{
    const ctx=AU.ctx = new AC();
    AU.master = ctx.createGain();
    AU.master.gain.value=(SC.settings.vol||70)/100*0.9;
    /* gentle bus compressor: glues the mix and stops a thunderclap landing on
       top of a block break from clipping */
    const comp=ctx.createDynamicsCompressor();
    comp.threshold.value=-10; comp.knee.value=8; comp.ratio.value=5;
    comp.attack.value=0.005; comp.release.value=0.22;
    AU.master.connect(comp); comp.connect(ctx.destination);
    AU.comp=comp;

    /* --- reverb / delay sends ------------------------------------------- */
    const conv=ctx.createConvolver();
    conv.buffer=makeIR(ctx,2.7,2.6);
    AU.revIn=ctx.createGain(); AU.revIn.gain.value=1;
    const revOut=ctx.createGain(); revOut.gain.value=0.85;
    AU.revIn.connect(conv); conv.connect(revOut); revOut.connect(AU.master);

    AU.delay=ctx.createDelay(1.5);
    AU.delay.delayTime.value=0.42;
    const fb=ctx.createGain(); fb.gain.value=0.31;
    const dOut=ctx.createGain(); dOut.gain.value=0.5;
    const dFilt=ctx.createBiquadFilter(); dFilt.type='lowpass'; dFilt.frequency.value=2400;
    AU.delayIn=ctx.createGain(); AU.delayIn.gain.value=1;
    AU.delayIn.connect(AU.delay); AU.delay.connect(dFilt); dFilt.connect(fb); fb.connect(AU.delay);
    dFilt.connect(dOut); dOut.connect(AU.master);

    AU.sfx=ctx.createGain();   AU.sfx.gain.value=1.7;    AU.sfx.connect(AU.master);
    AU.music=ctx.createGain(); AU.music.gain.value=1;  AU.music.connect(AU.master);
    AU.amb=ctx.createGain();   AU.amb.gain.value=1;    AU.amb.connect(AU.master);

    AU.ready=true;
    AU.startAmbient();
  }catch(e){ SC.log('audio: '+e.message); }
};
AU.resume = function(){ if(AU.ctx && AU.ctx.state==='suspended') AU.ctx.resume(); };
AU.setVol = function(v){ if(AU.master) AU.master.gain.value=v/100*0.9; };

/* ---------------- generic voice ----------------------------------------- */
/* one flexible synth voice: type, envelope, filter, pan and send amounts */
function voice(o){
  const ctx=AU.ctx;
  if(!ctx) return;
  const t=o.t;
  const g=ctx.createGain();
  const peak=Math.max(0.0001,o.vol);
  const atk=o.atk===undefined?0.01:o.atk;
  const dec=o.dec===undefined?o.dur:o.dec;
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(peak,t+atk);
  g.gain.exponentialRampToValueAtTime(0.0001,t+atk+dec);
  let last=g;
  if(o.filter){
    const f=ctx.createBiquadFilter();
    f.type=o.filter;
    f.frequency.setValueAtTime(o.freq0||o.cut||900,t);
    if(o.freq1) f.frequency.exponentialRampToValueAtTime(Math.max(60,o.freq1),t+(o.sweep||o.dur));
    f.Q.value=o.q===undefined?1:o.q;
    g.connect(f); last=f;
  }
  const p=ctx.createStereoPanner?ctx.createStereoPanner():null;
  if(p){ p.pan.value=o.pan||0; last.connect(p); last=p; }
  last.connect(o.bus||AU.sfx);
  if(o.rev){ const s=ctx.createGain(); s.gain.value=o.rev; last.connect(s); s.connect(AU.revIn); }
  if(o.dly){ const s=ctx.createGain(); s.gain.value=o.dly; last.connect(s); s.connect(AU.delayIn); }

  const oscs=o.oscs||[{type:o.type||'sine',detune:0}];
  const nodes=[];
  for(const spec of oscs){
    const osc=ctx.createOscillator();
    osc.type=spec.type||o.type||'sine';
    osc.frequency.setValueAtTime((o.freq||440)*(spec.mul||1), t);
    if(spec.detune) osc.detune.value=spec.detune;
    if(o.bend) osc.frequency.exponentialRampToValueAtTime(Math.max(20,(o.freq||440)*(spec.mul||1)*o.bend), t+(o.bendT||o.dur));
    if(o.vib){
      const lfo=ctx.createOscillator(); lfo.frequency.value=o.vib;
      const la=ctx.createGain(); la.gain.value=(o.vibAmt||3);
      lfo.connect(la); la.connect(osc.frequency); lfo.start(t); lfo.stop(t+atk+dec+0.1);
    }
    osc.connect(g);
    osc.start(t); osc.stop(t+atk+dec+0.12);
    nodes.push(osc);
  }
  return nodes;
}
function noiseVoice(o){
  const ctx=AU.ctx;
  if(!ctx) return;
  const t=o.t;
  const s=ctx.createBufferSource();
  s.buffer=noiseBuf(ctx,Math.min((o.dur||0.1)+0.1,2.5));
  if(o.rate) s.playbackRate.value=o.rate;
  const f=ctx.createBiquadFilter();
  f.type=o.filter||'lowpass';
  f.frequency.setValueAtTime(o.cut||900,t);
  if(o.sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(60,o.sweepTo),t+(o.dur||0.1));
  f.Q.value=o.q===undefined?0.9:o.q;
  const g=ctx.createGain();
  const peak=Math.max(0.0001,o.vol||0.2);
  const atk=o.atk===undefined?0.004:o.atk;
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(peak,t+atk);
  g.gain.exponentialRampToValueAtTime(0.0001,t+atk+(o.dur||0.1));
  let last=g;
  const p=ctx.createStereoPanner?ctx.createStereoPanner():null;
  if(p){ p.pan.value=o.pan||0; last.connect(p); last=p; }
  last.connect(o.bus||AU.sfx);
  if(o.rev){ const sr=ctx.createGain(); sr.gain.value=o.rev; last.connect(sr); sr.connect(AU.revIn); }
  s.connect(f); f.connect(g);
  s.start(t); s.stop(t+atk+(o.dur||0.1)+0.1);
}

/* ---------------- ambience ---------------------------------------------- */
AU.startAmbient = function(){
  const ctx=AU.ctx;
  /* wind: filtered noise with a slow moving band */
  const w=ctx.createBufferSource(); w.buffer=noiseBuf(ctx,5); w.loop=true;
  const wf=ctx.createBiquadFilter(); wf.type='lowpass'; wf.frequency.value=420; wf.Q.value=0.7;
  const wg=ctx.createGain(); wg.gain.value=0.0001;
  w.connect(wf); wf.connect(wg); wg.connect(AU.amb); w.start();
  const wl=ctx.createOscillator(); wl.frequency.value=0.045;
  const wla=ctx.createGain(); wla.gain.value=180;
  wl.connect(wla); wla.connect(wf.frequency); wl.start();
  AU.windGain=wg;

  /* rain: hiss layer */
  const r=ctx.createBufferSource(); r.buffer=noiseBuf(ctx,5); r.loop=true;
  const rf=ctx.createBiquadFilter(); rf.type='bandpass'; rf.frequency.value=2000; rf.Q.value=0.35;
  const rg=ctx.createGain(); rg.gain.value=0.0001;
  r.connect(rf); rf.connect(rg); rg.connect(AU.amb); r.start();
  AU.rainGain=rg;

  AU.lastBird=ctx.currentTime+4;
  AU.lastDrop=0;
  AU.lastOwl=0;
};
/* birds by day, owls at night, occasional drips while raining */
AU.updateAmbient = function(wind, rain){
  if(!AU.ready) return;
  const ctx=AU.ctx, t=ctx.currentTime, G=SC.G;
  const day=G&&G.day!==undefined?G.day:1;
  /* keep the noise layers out of the way while the player is under water */
  const uw=(G&&G.player&&G.player.headInWater)?0.25:1;
  if(AU.windGain) AU.windGain.gain.setTargetAtTime(Math.max(0.0001,wind*0.075*uw), t, 1.5);
  if(AU.rainGain) AU.rainGain.gain.setTargetAtTime(Math.max(0.0001,rain*0.12*uw), t, 1.0);

  if(rain>0.1 && t-AU.lastDrop>rnd(0.05,0.22)){
    AU.lastDrop=t;
    noiseVoice({t, dur:0.05, filter:'bandpass', cut:rnd(2200,5200), q:6, vol:0.05, pan:rnd(-0.8,0.8), rev:0.25});
  }
  if(day>0.42 && rain<0.1 && t-AU.lastBird>rnd(5,15)){
    AU.lastBird=t+rnd(3,9);
    const n=2+((Math.random()*3)|0);
    for(let i=0;i<n;i++){
      const bt=t+i*rnd(0.07,0.13);
      voice({t:bt, freq:rnd(2100,3400), type:'sine', dur:0.07, atk:0.008,
        bend:rnd(1.1,1.4), bendT:0.06, vol:0.035, pan:rnd(-0.7,0.7), rev:0.5});
    }
  }
  if(day<0.3 && t-AU.lastOwl>rnd(9,22)){
    AU.lastOwl=t+rnd(6,16);
    voice({t, freq:300, type:'sine', dur:0.42, atk:0.06, vol:0.035, pan:rnd(-0.6,0.6), rev:0.8, vib:5, vibAmt:6});
    voice({t:t+0.5, freq:255, type:'sine', dur:0.5, atk:0.06, vol:0.03, pan:rnd(-0.6,0.6), rev:0.8, vib:5, vibAmt:5});
  }
};

/* ---------------- music -------------------------------------------------- */
const PROG={
  day:  [[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]],   /* Am F C G  */
  night:[[57,60,64,69],[52,55,59,64],[53,57,60,65],[55,59,62,67]],   /* Am Em F G */
  cave: [[45,48,52,57],[50,53,57,62],[45,48,52,57],[52,56,59,64]],   /* Am Dm Am E*/
  rain: [[57,60,64,69],[50,53,57,62],[53,57,60,65],[48,55,60,64]],   /* Am Dm F C */
  snow: [[53,57,60,65],[48,55,60,64],[50,53,57,62],[55,58,62,67]]    /* F C Dm G  */
};
const MOODCFG={
  day:  {bpm:72, pad:0.085, bass:0.110, pluck:0.055, lead:0.048, rev:0.55, dly:0.18, pluckRate:0.55, leadRate:0.5},
  night:{bpm:58, pad:0.100, bass:0.095, pluck:0.034, lead:0.034, rev:0.80, dly:0.30, pluckRate:0.30, leadRate:0.30},
  cave: {bpm:50, pad:0.085, bass:0.105, pluck:0.022, lead:0.022, rev:0.95, dly:0.34, pluckRate:0.18, leadRate:0.16},
  rain: {bpm:64, pad:0.078, bass:0.095, pluck:0.040, lead:0.032, rev:0.70, dly:0.26, pluckRate:0.38, leadRate:0.32},
  snow: {bpm:54, pad:0.092, bass:0.090, pluck:0.040, lead:0.038, rev:0.85, dly:0.28, pluckRate:0.34, leadRate:0.34}
};
const AMIN=[57,59,60,62,64,65,67,69,71,72,74,76];
AU.musicPlaying=false; AU.musicGain=null; AU.musicStep=0; AU.musicNext=0; AU.musicTimer=null; AU.melIdx=4;

AU.moodFromWorld = function(){
  const G=SC.G;
  if(!G || G.day===undefined) return 'day';
  const p=G.player;
  if(p && p.headInWater) return 'cave';
  if(p && G.world && G.world.getBlk && G.world.getBlk(Math.floor(p.x),Math.floor(p.y+1),Math.floor(p.z))<4 && G.day<0.5) return 'cave';
  const wx=G.world&&G.world.weather;
  if(wx&&wx.raining) return 'rain';
  if(wx&&wx.snowing) return 'snow';
  return G.day>0.45?'day':'night';
};
AU.startMusic = function(){
  if(!AU.ready || AU.musicPlaying) return;
  if(!(SC.settings.music===undefined?1:SC.settings.music)) return;
  AU.musicPlaying=true;
  AU.musicGain=AU.ctx.createGain();
  AU.musicGain.gain.value=0.0001;
  AU.musicGain.connect(AU.master);
  AU.musicGain.gain.setTargetAtTime(1.45, AU.ctx.currentTime, 4);
  AU.musicNext=AU.ctx.currentTime+1.0;
  AU.musicStep=0;
  AU.melIdx=4;
  AU.musicTimer=setInterval(AU.scheduleMusic, 500);
  AU.scheduleMusic();
};
AU.stopMusic = function(){
  if(!AU.musicPlaying) return;
  AU.musicPlaying=false;
  if(AU.musicTimer){ clearInterval(AU.musicTimer); AU.musicTimer=null; }
  if(AU.musicGain){
    const g=AU.musicGain;
    g.gain.setTargetAtTime(0.0001, AU.ctx.currentTime, 0.6);
    setTimeout(()=>{ try{ g.disconnect(); }catch(e){} }, 3000);
    AU.musicGain=null;
  }
};
AU.setMusic = function(on){ if(on) AU.startMusic(); else AU.stopMusic(); };

function pad(f,t,dur,vol,pan,rev){
  voice({t, freq:f, dur, atk:1.5, dec:dur, vol, pan, rev, bus:AU.musicGain, vib:0.13, vibAmt:1.6, filter:'lowpass', cut:1500, q:0.6,
    oscs:[{type:'triangle',detune:-7},{type:'triangle',detune:7,mul:1.003},{type:'sine',mul:0.5}]});
}
function bassNote(f,t,dur,vol){
  voice({t, freq:f, dur, atk:0.03, dec:dur, vol, bus:AU.musicGain, filter:'lowpass', cut:420, q:0.8,
    oscs:[{type:'triangle'},{type:'sine',mul:0.5}]});
}
function pluck(f,t,vol,pan,cfg){
  voice({t, freq:f, dur:1.5, atk:0.006, dec:1.5, vol, pan, rev:cfg.rev*0.5, dly:0.34, bus:AU.musicGain,
    filter:'lowpass', cut:2600, sweepTo:700, sweep:1.0,
    oscs:[{type:'triangle'},{type:'sine',mul:2,detune:4}]});
}
function leadNote(f,t,dur,vol,pan,cfg){
  voice({t, freq:f, dur, atk:0.10, dec:dur, vol, pan, rev:cfg.rev, dly:cfg.dly*0.6, bus:AU.musicGain,
    vib:5.2, vibAmt:3.4, filter:'lowpass', cut:2200, q:0.9,
    oscs:[{type:'triangle'},{type:'sine',mul:2,detune:-5}]});
}
function bellNote(f,t,vol,pan,cfg){
  voice({t, freq:f, dur:0.9, atk:0.005, dec:0.9, vol, pan, rev:cfg.rev*1.4, bus:AU.musicGain,
    oscs:[{type:'sine'},{type:'sine',mul:2.76,detune:6}]});
}
AU.scheduleMusic = function(){
  if(!AU.musicPlaying || !AU.ready || !AU.musicGain) return;
  const ctx=AU.ctx;
  const mood=AU.moodFromWorld();
  AU.mood=mood;
  const cfg=MOODCFG[mood]||MOODCFG.day;
  const beat=60/cfg.bpm;
  const bar=beat*4;
  while(AU.musicNext < ctx.currentTime+3.0){
    const t0=AU.musicNext;
    const step=AU.musicStep;
    const barIdx=Math.floor(step/8);
    const prog=PROG[mood]||PROG.day;
    const chord=prog[barIdx%prog.length];
    const phraseBar=barIdx%4;
    const inBar=step%8;

    if(inBar===0){
      /* pad: the chord held for the whole bar, plus one octave shimmer */
      for(let i=0;i<chord.length;i++) pad(mtof(chord[i]), t0, bar*1.15, cfg.pad*(1-i*0.13), (i%2?0.34:-0.34)*((i+1)/3), cfg.rev);
      pad(mtof(chord[1]+12), t0+bar*0.5, bar*0.6, cfg.pad*0.4, 0.2, cfg.rev);
      bassNote(mtof(chord[0]-12), t0, bar*0.9, cfg.bass);
    }
    /* bass pulse on the off beats */
    if((mood==='day'||mood==='rain') && inBar===4) bassNote(mtof(chord[2]-12), t0, beat*1.6, cfg.bass*0.75);
    if(mood==='cave' && inBar===6) bassNote(mtof(chord[0]-24), t0, beat*2.0, cfg.bass*0.8);
    /* arpeggio */
    if(Math.random()<cfg.pluckRate){
      const pick=chord[(Math.random()*chord.length)|0]+(Math.random()<0.5?12:24);
      pluck(mtof(pick), t0+rnd(0,beat*0.6), cfg.pluck*rnd(0.7,1.15), rnd(-0.55,0.55), cfg);
    }
    /* lead melody: random walk that resolves on the last bar of the phrase */
    if(Math.random()<cfg.leadRate*(inBar===0||inBar===3||inBar===5?1.25:0.8)){
      AU.melIdx=Math.max(0,Math.min(AMIN.length-1, AU.melIdx+((Math.random()*5)|0)-2));
      let note=AMIN[AU.melIdx];
      if(phraseBar===3 && (inBar===4||inBar===6)) note=chord[0]+12;
      leadNote(mtof(note+12), t0+rnd(0,beat*0.5), rnd(1.2,2.6), cfg.lead*rnd(0.7,1.1), rnd(-0.4,0.4), cfg);
    }
    if(Math.random()<0.10) bellNote(mtof(chord[2]+24), t0+rnd(0.4,bar*0.6), cfg.lead*0.7, rnd(-0.6,0.6), cfg);
    if(mood==='night' && inBar===0 && (barIdx%2===0)) voice({t:t0, freq:52, type:'sine', dur:1.4, atk:0.05, vol:0.05, bus:AU.musicGain, rev:0.3});

    AU.musicNext += beat*2;      /* schedule in eighth notes */
    AU.musicStep++;
  }
};

/* ---------------- material table for world sounds ----------------------- */
const MAT={
  grass:{cut:1000,q:0.7,vol:0.085,dur:0.085,thump:110,thumpVol:0.05,rev:0.12},
  dirt: {cut:800, q:0.8,vol:0.095,dur:0.08, thump:95, thumpVol:0.06,rev:0.10},
  sand: {cut:1500,q:0.5,vol:0.075,dur:0.11, thump:0,  thumpVol:0,   rev:0.14},
  snow: {cut:600, q:0.6,vol:0.070,dur:0.10, thump:0,  thumpVol:0,   rev:0.10},
  stone:{cut:1500,q:1.4,vol:0.095,dur:0.06, thump:180,thumpVol:0.055,rev:0.22,band:true},
  ore:  {cut:1900,q:1.6,vol:0.10, dur:0.06, thump:200,thumpVol:0.05, rev:0.26,band:true},
  wood: {cut:700, q:1.2,vol:0.10, dur:0.07, thump:150,thumpVol:0.07, rev:0.18},
  leaf: {cut:2600,q:0.6,vol:0.06, dur:0.13, thump:0,  thumpVol:0,   rev:0.16},
  water:{cut:900, q:0.7,vol:0.10, dur:0.16, thump:0,  thumpVol:0,   rev:0.30},
  metal:{cut:2600,q:3.0,vol:0.075,dur:0.20, thump:0,  thumpVol:0,   rev:0.40,band:true,ring:520},
  glass:{cut:3400,q:2.4,vol:0.07, dur:0.16, thump:0,  thumpVol:0,   rev:0.38,band:true,ring:1200}
};
/* map a block definition (or a legacy tool string) to a material key */
AU.materialOf = function(def){
  if(!def) return 'dirt';
  if(typeof def==='string'){
    if(def.indexOf('shovel')>=0) return 'dirt';
    if(def.indexOf('pickaxe')>=0) return 'stone';
    if(def.indexOf('axe')>=0) return 'wood';
    if(def.indexOf('machete')>=0) return 'leaf';
    return 'dirt';
  }
  const en=def.en||'';
  if(en.indexOf('sand')>=0) return 'sand';
  if(en.indexOf('snow')>=0||en==='ice') return 'snow';
  if(en==='glass'||en==='framed_glass') return 'glass';
  if(en.indexOf('iron')>=0||en.indexOf('copper')>=0||en.indexOf('diamond')>=0) return 'ore';
  if(en.indexOf('leaves')>=0) return 'leaf';
  if(en==='water') return 'water';
  if(en.indexOf('log')>=0||en.indexOf('planks')>=0||en==='workbench'||en==='chest'||en==='rye'||en==='soil'||en==='moist_soil') return 'wood';
  if(en==='grass') return 'grass';
  const tool=def.tool;
  if(tool==='shovel') return def.cut_sand?'sand':'dirt';
  if(tool==='axe') return 'wood';
  if(tool==='machete') return 'leaf';
  if(tool==='pickaxe') return 'stone';
  return 'dirt';
};
function matFor(def){ return MAT[typeof def==='string'&&MAT[def]?def:AU.materialOf(def)]||MAT.dirt; }

AU.step = function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  if(t-AU.lastStep<0.11) return;
  AU.lastStep=t;
  const m=matFor(def);
  noiseVoice({t, dur:m.dur*rnd(0.85,1.15), filter:m.band?'bandpass':'lowpass', cut:m.cut*rnd(0.9,1.1),
    q:m.q, vol:m.vol*rnd(0.8,1.15), pan:rnd(-0.25,0.25), rev:m.rev,
    sweepTo:m.band?m.cut*0.5:undefined});
  if(m.thump) voice({t, freq:m.thump*rnd(0.9,1.1), type:'sine', dur:0.07, atk:0.004, vol:m.thumpVol, bus:AU.sfx});
  if(m.ring) voice({t, freq:m.ring*rnd(0.95,1.05), type:'triangle', dur:0.14, atk:0.002, vol:m.vol*0.5, rev:m.rev, bus:AU.sfx});
};
AU.dig = function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime, m=matFor(def);
  noiseVoice({t, dur:(m.dur||0.07)*0.8, filter:m.band?'bandpass':'lowpass', cut:m.cut*0.8, q:m.q,
    vol:m.vol*1.25, pan:rnd(-0.3,0.3), rev:m.rev*0.8, sweepTo:m.band?m.cut*0.45:undefined});
  if(m.thump) voice({t, freq:m.thump*0.9, type:'sine', dur:0.05, atk:0.003, vol:m.thumpVol*0.9, bus:AU.sfx});
};
AU.breakBlock = function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime, m=matFor(def);
  noiseVoice({t, dur:0.26, filter:'lowpass', cut:m.cut*1.1, q:0.9, vol:m.vol*2.6, sweepTo:m.cut*0.35, rev:m.rev*1.6});
  if(m.band) noiseVoice({t, dur:0.18, filter:'bandpass', cut:m.cut*1.4, q:2.2, vol:m.vol*1.6, rev:m.rev*1.4});
  voice({t, freq:(m.thump||120)*0.85, type:'triangle', dur:0.13, atk:0.003, vol:0.06, bus:AU.sfx});
  for(let i=0;i<3;i++) noiseVoice({t:t+rnd(0.06,0.3), dur:0.07, filter:'bandpass', cut:rnd(600,2400), q:3, vol:0.05*rnd(0.6,1.2), pan:rnd(-0.7,0.7), rev:m.rev});
};
AU.place = function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime, m=matFor(def);
  noiseVoice({t, dur:0.09, filter:'lowpass', cut:m.cut*0.9, q:0.9, vol:m.vol*1.9, sweepTo:m.cut*0.4, rev:m.rev*1.1});
  voice({t, freq:(m.thump||130)*1.1, type:'triangle', dur:0.07, atk:0.003, vol:0.055, bus:AU.sfx});
};
AU.swing = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.14, filter:'bandpass', cut:1400, q:0.9, vol:0.10, sweepTo:420, pan:rnd(-0.2,0.2), rev:0.25, bus:AU.sfx});
};
AU.pickup = function(){ if(!AU.ready) return; const t=AU.ctx.currentTime;
  voice({t, freq:900, type:'sine', dur:0.10, atk:0.004, vol:0.05, bend:1.5, rev:0.2, bus:AU.sfx});
  voice({t:t+0.06, freq:1320, type:'sine', dur:0.12, atk:0.004, vol:0.04, bend:1.3, rev:0.25, bus:AU.sfx}); };

/* ---------------- one-shot effects -------------------------------------- */
AU.tone = function(freq, dur, type, vol, bend){
  if(!AU.ready) return;
  voice({t:AU.ctx.currentTime, freq, dur, type:type||'sine', vol:vol||0.2, bend, atk:0.01, bus:AU.sfx});
};
AU.noise = function(dur, ftype, ffreq, vol, q, sweep){
  if(!AU.ready) return;
  noiseVoice({t:AU.ctx.currentTime, dur, filter:ftype||'lowpass', cut:ffreq, q:q||1, vol:vol||0.2, sweepTo:sweep, bus:AU.sfx});
};
AU.hurt = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  voice({t, freq:210, type:'square', dur:0.22, atk:0.004, vol:0.13, bend:0.55, bus:AU.sfx});
  voice({t:t+0.03, freq:150, type:'sawtooth', dur:0.28, atk:0.005, vol:0.08, bend:0.6, bus:AU.sfx});
  noiseVoice({t, dur:0.16, filter:'lowpass', cut:800, vol:0.18, rev:0.2, bus:AU.sfx});
};
AU.eat = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  for(let i=0;i<3;i++) noiseVoice({t:t+i*0.14, dur:0.10, filter:'bandpass', cut:rnd(500,900), q:2.4, vol:0.11, rev:0.12, bus:AU.sfx});
};
AU.craft = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.07, filter:'bandpass', cut:1600, q:2.5, vol:0.11, rev:0.25, bus:AU.sfx});
  noiseVoice({t:t+0.07, dur:0.09, filter:'bandpass', cut:1150, q:2.5, vol:0.09, rev:0.3, bus:AU.sfx});
  voice({t:t+0.15, freq:880, type:'sine', dur:0.12, atk:0.004, vol:0.045, rev:0.3, bus:AU.sfx});
};
AU.click = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  voice({t, freq:1200, type:'square', dur:0.035, atk:0.002, vol:0.035, filter:'lowpass', cut:2600, bus:AU.sfx});
};
AU.chest = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.16, filter:'lowpass', cut:800, q:1.1, vol:0.10, sweepTo:300, rev:0.35, bus:AU.sfx});
  voice({t:t+0.10, freq:420, type:'triangle', dur:0.20, atk:0.01, vol:0.05, bend:0.7, rev:0.3, bus:AU.sfx});
};
AU.furnace = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.5, filter:'lowpass', cut:600, q:0.7, vol:0.07, pan:rnd(-0.3,0.3), rev:0.4, bus:AU.sfx});
  voice({t, freq:90, type:'sine', dur:0.4, atk:0.05, vol:0.05, bus:AU.sfx});
};
AU.splash = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.55, filter:'lowpass', cut:1600, q:0.7, vol:0.22, sweepTo:200, rev:0.6, bus:AU.sfx});
  for(let i=0;i<5;i++) noiseVoice({t:t+rnd(0.02,0.35), dur:0.07, filter:'bandpass', cut:rnd(1200,3600), q:5, vol:0.05, pan:rnd(-0.8,0.8), rev:0.5, bus:AU.sfx});
};
AU.thunder = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  noiseVoice({t, dur:1.8, filter:'lowpass', cut:200, q:0.7, vol:0.30, sweepTo:55, rev:0.9, bus:AU.sfx});
  voice({t, freq:54, type:'sine', dur:1.5, atk:0.02, vol:0.15, bus:AU.sfx});
  noiseVoice({t:t+0.25, dur:1.2, filter:'lowpass', cut:420, q:0.6, vol:0.10, sweepTo:90, rev:1.0, bus:AU.sfx});
};
AU.sleep = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  [330,262,210].forEach((f,i)=>voice({t:t+i*0.32, freq:f, type:'sine', dur:1.1, atk:0.08, vol:0.06, rev:0.6, bus:AU.sfx}));
};
AU.levelup = function(){
  if(!AU.ready) return; const t=AU.ctx.currentTime;
  [0,4,7,12,16].forEach((s,i)=>{
    voice({t:t+i*0.10, freq:mtof(69+s), type:'triangle', dur:0.30, atk:0.005, vol:0.07, rev:0.5, dly:0.2, bus:AU.sfx});
    voice({t:t+i*0.10, freq:mtof(81+s), type:'sine', dur:0.22, atk:0.005, vol:0.03, rev:0.5, bus:AU.sfx});
  });
};
AU.notify = function(kind){
  if(!AU.ready || !(SC.settings.msgSound===undefined?1:SC.settings.msgSound)) return;
  const t=AU.ctx.currentTime;
  if(kind==='bad'){
    voice({t, freq:620, type:'square', dur:0.14, atk:0.004, vol:0.05, bend:0.72, filter:'lowpass', cut:1800, bus:AU.sfx});
    voice({t:t+0.12, freq:420, type:'square', dur:0.22, atk:0.004, vol:0.05, bend:0.8, filter:'lowpass', cut:1500, bus:AU.sfx});
  } else if(kind==='good'){
    voice({t, freq:660, type:'sine', dur:0.12, atk:0.004, vol:0.055, bend:1.3, rev:0.35, bus:AU.sfx});
    voice({t:t+0.10, freq:990, type:'sine', dur:0.22, atk:0.004, vol:0.05, bend:1.12, rev:0.4, bus:AU.sfx});
  } else {
    voice({t, freq:780, type:'sine', dur:0.09, atk:0.004, vol:0.045, rev:0.25, bus:AU.sfx});
    voice({t:t+0.09, freq:640, type:'sine', dur:0.13, atk:0.004, vol:0.04, rev:0.25, bus:AU.sfx});
  }
};
/* richer animal voices: two or three layered formants plus a noise breath */
AU.mobVoice = function(kind, pan, dist){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  const r=rnd(0.9,1.12);
  const atten=dist===undefined?1:Math.max(0.12,1-dist/30);
  const v=(f,type,dur,vol,bend,rev,extra,at)=>voice(Object.assign({t:(at||0)+t, freq:f*r, type, dur, atk:0.02,
    vol:vol*atten, bend, pan:pan||0, rev:rev===undefined?0.25:rev, bus:AU.sfx},extra||{}));
  switch(kind){
    case 'cow':   v(146,'sawtooth',0.75,0.085,0.66,0.4); v(73,'square',0.75,0.05,0.8,0.3); v(292,'sine',0.5,0.02,0.8,0.5); break;
    case 'boar':  noiseVoice({t, dur:0.26, filter:'lowpass', cut:360, q:1.2, vol:0.20*atten, pan:pan||0, rev:0.2});
                  v(96,'square',0.26,0.07,0.7,0.2); break;
    case 'bear':  v(66,'sawtooth',0.95,0.12,0.6,0.55); v(132,'sawtooth',0.7,0.05,0.7,0.5);
                  noiseVoice({t, dur:0.7, filter:'lowpass', cut:280, q:0.8, vol:0.10*atten, pan:pan||0, rev:0.4}); break;
    case 'wolf':  v(430,'sine',1.15,0.09,1.75,0.7); v(215,'triangle',1.15,0.055,1.7,0.6); v(645,'sine',0.7,0.02,1.6,0.7); break;
    case 'duck':  v(760,'square',0.11,0.065,0.75,0.2); v(640,'square',0.10,0.05,0.8,0.2,null,0.105); break;
    case 'horse': v(240,'sawtooth',0.55,0.07,0.62,0.35); v(480,'triangle',0.3,0.025,0.7,0.4);
                  noiseVoice({t, dur:0.3, filter:'bandpass', cut:900, q:1.4, vol:0.05*atten, pan:pan||0}); break;
    case 'bird':  for(let i=0;i<3;i++) v(rnd(2200,3200),'sine',0.07,0.03,rnd(1.1,1.4),0.5); break;
    case 'hit':   noiseVoice({t, dur:0.10, filter:'bandpass', cut:700, q:0.9, vol:0.28*atten, sweepTo:300, pan:pan||0, rev:0.3});
                  v(180,'triangle',0.09,0.06,0.7,0.2); break;
    case 'death': v(220,'sawtooth',0.75,0.10,0.32,0.5); v(110,'square',0.7,0.05,0.4,0.4); break;
    default:      v(300,'triangle',0.3,0.05,0.8,0.3);
  }
};
})();

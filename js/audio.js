(function(){
'use strict';
const SC = window.SC;

/* =====================================================================
   Survivalcraft Web — procedural audio engine
   ---------------------------------------------------------------------
   Everything is synthesised at runtime: no samples, no downloads.
   The mixer follows a small studio console:

     sfx / music / ambience buses ─┐
     plate reverb (convolver IR)  ─┼─> mix -> compressor -> master -> out
     ping-pong delay              ─┘

   Music is a generative score rather than a chord pad: each mood has a
   key, a progression, a motif and a section form, and five instruments
   (piano, strings, pad, bass, bells/choir) are scheduled like a small
   ensemble.  Sound effects are material driven, with layered transients
   so grass, dirt, stone, wood, sand, snow, water, metal and glass all
   read differently.
   ===================================================================== */
const AU = SC.AU = {
  ctx:null, master:null, comp:null, ready:false, muted:false,
  sfx:null, music:null, amb:null, revIn:null, delayIn:null,
  windGain:null, rainGain:null, waterGain:null,
  mood:'day', musicPlaying:false, musicGain:null, musicStep:0, musicNext:0,
  musicTimer:null, lastStep:0, lastBird:0, lastOwl:0, lastDrop:0, lastCricket:0, lastDrip:0, lastCrackle:0,
  intensity:0.5
};

const rnd=(a,b)=>a+Math.random()*(b-a);
const mtof=m=>440*Math.pow(2,(m-69)/12);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

/* ---------------- noise sources (cached) ------------------------------- */
const _noise={};
function noiseBuffer(ch,dur,kind){
  const key=ch+':'+dur+':'+(kind||'pink');
  if(_noise[key]) return _noise[key];
  const ctx=AU.ctx, n=Math.max(1,Math.floor(ctx.sampleRate*dur));
  const b=ctx.createBuffer(ch,n,ctx.sampleRate);
  for(let c=0;c<ch;c++){
    const d=b.getChannelData(c);
    if(kind==='white'){ for(let i=0;i<n;i++) d[i]=Math.random()*2-1; }
    else if(kind==='brown'){
      let last=0;
      for(let i=0;i<n;i++){ const w=Math.random()*2-1; last=(last+0.02*w)/1.02; d[i]=last*3.2; }
    } else {
      let b0=0,b1=0,b2=0;
      for(let i=0;i<n;i++){
        const w=Math.random()*2-1;
        b0=0.99765*b0+w*0.0990460; b1=0.96300*b1+w*0.2965164; b2=0.57000*b2+w*1.0526913;
        d[i]=(b0+b1+b2+w*0.1848)*0.18;
      }
    }
  }
  _noise[key]=b; return b;
}

/* ---------------- impulse response ------------------------------------- */
let _ir=null;
function impulse(){
  if(_ir) return _ir;
  const ctx=AU.ctx, rate=ctx.sampleRate, len=Math.floor(rate*3.0);
  const b=ctx.createBuffer(2,len,rate);
  for(let c=0;c<2;c++){
    const d=b.getChannelData(c);
    let lp=0;
    for(let i=0;i<len;i++){
      const t=i/len;
      const env=Math.pow(1-t,2.6);
      let s=(Math.random()*2-1)*env;
      if(i<rate*0.09 && Math.random()>0.9965) s+=(Math.random()*2-1)*env*3.2;
      lp=lp*0.72+s*0.28;
      d[i]=lp;
    }
  }
  _ir=b; return b;
}

/* ---------------- init ------------------------------------------------- */
AU.init=function(){
  if(AU.ready) return;
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC) return;
  let ctx;
  try{ ctx=new AC({latencyHint:'interactive'}); }catch(e){ ctx=new AC(); }
  AU.ctx=ctx;

  AU.master=ctx.createGain();
  AU.master.gain.value=(SC.settings&&SC.settings.vol!==undefined?SC.settings.vol:70)/100*0.82;
  AU.comp=ctx.createDynamicsCompressor();
  AU.comp.threshold.value=-15; AU.comp.knee.value=9;
  AU.comp.ratio.value=3.0; AU.comp.attack.value=0.004; AU.comp.release.value=0.26;
  const limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-3; limiter.knee.value=0; limiter.ratio.value=14;
  limiter.attack.value=0.001; limiter.release.value=0.12;
  AU.mix=ctx.createGain(); AU.mix.gain.value=1;
  AU.comp.connect(AU.master);
  AU.master.connect(limiter);
  limiter.connect(ctx.destination);
  AU.limiter=limiter;

  AU.sfx=ctx.createGain();    AU.sfx.gain.value=0.95;
  AU.music=ctx.createGain();  AU.music.gain.value=1.22;
  AU.amb=ctx.createGain();    AU.amb.gain.value=0.85;
  AU.musicFilter=ctx.createBiquadFilter();
  AU.musicFilter.type='lowpass'; AU.musicFilter.frequency.value=6200; AU.musicFilter.Q.value=0.4;
  AU.sfx.connect(AU.mix);
  AU.music.connect(AU.musicFilter); AU.musicFilter.connect(AU.mix);
  AU.amb.connect(AU.mix);
  AU.mix.connect(AU.comp);

  /* plate-style reverb send */
  const conv=ctx.createConvolver(); conv.buffer=impulse();
  AU.revIn=ctx.createGain(); AU.revIn.gain.value=1;
  const revHi=ctx.createBiquadFilter(); revHi.type='highpass'; revHi.frequency.value=180;
  const revLo=ctx.createBiquadFilter(); revLo.type='lowpass'; revLo.frequency.value=5200;
  const revOut=ctx.createGain(); revOut.gain.value=0.36;
  AU.revIn.connect(revHi); revHi.connect(conv); conv.connect(revLo); revLo.connect(revOut); revOut.connect(AU.mix);

  /* ping-pong delay */
  AU.delayIn=ctx.createGain(); AU.delayIn.gain.value=1;
  const dL=ctx.createDelay(1.5), dR=ctx.createDelay(1.5);
  dL.delayTime.value=0.33; dR.delayTime.value=0.46;
  const fbL=ctx.createGain(), fbR=ctx.createGain();
  fbL.gain.value=0.30; fbR.gain.value=0.28;
  const dtL=ctx.createBiquadFilter(), dtR=ctx.createBiquadFilter();
  dtL.type='lowpass'; dtR.type='lowpass'; dtL.frequency.value=3000; dtR.frequency.value=2400;
  AU.delayIn.connect(dL); dL.connect(dtL); dtL.connect(fbL); fbL.connect(dR); dR.connect(dtR); dtR.connect(fbR); fbR.connect(dL);
  const dOutL=ctx.createGain(), dOutR=ctx.createGain();
  dOutL.gain.value=0.20; dOutR.gain.value=0.20;
  dtL.connect(dOutL); dtR.connect(dOutR);
  if(ctx.createStereoPanner){
    const pL=ctx.createStereoPanner(), pR=ctx.createStereoPanner();
    pL.pan.value=-0.75; pR.pan.value=0.75;
    dOutL.connect(pL); pL.connect(AU.mix);
    dOutR.connect(pR); pR.connect(AU.mix);
  } else { dOutL.connect(AU.mix); dOutR.connect(AU.mix); }

  AU.ready=true;
  noiseBuffer(1,2.0,'pink');
  noiseBuffer(1,2.0,'white');
  AU.startAmbient();
  AU.lastBird=ctx.currentTime+rnd(3,8);
  AU.lastOwl=ctx.currentTime+rnd(6,14);
  AU.lastDrip=ctx.currentTime+2;
};

AU.resume=function(){ if(AU.ctx && AU.ctx.state==='suspended') AU.ctx.resume(); };
AU.setVol=function(v){ if(AU.master) AU.master.gain.setTargetAtTime(clamp(v,0,100)/100*0.82, AU.ctx.currentTime, 0.05); };
AU.setMusic=function(on){ if(on) AU.startMusic(); else AU.stopMusic(); };

/* ---------------- voice primitives ------------------------------------ */
function send(pan, rev, dly){
  if(rev){ const s=AU.ctx.createGain(); s.gain.value=rev; pan.connect(s); s.connect(AU.revIn); }
  if(dly){ const s=AU.ctx.createGain(); s.gain.value=dly; pan.connect(s); s.connect(AU.delayIn); }
}
function dest(bus){ return bus || AU.sfx; }
function voice(o){
  if(!AU.ready) return null;
  const ctx=AU.ctx;
  const t=o.t===undefined?ctx.currentTime:o.t;
  const dur=Math.max(0.01,o.dur||0.3);
  const atk=o.atk===undefined?0.006:o.atk;
  const peak=Math.max(0.0002,o.vol===undefined?0.1:o.vol);
  const g=ctx.createGain();
  g.gain.setValueAtTime(0.0001,t);
  if(o.curve==='expo'){
    g.gain.exponentialRampToValueAtTime(peak,t+atk);
    g.gain.exponentialRampToValueAtTime(0.0001,t+atk+dur);
  } else {
    /* sustained voice: attack, hold most of the note, then a short release —
       letting setTargetAtTime start at half the duration made pads sag */
    g.gain.linearRampToValueAtTime(peak,t+atk);
    g.gain.setValueAtTime(peak,t+atk+Math.max(0.02,dur*0.80));
    g.gain.linearRampToValueAtTime(0.0001,t+atk+dur);
  }
  let head=g;
  if(o.filter){
    const filt=ctx.createBiquadFilter();
    filt.type=o.filter;
    filt.Q.value=o.q===undefined?0.8:o.q;
    const c0=o.cut||1200;
    filt.frequency.setValueAtTime(Math.max(30,c0),t);
    if(o.sweepTo) filt.frequency.exponentialRampToValueAtTime(Math.max(30,o.sweepTo), t+(o.sweep||dur));
    g.connect(filt); head=filt;
  }
  if(ctx.createStereoPanner){
    const pan=ctx.createStereoPanner(); pan.pan.value=clamp(o.pan||0,-1,1);
    head.connect(pan); head=pan;
  }
  head.connect(dest(o.bus));
  send(head,o.rev||0,o.dly||0);

  const oscs=o.oscs||[{type:o.type||'sine'}];
  const vib=o.vib||0, vibAmt=o.vibAmt||0;
  for(const spec of oscs){
    const osc=ctx.createOscillator();
    osc.type=spec.type||'sine';
    const f=(o.freq||220)*(spec.mul||1);
    osc.frequency.setValueAtTime(Math.max(8,f),t);
    if(o.bend) osc.frequency.exponentialRampToValueAtTime(Math.max(8,f*o.bend),t+dur*0.9);
    if(spec.detune) osc.detune.value=spec.detune;
    if(vib&&vibAmt){
      const lfo=ctx.createOscillator(), la=ctx.createGain();
      lfo.frequency.value=vib; la.gain.value=vibAmt;
      lfo.connect(la); la.connect(osc.detune);
      lfo.start(t); lfo.stop(t+atk+dur+0.2);
    }
    osc.connect(g);
    osc.start(t); osc.stop(t+atk+dur+0.08);
  }
  return g;
}
function noiseVoice(o){
  if(!AU.ready) return null;
  const ctx=AU.ctx;
  const t=o.t===undefined?ctx.currentTime:o.t;
  const dur=Math.max(0.01,o.dur||0.15);
  const atk=o.atk===undefined?0.004:o.atk;
  const peak=Math.max(0.0002,o.vol===undefined?0.1:o.vol);
  const src=ctx.createBufferSource();
  /* One cached 2 s loop per noise colour: allocating a buffer per effect
     duration would leak dozens of short buffers every second. */
  src.buffer=noiseBuffer(1,2.0,o.kind||'pink');
  src.loop=true;
  const g=ctx.createGain();
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(peak,t+atk);
  g.gain.exponentialRampToValueAtTime(0.0001,t+atk+dur);
  const filt=ctx.createBiquadFilter();
  filt.type=o.filter||'lowpass';
  filt.Q.value=o.q===undefined?0.8:o.q;
  const c0=o.cut||1200;
  filt.frequency.setValueAtTime(Math.max(30,c0),t);
  if(o.sweepTo) filt.frequency.exponentialRampToValueAtTime(Math.max(30,o.sweepTo),t+(o.sweep||dur));
  src.connect(filt); filt.connect(g);
  let head=g;
  if(ctx.createStereoPanner){ const p=ctx.createStereoPanner(); p.pan.value=clamp(o.pan||0,-1,1); head.connect(p); head=p; }
  head.connect(dest(o.bus));
  send(head,o.rev||0,o.dly||0);
  src.start(t); src.stop(t+atk+dur+0.05);
  return g;
}
AU._voice=voice; AU._noise=noiseVoice;

/* ---------------- instruments ----------------------------------------- */
function piano(o){
  const t=o.t, f=mtof(o.midi), vel=o.vel||0.5;
  const partials=[
    {mul:1,amp:1,dec:1.0},
    {mul:2,amp:0.42,dec:0.62},
    {mul:3,amp:0.18,dec:0.45},
    {mul:4.02,amp:0.09,dec:0.32},
    {mul:5.4,amp:0.035,dec:0.24}
  ];
  for(const p of partials){
    voice({t, freq:f*p.mul, dur:o.dur*p.dec, atk:0.004, vol:o.vol*p.amp*vel,
      bus:o.bus, pan:o.pan, rev:o.rev, dly:o.dly, curve:'expo', oscs:[{type:'sine'}]});
  }
  noiseVoice({t, dur:0.035, filter:'bandpass', cut:f*7+900, q:1.6, vol:o.vol*vel*0.10, bus:o.bus, rev:o.rev*0.4});
}
function padNote(o){
  const f=mtof(o.midi);
  voice({t:o.t, freq:f, dur:o.dur, atk:o.atk===undefined?1.6:o.atk, vol:o.vol,
    bus:o.bus, pan:o.pan, rev:o.rev, curve:'lin', filter:'lowpass', cut:o.cut||1100, q:0.5,
    oscs:[{type:'sawtooth',detune:-9},{type:'sawtooth',detune:9},{type:'triangle',mul:0.5,detune:3}]});
}
function stringsNote(o){
  const f=mtof(o.midi);
  voice({t:o.t, freq:f, dur:o.dur, atk:o.atk===undefined?0.8:o.atk, vol:o.vol,
    bus:o.bus, pan:o.pan, rev:o.rev, curve:'lin', filter:'lowpass', cut:o.cut||1600, q:0.5,
    sweepTo:o.sweepTo, sweep:o.dur*0.7, vib:o.vib||4.6, vibAmt:o.vibAmt||3.0,
    oscs:[{type:'sawtooth',detune:-11},{type:'sawtooth',detune:11},{type:'sawtooth',detune:0,mul:0.5}]});
}
function harpNote(o){
  const f=mtof(o.midi);
  voice({t:o.t, freq:f, dur:o.dur||1.1, atk:0.006, vol:o.vol, bus:o.bus, pan:o.pan,
    rev:o.rev, dly:o.dly, curve:'expo', filter:'lowpass', cut:3200, sweepTo:1100, sweep:0.7,
    oscs:[{type:'triangle'},{type:'sine',mul:2,detune:5}]});
}
function bellNote(o){
  const f=mtof(o.midi);
  voice({t:o.t, freq:f, dur:o.dur||2.2, atk:0.004, vol:o.vol, bus:o.bus, pan:o.pan, rev:o.rev, curve:'expo',
    oscs:[{type:'sine'},{type:'sine',mul:2.756,detune:6},{type:'sine',mul:5.404,detune:-8}]});
  voice({t:o.t, freq:f*1.001, dur:o.dur||2.2, atk:0.004, vol:o.vol*0.5, bus:o.bus, pan:o.pan, rev:o.rev, curve:'expo', oscs:[{type:'sine'}]});
}
function choirNote(o){
  const f=mtof(o.midi);
  voice({t:o.t, freq:f, dur:o.dur, atk:o.atk===undefined?1.1:o.atk, vol:o.vol, bus:o.bus, pan:o.pan,
    rev:o.rev, curve:'lin', filter:'bandpass', cut:o.cut||720, q:2.4, vib:5.0, vibAmt:5.5,
    oscs:[{type:'sawtooth',detune:-6},{type:'sawtooth',detune:6}]});
}
function bassNote(o){
  const f=mtof(o.midi);
  voice({t:o.t, freq:f, dur:o.dur, atk:o.atk===undefined?0.03:o.atk, vol:o.vol, bus:o.bus,
    rev:o.rev||0.05, curve:'expo', filter:'lowpass', cut:o.cut||420, q:0.7,
    oscs:[{type:'triangle'},{type:'sine',mul:0.5}]});
}
function droneNote(o){
  const f=mtof(o.midi);
  voice({t:o.t, freq:f, dur:o.dur, atk:o.atk===undefined?2.5:o.atk, vol:o.vol, bus:o.bus,
    rev:o.rev, curve:'lin', filter:'lowpass', cut:340, q:0.6,
    oscs:[{type:'sine'},{type:'triangle',mul:0.5,detune:7},{type:'sine',mul:1.005}]});
}

/* ---------------- music ------------------------------------------------- */
const PROG={
  day:  [[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]],
  night:[[50,53,57,62],[55,59,62,67],[53,57,60,65],[45,48,52,57]],
  cave: [[45,48,52,57],[50,53,57,62],[45,48,52,57],[52,56,59,64]],
  rain: [[57,60,64,69],[50,53,57,62],[53,57,60,65],[48,55,60,64]],
  snow: [[53,57,60,65],[48,55,60,64],[50,53,57,62],[55,58,62,67]],
  menu: [[50,53,57,62],[58,62,65,70],[53,57,60,65],[48,52,55,60]]
};
const MOODCFG={
  day:  {bpm:66, pad:0.0135,piano:0.070, bass:0.052, harp:0.026, cello:0.018, bell:0.015, rev:0.55, dly:0.10},
  night:{bpm:52, pad:0.0160,piano:0.055, bass:0.038, harp:0.016, cello:0.024, bell:0.018, rev:0.80, dly:0.16},
  cave: {bpm:44, pad:0.0150,piano:0.040, bass:0.030, harp:0.010, cello:0.016, bell:0.012, rev:0.98, dly:0.22},
  rain: {bpm:60, pad:0.0150,piano:0.042, bass:0.042, harp:0.024, cello:0.020, bell:0.011, rev:0.72, dly:0.18},
  snow: {bpm:54, pad:0.0160,piano:0.042, bass:0.036, harp:0.030, cello:0.016, bell:0.022, rev:0.88, dly:0.20},
  menu: {bpm:58, pad:0.0160,piano:0.065, bass:0.048, harp:0.024, cello:0.022, bell:0.018, rev:0.85, dly:0.16}
};
const SCALE=[0,2,3,5,7,8,10];
const MOTIF=[0,2,4,7, 4,2,0,4, 5,4,2,0, -1,-3,0,2];
/* Melody lives in the mood's key, NOT in a minor scale rooted on each chord:
   rooting every bar on F or G turned the motif into wrong-mode notes that
   fought the progression. */
const KEY={day:57,night:57,cave:57,rain:57,snow:57,menu:50};
function degToMidi(deg, key){
  const o=Math.floor(deg/7), d=deg%7;
  return key + o*12 + SCALE[(d+7)%7];
}
function snapToChord(midi, chord){
  let best=midi, bd=99;
  for(const c of chord){
    for(let o=-12;o<=12;o+=12){
      const q=c+12+o, d=Math.abs(q-midi);
      if(d<bd){ bd=d; best=q; }
    }
  }
  return bd<=2?best:midi;
}
function pickMood(){
  const G=SC.G, p=G&&G.player;
  if(!G || !G.started) return 'menu';
  const wx=G.world&&G.world.weather;
  if(wx&&wx.snowing) return 'snow';
  if(wx&&wx.raining) return 'rain';
  const sea=p?Math.floor(p.y):99;
  const sky=G.world?G.world.getSky(Math.floor(p.x),Math.floor(p.y+1),Math.floor(p.z))/15:1;
  if(sea<43 && sky<0.30) return 'cave';
  if((G.day||1)<0.32) return 'night';
  return 'day';
}
AU.moodFromWorld=function(){ return pickMood(); };

AU.startMusic=function(){
  if(!AU.ready || AU.musicPlaying) return;
  AU.resume();
  AU.musicPlaying=true;
  AU.music.gain.cancelScheduledValues(AU.ctx.currentTime);
  AU.music.gain.setTargetAtTime(1.22,AU.ctx.currentTime,0.35);
  AU.musicGain=AU.ctx.createGain();
  AU.musicGain.gain.value=0.0001;
  AU.musicGain.connect(AU.music);
  AU.musicGain.gain.setTargetAtTime(1.0,AU.ctx.currentTime,2.5);
  AU.musicStep=0;
  AU.musicNext=AU.ctx.currentTime+0.4;
  AU.mood=pickMood();
  AU.musicTimer=setInterval(AU.scheduleMusic,250);
  AU.scheduleMusic();
};
AU.stopMusic=function(){
  if(!AU.musicPlaying) return;
  AU.musicPlaying=false;
  if(AU.musicTimer){ clearInterval(AU.musicTimer); AU.musicTimer=null; }
  /* Fade the whole music bus, not only the session gain: notes already
     scheduled (and their reverb/delay tails) must go quiet promptly too. */
  AU.music.gain.cancelScheduledValues(AU.ctx.currentTime);
  AU.music.gain.setTargetAtTime(0.0001,AU.ctx.currentTime,0.28);
  const g=AU.musicGain;
  if(g){ setTimeout(()=>{ try{ g.disconnect(); }catch(e){} },2600); }
  AU.musicGain=null;
};

function scheduleBar(t0, bar, mood, cfg, section){
  const prog=PROG[mood]||PROG.day;
  const chord=prog[bar%prog.length];
  const root=chord[0];
  const beat=60/cfg.bpm;
  const sparse=(section===1);
  bassNote({t:t0, midi:root-24, dur:beat*1.6, vol:cfg.bass, bus:AU.musicGain});
  if(mood==='day'||mood==='rain') bassNote({t:t0+beat*1.8, midi:chord[2]-24, dur:beat*1.0, vol:cfg.bass*0.7, bus:AU.musicGain});
  for(let i=0;i<chord.length;i++){
    padNote({t:t0+rnd(0,0.06), midi:chord[i], dur:beat*4.4, vol:cfg.pad*(i===0?1.15:0.85),
      pan:(i%2?0.28:-0.28), rev:cfg.rev, bus:AU.musicGain});
  }
  if(section===2){
    stringsNote({t:t0, midi:chord[1]+12, dur:beat*3.4, vol:cfg.cello*1.4, pan:0.15, rev:cfg.rev, bus:AU.musicGain});
    stringsNote({t:t0+beat*0.2, midi:chord[3], dur:beat*3.0, vol:cfg.cello, pan:-0.15, rev:cfg.rev, bus:AU.musicGain});
  }
  const slots=[0,2,3,5,6,7];
  const nNotes=sparse?2:4;
  const motif=(mood==='day'||mood==='menu')?MOTIF:[0,2,3,2,0,-1,0,2];
  const key=KEY[mood]||57;
  for(let k=0;k<nNotes;k++){
    const slot=slots[(bar*3+k*2+(mood==='night'?1:0))%slots.length];
    const deg=motif[(bar*4+k+(section===2?1:0))%motif.length];
    let midi=degToMidi(deg,key)+12;
    if(k===0) midi=snapToChord(midi,chord);   /* land phrase starts on harmony */
    piano({t:t0+slot*beat*0.5+rnd(0,0.02), midi, dur:beat*1.8, vel:rnd(0.75,1.05),
      vol:cfg.piano, pan:rnd(-0.22,0.22), rev:cfg.rev*0.55, dly:cfg.dly, bus:AU.musicGain});
  }
  if(!sparse && Math.random()<0.65){
    const n=2+((Math.random()*2)|0);
    for(let i=0;i<n;i++){
      harpNote({t:t0+beat*(0.5+i*0.5)+rnd(0,0.02), midi:chord[(i+1)%chord.length]+12, dur:beat*1.4,
        vol:cfg.harp*rnd(0.7,1.1), pan:rnd(-0.5,0.5), rev:cfg.rev*0.6, dly:cfg.dly*1.6, bus:AU.musicGain});
    }
  }
  if(bar%4===3 || Math.random()<0.16){
    bellNote({t:t0+beat*2.2, midi:chord[2]+24, dur:2.4, vol:cfg.bell, pan:rnd(-0.6,0.6), rev:cfg.rev, bus:AU.musicGain});
  }
  if(mood==='night' && bar%2===0){
    choirNote({t:t0, midi:chord[1], dur:beat*7, atk:2.2, vol:0.010, pan:0.2, rev:0.9, cut:640, bus:AU.musicGain});
  }
  if(mood==='cave'){
    droneNote({t:t0, midi:root-36, dur:beat*9, vol:0.020, pan:0, rev:0.9, bus:AU.musicGain});
  }
  if(mood==='snow'){
    for(let i=0;i<3;i++) bellNote({t:t0+beat*(i*1.3)+rnd(0,0.2), midi:chord[i%chord.length]+24, dur:3.0,
      vol:cfg.bell*0.7, pan:rnd(-0.7,0.7), rev:cfg.rev, bus:AU.musicGain});
  }
  if(mood==='menu'){
    stringsNote({t:t0, midi:chord[0]+12, dur:beat*4.2, vol:cfg.cello*1.1, pan:0.1, rev:0.9, bus:AU.musicGain});
  }
}

AU.scheduleMusic=function(){
  if(!AU.musicPlaying || !AU.ready || !AU.musicGain) return;
  const ctx=AU.ctx;
  const mood=pickMood();
  if(mood!==AU.mood){
    AU.mood=mood;
    if(AU.musicFilter) AU.musicFilter.frequency.setTargetAtTime(mood==='cave'?2600:mood==='night'?4200:6200, ctx.currentTime, 1.2);
  }
  const cfg=MOODCFG[mood]||MOODCFG.day;
  const eighth=60/cfg.bpm*0.5;
  if(AU.musicNext<ctx.currentTime-0.3) AU.musicNext=ctx.currentTime+0.05;
  const horizon=Math.min(ctx.currentTime+2.6, ctx.currentTime+2.6);
  while(AU.musicNext<horizon){
    const t0=AU.musicNext;
    const step=AU.musicStep;
    const bar=Math.floor(step/8);
    const inBar=step%8;
    const section=Math.floor(bar/8)%3;
    if(inBar===0) scheduleBar(t0,bar,mood,cfg,section);
    AU.musicNext+=eighth;
    AU.musicStep++;
  }
};

/* ---------------- ambience --------------------------------------------- */
AU.startAmbient=function(){
  const ctx=AU.ctx;
  const wind=ctx.createBufferSource(); wind.buffer=noiseBuffer(2,6,'pink'); wind.loop=true;
  const wf=ctx.createBiquadFilter(); wf.type='lowpass'; wf.frequency.value=380; wf.Q.value=0.55;
  const wg=ctx.createGain(); wg.gain.value=0.0001;
  wind.connect(wf); wf.connect(wg); wg.connect(AU.amb); wind.start();
  const wl=ctx.createOscillator(); wl.frequency.value=0.045;
  const wla=ctx.createGain(); wla.gain.value=210;
  wl.connect(wla); wla.connect(wf.frequency); wl.start();
  AU.windGain=wg; AU.windFilter=wf;

  const rain=ctx.createBufferSource(); rain.buffer=noiseBuffer(2,6,'white'); rain.loop=true;
  const rf=ctx.createBiquadFilter(); rf.type='bandpass'; rf.frequency.value=2300; rf.Q.value=0.32;
  const rg=ctx.createGain(); rg.gain.value=0.0001;
  rain.connect(rf); rf.connect(rg); rg.connect(AU.amb); rain.start();
  AU.rainGain=rg;

  const water=ctx.createBufferSource(); water.buffer=noiseBuffer(2,6,'brown'); water.loop=true;
  const waf=ctx.createBiquadFilter(); waf.type='lowpass'; waf.frequency.value=700; waf.Q.value=0.4;
  const wag=ctx.createGain(); wag.gain.value=0.0001;
  water.connect(waf); waf.connect(wag); wag.connect(AU.amb); water.start();
  AU.waterGain=wag;
};

function birdChirp(pan,vol){
  const t=AU.ctx.currentTime;
  const n=2+((Math.random()*3)|0);
  for(let i=0;i<n;i++){
    const f=rnd(2100,3400), tt=t+i*rnd(0.07,0.15);
    voice({t:tt, freq:f, dur:rnd(0.05,0.11), atk:0.006, vol:vol*rnd(0.6,1.0), pan,
      rev:0.35, bend:rnd(1.15,1.5), filter:'bandpass', cut:f*1.5, q:3, bus:AU.amb, oscs:[{type:'sine'}]});
  }
}
function owlCall(pan){
  const t=AU.ctx.currentTime;
  voice({t, freq:rnd(330,380), dur:0.42, atk:0.05, vol:0.045, pan, rev:0.7, bend:0.86,
    bus:AU.amb, oscs:[{type:'sine'},{type:'sine',mul:1.5,detune:-6}]});
  voice({t:t+0.55, freq:rnd(300,340), dur:0.55, atk:0.06, vol:0.038, pan, rev:0.75, bend:0.8,
    bus:AU.amb, oscs:[{type:'sine'}]});
}
function cricketChirp(pan){
  const t=AU.ctx.currentTime;
  for(let i=0;i<3;i++) voice({t:t+i*0.075, freq:rnd(4100,4800), dur:0.035, atk:0.003, vol:0.012, pan, rev:0.25, bus:AU.amb, oscs:[{type:'triangle'}]});
}
function caveDrip(pan){
  const t=AU.ctx.currentTime;
  voice({t, freq:rnd(900,1700), dur:0.22, atk:0.002, vol:0.045, pan, rev:1.0, bend:0.55, oscs:[{type:'sine'}], bus:AU.amb});
  noiseVoice({t, dur:0.05, filter:'highpass', cut:2800, vol:0.02, pan, rev:0.9, bus:AU.amb});
}

AU.updateAmbient=function(wind,rain){
  if(!AU.ready) return;
  const ctx=AU.ctx, t=ctx.currentTime, G=SC.G;
  const day=G&&G.day!==undefined?G.day:1;
  const p=G&&G.player;
  const under=p&&p.headInWater;
  const sky=(p&&G.world)?G.world.getSky(Math.floor(p.x),Math.floor(p.y+1),Math.floor(p.z))/15:1;
  const depth=p?p.y:64;
  const cave=depth<43 && sky<0.30;
  const uw=under?0.18:1;
  if(AU.windGain) AU.windGain.gain.setTargetAtTime(Math.max(0.0001,wind*0.09*uw),t,1.4);
  if(AU.rainGain) AU.rainGain.gain.setTargetAtTime(Math.max(0.0001,rain*0.16*uw),t,0.9);
  if(AU.waterGain){
    let near=0;
    if(p&&G.world){
      let n=0, c=0;
      for(let dz=-3;dz<=3;dz+=3) for(let dx=-3;dx<=3;dx+=3){
        c++;
        const id=G.world.getBlock(Math.floor(p.x)+dx,Math.floor(p.y),Math.floor(p.z)+dz);
        if(id && SC.B.defs[id] && SC.B.defs[id].en==='water') n++;
      }
      near=c?n/c:0;
    }
    AU.waterGain.gain.setTargetAtTime(Math.max(0.0001,near*0.10*uw),t,1.2);
  }
  if(AU.musicFilter){
    const f=under?520:(cave?2600:6200);
    AU.musicFilter.frequency.setTargetAtTime(f,t,0.6);
  }
  if(rain>0.1 && t-AU.lastDrop>rnd(0.03,0.12)){
    AU.lastDrop=t;
    noiseVoice({t, dur:0.06, filter:'bandpass', cut:rnd(1800,5200), q:7, vol:rnd(0.02,0.05),
      pan:rnd(-0.8,0.8), rev:0.5, bus:AU.amb});
  }
  if(day>0.42 && rain<0.1 && !cave && t>AU.lastBird){
    AU.lastBird=t+rnd(3.5,11);
    birdChirp(rnd(-0.75,0.75), rnd(0.6,1.0));
    if(Math.random()<0.4) setTimeout(()=>{ if(AU.ready) birdChirp(rnd(-0.8,0.8),0.6); },rnd(180,500));
  }
  if(day<0.35 && rain<0.1 && !cave && t>AU.lastCricket){
    AU.lastCricket=t+rnd(0.5,1.6);
    cricketChirp(rnd(-0.8,0.8));
  }
  if(day<0.3 && rain<0.1 && !cave && t>AU.lastOwl){
    AU.lastOwl=t+rnd(9,22);
    owlCall(rnd(-0.6,0.6));
  }
  if(cave && t>AU.lastDrip){
    AU.lastDrip=t+rnd(4,11);
    caveDrip(rnd(-0.8,0.8));
  }
  if(p && G.world && !under && t>AU.lastCrackle){
    let bestD2=50, firePan=0;
    const px=Math.floor(p.x), py=Math.floor(p.y), pz=Math.floor(p.z);
    const cfId=SC.B.byEn.campfire?SC.B.byEn.campfire.id:-1;
    const fnId=SC.B.byEn.furnace?SC.B.byEn.furnace.id:-1;
    for(let dy=-2;dy<=2;dy++) for(let dz=-5;dz<=5;dz++) for(let dx=-5;dx<=5;dx++){
      const id=G.world.getBlock(px+dx,py+dy,pz+dz);
      if(id===cfId || (id===fnId && (G.world.getMeta(px+dx,py+dy,pz+dz)&4))){
        const d2=dx*dx+dy*dy+dz*dz;
        if(d2<bestD2){ bestD2=d2; firePan=clamp(dx*0.18,-0.8,0.8); }
      }
    }
    if(bestD2<49){
      const atten=clamp(1-Math.sqrt(bestD2)/7.5, 0.15, 1);
      AU.lastCrackle=t+rnd(0.22,0.72);
      noiseVoice({t, dur:rnd(0.015,0.038), filter:'highpass', cut:rnd(2600,5400), q:1.4,
        vol:rnd(0.010,0.026)*atten, pan:firePan+rnd(-0.15,0.15), rev:0.18, bus:AU.amb});
      if(Math.random()<0.45){
        noiseVoice({t:t+rnd(0.02,0.12), dur:rnd(0.12,0.28), filter:'lowpass', cut:rnd(320,560), q:0.6,
          vol:0.014*atten, pan:firePan, rev:0.22, bus:AU.amb});
      }
    } else {
      AU.lastCrackle=t+0.8;
    }
  }
};

/* ---------------- material table --------------------------------------- */
const MAT={
  grass:{cut:1150,q:0.7,vol:0.055,dur:0.075,thump:105,thumpVol:0.038,rev:0.14,click:0.30},
  dirt: {cut:820, q:0.8,vol:0.062,dur:0.075,thump:92, thumpVol:0.045,rev:0.12,click:0.22},
  sand: {cut:1650,q:0.55,vol:0.050,dur:0.10, thump:0,  thumpVol:0,    rev:0.16,click:0.42},
  snow: {cut:560, q:0.6,vol:0.046,dur:0.095,thump:0,  thumpVol:0,    rev:0.12,click:0.12},
  stone:{cut:1500,q:1.5,vol:0.060,dur:0.052,thump:190,thumpVol:0.045,rev:0.24,click:0.10},
  ore:  {cut:1950,q:1.7,vol:0.062,dur:0.052,thump:215,thumpVol:0.042,rev:0.28,click:0.12},
  wood: {cut:760, q:1.3,vol:0.062,dur:0.065,thump:155,thumpVol:0.050,rev:0.20,click:0.16},
  leaf: {cut:2800,q:0.55,vol:0.036,dur:0.12,thump:0,  thumpVol:0,    rev:0.18,click:0.5},
  water:{cut:950, q:0.7,vol:0.055,dur:0.15, thump:0,  thumpVol:0,    rev:0.32,click:0.5},
  metal:{cut:2700,q:3.0,vol:0.046,dur:0.18, thump:0,  thumpVol:0,    rev:0.42,ring:540},
  glass:{cut:3600,q:2.6,vol:0.044,dur:0.14, thump:0,  thumpVol:0,    rev:0.40,ring:1250}
};
AU.materialOf=function(def){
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
  if(en.indexOf('leaves')>=0||en==='cotton_plant') return 'leaf';
  if(en==='water'||en==='magma') return 'water';
  if(en.indexOf('log')>=0||en.indexOf('planks')>=0||en==='workbench'||en==='chest'||en==='rye'||en==='soil'||en==='moist_soil'||
     en==='wood_door'||en==='trapdoor'||en==='wood_fence'||en==='ladder'||en==='keg'||en==='bed') return 'wood';
  if(en==='grass') return 'grass';
  const tool=def.tool;
  if(tool==='shovel') return 'dirt';
  if(tool==='axe') return 'wood';
  if(tool==='machete') return 'leaf';
  if(tool==='pickaxe') return 'stone';
  return 'dirt';
};
function matFor(def){ return (typeof def==='string'&&MAT[def])?MAT[def]:(MAT[AU.materialOf(def)]||MAT.dirt); }

/* ---------------- footsteps and block work ------------------------------ */
AU.step=function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  if(t-AU.lastStep<0.10) return;
  AU.lastStep=t;
  const m=matFor(def), v=rnd(0.92,1.10), pan=rnd(-0.22,0.22);
  noiseVoice({t, dur:m.dur*v, filter:'lowpass', cut:m.cut*v, q:m.q, vol:m.vol*rnd(0.82,1.12),
    pan, rev:m.rev, sweepTo:m.cut*0.45, sweep:m.dur});
  if(m.thump) voice({t, freq:m.thump*v, type:'sine', dur:0.07, atk:0.003, vol:m.thumpVol, bus:AU.sfx, pan});
  if(m.click) noiseVoice({t:t+rnd(0.01,0.03), dur:0.03, filter:'highpass', cut:rnd(1400,2600), q:0.9,
    vol:m.click*0.016, pan:pan*1.4, rev:0.05});
  if(m.ring) voice({t, freq:m.ring*v, type:'triangle', dur:0.12, atk:0.002, vol:m.vol*0.4, rev:m.rev, bus:AU.sfx, pan});
};

AU.dig=function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime, m=matFor(def), v=rnd(0.9,1.1);
  noiseVoice({t, dur:m.dur*0.85, filter:'lowpass', cut:m.cut*0.85*v, q:m.q,
    vol:m.vol*1.15, pan:rnd(-0.3,0.3), rev:m.rev*0.8, sweepTo:m.cut*0.4});
  if(m.thump) voice({t, freq:m.thump*0.85*v, type:'sine', dur:0.05, atk:0.003, vol:m.thumpVol*0.85, bus:AU.sfx});
  if(m.click) noiseVoice({t:t+0.01, dur:0.025, filter:'highpass', cut:rnd(1600,3000), vol:m.click*0.012, rev:0.05});
};

AU.breakBlock=function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime, m=matFor(def), v=rnd(0.88,1.12);
  noiseVoice({t, dur:0.24, filter:'lowpass', cut:m.cut*1.25*v, q:1.0, vol:m.vol*2.3,
    sweepTo:m.cut*0.30, sweep:0.22, rev:m.rev*1.4});
  if(m.band) noiseVoice({t, dur:0.16, filter:'bandpass', cut:m.cut*1.5, q:2.4, vol:m.vol*1.3, rev:m.rev*1.2});
  voice({t, freq:(m.thump||120)*0.8*v, type:'triangle', dur:0.12, atk:0.002, vol:0.055, bus:AU.sfx});
  for(let i=0;i<4;i++){
    noiseVoice({t:t+rnd(0.05,0.28), dur:rnd(0.03,0.06), filter:'bandpass', cut:rnd(500,2600), q:rnd(2,6),
      vol:0.020*rnd(0.5,1.2), pan:rnd(-0.8,0.8), rev:m.rev});
  }
  if(m.ring) voice({t, freq:m.ring*rnd(0.9,1.1), type:'triangle', dur:0.18, atk:0.002, vol:m.vol*0.7, rev:m.rev, bus:AU.sfx});
};

AU.place=function(def){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime, m=matFor(def), v=rnd(0.92,1.08);
  noiseVoice({t, dur:0.075, filter:'lowpass', cut:m.cut*0.85*v, q:0.9, vol:m.vol*1.7, sweepTo:m.cut*0.35, rev:m.rev});
  voice({t, freq:(m.thump||130)*1.05*v, type:'triangle', dur:0.06, atk:0.003, vol:0.05, bus:AU.sfx});
};

AU.swing=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.13, filter:'bandpass', cut:rnd(900,1500), q:0.9, vol:0.045,
    sweepTo:rnd(280,420), sweep:0.12, pan:rnd(-0.25,0.25), rev:0.2, bus:AU.sfx});
};

AU.pickup=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime, base=((rnd(0,2)|0)?72:74);
  voice({t, freq:mtof(base), type:'sine', dur:0.10, atk:0.004, vol:0.035, bend:1.35, rev:0.25, bus:AU.sfx});
  voice({t:t+0.06, freq:mtof(base+7), type:'sine', dur:0.14, atk:0.004, vol:0.028, bend:1.12, rev:0.3, bus:AU.sfx});
};

/* ---------------- one-shot effects ------------------------------------- */
AU.tone=function(freq,dur,type,vol,bend){
  if(!AU.ready) return;
  voice({t:AU.ctx.currentTime, freq, dur, type:type||'sine', vol:vol||0.2, bend, atk:0.01, bus:AU.sfx});
};
AU.noise=function(dur,ftype,ffreq,vol,q,sweep){
  if(!AU.ready) return;
  noiseVoice({t:AU.ctx.currentTime, dur, filter:ftype||'lowpass', cut:ffreq, q:q||1, vol:vol||0.2, sweepTo:sweep, bus:AU.sfx});
};

function duck(amount,time){
  if(!AU.musicGain) return;
  const g=AU.musicGain.gain;
  g.setTargetAtTime(1.0-amount,AU.ctx.currentTime,0.04);
  g.setTargetAtTime(1.0,AU.ctx.currentTime+time,0.4);
}
AU.hurt=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  voice({t, freq:rnd(180,220), type:'sawtooth', dur:0.20, atk:0.004, vol:0.075, bend:0.55,
    filter:'bandpass', cut:900, q:2.2, rev:0.2, bus:AU.sfx});
  noiseVoice({t, dur:0.12, filter:'lowpass', cut:700, vol:0.09, rev:0.2, bus:AU.sfx});
  voice({t:t+0.02, freq:rnd(95,115), type:'sine', dur:0.18, atk:0.004, vol:0.07, bend:0.7, bus:AU.sfx});
};
AU.eat=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  for(let i=0;i<3;i++){
    noiseVoice({t:t+i*0.13, dur:0.085, filter:'bandpass', cut:rnd(420,760), q:2.6, vol:0.055, rev:0.10, bus:AU.sfx});
    voice({t:t+i*0.13+0.02, freq:rnd(120,170), type:'triangle', dur:0.05, atk:0.002, vol:0.03, bus:AU.sfx});
  }
};
AU.craft=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.05, filter:'bandpass', cut:1700, q:3, vol:0.06, rev:0.18, bus:AU.sfx});
  noiseVoice({t:t+0.075, dur:0.07, filter:'bandpass', cut:1100, q:3, vol:0.05, rev:0.22, bus:AU.sfx});
  voice({t:t+0.14, freq:880, type:'sine', dur:0.12, atk:0.004, vol:0.028, rev:0.3, bus:AU.sfx});
};
AU.click=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.022, filter:'bandpass', cut:rnd(1800,2400), q:2, vol:0.030, rev:0.08, bus:AU.sfx});
  voice({t, freq:rnd(720,920), type:'sine', dur:0.05, atk:0.002, vol:0.012, bus:AU.sfx});
};
AU.chest=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.16, filter:'bandpass', cut:700, q:2.5, vol:0.055, sweepTo:1500, sweep:0.14, rev:0.3, bus:AU.sfx});
  voice({t:t+0.09, freq:200, type:'triangle', dur:0.16, atk:0.01, vol:0.03, bend:0.72, rev:0.35, bus:AU.sfx});
};
AU.furnace=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.55, filter:'lowpass', cut:520, q:0.7, vol:0.045, pan:rnd(-0.2,0.2), rev:0.4, bus:AU.sfx});
  for(let i=0;i<5;i++) noiseVoice({t:t+rnd(0.02,0.45), dur:0.02, filter:'highpass', cut:rnd(2200,5000),
    vol:rnd(0.006,0.016), pan:rnd(-0.5,0.5), rev:0.25, bus:AU.sfx});
  voice({t, freq:88, type:'sine', dur:0.4, atk:0.05, vol:0.035, bus:AU.sfx});
};
AU.splash=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.42, filter:'lowpass', cut:1700, q:0.8, vol:0.13, sweepTo:220, sweep:0.4, rev:0.55, bus:AU.sfx});
  noiseVoice({t:t+0.03, dur:0.20, filter:'bandpass', cut:900, q:1.2, vol:0.05, rev:0.4, bus:AU.sfx});
  for(let i=0;i<6;i++) noiseVoice({t:t+rnd(0.03,0.38), dur:rnd(0.03,0.07), filter:'bandpass',
    cut:rnd(1400,4200), q:rnd(4,7), vol:rnd(0.012,0.035), pan:rnd(-0.8,0.8), rev:0.5, bus:AU.sfx});
};
AU.thunder=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  duck(0.35,2.4);
  noiseVoice({t, dur:0.18, filter:'highpass', cut:1200, q:0.6, vol:0.16, rev:0.8, bus:AU.sfx});
  noiseVoice({t, dur:2.2, filter:'lowpass', cut:260, q:0.7, vol:0.24, sweepTo:50, sweep:2.0, rev:1.0, bus:AU.sfx});
  voice({t, freq:48, type:'sine', dur:2.0, atk:0.02, vol:0.10, bus:AU.sfx});
  noiseVoice({t:t+0.28, dur:1.4, filter:'lowpass', cut:420, q:0.6, vol:0.075, sweepTo:80, sweep:1.4, rev:1.0, bus:AU.sfx});
};
AU.sleep=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  [69,65,60,57].forEach((m,i)=>{
    voice({t:t+i*0.38, freq:mtof(m), type:'sine', dur:1.6, atk:0.12, vol:0.035, rev:0.8, bus:AU.sfx});
  });
};
AU.levelup=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  [0,4,7,12,16].forEach((s,i)=>{
    bellNote({t:t+i*0.10, midi:69+s, dur:1.6, vol:0.032, pan:(i%2?0.2:-0.2), rev:0.7, bus:AU.sfx});
  });
};
AU.notify=function(kind){
  if(!AU.ready || !(SC.settings.msgSound===undefined?1:SC.settings.msgSound)) return;
  const t=AU.ctx.currentTime;
  if(kind==='bad'){
    voice({t, freq:620, type:'square', dur:0.12, atk:0.004, vol:0.028, bend:0.72, filter:'lowpass', cut:1800, bus:AU.sfx});
    voice({t:t+0.10, freq:430, type:'square', dur:0.18, atk:0.004, vol:0.026, bend:0.8, filter:'lowpass', cut:1500, bus:AU.sfx});
  } else if(kind==='good'){
    voice({t, freq:660, type:'sine', dur:0.10, atk:0.004, vol:0.030, bend:1.3, rev:0.35, bus:AU.sfx});
    voice({t:t+0.09, freq:990, type:'sine', dur:0.20, atk:0.004, vol:0.028, bend:1.1, rev:0.4, bus:AU.sfx});
  } else {
    voice({t, freq:780, type:'sine', dur:0.08, atk:0.004, vol:0.024, rev:0.25, bus:AU.sfx});
    voice({t:t+0.08, freq:640, type:'sine', dur:0.12, atk:0.004, vol:0.022, rev:0.25, bus:AU.sfx});
  }
};
AU.bow=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  voice({t, freq:rnd(195,235), type:'triangle', dur:0.18, atk:0.003, vol:0.065, bend:0.62,
    filter:'bandpass', cut:720, q:2.0, rev:0.22, bus:AU.sfx});
  voice({t:t+0.008, freq:rnd(480,560), type:'sine', dur:0.14, atk:0.002, vol:0.028, bend:0.78, rev:0.25, bus:AU.sfx});
  noiseVoice({t:t+0.015, dur:0.12, filter:'bandpass', cut:2100, q:1.2, vol:0.055, sweepTo:720, sweep:0.11, rev:0.18, bus:AU.sfx});
};
AU.spearThrow=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.18, filter:'bandpass', cut:rnd(820,1080), q:1.0, vol:0.075,
    sweepTo:240, sweep:0.16, pan:rnd(-0.15,0.15), rev:0.22, bus:AU.sfx});
  voice({t, freq:rnd(140,170), type:'triangle', dur:0.10, atk:0.004, vol:0.040, bend:0.65, bus:AU.sfx});
};
AU.arrowHit=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  voice({t, freq:rnd(155,195), type:'triangle', dur:0.085, atk:0.002, vol:0.065, bend:0.48, bus:AU.sfx});
  noiseVoice({t, dur:0.055, filter:'bandpass', cut:1850, q:2.2, vol:0.060, sweepTo:680, rev:0.16, bus:AU.sfx});
};
AU.door=function(isIron){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  if(isIron){
    voice({t, freq:rnd(430,490), type:'triangle', dur:0.22, atk:0.002, vol:0.055, bend:0.86, rev:0.35, bus:AU.sfx});
    voice({t:t+0.015, freq:rnd(710,820), type:'sine', dur:0.16, atk:0.002, vol:0.032, rev:0.35, bus:AU.sfx});
    noiseVoice({t, dur:0.08, filter:'highpass', cut:2200, q:1.4, vol:0.050, rev:0.25, bus:AU.sfx});
  } else {
    noiseVoice({t, dur:0.14, filter:'bandpass', cut:620, q:2.4, vol:0.065, sweepTo:1280, sweep:0.12, rev:0.22, bus:AU.sfx});
    voice({t:t+0.05, freq:rnd(165,205), type:'triangle', dur:0.11, atk:0.004, vol:0.055, bend:0.70, rev:0.20, bus:AU.sfx});
  }
};
AU.explode=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  duck(0.50, 2.2);
  voice({t, freq:62, type:'sine', dur:0.75, atk:0.003, vol:0.18, bend:0.32, bus:AU.sfx});
  noiseVoice({t, dur:0.14, filter:'highpass', cut:1400, q:0.7, vol:0.16, rev:0.65, bus:AU.sfx});
  noiseVoice({t, dur:1.35, filter:'lowpass', cut:680, q:0.7, vol:0.24, sweepTo:65, sweep:1.25, rev:0.9, bus:AU.sfx});
  for(let i=0;i<5;i++){
    noiseVoice({t:t+rnd(0.10,0.65), dur:rnd(0.05,0.14), filter:'bandpass', cut:rnd(420,2100), q:rnd(1.4,3.5),
      vol:rnd(0.025,0.055), pan:rnd(-0.85,0.85), rev:0.55, bus:AU.sfx});
  }
};
AU.till=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.11, filter:'bandpass', cut:920, q:1.1, vol:0.075, sweepTo:380, sweep:0.10, rev:0.14, bus:AU.sfx});
  voice({t, freq:rnd(110,135), type:'sine', dur:0.07, atk:0.003, vol:0.045, bend:0.75, bus:AU.sfx});
};
AU.bucket=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.22, filter:'bandpass', cut:520, q:1.8, vol:0.085, sweepTo:1350, sweep:0.18, rev:0.35, bus:AU.sfx});
  voice({t:t+0.04, freq:rnd(260,330), type:'sine', dur:0.14, atk:0.01, vol:0.042, bend:1.45, rev:0.3, bus:AU.sfx});
};
AU.sizzle=function(){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  noiseVoice({t, dur:0.42, kind:'white', filter:'highpass', cut:3100, q:0.9, vol:0.075, sweepTo:1800, sweep:0.38, rev:0.3, bus:AU.sfx});
  for(let i=0;i<3;i++){
    noiseVoice({t:t+rnd(0.03,0.32), dur:0.03, kind:'white', filter:'bandpass', cut:rnd(3400,5600), q:3.2,
      vol:0.025, pan:rnd(-0.4,0.4), rev:0.2, bus:AU.sfx});
  }
};

/* ---------------- creatures -------------------------------------------- */
AU.mobVoice=function(kind,pan,dist){
  if(!AU.ready) return;
  const t=AU.ctx.currentTime;
  const r=rnd(0.9,1.1);
  const atten=dist===undefined?1:clamp(1-dist/34,0.10,1);
  pan=clamp(pan||0,-1,1);
  const rev=0.25+clamp((dist||0)/40,0,0.5);
  const V=(f,type,dur,vol,bend,extra)=>voice(Object.assign({t, freq:f*r, type, dur, atk:0.018, vol:vol*atten,
    bend, pan, rev, bus:AU.sfx}, extra||{}));
  const N=(dur,cut,q,vol)=>noiseVoice({t, dur, filter:'bandpass', cut:cut*r, q, vol:vol*atten, pan, rev, bus:AU.sfx});
  switch(kind){
    case 'cow':
      V(146,'sawtooth',0.9,0.060,0.62,{filter:'bandpass',cut:700,q:2.2});
      V(73,'square',0.9,0.032,0.78,{filter:'lowpass',cut:500});
      V(292,'sine',0.55,0.014,0.8);
      N(0.5,420,1.6,0.020); break;
    case 'boar':
      N(0.30,380,1.4,0.070); V(96,'square',0.28,0.030,0.7,{filter:'lowpass',cut:700}); break;
    case 'bear':
      V(66,'sawtooth',1.05,0.075,0.58,{filter:'bandpass',cut:420,q:1.8});
      V(132,'sawtooth',0.8,0.032,0.68,{filter:'bandpass',cut:700,q:2.2});
      N(0.9,300,0.9,0.045); duck(0.22,1.4); break;
    case 'wolf':
      V(430,'sine',1.3,0.055,1.7,{filter:'bandpass',cut:900,q:3});
      V(215,'triangle',1.3,0.034,1.65,{filter:'lowpass',cut:1200});
      break;
    case 'duck':
      V(760,'square',0.10,0.036,0.75,{filter:'bandpass',cut:1200,q:2.5});
      V(640,'square',0.09,0.028,0.8,{filter:'bandpass',cut:1200,q:2.5});
      break;
    case 'horse':
      V(240,'sawtooth',0.55,0.040,0.62,{filter:'bandpass',cut:800,q:2});
      N(0.3,900,1.6,0.030); break;
    case 'bird':
      for(let i=0;i<4;i++) V(rnd(2200,3300),'sine',0.06,0.016,rnd(1.1,1.5),{rev:0.5}); break;
    case 'hit':
      N(0.09,700,1.0,0.16); V(170,'triangle',0.08,0.035,0.7); break;
    case 'death':
      V(210,'sawtooth',0.8,0.055,0.30,{filter:'lowpass',cut:900});
      V(105,'square',0.7,0.030,0.4,{filter:'lowpass',cut:500}); break;
    default: V(300,'triangle',0.3,0.030,0.8,{});
  }
};
})();

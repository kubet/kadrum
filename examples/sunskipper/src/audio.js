const notes=[0,2,4,7,9,12,14,16,19,21,24];
const hz=n=>220*2**(n/12);
const midi=m=>440*2**((m-69)/12);
let ctx, master, musicBus, musicLpf, noiseBuf, engine, motor, wind, stepIdx=-1;

export function unlock(){
  if(!window.AudioContext)return;
  if(!ctx){
    ctx=new AudioContext();
    master=ctx.createGain();master.gain.value=0;
    master.connect(ctx.destination);
    musicLpf=ctx.createBiquadFilter();musicLpf.type='lowpass';musicLpf.frequency.value=1250;musicLpf.Q.value=.9;
    musicBus=ctx.createGain();musicBus.gain.value=.58;
    musicLpf.connect(musicBus).connect(master);
    engine=ctx.createOscillator();engine.type='triangle';
    motor=ctx.createGain();motor.gain.value=0;
    engine.connect(motor).connect(master);engine.start();
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const data=noiseBuf.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    const noise=ctx.createBufferSource(), filter=ctx.createBiquadFilter();
    noise.buffer=noiseBuf;noise.loop=true;filter.frequency.value=620;
    wind=ctx.createGain();wind.gain.value=0;
    noise.connect(filter).connect(wind).connect(master);noise.start();
  }
  if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume();
}
export function quiet(silent){
  if(ctx)master.gain.setTargetAtTime(silent?0:.68,ctx.currentTime,.015);
}
function tone(f,length,level,type='sine',delay=0,slide=1,dest=master){
  if(!ctx)return;
  const o=ctx.createOscillator(), volume=ctx.createGain(), t=ctx.currentTime+delay;
  o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(Math.max(28,f*slide),t+length);
  volume.gain.setValueAtTime(.0001,t);
  volume.gain.exponentialRampToValueAtTime(level,t+.01);
  volume.gain.exponentialRampToValueAtTime(.0001,t+length);
  o.connect(volume).connect(dest);o.start(t);o.stop(t+length+.02);
}
function hat(len,vol,hpFreq){
  if(!ctx||!noiseBuf)return;
  const src=ctx.createBufferSource(), f=ctx.createBiquadFilter(), g=ctx.createGain(), t=ctx.currentTime;
  src.buffer=noiseBuf;f.type='highpass';f.frequency.value=hpFreq;
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+len);
  src.connect(f).connect(g).connect(master);src.start(t,Math.random(),len);
}
function clap(vol){
  if(!ctx||!noiseBuf)return;
  const src=ctx.createBufferSource(), f=ctx.createBiquadFilter(), g=ctx.createGain(), t=ctx.currentTime;
  src.buffer=noiseBuf;f.type='bandpass';f.frequency.value=1650;f.Q.value=1.4;
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+.09);
  src.connect(f).connect(g).connect(master);src.start(t,Math.random(),.1);
}
export function chime(streak,perfect){
  if(!streak){tone(185,.34,.14,'triangle',0,.55);return;}
  const base=hz(notes[Math.min(8,streak-1)]);
  tone(base*2,.57,.18);tone(base*3,.55,.084,'sine',.078);
  if(perfect)tone(base*4,.8,.085,'sine',.145);
}
export function fanfare(){
  [0,4,7,12,16,19,24].forEach((n,i)=>tone(hz(n),1.8,.14,'triangle',i*.135));
}

// 120 BPM Sunny Tropical Deep House (Fmaj9 -> Dm9 -> Bbmaj9 -> C9sus4)
const CHORDS=[
  {bass:41, pad:[53,57,60,64,67], arp:[72,76,79,81]},
  {bass:38, pad:[50,53,57,60,64], arp:[69,72,76,79]},
  {bass:34, pad:[46,50,53,57,60], arp:[69,72,74,77]},
  {bass:36, pad:[48,53,55,58,62], arp:[70,74,77,79]},
];
const BASS_PAT=[0,-1,-1,0,-1,-1,7,-1,-1,-1,0,-1,-1,-1,5,-1];
export function soundtrack(g){
  if(!ctx||ctx.state!=='running')return;
  const flying=g.state==='play',now=ctx.currentTime;
  if(!flying){
    if(stepIdx!==-1){
      motor.gain.setTargetAtTime(0,now,.21);
      wind.gain.setTargetAtTime(0,now,.13);
      stepIdx=-1;
    }
    return;
  }
  if(stepIdx===-1)motor.gain.setTargetAtTime(.045,now,.21);
  engine.frequency.setTargetAtTime(54+g.time*.23+Math.abs(g.vx)*.57+g.vy*.6+g.flash*92,now,.081);
  wind.gain.setTargetAtTime(.058+g.time*.00035+g.flash*.7,now,.13);

  // Breathing deep-house low-pass filter sweep
  const cutoff=900+Math.sin(g.time*.45)*420+(g.boost>0||g.roll>0?950:Math.min(600,g.streak*65));
  musicLpf.frequency.setTargetAtTime(cutoff,now,.08);

  const step=Math.floor(g.time*8); // 120 BPM 16th notes
  if(step===stepIdx)return;
  stepIdx=step;
  const s=step&15, bar=(step>>4)&3, ch=CHORDS[bar];

  // Warm 4-on-the-floor deep kick
  if(s%4===0)tone(132,.19,.18,'sine',0,.31,master);
  // Crisp offbeat open hat + ghost 16th shaker
  if(s%4===2)hat(.075,.042,6800);
  else if(s%2===1)hat(.024,.016,8400);
  // Soft lounge clap on 2 & 4
  if(s===4||s===12)clap(.045);

  // Bouncy syncopated warm sub-bass
  const bOff=BASS_PAT[s];
  if(bOff>=0){
    const bf=midi(ch.bass+bOff);
    tone(bf,.26,.14,'triangle',0,1,musicLpf);
    tone(bf*2,.16,.042,'sawtooth',0,1,musicLpf);
  }
  // Lush filtered Rhodes chord stabs
  if(s===0||s===6||s===11){
    const dur=s===0?.85:.36;
    const lv=s===0?.052:.036;
    for(const m of ch.pad)tone(midi(m),dur,lv,'triangle',0,1,musicLpf);
  }
  // Sparkling tropical pluck top-line on streak / boost / roll
  if((g.streak>=2||g.boost>0||g.roll>0)&&(s===2||s===7||s===10||s===14)){
    const n=ch.arp[(s+bar)&3];
    tone(midi(n),.24,.048,'sine',0,1,musicLpf);
  }
}

const cues={wind:[180,445,.29],cast:[790,240,.24],splash:[420,108,.17],
  strain:[810,1180,.14],bite:[420,965,.18],set:[265,530,.12],run:[152,99,.32],miss:[205,87,.28]};

// A little band behind the counter. Let the higher notes drop out first as
// the listener walks away. Each stroke on the chimes has two detuned partials.
const tune=[69,73,76,80,78,0,76,73,71,0,69,66,64,0,0,0,66,69,73,76,78,73,0,71,68,71,73,69,0,0,0,0];
const bass=[45,42,38,40,42,38,47,40];
const hz=n=>440*2**((n-69)/12);
export function soundscape() {
  let ac,master,waves,hum,radio,filter,pan,next,beat=0,chime=0,enabled=false;
  function gain(dest,value=0) {
    const node=ac.createGain();node.gain.value=value;node.connect(dest);return node;
  }
  function note(dest,from,to,volume,len,t,wave='sine') {
    const voice=ac.createOscillator(),env=gain(dest);
    voice.type=wave;voice.frequency.setValueAtTime(from,t);
    if(from!==to)voice.frequency.exponentialRampToValueAtTime(to,t+len);
    env.gain.setValueAtTime(0,t);env.gain.linearRampToValueAtTime(volume,t+.018);
    env.gain.exponentialRampToValueAtTime(.0001,t+len);
    voice.connect(env);voice.start(t);voice.stop(t+len+.01);
  }
  function unlock() {
    if(!window.AudioContext)return;
    if(!ac) {
      try {ac=new AudioContext();} catch {return;}
      master=gain(ac.destination,enabled?.46:0);
      // Tide: two slowly interfering envelopes over filtered surf.
      waves=gain(master);
      const water=ac.createBuffer(1,ac.sampleRate*5,ac.sampleRate),data=water.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
      const noise=ac.createBufferSource(),wash=ac.createBiquadFilter();
      noise.loop=true;noise.buffer=water;wash.type='lowpass';wash.frequency.value=740;
      noise.connect(wash).connect(waves);noise.start();
      hum=gain(master);
      for(const frequency of [57,115.5,171]) {
        const motor=ac.createOscillator();motor.frequency.value=frequency;motor.connect(hum);motor.start();
      }
      pan=ac.createStereoPanner();pan.connect(master);
      filter=ac.createBiquadFilter();filter.type='lowpass';filter.connect(pan);
      radio=gain(filter);next=ac.currentTime;chime=next+4;
    }
    if(ac.state==='suspended')ac.resume().catch(()=>{});
  }
  function set(on) {
    enabled=on;
    if(ac)master.gain.setTargetAtTime(on?.46:0,ac.currentTime,.017);
  }
  function update(p,t) {
    if(!ac||!enabled)return;
    const now=ac.currentTime;
    const dx=-1.9-p.x,dz=-25-p.z,d=Math.hypot(dx,dz);
    const proximity=1/(1+d*d*.043),fan=Math.min(d,Math.hypot(p.x,p.z-4.55));
    const edge=Math.min(1,Math.hypot(p.x,p.z)/22);
    waves.gain.setTargetAtTime((.08+.18*edge)*(.7+.24*Math.sin(t*1.12)+.13*Math.sin(t*.73)),now,.08);
    hum.gain.setTargetAtTime(.041/(1+fan*fan*.11),now,.1);
    radio.gain.setTargetAtTime(.19*proximity,now,.08);
    pan.pan.setTargetAtTime(.8*(dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw))/Math.max(1,d),now,.06);
    filter.frequency.setTargetAtTime(490+proximity*800,now,.15);
    if(next<now)next=now;
    while(next<now+.16) {
      const n=tune[beat],root=bass[beat>>2];
      if(n)note(radio,hz(n),hz(n-.17),.66,.86,next,'triangle');
      if(beat%4===0)note(radio,hz(root),hz(root),.68,1.56,next);
      if(beat%2)for(const step of [12,19])note(radio,hz(root+step),hz(root+step),.22,.55,next);
      next+=beat%2?.32:.405;beat=(beat+1)%tune.length;
    }
    if(now>=chime) {
      for(let i=0;i<3;i++) {
        const pitch=hz([81,85,88,92][Math.floor(Math.random()*4)]),start=now+i*.21;
        note(master,pitch,pitch,.034,2.65,start);note(master,pitch*2.013,pitch*2.013,.018,1.65,start);
      }
      chime=now+9+Math.random()*14;
    }
  }
  function cue(name) {
    if(!ac||!enabled)return;
    const t=ac.currentTime;
    if(name==='win'||name==='end') {
      const chord=name==='end'?[440,554,660,880,1109,1318]:[523,660,784];
      chord.forEach((f,i)=>note(master,f,f,.25,.71,t+i*.12));
    } else {
      const [a,b,len]=cues[name];note(master,a,b,.3,len,t,name==='run'?'triangle':'sine');
    }
  }
  return {unlock,set,update,cue};
}

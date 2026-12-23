import { kadrum } from './kadrum.min.js';
import { view } from './view.js';
import { unlock, quiet, chime, fanfare, soundtrack } from './audio.js';

const id='sunskipper', k=kadrum({id,optional:['storage']});
const el=name=>document.getElementById(name);
const canvas=el('game'), world=view(canvas);
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));

const TITLE_TAUNTS=['DON\'T BLINK.','TOO FAST FOR YOU?','BET YOU MISS RING 15.','HOLD ON TIGHT.'];
const CRASH_TAUNTS=['WET WINGS.','THE OCEAN WINS.','TOO SLOW, ACE.','TRY AGAIN.','CLIPPED IT.','ROOKIE LINE.'];
const ZONES=['LAGOON','CORAL STRAIT','TRADEWIND','STARFALL','SOLAR CROWN','ABYSSAL LOOP'];

const UPGRADES=[
  {id:'magnet', name:'PROP', base:18, rate:1.52, svg:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="#ffcf39"/><path d="M12 2c2 3 2 6 0 8-2-2-2-5 0-8Zm0 20c-2-3-2-6 0-8 2 2 2 5 0 8ZM2 12c3-2 6-2 8 0-2 2-5 2-8 0Zm20 0c-3 2-6 2-8 0 2-2 5-2 8 0Z" fill="#fff9df"/></svg>'},
  {id:'roll',   name:'AERO', base:24, rate:1.55, svg:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13a8 8 0 1 1 3 6" fill="none" stroke="#9eeeff" stroke-width="2.5" stroke-linecap="round"/><path d="M4 9v5h5" fill="none" stroke="#ffcf39" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'},
  {id:'wings',  name:'HULL', base:36, rate:1.62, svg:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3.5v6c0 5-3.4 8-8 9.5-4.6-1.5-8-4.5-8-9.5v-6L12 3Z" fill="#ffcf39" stroke="#102e4c" stroke-width="1.8"/><path d="M12 7v10M8.5 11.5h7" stroke="#102e4c" stroke-width="2" stroke-linecap="round"/></svg>'},
];

const saveKey=id+'.best';
let recordData={v:5,endless:0,endlessRings:0,coins:0,magnet:1,roll:1,wings:1};
function loadLocal(){
  try{
    const p=JSON.parse(localStorage.getItem(saveKey));
    if(p){
      recordData.endless=Math.max(recordData.endless,p.endless||p.score||0);
      recordData.endlessRings=Math.max(recordData.endlessRings,p.endlessRings||0);
      recordData.coins=Math.max(0,Number(p.coins)||0);
      recordData.magnet=Math.max(1,Math.floor(Number(p.magnet)||1));
      recordData.roll=Math.max(1,Math.floor(Number(p.roll)||1));
      recordData.wings=Math.max(1,Math.floor(Number(p.wings)||1));
    }
  }catch{/* Optional */}
}
loadLocal();
k.attached.then(async host=>{
  if(host&&k.has('storage')){
    const raw=await k.call('storage','get','best');
    if(raw){
      const p=JSON.parse(raw);
      recordData.endless=Math.max(recordData.endless,p.endless||p.score||0);
      recordData.endlessRings=Math.max(recordData.endlessRings,p.endlessRings||0);
      recordData.coins=Math.max(recordData.coins,Number(p.coins)||0);
      renderBestLine();
    }
  }
}).catch(()=>{});

function saveRecord(){
  const data=JSON.stringify(recordData);
  try{localStorage.setItem(saveKey,data);}catch{/* Optional */}
  if(k.has('storage'))k.call('storage','set','best',data).catch(()=>{});
}

function upgCost(u){ return Math.round(u.base*(u.rate**(recordData[u.id]-1))); }

function renderShops(){
  for(const boxId of ['shop','end-shop']){
    const wrap=el(boxId);
    if(!wrap)continue;
    wrap.replaceChildren();
    for(const u of UPGRADES){
      const lv=recordData[u.id], cost=upgCost(u);
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='upg';
      btn.disabled=recordData.coins<cost;
      btn.innerHTML=`${u.svg}<strong>${u.name} ${lv}</strong><b>${cost}★</b>`;
      btn.onclick=e=>{
        e.stopPropagation();
        if(recordData.coins<cost)return;
        unlock();
        recordData.coins-=cost;
        recordData[u.id]++;
        saveRecord();
        chime(5,true);
        renderBestLine();
        renderShops();
      };
      wrap.append(btn);
    }
  }
}

const game={
  state:'title', mode:'endless', route:[],
  x:0, y:6.5, vx:0, vy:0, time:0, distance:0, finale:0, flash:0,
  boost:0, skimAcc:0, sky:{dusk:0,night:0},
  roll:0, rollDur:.65, rollDir:1, rollEnergy:100,
  wind:0, slalomHits:0, maxHearts:3, runCoins:0,
  score:0, streak:0, perfectStreak:0, longest:0, hits:0, perfect:0, aces:0, rolls:0, mult:1, next:0, hearts:3,
};

function appendEndlessGate(){
  const i=game.route.length;
  const lastZ=i?game.route[i-1].z:36;
  // Unforgiving infinite escalation: tightens gap, widens swing, starts twists EARLY!
  const tier=Math.min(1.6,i/48);
  const slalom=i>=7&&(i%11===4||i%11===5||i%11===6);
  const gap=slalom?31:Math.max(33,54-tier*15);
  const ampX=Math.min(10.8,6.8+tier*2.6);
  const ampY=Math.min(4.4,2.8+tier*1.2);
  const x=ampX*Math.sin(i*(.94+tier*.22)+Math.cos(i*.27)*1.1);
  const y=i<2?6.4:clamp(6.2+ampY*Math.cos(i*(1.12+tier*.2)),2.2,11.3);
  const boost=i>=4&&i%7===0;
  const ace=!boost&&i>=5&&i%4===0;
  const side=x>0?-1:1;
  const drift=!ace&&!slalom&&i>=3&&i%3===0
    ?{ax:2.3+tier*.95,ay:i%6===0?1.35:0,spd:1.75+tier*.48,ph:i*1.3}:null;
  game.route.push({
    z:lastZ+gap, baseX:x, baseY:y, x, y,
    boost, drift, ace, slalom,
    aceX:clamp(x+side*5.3,-11.2,11.2),
    aceY:clamp(y+(i%2?2.2:-2.2),2.3,11.2),
  });
}

const pause={host:false,player:false,hidden:document.hidden};
const paused=()=>pause.host||pause.player||pause.hidden;
const keys=new Set();
let pointer=null, hostMuted=false, muted=false, active=false;
let targetX=0, targetY=6.5, callout, padX=0, padY=0, padCool=0, padSelIdx=-1;
const padPrev=new Set();
const isTvMode=/KadrumTV|Android TV|GoogleTV|AFT[A-Z0-9]|SHIELD/i.test(navigator.userAgent);
function firstPad(){
  try{
    const pads=navigator.getGamepads?.();
    if(!pads)return null;
    for(const p of pads)if(p?.connected)return p;
  }catch{/* Sandboxed */}
  return null;
}
function padEdge(p,idx){
  const down=!!p.buttons[idx]?.pressed, was=padPrev.has(idx);
  if(down)padPrev.add(idx);else padPrev.delete(idx);
  return down&&!was;
}
function setSunSel(root, idx){
  for(const b of root.querySelectorAll('.pad-sel'))b.classList.remove('pad-sel');
  const btns=[...root.querySelectorAll('button:not([hidden]):not([disabled])')];
  if(!btns.length){padSelIdx=-1;return null;}
  padSelIdx=((idx%btns.length)+btns.length)%btns.length;
  const b=btns[padSelIdx];
  b.classList.add('pad-sel');
  b.focus({preventScroll:true});
  return b;
}
function pollPad(dt){
  const p=firstPad();
  if(!p){padX=padY=0;padPrev.clear();return;}
  padCool=Math.max(0,padCool-dt);
  const ax=Math.abs(p.axes[0]||0)>.14?p.axes[0]:0;
  const ay=Math.abs(p.axes[1]||0)>.14?p.axes[1]:0;
  padX=p.buttons[14]?.pressed?-1:p.buttons[15]?.pressed?1:ax;
  padY=p.buttons[12]?.pressed?1:p.buttons[13]?.pressed?-1:-ay;
  const aHit=padEdge(p,0), bHit=padEdge(p,1), rollHit=padEdge(p,2)||padEdge(p,5)||padEdge(p,7), startHit=padEdge(p,9);

  if(startHit&&game.state==='play'){press('pause');return;}
  if(active){
    if(aHit||rollHit)triggerRoll();
    return;
  }
  if(pause.player){
    if(aHit||bHit)press('resume');
    return;
  }
  if(game.state==='title'||game.state==='end'){
    const root=game.state==='title'?el('intro'):el('results');
    const btns=[...root.querySelectorAll('button:not([hidden]):not([disabled])')];
    if(!root.querySelector('.pad-sel')&&btns.length){
      const cta=btns.findIndex(b=>b.classList.contains('cta'));
      setSunSel(root, padSelIdx>=0&&padSelIdx<btns.length?padSelIdx:(cta>=0?cta:0));
    }
    const dir=(p.buttons[15]?.pressed||p.buttons[13]?.pressed||ax>.42||ay>.42)?1
      :(p.buttons[14]?.pressed||p.buttons[12]?.pressed||ax<-.42||ay<-.42)?-1:0;
    if(dir&&padCool<=0&&btns.length){
      const cur=btns.findIndex(b=>b.classList.contains('pad-sel'));
      setSunSel(root, (cur<0?0:cur)+dir);
      padCool=.17;
    }
    if(aHit){
      const sel=root.querySelector('.pad-sel');
      if(sel&&!sel.disabled)sel.click();
      else press(game.state==='title'?'start':'again');
    }
  }
}

function state(name){game.state=document.body.dataset.state=name;}

function renderBestLine(){
  el('best-line').textContent=`${recordData.coins}★ · ${recordData.endless?`BEST ${recordData.endless.toLocaleString('en-US')}`:'ENDLESS SEA'}`;
  el('taunt').textContent=TITLE_TAUNTS[Math.floor(Math.random()*TITLE_TAUNTS.length)];
  renderShops();
}

function sync(){
  const silent=muted||hostMuted;
  el('sound').setAttribute('aria-pressed',String(silent));
  el('sound').classList.toggle('silent',silent);
  el('sound').disabled=hostMuted;
  el('sound').ariaLabel=hostMuted?'Sound off in host':silent?'Unmute':'Mute';
  el('resume').disabled=pause.host;
  const playing=game.state==='play'&&!paused();
  if(playing!==active){
    active=playing;
    if(active)k.gameplayStart();else k.gameplayStop();
  }
  document.body.classList.toggle('paused',(pause.host||pause.player||pause.hidden)&&game.state==='play');
  el('roll-btn').hidden=!playing;
  if(paused())clearInput();
  quiet(silent||paused());
}
function clearInput(){pointer=null;keys.clear();targetX=game.x;targetY=game.y;}

function addRollEnergy(amount){
  game.rollEnergy=clamp(game.rollEnergy+amount,0,300);
  updateRollUI();
}

function updateRollUI(){
  const charges=Math.floor(game.rollEnergy/100);
  el('roll-pips').querySelectorAll('i').forEach((pip,i)=>{
    const fill=clamp((game.rollEnergy-i*100)/100,0,1);
    pip.style.setProperty('--fill',`${Math.round(fill*100)}%`);
    pip.classList.toggle('ready',fill>=1);
  });
  const btn=el('roll-btn');
  btn.classList.toggle('ready',charges>0&&game.roll<=0);
  btn.textContent=game.roll>0?'ROLLING':charges>0?`ROLL ×${charges}`:'SKIM';
}

function triggerRoll(){
  if(!active||game.roll>0||game.rollEnergy<100)return;
  game.rollEnergy-=100;
  game.rollDur=.58+Math.min(.9,(recordData.roll-1)*.09);
  game.roll=game.rollDur;
  game.rollDir=game.vx>=0?-1:1;
  game.rolls++;
  game.flash=.11;
  world.burst(game.x,game.y,-1,36,0xfff4aa,1.2);
  chime(Math.max(4,game.streak+2),true);
  updateRollUI();
}

function hud(){
  el('score').textContent=game.score.toLocaleString('en-US');
  const badge=el('mult');
  badge.textContent='×'+game.mult+(game.boost>0?' ⚡':'');
  const heartsTxt='♥'.repeat(game.hearts)+'♡'.repeat(Math.max(0,game.maxHearts-game.hearts));
  el('streak').textContent=`${heartsTxt} · ${recordData.coins}★${game.streak>1?` · ${game.streak} CHAIN`:''}`;
  updateRollUI();
  if(game.streak>0&&game.streak<=12&&game.streak%3===0){
    badge.animate([{scale:1},{scale:1.42},{scale:1}],{duration:360});
  }
}

function showCallout(text){
  const label=el('callout');
  label.textContent=text;
  callout?.cancel();
  callout=label.animate(
    [{opacity:0,scale:.7},{opacity:1,scale:1.13,offset:.1},{opacity:1,scale:1,offset:.65},{opacity:0,translate:'0 -10px'}],
    {duration:880,fill:'forwards'}
  );
}

function start(){
  const maxH=Math.min(7,2+recordData.wings);
  Object.assign(game,{
    mode:'endless', route:[],
    x:0, y:6.5, vx:0, vy:0, time:0, distance:0, finale:0, flash:0, boost:0, skimAcc:0,
    roll:0, rollDur:.58+Math.min(.9,(recordData.roll-1)*.09), rollDir:1, rollEnergy:100, wind:0, slalomHits:0,
    maxHearts:maxH, runCoins:0,
    score:0, streak:0, perfectStreak:0, longest:0, hits:0, perfect:0, aces:0, rolls:0, mult:1, next:0, hearts:maxH,
  });
  for(let i=0;i<16;i++)appendEndlessGate();
  world.reset();
  callout?.cancel();
  el('callout').textContent='';
  clearInput();
  updateSky();
  instruments(game);
  hud();
  state('play');
  sync();
}

function finish(){
  const g=game;
  state('end');
  const isBest=g.score>recordData.endless;
  if(isBest)recordData.endless=g.score;
  if(g.hits>recordData.endlessRings)recordData.endlessRings=g.hits;
  saveRecord();
  el('results-title').textContent=isBest?'NEW RECORD!':CRASH_TAUNTS[Math.floor(Math.random()*CRASH_TAUNTS.length)];
  el('record').textContent=`${recordData.coins}★ HANGAR · BEST ${recordData.endless.toLocaleString('en-US')}`;
  el('total').textContent=g.score.toLocaleString('en-US');
  el('rings').textContent=String(g.hits);
  el('stars').textContent=String(g.aces);
  el('chain').textContent=`+${g.runCoins}★`;
  renderShops();
  k.complete({score:g.score});
}

function alignment(gate,x,y){
  const tight=clamp(1-game.hits*.0032,.8,1);
  const snap=game.roll>0?(1.36+(recordData.roll-1)*.08):1;
  if(gate.ace){
    const adx=gate.aceX-x, ady=gate.aceY-y;
    if(adx*adx+ady*ady<(2.25*tight*snap)**2)return 3;
  }
  const dx=gate.x-x, dy=gate.y-y;
  const error=dx*dx+dy*dy;
  return error<(1.34*tight*snap)**2?2:error<(3.35*tight*(game.roll>0?1.15:1))**2?1:0;
}

function pass(g,grade,gate){
  const hit=grade>0, perfect=grade>=2, isAce=grade===3;
  g.next++;
  if(hit){
    g.streak+=isAce?2:1;
    g.perfectStreak=perfect?g.perfectStreak+1:0;
  }else{
    g.streak=0; g.perfectStreak=0; g.slalomHits=0;
  }
  g.longest=Math.max(g.longest,g.streak);
  g.mult=Math.min(8,1+Math.floor(g.streak/3));
  const boostMult=g.boost>0?2:1;
  const rollMult=g.roll>0?(2+(recordData.roll-1)*.2):1;
  const skimBonus=hit&&g.y<2.8?150:0;
  const basePts=isAce?550:perfect?250:100;
  let points=Math.round(basePts*g.mult*boostMult*rollMult)+skimBonus;

  if(hit){
    g.hits++;
    g.perfect+=Number(perfect);
    if(isAce)g.aces++;
    if(perfect)addRollEnergy(34+recordData.roll*5);

    const goldMilestone=g.hits>0&&g.hits%10===0;
    const earn=(isAce?8:perfect?4:2)+(goldMilestone?10:0);
    recordData.coins+=earn;
    g.runCoins+=earn;
    if(goldMilestone){
      points+=800;
      addRollEnergy(100);
      world.burst(g.x,g.y,-2,150,0xffd740,1.9);
      fanfare();
    }

    let slalomBonus='';
    if(gate.slalom){
      g.slalomHits++;
      if(g.slalomHits>=3){
        points+=1200; recordData.coins+=12; g.runCoins+=12;
        g.slalomHits=0;
        addRollEnergy(100);
        slalomBonus=' · TRIPLE +12★!';
      }
    } else g.slalomHits=0;

    g.score+=points;
    g.flash=isAce||g.roll>0?.22:perfect?.15:.075;
    if(gate.boost){
      g.boost=2.8+(recordData.roll-1)*.35;
      g.streak++;
      g.mult=Math.min(8,1+Math.floor(g.streak/3));
    }
    let repaired=false;
    const repairAt=Math.max(3,7-Math.floor(recordData.wings/2));
    if(g.perfectStreak>=repairAt&&g.hearts<g.maxHearts){ g.hearts++; g.perfectStreak=0; repaired=true; }
    world.burst(g.x,g.y,-2,isAce||g.roll>0?125:perfect?98:43,isAce?0xff8d2e:0xffcf21,isAce||g.roll>0?1.7:perfect?1.4:1);
    const prefix=goldMilestone?'GOLD +10★ ':repaired?'+1 ♥ ':g.roll>0?'ROLL ×2 ':isAce?'ACE ':gate.boost?'TURBO ':perfect?'STAR ':'';
    showCallout(`${prefix}+${points}${slalomBonus}`);
  }else{
    g.hearts--;
    showCallout(g.hearts>0?`MISS · ${g.hearts} ♥`:'SPLASHED!');
    if(g.hearts<=0){
      hud();chime(0,false);
      state('finale');g.finale=4.9;sync();clearInput();g.vx=g.vy=0;
      return;
    }
  }
  hud();
  chime(g.streak,perfect);
}

function updateSky(){
  const p=(game.time%90)/90;
  game.sky.dusk=Math.sin(clamp(p*2,0,1)*Math.PI)*.92;
  game.sky.night=Math.max(0,Math.sin((p-.35)*Math.PI*1.6))*.9;
}

function instruments(g){
  const zone=ZONES[Math.floor(g.hits/12)%ZONES.length];
  el('leg').textContent=`${zone} · #${g.next+1}`;
  el('clock').textContent=`${g.hits}`;
  const windHint=Math.abs(g.wind)>2.0?(g.wind>0?'WIND →':'← WIND'):'';
  el('coach').textContent=g.boost>0?'TURBO 2×':windHint?windHint:g.y<2.5?'WAVE SKIM':'';
}

function update(dt){
  const g=game;
  g.flash*=Math.exp(-7*dt);
  if(g.state==='title')return;
  if(g.state==='finale'||g.state==='end'){
    g.distance+=dt*17;
    g.finale+=dt;
    if(g.finale>=5.6&&g.state==='finale')finish();
    return;
  }
  g.time+=dt;
  if(g.boost>0)g.boost=Math.max(0,g.boost-dt);
  if(g.roll>0){ g.roll=Math.max(0,g.roll-dt); if(g.roll===0)updateRollUI(); }

  // Crosswind kicks in early (Ring 9+) and escalates forever!
  const windCap=g.hits>=9?Math.min(6.4,2.8+(g.hits-9)*.11):0;
  g.wind=windCap>0?Math.sin(g.time*.62)*windCap:0;
  const activeWind=g.roll>0?0:g.wind;

  const dx=(Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA')))||padX;
  const dy=(Number(keys.has('ArrowUp')||keys.has('KeyW'))-Number(keys.has('ArrowDown')||keys.has('KeyS')))||padY;
  const steerBoost=1+Math.min(.5,(recordData.magnet-1)*.06);
  targetX=clamp(targetX+(dx*17.5*steerBoost+activeWind)*dt,-13,13);
  targetY=clamp(targetY+dy*dt*13.2*steerBoost,1.65,12.2);
  const response=1-Math.exp(-dt*16);
  g.vx+=(clamp((targetX-g.x)*14,-24,24)-g.vx)*response;
  g.vy+=(clamp((targetY-g.y)*14,-18,18)-g.vy)*response;
  const oldX=g.x, oldY=g.y;
  g.x=clamp(g.x+g.vx*dt,-13,13);
  g.y=clamp(g.y+g.vy*dt,1.65,12.2);

  if(g.y<2.6&&g.time>1.0){
    const hydroMult=1+(recordData.roll-1)*.25;
    addRollEnergy(dt*54*hydroMult);
    g.skimAcc+=dt*45*hydroMult;
    if(g.skimAcc>=10){
      const add=Math.floor(g.skimAcc/10)*10;
      g.skimAcc-=add; g.score+=add;
      el('score').textContent=g.score.toLocaleString('en-US');
    }
  }

  // Real arcade pace that ramps fast and never stops climbing!
  const propBoost=1+Math.min(.45,(recordData.magnet-1)*.045);
  const baseSpd=Math.min(58,(26+g.hits*.34)*propBoost);
  const speed=baseSpd*(g.boost>0?1.34:1)*(g.roll>0?1.15:1);
  const distance=g.distance+speed*dt;

  for(let i=Math.max(0,g.next-1);i<Math.min(g.route.length,g.next+7);i++){
    const gt=g.route[i];
    if(!gt.drift)continue;
    gt.x=clamp(gt.baseX+Math.sin(g.time*gt.drift.spd+gt.drift.ph)*gt.drift.ax,-11.5,11.5);
    gt.y=clamp(gt.baseY+Math.cos(g.time*gt.drift.spd+gt.drift.ph)*gt.drift.ay,2.2,11.4);
  }
  while(g.route.length<g.next+16)appendEndlessGate();

  let gate=g.route[g.next];
  if(gate&&distance>=gate.z){
    const f=(gate.z-g.distance)/Math.max(.0001,distance-g.distance);
    pass(g,alignment(gate,oldX+f*(g.x-oldX),oldY+f*(g.y-oldY)),gate);
    gate=g.route[g.next];
  }
  g.distance=distance;
  g.aim=gate?alignment(gate,g.x,g.y):0;
  updateSky();
}

function press(action){
  unlock();
  if(action==='sound'){ if(!hostMuted)muted=!muted; }
  else if(action==='roll-btn'){ triggerRoll(); }
  else if(!pause.host&&!pause.hidden){
    if(action==='pause'&&game.state==='play')pause.player=!pause.player;
    if(action==='resume')pause.player=false;
    if((action==='start'&&game.state==='title')||(action==='again'&&game.state==='end'))start();
  }
  sync();
}

for(const button of document.querySelectorAll('button')){
  button.addEventListener('click',e=>{
    if(e.detail)button.blur();
    if(button.id)press(button.id);
  });
}

const steering=new Set(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS']);
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(steering.has(e.code)){
    e.preventDefault();
    if(active&&!e.repeat)keys.add(e.code);
    return;
  }
  if(e.repeat){e.preventDefault();return;}
  if(e.code==='KeyP'||e.code==='Escape')press('pause');
  if(e.code==='KeyM')press('sound');
  if(e.code==='KeyR'&&(active||game.state==='end')){e.preventDefault();start();return;}
  if((e.code==='ShiftLeft'||e.code==='ShiftRight')&&active){e.preventDefault();triggerRoll();return;}
  if((e.code==='Space'||e.code==='Enter')&&!e.target.closest('button')){
    e.preventDefault();
    if(pause.player)press('resume');
    else if(active&&e.code==='Space')triggerRoll();
    else if(game.state==='title')press('start');
    else if(game.state==='end')press('again');
  }
});
addEventListener('keyup',e=>keys.delete(e.code));

canvas.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  if(game.state==='title')press('start');
  if(!active)return;
  if(e.pointerType==='mouse'){ triggerRoll(); return; }
  canvas.setPointerCapture(e.pointerId);
  const unit=Math.min(innerWidth,innerHeight);
  pointer={id:e.pointerId,x:e.clientX,y:e.clientY,sx:34/unit,sy:27/Math.min(innerHeight,unit*1.25)};
});
canvas.addEventListener('pointermove',e=>{
  if(!active)return;
  if(e.pointerType==='mouse'){
    const nx=(e.clientX/Math.max(1,innerWidth))*2-1;
    const ny=1-(e.clientY/Math.max(1,innerHeight));
    targetX=clamp(nx*14.5,-13,13);
    targetY=clamp(1.65+ny*11.2,1.65,12.2);
    return;
  }
  if(e.pointerId!==pointer?.id)return;
  targetX=clamp(targetX+(e.clientX-pointer.x)*pointer.sx,-13,13);
  targetY=clamp(targetY-(e.clientY-pointer.y)*pointer.sy,1.65,12.2);
  pointer.x=e.clientX;pointer.y=e.clientY;
});
for(const name of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(name,e=>{
  if(pointer?.id===e.pointerId)pointer=null;
});
function loseFocus(){ if(active)pause.player=true; sync(); }
addEventListener('blur',loseFocus);
addEventListener('resize',()=>{ pointer=null; world.resize(); if(paused())world.draw(game,0); });
document.addEventListener('visibilitychange',()=>{ pause.hidden=document.hidden; if(pause.hidden)loseFocus();else sync(); });
k.on('pause',()=>{pause.host=true;sync()});
k.on('resume',()=>{pause.host=false;sync()});
k.on('mute',()=>{hostMuted=true;sync()});
k.on('unmute',()=>{hostMuted=false;sync()});

let last=performance.now();
function frame(t){
  const dt=clamp((t-last)/1000,0,.25);last=t;
  pollPad(dt);
  if(!paused()){
    const steps=Math.max(1,Math.ceil(dt*60));
    for(let i=0;i<steps;i++)update(dt/steps);
    if(active)instruments(game);
    soundtrack(game);world.draw(game,dt);
  }
  requestAnimationFrame(frame);
}

renderBestLine();
world.resize();
requestAnimationFrame(frame);
k.ready();
